//! Cloud accounts: signing in to a drive (Google Drive, later OneDrive) and keeping the sign-in. The browser does the
//! sign-in (OAuth with PKCE, answered on a loopback address); the token is kept in the OS keychain and nowhere in the
//! workspace, which may itself be synced. A provider only says how its own sign-in works (see `Provider`).

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{future::Future, io::{Read, Write}, net::TcpListener, sync::{atomic::{AtomicBool, Ordering}, Arc, Mutex}, time::{Duration, Instant}};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;
use crate::{cloud_dropbox::Dropbox, cloud_google::Google, cloud_microsoft::Microsoft, cloud_webdav};

/// How long a sign-in may take before it is given up.
const SIGN_IN_TIME: Duration = Duration::from_secs(180);

/// What a provider gives back after a sign-in.
pub struct Tokens { pub access: String, pub refresh: String }

/// One drive's sign-in. Everything else (storing the token, the browser, the loopback) is shared.
pub trait Provider: Send + Sync {
    const ID: &'static str;
    /// The name the browser is sent back to. A provider that only accepts `localhost` says so.
    const REDIRECT_HOST: &'static str = "127.0.0.1";
    /// A provider that matches the redirect address exactly, port included, needs one port; the rest take any free one.
    const REDIRECT_PORT: u16 = 0;
    /// The sign-in page's address, or `None` when this build has no app registration for the provider.
    fn auth_url(&self, redirect: &str, challenge: &str, state: &str) -> Option<String>;
    fn exchange(&self, code: &str, verifier: &str, redirect: &str) -> impl Future<Output = Result<Tokens, String>> + Send;
    /// A fresh access token from the kept sign-in. The refresh token comes back too: some providers replace it each time.
    fn refresh(&self, refresh: &str) -> impl Future<Output = Result<Tokens, String>> + Send;
    /// The signed-in person's name for the account (an email address).
    fn account(&self, access: &str) -> impl Future<Output = Result<String, String>> + Send;
    /// Tells the provider the sign-in is over. Best effort: disconnecting works without it.
    fn revoke(&self, _refresh: &str) -> impl Future<Output = ()> + Send { async {} }
}

/// What is kept for a connected account.
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Account { pub email: String, pub refresh: String }

/// Where accounts are kept: the keychain, or memory in tests.
pub trait Secrets {
    fn get(&self, id: &str) -> Option<Account>;
    fn set(&self, id: &str, a: &Account) -> Result<(), String>;
    fn remove(&self, id: &str) -> Result<(), String>;
}

pub struct Keychain;
impl Keychain {
    fn entry(id: &str) -> Result<keyring::Entry, String> { keyring::Entry::new("app.vega.desktop", id).map_err(|e| e.to_string()) }
}
impl Secrets for Keychain {
    fn get(&self, id: &str) -> Option<Account> { serde_json::from_str(&Self::entry(id).ok()?.get_password().ok()?).ok() }
    fn set(&self, id: &str, a: &Account) -> Result<(), String> {
        Self::entry(id)?.set_password(&serde_json::to_string(a).map_err(|e| e.to_string())?).map_err(|_| "Could not save the sign-in to your system keychain.".to_string())
    }
    fn remove(&self, id: &str) -> Result<(), String> {
        match Self::entry(id)?.delete_credential() { Ok(()) | Err(keyring::Error::NoEntry) => Ok(()), Err(e) => Err(e.to_string()) }
    }
}

fn random_token() -> String {
    let mut b = [0u8; 32];
    getrandom::fill(&mut b).expect("the system has random numbers");
    URL_SAFE_NO_PAD.encode(b)
}

/// The PKCE challenge for a verifier.
pub fn challenge(verifier: &str) -> String { URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes())) }

/// What the browser's visit to the loopback address means.
#[derive(Debug, PartialEq)]
pub enum Visit { Code(String), Denied(String), Other }

/// Reads the request line (`GET /?code=…&state=… HTTP/1.1`). A visit with the wrong state is not ours.
pub fn parse_visit(line: &str, state: &str) -> Visit {
    let Some(target) = line.split_whitespace().nth(1) else { return Visit::Other };
    let Ok(u) = url::Url::parse(&format!("http://127.0.0.1{target}")) else { return Visit::Other };
    let q: std::collections::HashMap<_, _> = u.query_pairs().collect();
    if q.get("state").map(|s| s.as_ref()) != Some(state) { return Visit::Other; }
    if let Some(e) = q.get("error") { return Visit::Denied(e.to_string()); }
    q.get("code").map_or(Visit::Other, |c| Visit::Code(c.to_string()))
}

const PAGE: &str = "<!doctype html><meta charset=utf-8><title>Vega</title><body style=\"font:16px sans-serif;text-align:center;margin-top:20vh\"><h2>You can close this tab</h2><p>Go back to Vega.</p>";

/// Waits for the browser to come back to the loopback address with the answer.
fn wait_for_visit(listener: TcpListener, state: &str, cancel: &AtomicBool) -> Result<String, String> {
    listener.set_nonblocking(true).map_err(|e| e.to_string())?;
    let end = Instant::now() + SIGN_IN_TIME;
    loop {
        if cancel.load(Ordering::Relaxed) { return Err("Sign-in cancelled.".into()); }
        if Instant::now() > end { return Err("Sign-in timed out. Try again.".into()); }
        let mut s = match listener.accept() {
            Ok((s, _)) => s,
            Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => { std::thread::sleep(Duration::from_millis(100)); continue; }
            Err(e) => return Err(e.to_string()),
        };
        let _ = s.set_nonblocking(false);
        let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
        // The request line can arrive in pieces: read until it is complete, not just once.
        let (mut buf, mut n) = ([0u8; 4096], 0);
        while n < buf.len() && !buf[..n].contains(&b'\n') {
            match s.read(&mut buf[n..]) { Ok(0) | Err(_) => break, Ok(k) => n += k }
        }
        let head = String::from_utf8_lossy(&buf[..n]);
        let visit = parse_visit(head.lines().next().unwrap_or(""), state);
        let (status, body) = if visit == Visit::Other { ("404 Not Found", "") } else { ("200 OK", PAGE) };
        let _ = write!(s, "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}", body.len());
        match visit {
            Visit::Code(c) => return Ok(c),
            Visit::Denied(_) => return Err("Sign-in was declined.".into()),
            Visit::Other => {}
        }
    }
}

/// The whole sign-in: open the browser, wait for the answer, trade it for tokens, keep the account. `open` shows the page.
pub async fn connect<P: Provider>(p: &P, store: &impl Secrets, cancel: Arc<AtomicBool>, open: impl FnOnce(&str) -> Result<(), String>) -> Result<String, String> {
    let (verifier, state) = (random_token(), random_token());
    let listener = TcpListener::bind(("127.0.0.1", P::REDIRECT_PORT)).map_err(|_| "Could not listen for the sign-in on this computer (is a sign-in already open?).")?;
    let redirect = format!("http://{}:{}", P::REDIRECT_HOST, listener.local_addr().map_err(|e| e.to_string())?.port());
    let url = p.auth_url(&redirect, &challenge(&verifier), &state).ok_or("This build of Vega has no sign-in set up for that drive yet.")?;
    open(&url).map_err(|_| "Could not open your browser.")?;
    let st = state.clone();
    let code = tauri::async_runtime::spawn_blocking(move || wait_for_visit(listener, &st, &cancel)).await.map_err(|e| e.to_string())??;
    let t = p.exchange(&code, &verifier, &redirect).await?;
    let email = p.account(&t.access).await?;
    store.set(P::ID, &Account { email: email.clone(), refresh: t.refresh })?;
    Ok(email)
}

/// A fresh access token for the connected account. A replaced refresh token is kept, or the sign-in would end.
pub async fn access_token<P: Provider>(p: &P, store: &impl Secrets) -> Result<String, String> {
    let mut account = store.get(P::ID).ok_or("Connect the drive first.")?;
    let t = p.refresh(&account.refresh).await?;
    if t.refresh != account.refresh { account.refresh = t.refresh; store.set(P::ID, &account)?; }
    Ok(t.access)
}

/// Forgets the account, telling the provider first if it can.
pub async fn disconnect<P: Provider>(p: &P, store: &impl Secrets) -> Result<(), String> {
    if let Some(a) = store.get(P::ID) { p.revoke(&a.refresh).await; }
    store.remove(P::ID)
}

/// A web client for the drives' services. The same TLS provider the updater uses.
pub fn client() -> Result<reqwest::Client, String> {
    #[allow(deprecated)]
    if rustls::crypto::CryptoProvider::get_default().is_none() { let _ = rustls::crypto::ring::default_provider().install_default(); }
    reqwest::Client::builder().user_agent("Vega").connect_timeout(Duration::from_secs(15)).timeout(Duration::from_secs(60)).build().map_err(|e| e.to_string())
}

/// Sends a request, again after a pause when the service says it is busy (429, or a 5xx that is worth another go),
/// as long as it asks, up to a few times. `build` makes the request afresh each time.
pub async fn send_retrying(build: impl Fn() -> reqwest::RequestBuilder) -> Result<reqwest::Response, String> {
    const TRIES: u32 = 5;
    for attempt in 0..TRIES {
        let resp = build().send().await.map_err(|_| "Could not reach the drive. Are you online?")?;
        let busy = matches!(resp.status().as_u16(), 429 | 500 | 502 | 503 | 504);
        if !busy || attempt + 1 == TRIES { return Ok(resp); }
        let wait = resp.headers().get("retry-after").and_then(|v| v.to_str().ok()).and_then(|v| v.parse::<u64>().ok()).unwrap_or(1 << attempt).min(30);
        tauri::async_runtime::spawn_blocking(move || std::thread::sleep(Duration::from_secs(wait))).await.map_err(|e| e.to_string())?;
    }
    unreachable!("the last attempt returns")
}

/// POSTs a form and reads the JSON answer. A refusal's own explanation is dropped (it may name the account).
pub async fn post_form(url: &str, form: &[(&str, &str)]) -> Result<serde_json::Value, String> {
    let body = url::form_urlencoded::Serializer::new(String::new()).extend_pairs(form).finish();
    let resp = client()?.post(url).header("Content-Type", "application/x-www-form-urlencoded").body(body).send().await.map_err(|_| "Could not reach the sign-in service. Are you online?")?;
    if !resp.status().is_success() { return Err(format!("The sign-in service refused ({}).", resp.status().as_u16())); }
    serde_json::from_slice(&resp.bytes().await.map_err(|_| "The sign-in did not finish.")?).map_err(|_| "The sign-in service answered oddly.".to_string())
}

// ---- Commands ----

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    pub provider: &'static str,
    pub label: &'static str,
    /// This build has the app registration the sign-in needs.
    pub configured: bool,
    pub account: Option<String>,
    /// Sync works with this drive (sign-in alone does not give it).
    pub syncable: bool,
}

/// The sign-in being waited on, so it can be cancelled.
static ACTIVE: Mutex<Option<Arc<AtomicBool>>> = Mutex::new(None);

/// The open sign-in, if any. A panic elsewhere while the lock was held does not make it unusable.
fn active() -> std::sync::MutexGuard<'static, Option<Arc<AtomicBool>>> { ACTIVE.lock().unwrap_or_else(|e| e.into_inner()) }

/// Clears a "this is running" flag when dropped, so a panic or early return cannot leave it set.
struct Reset<F: FnMut()>(F);
impl<F: FnMut()> Drop for Reset<F> { fn drop(&mut self) { (self.0)() } }

fn status_of<P: Provider>(p: &P, label: &'static str, syncable: bool) -> Status {
    Status { provider: P::ID, label, configured: p.auth_url("", "", "").is_some(), account: Keychain.get(P::ID).map(|a| a.email), syncable }
}

#[tauri::command(async)]
pub fn cloud_status() -> Vec<Status> {
    let webdav = Status { provider: cloud_webdav::ID, label: "WebDAV", configured: true, account: Keychain.get(cloud_webdav::ID).map(|a| a.email), syncable: true };
    vec![status_of(&Google, "Google Drive", true), status_of(&Microsoft, "OneDrive", true), status_of(&Dropbox, "Dropbox", true), webdav]
}

#[tauri::command]
pub async fn cloud_connect(app: AppHandle, provider: String) -> Result<String, String> {
    let cancel = Arc::new(AtomicBool::new(false));
    { let mut a = active(); if a.is_some() { return Err("A sign-in is already open.".into()); } *a = Some(cancel.clone()); }
    let _reset = Reset(|| *active() = None);
    let open = move |u: &str| app.opener().open_url(u, None::<&str>).map_err(|e| e.to_string());
    match provider.as_str() {
        Google::ID => connect(&Google, &Keychain, cancel, open).await,
        Microsoft::ID => connect(&Microsoft, &Keychain, cancel, open).await,
        Dropbox::ID => connect(&Dropbox, &Keychain, cancel, open).await,
        _ => Err("Unknown drive.".into()),
    }
}

/// Connects a WebDAV folder: the address, name and password are tried before they are kept (in the keychain).
#[tauri::command]
pub async fn cloud_connect_webdav(url: String, user: String, pass: String) -> Result<String, String> {
    let login = cloud_webdav::Login { url: cloud_webdav::clean_url(&url)?.to_string(), user: user.trim().to_string(), pass };
    if login.user.is_empty() || login.pass.is_empty() { return Err("Enter the user name and password.".into()); }
    cloud_webdav::WebDavDrive::new(&login)?.check().await?;
    let host = url::Url::parse(&login.url).ok().and_then(|u| u.host_str().map(str::to_string)).unwrap_or_default();
    let email = format!("{} @ {host}", login.user);
    Keychain.set(cloud_webdav::ID, &Account { email: email.clone(), refresh: serde_json::to_string(&login).map_err(|e| e.to_string())? })?;
    Ok(email)
}

/// Brings the workspace and a drive in step. One run at a time, whichever drive.
#[tauri::command]
pub async fn cloud_sync(app: AppHandle, provider: String) -> Result<crate::sync::Summary, String> {
    use crate::{cloud_dropbox::DropboxDrive, cloud_google::GoogleDrive, cloud_microsoft::MicrosoftDrive, cloud_webdav::WebDavDrive};
    static RUNNING: AtomicBool = AtomicBool::new(false);
    if RUNNING.swap(true, Ordering::SeqCst) { return Err("A sync is already running.".into()); }
    let _reset = Reset(|| RUNNING.store(false, Ordering::SeqCst));
    match provider.as_str() {
        Google::ID => sync_with(&app, &Google, GoogleDrive::new).await,
        Microsoft::ID => sync_with(&app, &Microsoft, MicrosoftDrive::new).await,
        Dropbox::ID => sync_with(&app, &Dropbox, DropboxDrive::new).await,
        cloud_webdav::ID => match WebDavDrive::saved() { Ok(d) => sync_drive(&app, cloud_webdav::ID, &d).await, Err(e) => Err(e) },
        _ => Err("Unknown drive.".into()),
    }
}

async fn sync_with<P: Provider, D: crate::sync::Drive>(app: &AppHandle, p: &P, make: impl FnOnce(String) -> D) -> Result<crate::sync::Summary, String> {
    sync_drive(app, P::ID, &make(access_token(p, &Keychain).await?)).await
}

async fn sync_drive<D: crate::sync::Drive>(app: &AppHandle, id: &str, drive: &D) -> Result<crate::sync::Summary, String> {
    use crate::sync;
    use tauri::Emitter;
    let ws = crate::workspace::workspace_dir(app)?;
    let manifest_path = crate::data_dir(app)?.join("sync").join(format!("{id}.json"));
    let mut manifest = sync::load_manifest(&manifest_path);
    let app = app.clone();
    sync::sync(drive, &ws, &mut manifest, &sync::today(), move |p| { let _ = app.emit("cloud-sync-progress", p); }, |m| sync::save_manifest(&manifest_path, m)).await
}

#[tauri::command]
pub fn cloud_cancel() { if let Some(c) = active().as_ref() { c.store(true, Ordering::Relaxed); } }

#[tauri::command]
pub async fn cloud_disconnect(provider: String) -> Result<(), String> {
    match provider.as_str() {
        Google::ID => disconnect(&Google, &Keychain).await,
        Microsoft::ID => disconnect(&Microsoft, &Keychain).await,
        Dropbox::ID => disconnect(&Dropbox, &Keychain).await,
        cloud_webdav::ID => Keychain.remove(cloud_webdav::ID),
        _ => Err("Unknown drive.".into()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{cell::RefCell, collections::HashMap};

    #[test]
    fn a_flag_is_cleared_even_when_the_holder_panics() {
        static FLAG: AtomicBool = AtomicBool::new(true);
        let r = std::panic::catch_unwind(|| { let _reset = Reset(|| FLAG.store(false, Ordering::SeqCst)); panic!("boom"); });
        assert!(r.is_err() && !FLAG.load(Ordering::SeqCst));
    }

    #[test]
    fn the_sign_in_lock_survives_a_panic_while_held() {
        let _ = std::panic::catch_unwind(|| { let _g = ACTIVE.lock().unwrap(); panic!("boom"); });
        assert!(active().is_none());
    }

    #[derive(Default)]
    struct Mem(RefCell<HashMap<String, Account>>);
    impl Secrets for Mem {
        fn get(&self, id: &str) -> Option<Account> { self.0.borrow().get(id).cloned() }
        fn set(&self, id: &str, a: &Account) -> Result<(), String> { self.0.borrow_mut().insert(id.into(), a.clone()); Ok(()) }
        fn remove(&self, id: &str) -> Result<(), String> { self.0.borrow_mut().remove(id); Ok(()) }
    }

    /// A drive that always signs in as the same person, and records being told the sign-in is over.
    struct Fake { revoked: Arc<AtomicBool>, configured: bool }
    impl Provider for Fake {
        const ID: &'static str = "fake";
        fn auth_url(&self, redirect: &str, ch: &str, state: &str) -> Option<String> { self.configured.then(|| format!("http://auth.test/?redirect={redirect}&ch={ch}&state={state}")) }
        async fn exchange(&self, code: &str, _: &str, _: &str) -> Result<Tokens, String> { Ok(Tokens { access: "a".into(), refresh: format!("r-{code}") }) }
        async fn refresh(&self, r: &str) -> Result<Tokens, String> { Ok(Tokens { access: format!("access-{r}"), refresh: if r == "r-old" { "r-new".into() } else { r.into() } }) }
        async fn account(&self, _: &str) -> Result<String, String> { Ok("me@example.com".into()) }
        async fn revoke(&self, _: &str) { self.revoked.store(true, Ordering::Relaxed); }
    }
    fn fake(configured: bool) -> Fake { Fake { revoked: Arc::default(), configured } }

    /// Plays the browser: reads the sign-in address, then visits the redirect address with `answer`.
    fn browser(answer: &'static str) -> impl FnOnce(&str) -> Result<(), String> {
        move |url| {
            let u = url::Url::parse(url).unwrap();
            let q: HashMap<_, _> = u.query_pairs().into_owned().collect();
            let (redirect, state) = (q["redirect"].clone(), q["state"].clone());
            std::thread::spawn(move || {
                let host = redirect.trim_start_matches("http://").to_string();
                let mut s = std::net::TcpStream::connect(host).unwrap();
                s.write_all(format!("GET /?{} HTTP/1.1\r\n\r\n", answer.replace("STATE", &state)).as_bytes()).unwrap();
                let _ = s.read(&mut [0u8; 64]);
            });
            Ok(())
        }
    }

    #[test]
    fn pkce_challenge_matches_the_rfc_example() {
        assert_eq!(challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"), "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }

    #[test]
    fn visits_are_told_apart() {
        assert_eq!(parse_visit("GET /?code=abc&state=s HTTP/1.1", "s"), Visit::Code("abc".into()));
        assert_eq!(parse_visit("GET /?error=access_denied&state=s HTTP/1.1", "s"), Visit::Denied("access_denied".into()));
        assert_eq!(parse_visit("GET /?code=abc&state=other HTTP/1.1", "s"), Visit::Other);
        assert_eq!(parse_visit("GET /favicon.ico HTTP/1.1", "s"), Visit::Other);
        assert_eq!(parse_visit("", "s"), Visit::Other);
    }

    #[test]
    fn connecting_keeps_the_account() {
        let store = Mem::default();
        let email = tauri::async_runtime::block_on(connect(&fake(true), &store, Arc::default(), browser("code=xyz&state=STATE"))).unwrap();
        assert_eq!(email, "me@example.com");
        assert_eq!(store.get("fake"), Some(Account { email: "me@example.com".into(), refresh: "r-xyz".into() }));
    }

    #[test]
    fn a_request_that_arrives_in_pieces_is_still_read() {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = listener.local_addr().unwrap().port();
        std::thread::spawn(move || {
            let mut s = std::net::TcpStream::connect(("127.0.0.1", port)).unwrap();
            for part in ["GET /?co", "de=xyz&sta", "te=S HTTP/1.1\r\n\r\n"] {
                s.write_all(part.as_bytes()).unwrap();
                s.flush().unwrap();
                std::thread::sleep(Duration::from_millis(60));
            }
            let _ = s.read(&mut [0u8; 64]);
        });
        assert_eq!(wait_for_visit(listener, "S", &AtomicBool::new(false)), Ok("xyz".into()));
    }

    #[test]
    fn a_declined_sign_in_keeps_nothing() {
        let store = Mem::default();
        let e = tauri::async_runtime::block_on(connect(&fake(true), &store, Arc::default(), browser("error=access_denied&state=STATE"))).unwrap_err();
        assert!(e.contains("declined"));
        assert_eq!(store.get("fake"), None);
    }

    #[test]
    fn a_cancelled_sign_in_keeps_nothing() {
        let store = Mem::default();
        let e = tauri::async_runtime::block_on(connect(&fake(true), &store, Arc::new(AtomicBool::new(true)), |_| Ok(()))).unwrap_err();
        assert!(e.contains("cancelled"));
        assert_eq!(store.get("fake"), None);
    }

    #[test]
    fn an_unconfigured_drive_never_opens_the_browser() {
        let e = tauri::async_runtime::block_on(connect(&fake(false), &Mem::default(), Arc::default(), |_| panic!("opened"))).unwrap_err();
        assert!(e.contains("no sign-in set up"));
    }

    #[test]
    fn a_replaced_refresh_token_is_kept_or_the_sign_in_would_end() {
        let store = Mem::default();
        store.set("fake", &Account { email: "e".into(), refresh: "r-old".into() }).unwrap();
        assert_eq!(tauri::async_runtime::block_on(access_token(&fake(true), &store)).unwrap(), "access-r-old");
        assert_eq!(store.get("fake").unwrap().refresh, "r-new");
        assert_eq!(tauri::async_runtime::block_on(access_token(&fake(true), &store)).unwrap(), "access-r-new");
        assert!(tauri::async_runtime::block_on(access_token(&fake(true), &Mem::default())).is_err());
    }

    #[test]
    fn disconnecting_forgets_the_account_and_tells_the_drive() {
        let store = Mem::default();
        store.set("fake", &Account { email: "e".into(), refresh: "r".into() }).unwrap();
        let p = fake(true);
        tauri::async_runtime::block_on(disconnect(&p, &store)).unwrap();
        assert_eq!(store.get("fake"), None);
        assert!(p.revoked.load(Ordering::Relaxed));
    }
}
