//! Google Drive's sign-in. Asks only for `drive.file`: Vega sees just the files it made itself, which also keeps the
//! app out of Google's verification review. The app registration is baked in at build time (see docs/cloud-setup.md).

use crate::{cloud::{client, post_form, Provider, Tokens}, sync::{hash_bytes, Drive, Remote, RemoteTree, Uploaded, REMOTE_ROOT, UNKNOWN}};

const AUTH: &str = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN: &str = "https://oauth2.googleapis.com/token";
const REVOKE: &str = "https://oauth2.googleapis.com/revoke";
const ABOUT: &str = "https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)";
/// An app registration for Google's "Desktop app" type. Its secret is not secret (Google asks for it anyway).
const CLIENT_ID: Option<&str> = option_env!("VEGA_GOOGLE_CLIENT_ID");
const CLIENT_SECRET: Option<&str> = option_env!("VEGA_GOOGLE_CLIENT_SECRET");

pub struct Google;

impl Provider for Google {
    const ID: &'static str = "google";

    fn auth_url(&self, redirect: &str, challenge: &str, state: &str) -> Option<String> {
        let id = CLIENT_ID.filter(|s| !s.is_empty())?;
        let q = url::form_urlencoded::Serializer::new(String::new()).extend_pairs([
            ("client_id", id), ("redirect_uri", redirect), ("response_type", "code"), ("scope", "https://www.googleapis.com/auth/drive.file"),
            ("code_challenge", challenge), ("code_challenge_method", "S256"), ("state", state),
            // (without these Google hands out no refresh token after the first sign-in)
            ("access_type", "offline"), ("prompt", "consent"),
        ]).finish();
        Some(format!("{AUTH}?{q}"))
    }

    async fn exchange(&self, code: &str, verifier: &str, redirect: &str) -> Result<Tokens, String> {
        let v = post_form(TOKEN, &[
            ("client_id", CLIENT_ID.unwrap_or("")), ("client_secret", CLIENT_SECRET.unwrap_or("")), ("code", code),
            ("code_verifier", verifier), ("grant_type", "authorization_code"), ("redirect_uri", redirect),
        ]).await?;
        let get = |k: &str| v[k].as_str().map(str::to_string);
        Ok(Tokens { access: get("access_token").ok_or("Google gave no access.")?, refresh: get("refresh_token").ok_or("Google gave no lasting sign-in. Try again.")? })
    }

    async fn refresh(&self, refresh: &str) -> Result<Tokens, String> {
        let v = post_form(TOKEN, &[("client_id", CLIENT_ID.unwrap_or("")), ("client_secret", CLIENT_SECRET.unwrap_or("")), ("refresh_token", refresh), ("grant_type", "refresh_token")])
            .await.map_err(|e| format!("{e} Your Google sign-in may have ended: disconnect and connect again."))?;
        Ok(Tokens { access: v["access_token"].as_str().ok_or("Google gave no access.")?.to_string(), refresh: refresh.to_string() }) // (Google keeps the same refresh token)
    }

    async fn account(&self, access: &str) -> Result<String, String> {
        let resp = client()?.get(ABOUT).bearer_auth(access).send().await.map_err(|_| "Could not reach Google Drive.")?;
        if !resp.status().is_success() { return Err(format!("Google Drive refused ({}).", resp.status().as_u16())); }
        let v: serde_json::Value = serde_json::from_slice(&resp.bytes().await.map_err(|_| "Google Drive did not answer.")?).map_err(|_| "Google Drive answered oddly.")?;
        v["user"]["emailAddress"].as_str().map(str::to_string).ok_or_else(|| "Google Drive did not say who you are.".into())
    }

    async fn revoke(&self, refresh: &str) { let _ = post_form(REVOKE, &[("token", refresh)]).await; }
}

const FILES: &str = "https://www.googleapis.com/drive/v3/files";
const UPLOAD: &str = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER: &str = "application/vnd.google-apps.folder";

/// Text for inside a quoted Drive query.
fn esc(s: &str) -> String { s.replace('\\', "\\\\").replace('\'', "\\'") }

/// `base` with the query pairs added.
fn with_query(base: &str, pairs: &[(&str, &str)]) -> String {
    format!("{base}?{}", url::form_urlencoded::Serializer::new(String::new()).extend_pairs(pairs).finish())
}

/// Google Drive's folders and files, as far as `drive.file` lets Vega see them: only what Vega made.
pub struct GoogleDrive { token: String, http: Result<reqwest::Client, String> }

impl GoogleDrive {
    pub fn new(token: String) -> Self { Self { token, http: client() } }

    async fn send(&self, req: impl FnOnce(&reqwest::Client) -> reqwest::RequestBuilder) -> Result<reqwest::Response, String> {
        let http = self.http.as_ref().map_err(|e| e.clone())?;
        let resp = req(http).bearer_auth(&self.token).send().await.map_err(|_| "Could not reach Google Drive. Are you online?")?;
        match resp.status().as_u16() {
            200..=299 | 404 => Ok(resp),
            401 => Err("Google Drive says the sign-in ended. Disconnect and connect again.".into()),
            403 => Err("Google Drive refused. Is the Drive API switched on for the app, and is there storage left?".into()),
            n => Err(format!("Google Drive failed ({n}).")),
        }
    }

    async fn json(resp: reqwest::Response) -> Result<serde_json::Value, String> {
        serde_json::from_slice(&resp.bytes().await.map_err(|_| "Google Drive did not finish answering.")?).map_err(|_| "Google Drive answered oddly.".to_string())
    }

    /// The id of what Vega made with this name in `parent`, if anything.
    async fn find(&self, parent: Option<&str>, name: &str, folder: bool) -> Result<Option<String>, String> {
        let mut q = format!("name = '{}' and trashed = false and mimeType {} '{FOLDER}'", esc(name), if folder { "=" } else { "!=" });
        if let Some(p) = parent { q += &format!(" and '{}' in parents", esc(p)); }
        let resp = self.send(|c| c.get(with_query(FILES, &[("q", q.as_str()), ("fields", "files(id)"), ("pageSize", "1")]))).await?;
        Ok(Self::json(resp).await?["files"][0]["id"].as_str().map(str::to_string))
    }

    /// Changes a file or folder's details. One that is already gone is fine.
    async fn patch(&self, id: &str, meta: serde_json::Value) -> Result<(), String> {
        let url = with_query(&format!("{FILES}/{id}"), &[("fields", "id")]);
        self.send(|c| c.patch(&url).header("Content-Type", "application/json").body(meta.to_string())).await.map(|_| ())
    }

    async fn create(&self, parent: &str, name: &str, bytes: Vec<u8>) -> Result<Uploaded, String> {
        let meta = serde_json::json!({ "name": name, "parents": [parent] }).to_string();
        let boundary = "vega-boundary-8c1f";
        let mut body = format!("--{boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{meta}\r\n--{boundary}\r\nContent-Type: application/octet-stream\r\n\r\n").into_bytes();
        body.extend(bytes);
        body.extend(format!("\r\n--{boundary}--").into_bytes());
        let resp = self.send(|c| c.post(with_query(UPLOAD, &[("uploadType", "multipart"), ("fields", "id,version")])).header("Content-Type", format!("multipart/related; boundary={boundary}")).body(body)).await?;
        Self::uploaded(resp).await
    }

    async fn uploaded(resp: reqwest::Response) -> Result<Uploaded, String> {
        let v = Self::json(resp).await?;
        Ok(Uploaded { id: v["id"].as_str().ok_or("Google Drive gave no file id.")?.to_string(), sig: v["version"].as_str().unwrap_or("").to_string() })
    }
}

impl Drive for GoogleDrive {
    async fn list(&self) -> Result<RemoteTree, String> {
        let mut tree = RemoteTree::default();
        let Some(root) = self.find(None, REMOTE_ROOT, true).await? else { return Ok(tree) };
        tree.folders.insert(String::new(), root.clone());
        let mut queue = vec![(String::new(), root)];
        while let Some((path, id)) = queue.pop() {
            let q = format!("'{}' in parents and trashed = false", esc(&id));
            let mut token: Option<String> = None;
            loop {
                let mut pairs = vec![("q", q.as_str()), ("fields", "nextPageToken,files(id,name,mimeType,sha256Checksum,size,version)"), ("pageSize", "1000")];
                if let Some(t) = &token { pairs.push(("pageToken", t)); }
                let page = Self::json(self.send(|c| c.get(with_query(FILES, &pairs))).await?).await?;
                for f in page["files"].as_array().into_iter().flatten() {
                    let (Some(fid), Some(name)) = (f["id"].as_str(), f["name"].as_str()) else { continue };
                    let child = if path.is_empty() { name.to_string() } else { format!("{path}/{name}") };
                    let mime = f["mimeType"].as_str().unwrap_or("");
                    if mime == FOLDER {
                        if !tree.folders.contains_key(&child) { tree.folders.insert(child.clone(), fid.to_string()); queue.push((child, fid.to_string())); }
                    } else if !mime.starts_with("application/vnd.google-apps.") {
                        // (Drive gives no checksum for an empty file, nor for some saved by its own editor: then the content is read to learn it)
                        let hash = f["sha256Checksum"].as_str().map(str::to_string).unwrap_or_else(|| if f["size"].as_str() == Some("0") { hash_bytes(b"") } else { format!("{UNKNOWN}{fid}") });
                        tree.files.entry(child).or_insert(Remote { id: fid.to_string(), hash, sig: f["version"].as_str().unwrap_or("").to_string() });
                    }
                }
                token = page["nextPageToken"].as_str().map(str::to_string);
                if token.is_none() { break; }
            }
        }
        Ok(tree)
    }

    async fn download(&self, id: &str) -> Result<Vec<u8>, String> {
        let url = with_query(&format!("{FILES}/{id}"), &[("alt", "media")]);
        let resp = self.send(|c| c.get(&url)).await?;
        if resp.status().as_u16() == 404 { return Err("A file on Google Drive vanished while syncing. Run the sync again.".into()); }
        resp.bytes().await.map(|b| b.to_vec()).map_err(|_| "A download from Google Drive did not finish.".into())
    }

    async fn ensure_folder(&self, parent: Option<&str>, name: &str) -> Result<String, String> {
        if let Some(id) = self.find(parent, name, true).await? { return Ok(id); }
        let mut meta = serde_json::json!({ "name": name, "mimeType": FOLDER });
        if let Some(p) = parent { meta["parents"] = serde_json::json!([p]); }
        let resp = self.send(|c| c.post(with_query(FILES, &[("fields", "id")])).header("Content-Type", "application/json").body(meta.to_string())).await?;
        Self::json(resp).await?["id"].as_str().map(str::to_string).ok_or_else(|| "Google Drive gave no folder id.".into())
    }

    async fn trash(&self, id: &str) -> Result<(), String> { self.patch(id, serde_json::json!({ "trashed": true })).await }

    async fn rename(&self, id: &str, name: &str) -> Result<(), String> { self.patch(id, serde_json::json!({ "name": name })).await }

    async fn put_file(&self, parent: &str, name: &str, existing: Option<&str>, bytes: Vec<u8>) -> Result<Uploaded, String> {
        // (a file sent by an earlier run that stopped before it was noted is found by name, not made twice)
        let existing = match existing { Some(id) => Some(id.to_string()), None => self.find(Some(parent), name, false).await? };
        let Some(id) = existing else { return self.create(parent, name, bytes).await };
        let url = with_query(&format!("{UPLOAD}/{id}"), &[("uploadType", "media"), ("fields", "id,version")]);
        let resp = self.send(|c| c.patch(&url).header("Content-Type", "application/octet-stream").body(bytes.clone())).await?;
        // (a file taken off the drive since is simply sent again)
        if resp.status().as_u16() == 404 { return self.create(parent, name, bytes).await; }
        Self::uploaded(resp).await
    }
}
