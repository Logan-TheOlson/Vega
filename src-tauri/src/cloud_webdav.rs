//! WebDAV: Nextcloud, ownCloud, and NAS boxes such as Synology, for people who host their own storage. There is no
//! sign-in page: the person gives the folder's address, a user name and a password (an app password, where the
//! server offers them). All three are kept in the OS keychain, never in the workspace. The copy lives in a folder
//! called `Vega` at that address. A file's id is its path below the address, so the engine needs nothing else.

use crate::{cloud::{client, send_retrying, Keychain, Secrets}, sync::{hash_bytes, Drive, Remote, RemoteTree, Uploaded, REMOTE_ROOT, UNKNOWN}};
use serde::{Deserialize, Serialize};

pub const ID: &str = "webdav";
/// Where files the sync removes go instead of being deleted, beside the `Vega` folder.
const TRASH: &str = "Vega trash";

/// What is kept in the keychain (as the account's `refresh` text).
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Login { pub url: String, pub user: String, pub pass: String }

/// The address with a closing slash, if it is one Vega should send a password to: https, or a plain address on this
/// computer or the home network (a NAS often has no certificate).
pub fn clean_url(raw: &str) -> Result<url::Url, String> {
    let mut u = url::Url::parse(raw.trim()).map_err(|_| "That is not a web address. It looks like https://cloud.example.com/remote.php/dav/files/you/")?;
    let host = u.host_str().unwrap_or("").to_ascii_lowercase();
    let private = host == "localhost" || host.ends_with(".local") || host.ends_with(".lan") || host.ends_with(".home.arpa")
        || host.parse::<std::net::Ipv4Addr>().is_ok_and(|a| a.is_loopback() || a.is_private() || a.is_link_local())
        || host.trim_matches(['[', ']']).parse::<std::net::Ipv6Addr>().is_ok_and(|a| a.is_loopback());
    match u.scheme() {
        "https" => {}
        "http" if private => {}
        "http" => return Err("Use an https address: a password sent over plain http can be read on the way.".into()),
        _ => return Err("The address must start with https://".into()),
    }
    if host.is_empty() || !u.username().is_empty() || u.password().is_some() { return Err("Leave the user name and password out of the address.".into()); }
    u.set_query(None);
    u.set_fragment(None);
    if !u.path().ends_with('/') { let p = format!("{}/", u.path()); u.set_path(&p); }
    Ok(u)
}

/// One path segment, made safe for an address.
fn enc(seg: &str) -> String { url::form_urlencoded::byte_serialize(seg.as_bytes()).collect::<String>().replace('+', "%20") }

/// What one listed item is. `href` is as the server wrote it.
#[derive(Debug, PartialEq, Default, Clone)]
struct Item { href: String, dir: bool, etag: String, size: Option<u64> }

/// The items in a `207 Multi-Status` answer to PROPFIND. Prefixes vary between servers, so only local names count.
fn parse_multistatus(xml: &str) -> Result<Vec<Item>, String> {
    use quick_xml::{events::Event, Reader};
    let bad = |_| "The server answered oddly.".to_string();
    let mut r = Reader::from_str(xml);
    let (mut out, mut cur, mut tag, mut text) = (vec![], None::<Item>, String::new(), String::new());
    loop {
        match r.read_event().map_err(bad)? {
            Event::Start(e) => { tag = e.local_name().as_ref().to_string(); text.clear(); if tag == "response" { cur = Some(Item::default()); } }
            Event::Empty(e) => { if let (Some(c), "collection") = (cur.as_mut(), e.local_name().as_ref()) { c.dir = true; } }
            Event::Text(t) => text.push_str(&t),
            Event::GeneralRef(g) => {
                if let Some(c) = g.resolve_char_ref().map_err(bad)? { text.push(c); }
                else { match &*g { "amp" => text.push('&'), "lt" => text.push('<'), "gt" => text.push('>'), "quot" => text.push('"'), "apos" => text.push('\''), _ => {} } }
            }
            Event::End(e) => {
                let name = e.local_name().as_ref().to_string();
                if let Some(c) = cur.as_mut() {
                    match name.as_str() {
                        "href" if c.href.is_empty() => c.href = text.trim().to_string(),
                        "getetag" => c.etag = text.trim().to_string(),
                        "getcontentlength" => c.size = text.trim().parse().ok(),
                        _ => {}
                    }
                }
                if name == "response" { out.extend(cur.take()); }
                tag.clear(); text.clear();
            }
            Event::Eof => break,
            _ => {}
        }
    }
    Ok(out)
}

/// The percent-decoded path part of an `href` (which may be a whole address), without slashes at the ends.
fn href_path(href: &str) -> String {
    let path = match url::Url::parse(href) { Ok(u) => u.path().to_string(), Err(_) => href.split(['?', '#']).next().unwrap_or("").to_string() };
    percent_decode(&path).trim_matches('/').to_string()
}

fn percent_decode(s: &str) -> String {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        let hex = |k: usize| b.get(k).and_then(|c| (*c as char).to_digit(16));
        if let (b'%', Some(h), Some(l)) = (b[i], hex(i + 1), hex(i + 2)) { out.push((h * 16 + l) as u8); i += 3; continue; }
        out.push(b[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// A WebDAV folder as a drive.
pub struct WebDavDrive { base: url::Url, user: String, pass: String, http: Result<reqwest::Client, String> }

impl WebDavDrive {
    pub fn new(l: &Login) -> Result<Self, String> { Ok(Self { base: clean_url(&l.url)?, user: l.user.clone(), pass: l.pass.clone(), http: client() }) }

    /// The saved login, if one is kept.
    pub fn saved() -> Result<Self, String> {
        let a = Keychain.get(ID).ok_or("Connect the drive first.")?;
        Self::new(&serde_json::from_str(&a.refresh).map_err(|_| "The saved WebDAV login is unreadable. Disconnect and connect again.")?)
    }

    /// The address of a path (ids are such paths, `/`-separated, below the base).
    fn url(&self, path: &str) -> String {
        let tail = path.split('/').filter(|s| !s.is_empty()).map(enc).collect::<Vec<_>>().join("/");
        let mut u = self.base.to_string();
        u.push_str(&tail);
        if path.ends_with('/') && !tail.is_empty() { u.push('/'); }
        u
    }

    /// Sends a request; 404 and 405 are for the caller to read, other failures become words.
    async fn send(&self, method: &str, path: &str, build: impl Fn(reqwest::RequestBuilder) -> reqwest::RequestBuilder) -> Result<reqwest::Response, String> {
        let http = self.http.as_ref().map_err(|e| e.clone())?;
        let method = reqwest::Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
        let url = self.url(path);
        let resp = send_retrying(|| build(http.request(method.clone(), &url).basic_auth(&self.user, Some(&self.pass)))).await
            .map_err(|_| "Could not reach the WebDAV server. Are you online?")?;
        match resp.status().as_u16() {
            200..=299 | 404 | 405 | 409 | 412 => Ok(resp),
            401 => Err("The server did not accept the user name or password. Disconnect and connect again.".into()),
            403 => Err("The server refused. Does this user have write access to that folder?".into()),
            423 => Err("A file is locked on the server. Run the sync again.".into()),
            507 => Err("The WebDAV storage is full.".into()),
            n => Err(format!("The WebDAV server failed ({n}).")),
        }
    }

    /// One folder's items (not the folder itself), or `None` if it is not there.
    async fn children(&self, dir: &str) -> Result<Option<Vec<(String, Item)>>, String> {
        const BODY: &str = r#"<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getetag/><d:getcontentlength/></d:prop></d:propfind>"#;
        let resp = self.send("PROPFIND", &format!("{dir}/"), |r| r.header("Depth", "1").header("Content-Type", "application/xml").body(BODY)).await?;
        if resp.status().as_u16() == 404 { return Ok(None); }
        if resp.status().as_u16() != 207 { return Err("The server does not look like WebDAV. Check the address.".into()); }
        let xml = resp.text().await.map_err(|_| "The listing did not finish.")?;
        let own = href_path(&self.url(&format!("{dir}/")));
        let mut out = vec![];
        for it in parse_multistatus(&xml)? {
            let path = href_path(&it.href);
            if path == own { continue; }
            // (the name is the last part of what the server wrote; the folder is the one we asked about)
            let name = path.rsplit('/').next().unwrap_or("").to_string();
            if name.is_empty() { continue; }
            out.push((name, it));
        }
        Ok(Some(out))
    }

    /// A file's etag, as the server gives it now.
    async fn etag(&self, path: &str) -> String {
        const BODY: &str = r#"<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getetag/></d:prop></d:propfind>"#;
        let Ok(resp) = self.send("PROPFIND", path, |r| r.header("Depth", "0").header("Content-Type", "application/xml").body(BODY)).await else { return String::new() };
        let Ok(xml) = resp.text().await else { return String::new() };
        parse_multistatus(&xml).ok().and_then(|v| v.into_iter().next()).map(|i| i.etag).unwrap_or_default()
    }

    async fn make_folder(&self, path: &str) -> Result<(), String> {
        let r = self.send("MKCOL", &format!("{path}/"), |r| r).await?;
        match r.status().as_u16() {
            200..=299 | 405 => Ok(()), // (405: already there)
            _ => Err("The server would not make a folder. Is the parent folder there, and writable?".into()),
        }
    }

    /// Moves `from` to `to` (both ids). A source that is gone is fine.
    async fn mv(&self, from: &str, to: &str) -> Result<(), String> {
        let dest = self.url(to);
        let r = self.send("MOVE", from, |r| r.header("Destination", &dest).header("Overwrite", "F")).await?;
        match r.status().as_u16() {
            200..=299 | 404 => Ok(()),
            _ => Err("The server would not move a file. Run the sync again.".into()),
        }
    }

    /// Checks the login by listing the address: a good answer means the address, name and password all work.
    pub async fn check(&self) -> Result<(), String> {
        self.send("PROPFIND", "", |r| r.header("Depth", "0")).await.and_then(|r| if r.status().as_u16() == 207 { Ok(()) } else { Err("The server does not look like WebDAV. Check the address.".into()) })
    }
}

impl Drive for WebDavDrive {
    async fn list(&self) -> Result<RemoteTree, String> {
        let mut tree = RemoteTree::default();
        if self.children(REMOTE_ROOT).await?.is_none() { return Ok(tree); }
        tree.folders.insert(String::new(), REMOTE_ROOT.to_string());
        let mut queue = vec![(String::new(), REMOTE_ROOT.to_string())];
        while let Some((rel, id)) = queue.pop() {
            for (name, it) in self.children(&id).await?.unwrap_or_default() {
                let child = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
                let cid = format!("{id}/{name}");
                if it.dir {
                    if !tree.folders.contains_key(&child) { tree.folders.insert(child.clone(), cid.clone()); queue.push((child, cid)); }
                } else {
                    // (no SHA-256 here: the hash is learned from the content when the etag says it changed)
                    let hash = if it.size == Some(0) { hash_bytes(b"") } else { format!("{UNKNOWN}{cid}") };
                    tree.files.entry(child).or_insert(Remote { id: cid, hash, sig: it.etag });
                }
            }
        }
        Ok(tree)
    }

    async fn download(&self, id: &str) -> Result<Vec<u8>, String> {
        let resp = self.send("GET", id, |r| r).await?;
        if resp.status().as_u16() != 200 { return Err("A file on the server vanished while syncing. Run the sync again.".into()); }
        resp.bytes().await.map(|b| b.to_vec()).map_err(|_| "A download did not finish.".into())
    }

    async fn ensure_folder(&self, parent: Option<&str>, name: &str) -> Result<String, String> {
        let id = match parent { Some(p) => format!("{p}/{name}"), None => name.to_string() };
        self.make_folder(&id).await?;
        Ok(id)
    }

    async fn put_file(&self, parent: &str, name: &str, _existing: Option<&str>, bytes: Vec<u8>) -> Result<Uploaded, String> {
        // A PUT by name makes the file or replaces the one there, so a file sent by an earlier run that stopped
        // before it was noted is not made twice.
        let id = format!("{parent}/{name}");
        let r = self.send("PUT", &id, |r| r.header("Content-Type", "application/octet-stream").body(bytes.clone())).await?;
        if !r.status().is_success() { return Err("The server would not take a file. Is the folder there, and writable?".into()); }
        Ok(Uploaded { sig: self.etag(&id).await, id })
    }

    async fn trash(&self, id: &str) -> Result<(), String> {
        // Not a DELETE: a plain WebDAV server has no trash. The file is moved aside, where it can be got back.
        self.make_folder(TRASH).await?;
        let stamp = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs());
        self.mv(id, &format!("{TRASH}/{stamp}-{}", id.rsplit('/').next().unwrap_or("file"))).await
    }

    async fn rename(&self, id: &str, name: &str) -> Result<(), String> {
        let to = match id.rsplit_once('/') { Some((p, _)) => format!("{p}/{name}"), None => name.to_string() };
        if to != id { self.mv(id, &to).await?; }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn addresses_are_checked_and_given_a_closing_slash() {
        assert_eq!(clean_url("https://cloud.example.com/remote.php/dav/files/me").unwrap().as_str(), "https://cloud.example.com/remote.php/dav/files/me/");
        assert!(clean_url("http://192.168.1.20:5005/dav").is_ok());
        assert!(clean_url("http://nas.local/dav").is_ok());
        assert!(clean_url("http://cloud.example.com/dav").is_err());
        assert!(clean_url("ftp://x.example.com").is_err());
        assert!(clean_url("https://me:pw@cloud.example.com/").is_err());
        assert!(clean_url("not an address").is_err());
    }

    #[test]
    fn addresses_of_paths_are_encoded() {
        let d = WebDavDrive::new(&Login { url: "https://h.example/dav/me".into(), user: "u".into(), pass: "p".into() }).unwrap();
        assert_eq!(d.url("Vega/Math & Co/a b.md"), "https://h.example/dav/me/Vega/Math%20%26%20Co/a%20b.md");
        assert_eq!(d.url("Vega/"), "https://h.example/dav/me/Vega/");
        assert_eq!(d.url(""), "https://h.example/dav/me/");
    }

    #[test]
    fn a_listing_is_read_whatever_the_prefixes() {
        let xml = r#"<?xml version="1.0"?>
<d:multistatus xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns">
 <d:response><d:href>/dav/me/Vega/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype><d:getetag>"root"</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>
 <d:response><d:href>/dav/me/Vega/Math%20%26%20Co/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop></d:propstat></d:response>
 <D:response xmlns:D="DAV:"><D:href>https://h.example/dav/me/Vega/a&amp;b.md</D:href><D:propstat><D:prop><D:resourcetype/><D:getetag>"e1"</D:getetag><D:getcontentlength>12</D:getcontentlength></D:prop></D:propstat></D:response>
</d:multistatus>"#;
        let items = parse_multistatus(xml).unwrap();
        assert_eq!(items.len(), 3);
        assert!(items[0].dir && items[1].dir && !items[2].dir);
        assert_eq!(items[2], Item { href: "https://h.example/dav/me/Vega/a&b.md".into(), dir: false, etag: "\"e1\"".into(), size: Some(12) });
        assert_eq!(href_path(&items[1].href), "dav/me/Vega/Math & Co");
        assert_eq!(href_path(&items[2].href), "dav/me/Vega/a&b.md");
    }

    /// Against a real server: `VEGA_WEBDAV_TEST_URL=http://127.0.0.1:8765/ cargo test --lib webdav_round_trip -- --ignored`
    #[test]
    #[ignore]
    fn webdav_round_trip() {
        use crate::sync::{self, Manifest};
        let url = std::env::var("VEGA_WEBDAV_TEST_URL").expect("VEGA_WEBDAV_TEST_URL");
        let d = WebDavDrive::new(&Login { url, user: "u".into(), pass: "p".into() }).unwrap();
        let ws = std::env::temp_dir().join(format!("vega-webdav-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&ws);
        std::fs::create_dir_all(ws.join("Math & Co/notes")).unwrap();
        std::fs::write(ws.join("Math & Co/notes/a b.md"), "hello").unwrap();
        std::fs::write(ws.join("empty.md"), "").unwrap();
        let run = |m: &mut Manifest| tauri::async_runtime::block_on(sync::sync(&d, &ws, m, "2026-12-17", |_| {}, |_| Ok(()))).unwrap();
        let mut m = Manifest::default();
        tauri::async_runtime::block_on(d.check()).unwrap();
        let s = run(&mut m);
        assert_eq!(s.uploaded, 2, "{s:?}");
        let s = run(&mut m);
        assert_eq!((s.uploaded, s.downloaded, s.conflicts), (0, 0, 0), "{s:?}");
        // a second computer starts with nothing and gets everything
        let ws2 = std::env::temp_dir().join(format!("vega-webdav2-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&ws2);
        std::fs::create_dir_all(&ws2).unwrap();
        let s = tauri::async_runtime::block_on(sync::sync(&d, &ws2, &mut Manifest::default(), "2026-12-17", |_| {}, |_| Ok(()))).unwrap();
        assert_eq!(s.downloaded, 2, "{s:?}");
        assert_eq!(std::fs::read_to_string(ws2.join("Math & Co/notes/a b.md")).unwrap(), "hello");
        // an edit goes up; a deletion goes to the trash folder, not the void
        std::fs::write(ws.join("Math & Co/notes/a b.md"), "hello again").unwrap();
        std::fs::remove_file(ws.join("empty.md")).unwrap();
        let s = run(&mut m);
        assert_eq!((s.uploaded, s.removed), (1, 1), "{s:?}");
        let _ = std::fs::remove_dir_all(&ws);
        let _ = std::fs::remove_dir_all(&ws2);
    }
}
