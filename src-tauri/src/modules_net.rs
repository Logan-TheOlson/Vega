//! The one update check, and getting modules from the list it brings. The check is a single request to `latest.json`
//! (the same file the app's own update reads); the module list rides in it, signed with the modules key. Nothing is
//! downloaded or installed unless the user asks. A module is installed only after its size, hash and signature are right.

use crate::modules::{self, Modules};
use serde::{Deserialize, Serialize};
use crate::fsafe::sha256_hex;
use std::{io::{Cursor, Read}, path::{Path, PathBuf}};
use tauri::{AppHandle, State};
use tauri_plugin_updater::UpdaterExt;

/// The newest module API this app can run (see `API_VERSION` in `src/lib/modules/host.ts`).
const API_VERSION: u64 = 4;
/// The modules key's public half (the base64 of its `.pub` file): `modules.pub` is the real key.
const PUBKEY: &str = include_str!("../modules.pub");
const MAX_PACKAGE: u64 = 64 * 1024 * 1024;

/// The key to check against. A debug build may be given another through `VEGA_MODULES_PUBKEY`, to try the flow locally.
fn pubkey() -> String {
    if cfg!(debug_assertions) { if let Ok(k) = std::env::var("VEGA_MODULES_PUBKEY") { return k; } }
    PUBKEY.to_string()
}

/// One module in the list: what Settings shows, and what is needed to get it safely.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IndexEntry {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    pub version: String,
    pub api_version: u64,
    #[serde(default)]
    pub fences: Vec<String>,
    #[serde(default)]
    pub icon: String,
    pub url: String,
    pub sha256: String,
    pub size: u64,
    /// The signature of the package file (the content of the `.sig` file the signer makes).
    pub signature: String,
}

/// The module list. `counter` only ever goes up, so an older list cannot be passed off as the newest.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Index { pub counter: u64, pub modules: Vec<IndexEntry> }

/// The list as signed: the exact text that was signed, and the signature. It is kept like this, so it is checked again whenever it is read.
#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Signed { pub payload: String, pub signature: String }

fn b64(s: &str) -> Result<String, String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    String::from_utf8(STANDARD.decode(s.trim()).map_err(|_| "not valid base64")?).map_err(|_| "not text".to_string())
}

/// Checks `sig` (as the signer writes it) over `data` against the key (the base64 of a `.pub` file).
fn verify_sig(key: &str, data: &[u8], sig: &str) -> Result<(), String> {
    let pk = minisign_verify::PublicKey::decode(&b64(key).map_err(|_| "This build has no modules key yet.")?).map_err(|_| "This build has no modules key yet.")?;
    let sig = minisign_verify::Signature::decode(&b64(sig).map_err(|e| format!("The signature is {e}."))?).map_err(|_| "The signature is not valid.")?;
    pk.verify(data, &sig, false).map_err(|_| "The signature does not match.".to_string())
}

/// Reads a signed list: the signature must match, and its counter must not be below `floor` (the newest seen so far).
pub fn parse_index(signed: &Signed, key: &str, floor: u64) -> Result<Index, String> {
    verify_sig(key, signed.payload.as_bytes(), &signed.signature).map_err(|e| format!("The module list could not be trusted. {e}"))?;
    let index: Index = serde_json::from_str(&signed.payload).map_err(|_| "The module list is not valid.")?;
    if index.counter < floor { return Err("The module list is older than one already seen, so it was ignored.".into()); }
    Ok(index)
}

/// The signed list inside a `latest.json`, if it has one.
fn signed_from(raw: &serde_json::Value) -> Option<Signed> {
    let m = raw.get("modules")?;
    Some(Signed { payload: m.get("payload")?.as_str()?.to_string(), signature: m.get("signature")?.as_str()?.to_string() })
}

fn cache_path(root: &Path) -> PathBuf { root.join("index.json") }

/// The last good list, checked again now.
fn load_cached(root: &Path, key: &str) -> Option<Index> {
    let signed: Signed = serde_json::from_str(&std::fs::read_to_string(cache_path(root)).ok()?).ok()?;
    parse_index(&signed, key, 0).ok()
}

/// The highest list counter ever accepted, kept apart from the cached list: deleting `index.json` must not let an
/// older signed list in.
fn floor_path(root: &Path) -> PathBuf { root.join("index-floor") }

fn load_floor(root: &Path) -> u64 {
    std::fs::read_to_string(floor_path(root)).ok().and_then(|t| t.trim().parse().ok()).unwrap_or(0)
}

fn save_floor(root: &Path, counter: u64) -> Result<(), String> {
    crate::fsafe::write_atomic(&floor_path(root), counter.to_string()).map_err(|e| e.to_string())
}

fn save_cached(root: &Path, signed: &Signed) -> Result<(), String> {
    let json = serde_json::to_string(signed).map_err(|e| e.to_string())?;
    crate::fsafe::write_atomic(&cache_path(root), &json).map_err(|e| e.to_string())
}

/// Where a package may be fetched from: GitHub, over https. (A debug build can also be given a local address to try the flow.)
fn allowed_url(url: &str) -> bool {
    url.starts_with("https://github.com/") || (cfg!(debug_assertions) && std::env::var("VEGA_MODULES_ALLOW_LOCAL").is_ok() && (url.starts_with("http://127.0.0.1:") || url.starts_with("http://localhost:")))
}

/// Checks a downloaded package against its entry: size, then hash, then signature.
fn verify_package(bytes: &[u8], entry: &IndexEntry, key: &str) -> Result<(), String> {
    if entry.size > MAX_PACKAGE || bytes.len() as u64 != entry.size { return Err("The download is not the size the module list gave.".into()); }
    let hash = sha256_hex(bytes);
    if !hash.eq_ignore_ascii_case(&entry.sha256) { return Err("The download does not match its hash.".into()); }
    verify_sig(key, bytes, &entry.signature).map_err(|e| format!("The download could not be trusted. {e}"))
}

/// Unpacks a package into `dest` (a new folder): plain files only, none outside the folder, and not too much.
fn unpack(bytes: &[u8], dest: &Path) -> Result<(), String> {
    const FILES: usize = 400;
    let mut zip = zip::ZipArchive::new(Cursor::new(bytes)).map_err(|_| "The package is not a valid archive.")?;
    if zip.len() > FILES { return Err("The package has too many files.".into()); }
    let mut left = MAX_PACKAGE;
    for i in 0..zip.len() {
        let mut f = zip.by_index(i).map_err(|_| "The package is not a valid archive.")?;
        let rel = f.enclosed_name().ok_or("The package has a file outside its folder.")?;
        if f.is_symlink() { return Err("The package has a link in it.".into()); }
        let out = dest.join(&rel);
        if f.is_dir() { std::fs::create_dir_all(&out).map_err(|e| e.to_string())?; continue; }
        if let Some(parent) = out.parent() { std::fs::create_dir_all(parent).map_err(|e| e.to_string())?; }
        let mut data = Vec::new();
        (&mut f).take(left + 1).read_to_end(&mut data).map_err(|_| "The package could not be read.")?;
        if data.len() as u64 > left { return Err("The package is too large once unpacked.".into()); }
        left -= data.len() as u64;
        std::fs::write(&out, data).map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Installs a downloaded package for `entry`: checks it, unpacks it, checks it holds what the list said, then installs it.
fn install_package(root: &Path, reg: &mut modules::Registry, bytes: &[u8], entry: &IndexEntry, key: &str) -> Result<String, String> {
    verify_package(bytes, entry, key)?;
    static COUNT: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let staging = root.join(format!(".staging-{}-{}", std::process::id(), COUNT.fetch_add(1, std::sync::atomic::Ordering::Relaxed)));
    let _ = std::fs::remove_dir_all(&staging);
    let result = (|| {
        unpack(bytes, &staging)?;
        let manifest: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(staging.join("manifest.json")).map_err(|_| "The package has no manifest.json.")?).map_err(|_| "Its manifest.json is not valid.")?;
        if manifest["id"] != entry.id.as_str() || manifest["version"] != entry.version.as_str() { return Err("The package is not the module and version the list named.".to_string()); }
        let mut fences: Vec<String> = manifest["widgets"].as_array().map(|w| w.iter().filter_map(|x| x["fence"].as_str().map(String::from)).collect()).unwrap_or_default();
        let mut named = entry.fences.clone();
        fences.sort();
        named.sort();
        if fences != named { return Err("The package's widgets are not the ones the list named.".to_string()); }
        modules::install_folder(root, reg, &staging)
    })();
    let _ = std::fs::remove_dir_all(&staging);
    result
}

/// A module made for a newer module API than this app has is only fetched as part of an app update (it waits, switched on, for the new app).
fn fetchable(entry: &IndexEntry, with_app_update: bool) -> Result<(), String> {
    if entry.api_version > API_VERSION && !with_app_update { return Err("It was made for a newer Vega. Update Vega to use it.".into()); }
    Ok(())
}

/// Gets a package. Only from an allowed address; the answer must be exactly the size the list gave.
async fn download(url: &str, size: u64) -> Result<Vec<u8>, String> {
    if !allowed_url(url) { return Err("The module list points somewhere a module may not be fetched from.".into()); }
    if size > MAX_PACKAGE { return Err("The module is too large.".into()); }
    #[allow(deprecated)] // (the same provider the app's own updater uses)
    if rustls::crypto::CryptoProvider::get_default().is_none() { let _ = rustls::crypto::ring::default_provider().install_default(); }
    let client = reqwest::Client::builder().user_agent("Vega")
        .connect_timeout(std::time::Duration::from_secs(15)).read_timeout(std::time::Duration::from_secs(30)).timeout(std::time::Duration::from_secs(600)) // (a stalled download must end, or it holds up every other module action)
        .build().map_err(|e| e.to_string())?;
    let resp = client.get(url).send().await.map_err(|_| "Could not reach the download. Are you online?")?;
    if !resp.status().is_success() { return Err(format!("The download failed ({}).", resp.status().as_u16())); }
    if resp.content_length().is_some_and(|n| n > size) { return Err("The download is larger than the module list said.".into()); }
    let bytes = resp.bytes().await.map_err(|_| "The download did not finish.")?;
    Ok(bytes.to_vec())
}

#[derive(Serialize)]
pub struct AppUpdate { pub version: String, pub notes: Option<String> }

/// What the one check found.
#[derive(Serialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct CheckResult {
    /// The check reached the file.
    pub ok: bool,
    /// The check could not reach the internet.
    pub offline: bool,
    pub error: Option<String>,
    /// A newer version of the app, if there is one.
    pub app: Option<AppUpdate>,
    /// The module list: the new one if it checked out, else the last good one.
    pub modules: Option<Index>,
    /// Why a list that came with the file was not used.
    pub modules_error: Option<String>,
}

fn newer_app(remote: &str, current: &str) -> bool {
    matches!((semver::Version::parse(remote), semver::Version::parse(current)), (Ok(r), Ok(c)) if r > c)
}

/// The single update check: one request to `latest.json`. Tells of a newer app, and brings the signed module list.
#[tauri::command]
pub async fn update_check(app: AppHandle) -> CheckResult {
    let root = modules::root(&app).ok();
    let cached = root.as_deref().and_then(|r| load_cached(r, &pubkey()));
    let built = app.updater_builder().version_comparator(|_, _| true).build(); // (the file is wanted whether or not the app is newer)
    let found = match built { Ok(u) => u.check().await, Err(e) => return CheckResult { error: Some(e.to_string()), modules: cached, ..Default::default() } };
    let update = match found {
        Ok(Some(u)) => u,
        Ok(None) => return CheckResult { ok: true, modules: cached, ..Default::default() },
        Err(e) => {
            let offline = matches!(e, tauri_plugin_updater::Error::Reqwest(_) | tauri_plugin_updater::Error::Network(_));
            return CheckResult { offline, error: Some(e.to_string()), modules: cached, ..Default::default() };
        }
    };
    let mut out = CheckResult { ok: true, modules: cached.clone(), ..Default::default() };
    if newer_app(&update.version, &update.current_version) { out.app = Some(AppUpdate { version: update.version.clone(), notes: update.body.clone() }); }
    if let Some(signed) = signed_from(&update.raw_json) {
        let floor = root.as_deref().map_or(0, load_floor).max(cached.as_ref().map_or(0, |i| i.counter));
        match parse_index(&signed, &pubkey(), floor) {
            Ok(index) => {
                if let Some(r) = &root { let _ = save_floor(r, index.counter); let _ = save_cached(r, &signed); }
                out.modules = Some(index);
            }
            Err(e) => out.modules_error = Some(e),
        }
    }
    out
}

/// The last good module list (for the cards and Settings before any check, and offline).
#[tauri::command(async)]
pub fn modules_index(app: AppHandle) -> Option<Index> {
    load_cached(&modules::root(&app).ok()?, &pubkey())
}

/// Downloads and installs a module from the module list (`update`: it is a newer version of one already installed, fetched with an app update). Returns its id.
#[tauri::command]
pub async fn modules_install_from_index(app: AppHandle, state: State<'_, Modules>, id: String, update: Option<bool>) -> Result<String, String> {
    let root = modules::root(&app)?;
    let key = pubkey();
    let entry = load_cached(&root, &key).and_then(|i| i.modules.into_iter().find(|m| m.id == id)).ok_or("That module is not in the module list.")?;
    fetchable(&entry, update.unwrap_or(false))?;
    let bytes = download(&entry.url, entry.size).await?;
    let mut reg = state.0.lock().unwrap();
    install_package(&root, &mut reg, &bytes, &entry, &key)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    struct Key { pk: String, sk: minisign::SecretKey }
    fn key() -> Key {
        use base64::{engine::general_purpose::STANDARD, Engine};
        let kp = minisign::KeyPair::generate_unencrypted_keypair().unwrap();
        Key { pk: STANDARD.encode(kp.pk.to_box().unwrap().to_string()), sk: kp.sk }
    }
    fn sign(k: &Key, data: &[u8]) -> String {
        use base64::{engine::general_purpose::STANDARD, Engine};
        STANDARD.encode(minisign::sign(None, &k.sk, Cursor::new(data), None, None).unwrap().to_string())
    }
    fn signed(k: &Key, counter: u64, modules: &[IndexEntry]) -> Signed {
        let payload = serde_json::to_string(&Index { counter, modules: modules.to_vec() }).unwrap();
        Signed { signature: sign(k, payload.as_bytes()), payload }
    }
    fn zip(files: &[(&str, &str)]) -> Vec<u8> {
        let mut z = zip::ZipWriter::new(Cursor::new(Vec::new()));
        for (name, body) in files { z.start_file(*name, zip::write::SimpleFileOptions::default()).unwrap(); z.write_all(body.as_bytes()).unwrap(); }
        z.finish().unwrap().into_inner()
    }
    fn entry_for(k: &Key, bytes: &[u8], id: &str, version: &str, fences: &[&str]) -> IndexEntry {
        IndexEntry {
            id: id.into(), name: id.into(), description: String::new(), version: version.into(), api_version: 1, fences: fences.iter().map(|f| f.to_string()).collect(), icon: String::new(),
            url: "https://github.com/x/y/releases/download/modules/m.vegamodule".into(), sha256: sha256_hex(bytes), size: bytes.len() as u64, signature: sign(k, bytes),
        }
    }
    fn temp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vega-net-{}-{name}", std::process::id()));
        let _ = std::fs::remove_dir_all(&p);
        std::fs::create_dir_all(&p).unwrap();
        p
    }
    const MANIFEST: &str = r#"{"id":"demo","version":"1.0.0","widgets":[{"fence":"demo"}]}"#;
    fn package() -> Vec<u8> { zip(&[("manifest.json", MANIFEST), ("main.js", "export const activate = () => [];")]) }

    #[test]
    fn a_list_signed_with_the_key_is_accepted() {
        let k = key();
        let e = entry_for(&k, &package(), "demo", "1.0.0", &["demo"]);
        assert_eq!(parse_index(&signed(&k, 5, &[e.clone()]), &k.pk, 0).unwrap(), Index { counter: 5, modules: vec![e] });
    }

    #[test]
    fn the_counter_floor_outlives_the_cached_list() {
        let root = temp("floor");
        assert_eq!(load_floor(&root), 0);
        save_floor(&root, 7).unwrap();
        assert_eq!(load_floor(&root), 7);
        // with index.json gone, an older signed list is still refused against the kept floor
        let k = key();
        let old = signed(&k, 3, &[]);
        assert!(load_cached(&root, &k.pk).is_none());
        assert!(parse_index(&old, &k.pk, load_floor(&root)).unwrap_err().contains("older"));
    }

    #[test]
    fn a_list_is_refused_when_signed_by_another_key_changed_or_there_is_no_key() {
        let (k, other) = (key(), key());
        let s = signed(&k, 5, &[]);
        assert!(parse_index(&s, &other.pk, 0).is_err());
        let changed = Signed { payload: s.payload.replace("5", "6"), signature: s.signature.clone() };
        assert!(parse_index(&changed, &k.pk, 0).is_err());
        assert!(parse_index(&s, "UNSET", 0).unwrap_err().contains("no modules key"));
        assert!(parse_index(&Signed { payload: s.payload.clone(), signature: "x".into() }, &k.pk, 0).is_err());
    }

    #[test]
    fn an_older_list_than_one_seen_is_refused_but_the_same_or_newer_is_not() {
        let k = key();
        let s = signed(&k, 5, &[]);
        assert!(parse_index(&s, &k.pk, 6).unwrap_err().contains("older"));
        assert!(parse_index(&s, &k.pk, 5).is_ok());
        assert!(parse_index(&s, &k.pk, 4).is_ok());
    }

    #[test]
    fn the_list_is_found_in_latest_json_and_kept_only_while_it_still_checks_out() {
        let k = key();
        let s = signed(&k, 3, &[]);
        let raw = serde_json::json!({ "version": "1.0.0", "modules": { "payload": s.payload, "signature": s.signature } });
        let got = signed_from(&raw).unwrap();
        let root = temp("cache");
        assert!(load_cached(&root, &k.pk).is_none());
        save_cached(&root, &got).unwrap();
        assert_eq!(load_cached(&root, &k.pk).unwrap().counter, 3);
        assert!(load_cached(&root, &key().pk).is_none(), "a list signed by another key is not trusted from the cache either");
        assert!(signed_from(&serde_json::json!({ "version": "1.0.0" })).is_none());
    }

    #[test]
    fn app_versions_compare_as_versions() {
        assert!(newer_app("0.2.0", "0.1.7") && newer_app("0.10.0", "0.9.0") && !newer_app("0.1.7", "0.1.7") && !newer_app("0.1.6", "0.1.7") && !newer_app("x", "0.1.7"));
    }

    #[test]
    fn packages_come_only_from_github_over_https() {
        assert!(allowed_url("https://github.com/Logan-TheOlson/Vega/releases/download/modules/figure.vegamodule"));
        for u in ["http://github.com/x", "https://evil.example/x", "https://github.com.evil.example/x", "file:///etc/passwd", "http://127.0.0.1:8000/x", ""] {
            assert!(!allowed_url(u), "{u}");
        }
    }

    #[test]
    fn a_good_package_installs_and_a_bad_one_changes_nothing() {
        let (k, root) = (key(), temp("install"));
        let bytes = package();
        let e = entry_for(&k, &bytes, "demo", "1.0.0", &["demo"]);
        let mut reg = modules::Registry::default();
        assert_eq!(install_package(&root, &mut reg, &bytes, &e, &k.pk).unwrap(), "demo");
        assert_eq!(reg.modules["demo"].version, "1.0.0");
        assert!(root.join("demo/1.0.0/main.js").is_file());
        assert!(std::fs::read_dir(&root).unwrap().flatten().all(|f| !f.file_name().to_string_lossy().starts_with(".staging")));

        let mut reg = modules::Registry::default();
        let root = temp("install-bad");
        let mut bad = e.clone();
        bad.size += 1;
        assert!(install_package(&root, &mut reg, &bytes, &bad, &k.pk).unwrap_err().contains("size"));
        let mut bad = e.clone();
        bad.sha256 = "0".repeat(64);
        assert!(install_package(&root, &mut reg, &bytes, &bad, &k.pk).unwrap_err().contains("hash"));
        let other = key();
        assert!(install_package(&root, &mut reg, &bytes, &e, &other.pk).unwrap_err().contains("could not be trusted"));
        let mut changed = bytes.clone();
        *changed.last_mut().unwrap() ^= 1;
        assert!(install_package(&root, &mut reg, &changed, &e, &k.pk).is_err());
        let mut newer_api = e.clone();
        newer_api.api_version = API_VERSION + 1;
        assert!(fetchable(&newer_api, false).unwrap_err().contains("newer Vega"));
        assert!(fetchable(&newer_api, true).is_ok() && fetchable(&e, false).is_ok());
        assert!(reg.modules.is_empty());
        assert!(!root.join("demo").exists());
    }

    /// A package made by `scripts/modulepack.mjs` (the one the release workflow uses) unpacks here.
    #[test]
    fn a_package_made_by_the_release_script_unpacks() {
        let root = temp("fixture");
        unpack(include_bytes!("../tests/fixture.vegamodule"), &root.join("m")).unwrap();
        assert!(std::fs::read_to_string(root.join("m/manifest.json")).unwrap().contains("\"demo\""));
        assert!(root.join("m/docs/readme.md").is_file());
        let (k, mut reg) = (key(), modules::Registry::default());
        let bytes = include_bytes!("../tests/fixture.vegamodule");
        assert_eq!(install_package(&root, &mut reg, bytes, &entry_for(&k, bytes, "demo", "1.0.0", &["demo"]), &k.pk).unwrap(), "demo");
    }

    #[test]
    fn a_package_must_hold_what_the_list_named() {
        let (k, root) = (key(), temp("named"));
        let mut reg = modules::Registry::default();
        let bytes = package();
        for (id, version, fences) in [("other", "1.0.0", vec!["demo"]), ("demo", "2.0.0", vec!["demo"]), ("demo", "1.0.0", vec!["demo", "extra"]), ("demo", "1.0.0", vec![])] {
            let e = entry_for(&k, &bytes, id, version, &fences);
            assert!(install_package(&root, &mut reg, &bytes, &e, &k.pk).is_err(), "{id} {version} {fences:?}");
        }
        assert!(reg.modules.is_empty());
    }

    #[test]
    fn unpacking_refuses_files_outside_the_folder_and_a_missing_manifest() {
        let (k, root) = (key(), temp("zip"));
        let mut reg = modules::Registry::default();
        for files in [vec![("../evil.js", "x"), ("manifest.json", MANIFEST), ("main.js", "x")], vec![("a/../../evil.js", "x"), ("manifest.json", MANIFEST), ("main.js", "x")], vec![("main.js", "x")]] {
            let bytes = zip(&files);
            let e = entry_for(&k, &bytes, "demo", "1.0.0", &["demo"]);
            assert!(install_package(&root, &mut reg, &bytes, &e, &k.pk).is_err(), "{files:?}");
        }
        assert!(unpack(b"not a zip", &root.join("x")).is_err());
        assert!(reg.modules.is_empty());
        // an absolute name cannot reach outside either: whatever it becomes, it is inside the folder
        let bytes = zip(&[("/abs.js", "x"), ("manifest.json", MANIFEST), ("main.js", "x")]);
        let e = entry_for(&k, &bytes, "demo", "1.0.0", &["demo"]);
        let _ = install_package(&root, &mut reg, &bytes, &e, &k.pk);
        assert!(!Path::new("/abs.js").exists());
        for dir in [&root, root.parent().unwrap()] { assert!(!dir.join("evil.js").exists()); }
    }
}
