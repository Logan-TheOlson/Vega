//! OneDrive's sign-in, through Microsoft's identity platform. Asks only for `Files.ReadWrite.AppFolder` (Vega sees just
//! its own folder, `Apps/Vega`, so no administrator has to approve it), `offline_access` (a sign-in that lasts) and
//! `User.Read` (to show which account is connected). The app registration is baked in at build time (see
//! docs/cloud-setup.md). It is a public client: there is no secret.

use crate::{cloud::{client, post_form, send_retrying, Provider, Tokens}, sync::{hash_bytes, Drive, Remote, RemoteTree, Uploaded, UNKNOWN}};

const AUTH: &str = "https://login.microsoftonline.com/common/oauth2/v2.0/authorize";
const TOKEN: &str = "https://login.microsoftonline.com/common/oauth2/v2.0/token";
const ME: &str = "https://graph.microsoft.com/v1.0/me?$select=mail,userPrincipalName";
const SCOPE: &str = "Files.ReadWrite.AppFolder offline_access User.Read";
const CLIENT_ID: Option<&str> = option_env!("VEGA_MICROSOFT_CLIENT_ID");

pub struct Microsoft;

impl Provider for Microsoft {
    const ID: &'static str = "microsoft";
    // (the app registration accepts `http://localhost` on any port; Microsoft does not take the numeric address)
    const REDIRECT_HOST: &'static str = "localhost";

    fn auth_url(&self, redirect: &str, challenge: &str, state: &str) -> Option<String> {
        let id = CLIENT_ID.filter(|s| !s.is_empty())?;
        let q = url::form_urlencoded::Serializer::new(String::new()).extend_pairs([
            ("client_id", id), ("redirect_uri", redirect), ("response_type", "code"), ("response_mode", "query"), ("scope", SCOPE),
            ("code_challenge", challenge), ("code_challenge_method", "S256"), ("state", state), ("prompt", "select_account"),
        ]).finish();
        Some(format!("{AUTH}?{q}"))
    }

    async fn exchange(&self, code: &str, verifier: &str, redirect: &str) -> Result<Tokens, String> {
        let v = post_form(TOKEN, &[
            ("client_id", CLIENT_ID.unwrap_or("")), ("scope", SCOPE), ("code", code), ("code_verifier", verifier),
            ("grant_type", "authorization_code"), ("redirect_uri", redirect),
        ]).await?;
        let get = |k: &str| v[k].as_str().map(str::to_string);
        Ok(Tokens { access: get("access_token").ok_or("Microsoft gave no access.")?, refresh: get("refresh_token").ok_or("Microsoft gave no lasting sign-in. Try again.")? })
    }

    async fn refresh(&self, refresh: &str) -> Result<Tokens, String> {
        let v = post_form(TOKEN, &[("client_id", CLIENT_ID.unwrap_or("")), ("scope", SCOPE), ("refresh_token", refresh), ("grant_type", "refresh_token")])
            .await.map_err(|e| format!("{e} Your Microsoft sign-in may have ended: disconnect and connect again."))?;
        // (Microsoft replaces the refresh token each time; the old one soon stops working)
        Ok(Tokens { access: v["access_token"].as_str().ok_or("Microsoft gave no access.")?.to_string(), refresh: v["refresh_token"].as_str().unwrap_or(refresh).to_string() })
    }

    async fn account(&self, access: &str) -> Result<String, String> {
        let resp = client()?.get(ME).bearer_auth(access).send().await.map_err(|_| "Could not reach OneDrive. Are you online?")?;
        if !resp.status().is_success() { return Err(format!("OneDrive refused ({}).", resp.status().as_u16())); }
        let v: serde_json::Value = serde_json::from_slice(&resp.bytes().await.map_err(|_| "OneDrive did not answer.")?).map_err(|_| "OneDrive answered oddly.")?;
        v["mail"].as_str().or(v["userPrincipalName"].as_str()).map(str::to_string).ok_or_else(|| "OneDrive did not say who you are.".into())
    }
}

// ---- Files: OneDrive's app folder (`Apps/Vega`), through Microsoft Graph ----

const GRAPH: &str = "https://graph.microsoft.com/v1.0/me/drive";

/// A name as one part of a Graph path (`items/{id}:/{name}:/content`).
fn enc(name: &str) -> String { url::form_urlencoded::byte_serialize(name.as_bytes()).collect::<String>().replace('+', "%20") }

/// What one listed item is, from Graph's answer. Notebooks and other packages are not files Vega can sync.
#[derive(Debug, PartialEq)]
enum Item { Folder { id: String, name: String }, File { id: String, name: String, sig: String, empty: bool } }

fn parse_item(v: &serde_json::Value) -> Option<Item> {
    let (id, name) = (v["id"].as_str()?.to_string(), v["name"].as_str()?.to_string());
    if !v["package"].is_null() { return None; }
    if !v["folder"].is_null() { return Some(Item::Folder { id, name }); }
    if v["file"].is_null() { return None; }
    // (cTag changes whenever the content does, and not for changes to details only)
    Some(Item::File { id, name, sig: v["cTag"].as_str().unwrap_or("").to_string(), empty: v["size"].as_u64() == Some(0) })
}

/// One page of a folder's children: the items, and the address of the next page.
fn parse_page(v: &serde_json::Value) -> (Vec<Item>, Option<String>) {
    (v["value"].as_array().into_iter().flatten().filter_map(parse_item).collect(), v["@odata.nextLink"].as_str().map(str::to_string))
}

/// OneDrive's app folder. Vega sees nothing else in the account.
pub struct MicrosoftDrive { token: String, http: Result<reqwest::Client, String> }

impl MicrosoftDrive {
    pub fn new(token: String) -> Self { Self { token, http: client() } }

    async fn send(&self, build: impl Fn(&reqwest::Client) -> reqwest::RequestBuilder) -> Result<reqwest::Response, String> {
        let http = self.http.as_ref().map_err(|e| e.clone())?;
        let resp = send_retrying(|| build(http).bearer_auth(&self.token)).await.map_err(|_| "Could not reach OneDrive. Are you online?")?;
        match resp.status().as_u16() {
            200..=299 | 404 => Ok(resp),
            401 => Err("OneDrive says the sign-in ended. Disconnect and connect again.".into()),
            403 => Err("OneDrive refused. Is the app allowed to use its folder?".into()),
            507 => Err("Your OneDrive is full.".into()),
            409 | 423 => Err("OneDrive says the file is busy or in conflict. Run the sync again.".into()),
            n => Err(format!("OneDrive failed ({n}).")),
        }
    }

    async fn json(resp: reqwest::Response) -> Result<serde_json::Value, String> {
        serde_json::from_slice(&resp.bytes().await.map_err(|_| "OneDrive did not finish answering.")?).map_err(|_| "OneDrive answered oddly.".to_string())
    }

    /// The app folder's id (OneDrive makes the folder when first asked for it).
    async fn root(&self) -> Result<String, String> {
        let resp = self.send(|c| c.get(format!("{GRAPH}/special/approot?$select=id"))).await?;
        Self::json(resp).await?["id"].as_str().map(str::to_string).ok_or_else(|| "OneDrive gave no app folder.".into())
    }

    async fn uploaded(resp: reqwest::Response) -> Result<Uploaded, String> {
        let v = Self::json(resp).await?;
        Ok(Uploaded { id: v["id"].as_str().ok_or("OneDrive gave no file id.")?.to_string(), sig: v["cTag"].as_str().unwrap_or("").to_string() })
    }
}

impl Drive for MicrosoftDrive {
    async fn list(&self) -> Result<RemoteTree, String> {
        let mut tree = RemoteTree::default();
        let root = self.root().await?;
        tree.folders.insert(String::new(), root.clone());
        let mut queue = vec![(String::new(), root)];
        while let Some((path, id)) = queue.pop() {
            let mut next = Some(format!("{GRAPH}/items/{id}/children?$select=id,name,file,folder,package,cTag,size&$top=200"));
            while let Some(url) = next.take() {
                let page = Self::json(self.send(|c| c.get(&url)).await?).await?;
                let (items, more) = parse_page(&page);
                for item in items {
                    match item {
                        Item::Folder { id, name } => {
                            let child = if path.is_empty() { name } else { format!("{path}/{name}") };
                            if !tree.folders.contains_key(&child) { tree.folders.insert(child.clone(), id.clone()); queue.push((child, id)); }
                        }
                        Item::File { id, name, sig, empty } => {
                            let child = if path.is_empty() { name } else { format!("{path}/{name}") };
                            // (no SHA-256 here: the hash is learned from the content when the token says it changed)
                            let hash = if empty { hash_bytes(b"") } else { format!("{UNKNOWN}{id}") };
                            tree.files.entry(child).or_insert(Remote { id, hash, sig });
                        }
                    }
                }
                next = more;
            }
        }
        Ok(tree)
    }

    async fn download(&self, id: &str) -> Result<Vec<u8>, String> {
        let resp = self.send(|c| c.get(format!("{GRAPH}/items/{id}/content"))).await?;
        if resp.status().as_u16() == 404 { return Err("A file on OneDrive vanished while syncing. Run the sync again.".into()); }
        resp.bytes().await.map(|b| b.to_vec()).map_err(|_| "A download from OneDrive did not finish.".into())
    }

    async fn ensure_folder(&self, parent: Option<&str>, name: &str) -> Result<String, String> {
        let Some(parent) = parent else { return self.root().await };
        let url = format!("{GRAPH}/items/{parent}:/{}?$select=id,folder", enc(name));
        let find = || async { let r = self.send(|c| c.get(&url)).await?; if r.status().as_u16() == 404 { return Ok::<_, String>(None); } Ok(Self::json(r).await?["id"].as_str().map(str::to_string)) };
        if let Some(id) = find().await? { return Ok(id); }
        let body = serde_json::json!({ "name": name, "folder": {}, "@microsoft.graph.conflictBehavior": "fail" }).to_string();
        match self.send(|c| c.post(format!("{GRAPH}/items/{parent}/children")).header("Content-Type", "application/json").body(body.clone())).await {
            Ok(r) => Self::json(r).await?["id"].as_str().map(str::to_string).ok_or_else(|| "OneDrive gave no folder id.".into()),
            // (made meanwhile by someone else)
            Err(_) => find().await?.ok_or_else(|| "OneDrive could not make a folder.".into()),
        }
    }

    async fn put_file(&self, parent: &str, name: &str, existing: Option<&str>, bytes: Vec<u8>) -> Result<Uploaded, String> {
        // A plain upload does for every file Vega sends (it takes up to 250 MB; Vega stops at 100 MB). By name it makes the
        // file or replaces the one there, so a file sent by an earlier run that stopped before it was noted is not made twice.
        let by_name = format!("{GRAPH}/items/{parent}:/{}:/content", enc(name));
        let put = |url: &str| { let url = url.to_string(); let bytes = bytes.clone(); self.send(move |c| c.put(&url).header("Content-Type", "application/octet-stream").body(bytes.clone())) };
        if let Some(id) = existing {
            let r = put(&format!("{GRAPH}/items/{id}/content")).await?;
            // (a file taken off the drive since is simply sent again)
            if r.status().as_u16() != 404 { return Self::uploaded(r).await; }
        }
        Self::uploaded(put(&by_name).await?).await
    }

    async fn trash(&self, id: &str) -> Result<(), String> { self.send(|c| c.delete(format!("{GRAPH}/items/{id}"))).await.map(|_| ()) }

    async fn rename(&self, id: &str, name: &str) -> Result<(), String> {
        let body = serde_json::json!({ "name": name }).to_string();
        self.send(|c| c.patch(format!("{GRAPH}/items/{id}")).header("Content-Type", "application/json").body(body.clone())).await.map(|_| ())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn names_are_made_safe_for_a_path() {
        assert_eq!(enc("Vega feature preview.md"), "Vega%20feature%20preview.md");
        assert_eq!(enc("a+b #1/2%.md"), "a%2Bb%20%231%2F2%25.md");
        assert_eq!(enc("Åke"), "%C3%85ke");
    }

    #[test]
    fn items_are_told_apart_and_notebooks_skipped() {
        let page = json!({
            "value": [
                { "id": "1", "name": "Math", "folder": { "childCount": 2 } },
                { "id": "2", "name": "a.md", "file": {}, "cTag": "c1", "size": 5 },
                { "id": "3", "name": "empty.md", "file": {}, "size": 0 },
                { "id": "4", "name": "Notebook", "folder": {}, "package": { "type": "oneNote" } },
                { "id": "5", "name": "odd" }
            ],
            "@odata.nextLink": "https://graph.microsoft.com/v1.0/next"
        });
        let (items, next) = parse_page(&page);
        assert_eq!(items, vec![
            Item::Folder { id: "1".into(), name: "Math".into() },
            Item::File { id: "2".into(), name: "a.md".into(), sig: "c1".into(), empty: false },
            Item::File { id: "3".into(), name: "empty.md".into(), sig: "".into(), empty: true },
        ]);
        assert_eq!(next.as_deref(), Some("https://graph.microsoft.com/v1.0/next"));
        assert_eq!(parse_page(&json!({ "value": [] })).1, None);
    }
}
