//! Dropbox's sign-in and files. The app is registered with the "App folder" kind of access, so Vega sees only
//! `Apps/Vega` in the account and the copy of the workspace lives directly in it. It is a public client (PKCE, no
//! secret); the app key is baked in at build time (see docs/cloud-setup.md). A file's id is its path in the app folder.
//! Dropbox keeps deleted files for a while, so a trashed file can be restored from its website.

use crate::{cloud::{client, post_form, send_retrying, Provider, Tokens}, sync::{hash_bytes, Drive, Remote, RemoteTree, Uploaded, UNKNOWN}};

const AUTH: &str = "https://www.dropbox.com/oauth2/authorize";
const TOKEN: &str = "https://api.dropboxapi.com/oauth2/token";
const API: &str = "https://api.dropboxapi.com/2";
const CONTENT: &str = "https://content.dropboxapi.com/2";
const CLIENT_ID: Option<&str> = option_env!("VEGA_DROPBOX_CLIENT_ID");

pub struct Dropbox;

impl Provider for Dropbox {
    const ID: &'static str = "dropbox";
    // (Dropbox accepts only the exact redirect addresses registered for the app, port included)
    const REDIRECT_PORT: u16 = 53682;

    fn auth_url(&self, redirect: &str, challenge: &str, state: &str) -> Option<String> {
        let id = CLIENT_ID.filter(|s| !s.is_empty())?;
        let q = url::form_urlencoded::Serializer::new(String::new()).extend_pairs([
            ("client_id", id), ("redirect_uri", redirect), ("response_type", "code"), ("code_challenge", challenge),
            ("code_challenge_method", "S256"), ("state", state),
            // (without this Dropbox hands out an access token that ends in hours, and no refresh token)
            ("token_access_type", "offline"),
        ]).finish();
        Some(format!("{AUTH}?{q}"))
    }

    async fn exchange(&self, code: &str, verifier: &str, redirect: &str) -> Result<Tokens, String> {
        let v = post_form(TOKEN, &[("client_id", CLIENT_ID.unwrap_or("")), ("code", code), ("code_verifier", verifier), ("grant_type", "authorization_code"), ("redirect_uri", redirect)]).await?;
        let get = |k: &str| v[k].as_str().map(str::to_string);
        Ok(Tokens { access: get("access_token").ok_or("Dropbox gave no access.")?, refresh: get("refresh_token").ok_or("Dropbox gave no lasting sign-in. Try again.")? })
    }

    async fn refresh(&self, refresh: &str) -> Result<Tokens, String> {
        let v = post_form(TOKEN, &[("client_id", CLIENT_ID.unwrap_or("")), ("refresh_token", refresh), ("grant_type", "refresh_token")])
            .await.map_err(|e| format!("{e} Your Dropbox sign-in may have ended: disconnect and connect again."))?;
        Ok(Tokens { access: v["access_token"].as_str().ok_or("Dropbox gave no access.")?.to_string(), refresh: refresh.to_string() }) // (Dropbox keeps the same refresh token)
    }

    async fn account(&self, access: &str) -> Result<String, String> {
        let resp = client()?.post(format!("{API}/users/get_current_account")).bearer_auth(access).send().await.map_err(|_| "Could not reach Dropbox. Are you online?")?;
        if !resp.status().is_success() { return Err(format!("Dropbox refused ({}).", resp.status().as_u16())); }
        let v: serde_json::Value = serde_json::from_slice(&resp.bytes().await.map_err(|_| "Dropbox did not answer.")?).map_err(|_| "Dropbox answered oddly.")?;
        v["email"].as_str().map(str::to_string).ok_or_else(|| "Dropbox did not say who you are.".into())
    }
}

/// Dropbox's name for a path: none for the app folder itself, else with a leading slash.
fn api_path(id: &str) -> String { if id == "/" { String::new() } else { id.to_string() } }

fn join(parent: &str, name: &str) -> String { if parent == "/" { format!("/{name}") } else { format!("{parent}/{name}") } }

/// JSON for a request header: Dropbox wants non-ASCII text written as `\uXXXX`.
fn header_json(v: &serde_json::Value) -> String {
    let mut out = String::new();
    for c in v.to_string().chars() {
        if c.is_ascii() { out.push(c); } else { let mut b = [0u16; 2]; for u in c.encode_utf16(&mut b) { out.push_str(&format!("\\u{:04x}", u)); } }
    }
    out
}

/// What one listed entry is: `(path, folder?, rev, size)`.
fn parse_entry(e: &serde_json::Value) -> Option<(String, bool, String, u64)> {
    let path = e["path_display"].as_str()?.to_string();
    match e[".tag"].as_str()? {
        "folder" => Some((path, true, String::new(), 0)),
        "file" => Some((path, false, e["rev"].as_str().unwrap_or("").to_string(), e["size"].as_u64().unwrap_or(0))),
        _ => None,
    }
}

/// Dropbox's app folder.
pub struct DropboxDrive { token: String, http: Result<reqwest::Client, String> }

impl DropboxDrive {
    pub fn new(token: String) -> Self { Self { token, http: client() } }

    async fn send(&self, build: impl Fn(&reqwest::Client) -> reqwest::RequestBuilder) -> Result<reqwest::Response, String> {
        let http = self.http.as_ref().map_err(|e| e.clone())?;
        let resp = send_retrying(|| build(http).bearer_auth(&self.token)).await.map_err(|_| "Could not reach Dropbox. Are you online?")?;
        match resp.status().as_u16() {
            200..=299 | 409 => Ok(resp),
            401 => Err("Dropbox says the sign-in ended. Disconnect and connect again.".into()),
            403 => Err("Dropbox refused. Does the app have permission to read and write files?".into()),
            n => Err(format!("Dropbox failed ({n}).")),
        }
    }

    /// An RPC call. A 409 is Dropbox's "that did not work", with the reason in its summary: `Err(summary)` for the caller.
    async fn rpc(&self, method: &str, body: serde_json::Value) -> Result<Result<serde_json::Value, String>, String> {
        let resp = self.send(|c| c.post(format!("{API}/{method}")).header("Content-Type", "application/json").body(body.to_string())).await?;
        let ok = resp.status().is_success();
        let v: serde_json::Value = serde_json::from_slice(&resp.bytes().await.map_err(|_| "Dropbox did not finish answering.")?).unwrap_or_default();
        Ok(if ok { Ok(v) } else { Err(v["error_summary"].as_str().unwrap_or("").to_string()) })
    }

    fn uploaded(v: &serde_json::Value) -> Result<Uploaded, String> {
        Ok(Uploaded { id: v["path_display"].as_str().ok_or("Dropbox gave no file path.")?.to_string(), sig: v["rev"].as_str().unwrap_or("").to_string() })
    }
}

impl Drive for DropboxDrive {
    async fn list(&self) -> Result<RemoteTree, String> {
        let mut tree = RemoteTree::default();
        tree.folders.insert(String::new(), "/".into());
        let mut page = match self.rpc("files/list_folder", serde_json::json!({ "path": "", "recursive": true, "limit": 2000 })).await? {
            Ok(v) => v,
            Err(e) => return Err(format!("Dropbox would not list the folder{}.", if e.is_empty() { String::new() } else { format!(" ({e})") })),
        };
        loop {
            for e in page["entries"].as_array().into_iter().flatten() {
                let Some((path, folder, rev, size)) = parse_entry(e) else { continue };
                let rel = path.trim_start_matches('/').to_string();
                if folder { tree.folders.entry(rel).or_insert(path); continue; }
                // (Dropbox's own content hash is not SHA-256: the hash is learned from the content when the revision changed)
                let hash = if size == 0 { hash_bytes(b"") } else { format!("{UNKNOWN}{path}") };
                tree.files.entry(rel).or_insert(Remote { id: path, hash, sig: rev });
            }
            if page["has_more"].as_bool() != Some(true) { break; }
            let cursor = page["cursor"].as_str().ok_or("Dropbox gave no way to go on.")?.to_string();
            page = self.rpc("files/list_folder/continue", serde_json::json!({ "cursor": cursor })).await?.map_err(|_| "Dropbox stopped listing the folder.".to_string())?;
        }
        Ok(tree)
    }

    async fn download(&self, id: &str) -> Result<Vec<u8>, String> {
        let arg = header_json(&serde_json::json!({ "path": id }));
        let resp = self.send(|c| c.post(format!("{CONTENT}/files/download")).header("Dropbox-API-Arg", &arg)).await?;
        if resp.status().as_u16() == 409 { return Err("A file on Dropbox vanished while syncing. Run the sync again.".into()); }
        resp.bytes().await.map(|b| b.to_vec()).map_err(|_| "A download from Dropbox did not finish.".into())
    }

    async fn ensure_folder(&self, parent: Option<&str>, name: &str) -> Result<String, String> {
        // (the app folder is the top one: it is always there)
        let Some(parent) = parent else { return Ok("/".into()) };
        let path = join(parent, name);
        // (already there is fine: Dropbox says "conflict")
        match self.rpc("files/create_folder_v2", serde_json::json!({ "path": path, "autorename": false })).await? {
            Ok(_) => Ok(path),
            Err(e) if e.contains("conflict") => Ok(path),
            Err(_) => Err("Dropbox would not make a folder.".into()),
        }
    }

    async fn put_file(&self, parent: &str, name: &str, _existing: Option<&str>, bytes: Vec<u8>) -> Result<Uploaded, String> {
        // Writing by path makes the file or replaces the one there, so a file sent by an earlier run that stopped
        // before it was noted is not made twice. (A single upload takes up to 150 MB; Vega stops at 100 MB.)
        let arg = header_json(&serde_json::json!({ "path": join(parent, name), "mode": "overwrite", "mute": true }));
        let resp = self.send(|c| c.post(format!("{CONTENT}/files/upload")).header("Dropbox-API-Arg", &arg).header("Content-Type", "application/octet-stream").body(bytes.clone())).await?;
        if resp.status().as_u16() == 409 { return Err("Dropbox would not take a file. Is there room left in the account?".into()); }
        Self::uploaded(&serde_json::from_slice(&resp.bytes().await.map_err(|_| "Dropbox did not finish answering.")?).map_err(|_| "Dropbox answered oddly.")?)
    }

    async fn trash(&self, id: &str) -> Result<(), String> {
        // (already gone is fine; a deleted file stays restorable on Dropbox's website)
        let _ = self.rpc("files/delete_v2", serde_json::json!({ "path": api_path(id) })).await?;
        Ok(())
    }

    async fn rename(&self, id: &str, name: &str) -> Result<(), String> {
        // (the top folder is the app folder: it has no name of its own to change)
        let Some((parent, _)) = id.rsplit_once('/').filter(|_| id != "/") else { return Ok(()) };
        let to = join(if parent.is_empty() { "/" } else { parent }, name);
        if to == id { return Ok(()); }
        self.rpc("files/move_v2", serde_json::json!({ "from_path": id, "to_path": to })).await?.map(|_| ()).map_err(|_| "Dropbox would not rename a file.".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn non_ascii_goes_into_headers_as_escapes() {
        assert_eq!(header_json(&json!({ "path": "/Åke/😀.md" })), r#"{"path":"/\u00c5ke/\ud83d\ude00.md"}"#);
        assert_eq!(header_json(&json!({ "path": "/a.md" })), r#"{"path":"/a.md"}"#);
    }

    #[test]
    fn paths_join_below_the_app_folder() {
        assert_eq!(join("/", "Math"), "/Math");
        assert_eq!(join("/Math", "a.md"), "/Math/a.md");
        assert_eq!(api_path("/"), "");
        assert_eq!(api_path("/Math"), "/Math");
    }

    #[test]
    fn entries_are_told_apart() {
        assert_eq!(parse_entry(&json!({ ".tag": "folder", "path_display": "/Math" })), Some(("/Math".into(), true, "".into(), 0)));
        assert_eq!(parse_entry(&json!({ ".tag": "file", "path_display": "/a.md", "rev": "015", "size": 7 })), Some(("/a.md".into(), false, "015".into(), 7)));
        assert_eq!(parse_entry(&json!({ ".tag": "deleted", "path_display": "/x" })), None);
    }
}
