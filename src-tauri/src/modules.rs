//! Downloadable modules on disk: where they live, which ones the user turned on, and the `vegamod` scheme that serves
//! their files to the app. Every file is checked against the hash recorded when the module was installed, on every
//! read, so a file changed on disk later is refused.
//!
//! Layout (inside the app data folder):  `modules/modules.json`  and  `modules/<id>/<version>/…` (with a `manifest.json`).

use serde::{Deserialize, Serialize};
use crate::fsafe::sha256_hex;
use std::{collections::BTreeMap, fs, path::{Component, Path, PathBuf}, sync::Mutex};
use tauri::{http::Response, AppHandle, Manager, State};

/// One installed module: its version, whether the user has it on, and the hash of each of its files.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Entry {
    pub version: String,
    /// The module's `manifest.json`, read at install.
    #[serde(default)]
    pub manifest: serde_json::Value,
    pub enabled: bool,
    /// File (relative to the version folder, `/` separated) → SHA-256 in hex.
    pub files: BTreeMap<String, String>,
}

/// What `modules.json` holds. `removed` lists modules the user uninstalled, so a default module is not put back by an update.
#[derive(Serialize, Deserialize, Default, Clone, Debug, PartialEq)]
pub struct Registry {
    pub modules: BTreeMap<String, Entry>,
    pub removed: Vec<String>,
    /// Set (never saved) when `modules.json` could not be read at startup: it was kept as `modules.json.bad`.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub load_error: Option<String>,
}

pub struct Modules(pub(crate) Mutex<Registry>);

const MAX_FILE: u64 = 64 * 1024 * 1024;

/// A module id: lowercase letters, digits and dashes, starting with a letter. Differs from `files::valid_id` (UUIDs
/// naming backup folders), which allows any case and is longer-lived.
fn valid_id(s: &str) -> bool {
    let mut c = s.chars();
    s.len() <= 40 && c.next().is_some_and(|f| f.is_ascii_lowercase()) && c.all(|x| x.is_ascii_lowercase() || x.is_ascii_digit() || x == '-')
}

fn valid_version(s: &str) -> bool {
    let p: Vec<&str> = s.split('.').collect();
    p.len() == 3 && p.iter().all(|n| !n.is_empty() && n.len() <= 6 && n.chars().all(|c| c.is_ascii_digit()))
}

pub(crate) fn root(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(crate::data_dir(app)?.join("modules"))
}

/// The saved registry. None saved yet is an empty one; one that cannot be read is moved aside to `modules.json.bad`
/// (so what it held can be recovered, and is not overwritten by the next save) and an empty one is returned with `load_error` set.
fn load(root: &Path) -> Registry {
    let path = root.join("modules.json");
    let text = match fs::read_to_string(&path) {
        Ok(t) => t,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Registry::default(),
        Err(e) => return Registry { load_error: Some(format!("The module list could not be read: {e}")), ..Default::default() },
    };
    serde_json::from_str(&text).unwrap_or_else(|e| {
        let kept = fs::rename(&path, root.join("modules.json.bad")).is_ok();
        let msg = format!("The saved list of modules was damaged ({e}), so modules start afresh.{}", if kept { " The old file was kept as modules.json.bad." } else { "" });
        eprintln!("{msg}");
        Registry { load_error: Some(msg), ..Default::default() }
    })
}

fn save(root: &Path, reg: &Registry) -> Result<(), String> {
    let json = serde_json::to_string_pretty(&Registry { load_error: None, ..reg.clone() }).map_err(|e| e.to_string())?;
    crate::fsafe::write_atomic(&root.join("modules.json"), &json).map_err(|e| e.to_string())
}

/// Copies the regular files under `from` into `to` (links and anything odd are left out), recording each one's hash.
fn copy_tree(from: &Path, to: &Path, prefix: &str, files: &mut BTreeMap<String, String>) -> Result<(), String> {
    fs::create_dir_all(to).map_err(|e| e.to_string())?;
    for item in fs::read_dir(from).map_err(|e| e.to_string())? {
        let item = item.map_err(|e| e.to_string())?;
        let name = item.file_name().to_string_lossy().into_owned();
        let kind = item.file_type().map_err(|e| e.to_string())?;
        let rel = if prefix.is_empty() { name.clone() } else { format!("{prefix}/{name}") };
        if kind.is_dir() {
            copy_tree(&item.path(), &to.join(&name), &rel, files)?;
        } else if kind.is_file() {
            if item.metadata().map_err(|e| e.to_string())?.len() > MAX_FILE { return Err(format!("{rel} is too large.")); }
            let bytes = fs::read(item.path()).map_err(|e| e.to_string())?;
            fs::write(to.join(&name), &bytes).map_err(|e| e.to_string())?;
            files.insert(rel, sha256_hex(&bytes));
        }
    }
    Ok(())
}

/// The fences (` ```name `) a manifest says its widgets use.
fn fences(manifest: &serde_json::Value) -> Vec<String> {
    manifest["widgets"].as_array().map(|w| w.iter().filter_map(|x| x["fence"].as_str().map(String::from)).collect()).unwrap_or_default()
}

/// Installs the module in an unpacked folder (it must hold a `manifest.json` with an `id` and a `version`): copies it into
/// place, records its hashes and turns it on. A newer version of an installed module replaces the old one and keeps its
/// on/off state. Nothing is changed unless the whole install works. (Installing from a downloaded package checks its
/// signature first, then comes here.)
pub(crate) fn install_folder(root: &Path, reg: &mut Registry, src: &Path) -> Result<String, String> {
    let manifest: serde_json::Value = serde_json::from_str(&fs::read_to_string(src.join("manifest.json")).map_err(|_| "That folder has no manifest.json.")?)
        .map_err(|_| "manifest.json is not valid.")?;
    let (id, version) = (manifest["id"].as_str().unwrap_or("").to_string(), manifest["version"].as_str().unwrap_or("").to_string());
    let (id, version) = (id.as_str(), version.as_str());
    if !valid_id(id) { return Err("The module's id must be lowercase letters, digits and dashes.".into()); }
    if !valid_version(version) { return Err("The module's version must be three numbers, like 1.0.0.".into()); }
    let mine = fences(&manifest);
    if let Some((other, f)) = reg.modules.iter().filter(|(o, _)| o.as_str() != id).find_map(|(o, e)| fences(&e.manifest).into_iter().find(|f| mine.contains(f)).map(|f| (o, f))) {
        return Err(format!("The \"{f}\" widget already belongs to the {other} module."));
    }
    if let Some(old) = reg.modules.get(id) {
        if newer(&old.version, version) { return Err(format!("Version {} is installed already, which is newer than {version}.", old.version)); }
    }
    let dest = root.join(id).join(version);
    let staging = root.join(id).join(format!(".installing-{version}"));
    let _ = fs::remove_dir_all(&staging);
    let mut files = BTreeMap::new();
    if let Err(e) = copy_tree(src, &staging, "", &mut files) { let _ = fs::remove_dir_all(&staging); return Err(e); }
    if !files.contains_key("main.js") { let _ = fs::remove_dir_all(&staging); return Err("The module has no main.js.".into()); }
    // The folder being replaced (the same version again) is set aside, not deleted, until the registry is saved: a
    // failure or crash before that leaves it to be put back, not a registry that names files that are gone.
    let aside = root.join(id).join(format!(".replaced-{version}"));
    let _ = fs::remove_dir_all(&aside);
    let had_dest = dest.exists();
    if had_dest { fs::rename(&dest, &aside).map_err(|e| e.to_string())?; }
    let undo = |dest: &Path| { if had_dest { let _ = fs::remove_dir_all(dest); let _ = fs::rename(&aside, dest); } else { let _ = fs::remove_dir_all(dest); } };
    if let Err(e) = fs::rename(&staging, &dest) { undo(&dest); return Err(e.to_string()); }
    let before = reg.clone();
    let old = reg.modules.get(id).cloned();
    let enabled = old.as_ref().map_or(true, |o| o.enabled);
    reg.modules.insert(id.to_string(), Entry { version: version.to_string(), manifest, enabled, files });
    reg.removed.retain(|r| r != id);
    if let Err(e) = save(root, reg) { *reg = before; undo(&dest); return Err(e); }
    let _ = fs::remove_dir_all(&aside);
    if let Some(o) = old.filter(|o| o.version != version) { let _ = fs::remove_dir_all(root.join(id).join(o.version)); }
    Ok(id.to_string())
}

fn uninstall(root: &Path, reg: &mut Registry, id: &str) -> Result<(), String> {
    if !valid_id(id) { return Err("Unknown module.".into()); }
    reg.modules.remove(id);
    if !reg.removed.iter().any(|r| r == id) { reg.removed.push(id.to_string()); }
    save(root, reg)?;
    let _ = fs::remove_dir_all(root.join(id));
    Ok(())
}

/// The files of a module that no longer match what was recorded at install (empty when it is intact).
fn verify(root: &Path, reg: &Registry, id: &str) -> Vec<String> {
    let Some(e) = reg.modules.get(id) else { return vec!["(not installed)".into()] };
    e.files.iter()
        .filter(|(f, h)| fs::read(root.join(id).join(&e.version).join(f)).map_or(true, |b| &sha256_hex(&b) != *h))
        .map(|(f, _)| f.clone())
        .collect()
}

fn content_type(file: &str) -> &'static str {
    match file.rsplit('.').next().unwrap_or("") {
        "js" | "mjs" => "text/javascript",
        "css" => "text/css",
        "json" => "application/json",
        "md" => "text/markdown",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        _ => "application/octet-stream",
    }
}

/// What the `vegamod` scheme answers for a path like `/<id>/<version>/<file>`: a status, a content type and the body.
fn serve(root: &Path, reg: &Registry, path: &str) -> (u16, &'static str, Vec<u8>) {
    let no = |c: u16, m: &str| (c, "text/plain", m.as_bytes().to_vec());
    let rel = Path::new(path.trim_start_matches('/'));
    if rel.components().any(|c| !matches!(c, Component::Normal(_))) { return no(404, "not found"); }
    let parts: Vec<String> = rel.components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
    let [id, version, file @ ..] = parts.as_slice() else { return no(404, "not found") };
    if file.is_empty() { return no(404, "not found"); }
    let file = file.join("/");
    let Some(want) = reg.modules.get(id).filter(|e| &e.version == version).and_then(|e| e.files.get(&file)) else { return no(404, "not found") };
    let Ok(bytes) = fs::read(root.join(id).join(version).join(&file)) else { return no(404, "missing") };
    if &sha256_hex(&bytes) != want { return no(403, "This file changed since it was installed."); }
    (200, content_type(&file), bytes)
}

/// Registered on the app as the `vegamod` scheme.
pub fn respond(app: &AppHandle, path: &str) -> Response<Vec<u8>> {
    let Some(state) = app.try_state::<Modules>() else { return Response::builder().status(503).body(Vec::new()).unwrap() };
    let Ok(root) = root(app) else { return Response::builder().status(500).body(Vec::new()).unwrap() };
    let (status, kind, body) = serve(&root, &state.0.lock().unwrap(), path);
    Response::builder()
        .status(status)
        .header("Content-Type", kind)
        .header("Access-Control-Allow-Origin", "*") // (module scripts are fetched with CORS)
        .header("Cache-Control", "no-store")
        .body(body)
        .unwrap()
}

/// Whether version `a` is newer than version `b` (three numbers each).
fn newer(a: &str, b: &str) -> bool {
    let n = |v: &str| v.split('.').map(|x| x.parse::<u32>().unwrap_or(0)).collect::<Vec<_>>();
    n(a) > n(b)
}

/// Installs the modules the app carries inside it (each a folder in `dir`): one the user has not uninstalled, and that
/// is missing or older than the copy carried. The user's choices stay: a removed module stays removed, and a newer
/// copy keeps the on/off switch. A module that will not install is skipped; the rest still are.
fn install_defaults(root: &Path, reg: &mut Registry, dir: &Path) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    let mut folders: Vec<PathBuf> = rd.filter_map(|e| e.ok()).map(|e| e.path()).filter(|p| p.join("manifest.json").is_file()).collect();
    folders.sort();
    for f in folders {
        let manifest: serde_json::Value = fs::read_to_string(f.join("manifest.json")).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default();
        let (id, version) = (manifest["id"].as_str().unwrap_or(""), manifest["version"].as_str().unwrap_or(""));
        if reg.removed.iter().any(|r| r == id) || reg.modules.get(id).is_some_and(|e| !newer(version, &e.version)) { continue; }
        if let Err(e) = install_folder(root, reg, &f) { eprintln!("Could not install the {id} module: {e}"); }
    }
}

/// Reads the saved state at startup, and installs the default modules that are not there yet.
pub fn manage(app: &tauri::App) -> Result<(), String> {
    let root = root(app.handle())?;
    let mut reg = load(&root);
    if let Ok(res) = app.path().resource_dir() { install_defaults(&root, &mut reg, &res.join("default-modules")); }
    app.manage(Modules(Mutex::new(reg)));
    Ok(())
}

/// A module's `docs.md` as text, read the same checked way the scheme serves it (empty when it has none or it changed).
fn docs(root: &Path, reg: &Registry, id: &str) -> String {
    let Some(e) = reg.modules.get(id) else { return String::new() };
    match serve(root, reg, &format!("/{id}/{}/docs.md", e.version)) {
        (200, _, body) => String::from_utf8_lossy(&body).into_owned(),
        _ => String::new(),
    }
}

#[tauri::command(async)]
pub fn modules_docs(app: AppHandle, state: State<Modules>, id: String) -> String {
    root(&app).map(|r| docs(&r, &state.0.lock().unwrap(), &id)).unwrap_or_default()
}

#[tauri::command(async)]
pub fn modules_state(state: State<Modules>) -> Registry {
    state.0.lock().unwrap().clone()
}

#[tauri::command(async)]
pub fn modules_install_folder(app: AppHandle, state: State<Modules>, path: String) -> Result<String, String> {
    install_folder(&root(&app)?, &mut state.0.lock().unwrap(), Path::new(&path))
}

#[tauri::command(async)]
pub fn modules_set_enabled(app: AppHandle, state: State<Modules>, id: String, enabled: bool) -> Result<(), String> {
    let mut reg = state.0.lock().unwrap();
    reg.modules.get_mut(&id).ok_or("That module is not installed.")?.enabled = enabled;
    save(&root(&app)?, &reg)
}

#[tauri::command(async)]
pub fn modules_uninstall(app: AppHandle, state: State<Modules>, id: String) -> Result<(), String> {
    uninstall(&root(&app)?, &mut state.0.lock().unwrap(), &id)
}

#[tauri::command(async)]
pub fn modules_verify(app: AppHandle, state: State<Modules>, id: String) -> Result<Vec<String>, String> {
    Ok(verify(&root(&app)?, &state.0.lock().unwrap(), &id))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vega-modules-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn module(dir: &Path, id: &str, version: &str, main: &str) {
        fs::create_dir_all(dir).unwrap();
        fs::write(dir.join("manifest.json"), format!(r#"{{"id":"{id}","version":"{version}"}}"#)).unwrap();
        fs::write(dir.join("main.js"), main).unwrap();
        fs::create_dir_all(dir.join("sub")).unwrap();
        fs::write(dir.join("sub/helper.js"), "export const h = 1;").unwrap();
    }

    #[test]
    fn docs_are_read_checked_and_empty_when_missing_or_changed() {
        let (root, src) = (temp("docs"), temp("docs-src"));
        module(&src, "demo", "1.0.0", "export const activate = () => [];");
        fs::write(src.join("docs.md"), "# Demo\nHello").unwrap();
        let mut reg = Registry::default();
        install_folder(&root, &mut reg, &src).unwrap();
        assert_eq!(docs(&root, &reg, "demo"), "# Demo\nHello");
        assert_eq!(docs(&root, &reg, "other"), "");
        fs::write(root.join("demo/1.0.0/docs.md"), "changed").unwrap();
        assert_eq!(docs(&root, &reg, "demo"), "");
    }

    #[test]
    fn installs_serves_and_refuses_changed_files() {
        let (root, src) = (temp("a"), temp("a-src"));
        module(&src, "demo", "1.0.0", "export const activate = () => [];");
        let mut reg = Registry::default();
        assert_eq!(install_folder(&root, &mut reg, &src).unwrap(), "demo");
        assert!(reg.modules["demo"].enabled);
        let (code, kind, body) = serve(&root, &reg, "/demo/1.0.0/main.js");
        assert_eq!((code, kind), (200, "text/javascript"));
        assert_eq!(body, b"export const activate = () => [];");
        assert_eq!(serve(&root, &reg, "/demo/1.0.0/sub/helper.js").0, 200);
        assert!(verify(&root, &reg, "demo").is_empty());
        fs::write(root.join("demo/1.0.0/main.js"), "evil()").unwrap();
        assert_eq!(serve(&root, &reg, "/demo/1.0.0/main.js").0, 403);
        assert_eq!(verify(&root, &reg, "demo"), vec!["main.js".to_string()]);
        assert_eq!(serve(&root, &reg, "/demo/1.0.0/sub/helper.js").0, 200);
    }

    #[test]
    fn refuses_paths_that_are_not_registered_or_climb_out() {
        let (root, src) = (temp("b"), temp("b-src"));
        module(&src, "demo", "1.0.0", "x");
        fs::write(root.join("secret.txt"), "s").unwrap();
        let mut reg = Registry::default();
        install_folder(&root, &mut reg, &src).unwrap();
        for p in ["/demo/1.0.0/../../secret.txt", "/demo/1.0.0/nothere.js", "/demo/2.0.0/main.js", "/other/1.0.0/main.js", "/demo/1.0.0", "/", "//etc/passwd", "/demo/1.0.0/manifest.json/.."] {
            assert_eq!(serve(&root, &reg, p).0, 404, "{p}");
        }
        assert_eq!(serve(&root, &reg, "/demo/1.0.0/manifest.json").0, 200);
    }

    #[test]
    fn rejects_bad_ids_versions_and_incomplete_folders_without_changing_anything() {
        let (root, src) = (temp("c"), temp("c-src"));
        let mut reg = Registry::default();
        for (id, version) in [("Demo", "1.0.0"), ("../x", "1.0.0"), ("demo", "1.0"), ("demo", "v1.0.0")] {
            module(&src, id, version, "x");
            assert!(install_folder(&root, &mut reg, &src).is_err(), "{id} {version}");
        }
        module(&src, "demo", "1.0.0", "x");
        fs::remove_file(src.join("main.js")).unwrap();
        assert!(install_folder(&root, &mut reg, &src).is_err());
        assert!(reg.modules.is_empty());
        assert!(!root.join("demo/1.0.0").exists());
        assert!(!root.join("demo").join(".installing-1.0.0").exists());
    }

    #[test]
    fn a_fence_belongs_to_one_module() {
        let (root, src) = (temp("f"), temp("f-src"));
        let mut reg = Registry::default();
        let with_fence = |id: &str| {
            module(&src, id, "1.0.0", "x");
            fs::write(src.join("manifest.json"), format!(r#"{{"id":"{id}","version":"1.0.0","widgets":[{{"fence":"sketch"}}]}}"#)).unwrap();
        };
        with_fence("one");
        install_folder(&root, &mut reg, &src).unwrap();
        with_fence("two");
        assert!(install_folder(&root, &mut reg, &src).unwrap_err().contains("already belongs to the one module"));
        assert!(!reg.modules.contains_key("two") && !root.join("two").exists());
        with_fence("one"); // (updating the owner is fine)
        install_folder(&root, &mut reg, &src).unwrap();
    }

    #[test]
    fn default_modules_install_once_and_respect_the_user() {
        let (root, defaults) = (temp("g"), temp("g-defaults"));
        module(&defaults.join("demo"), "demo", "1.0.0", "one");
        let mut reg = Registry::default();
        install_defaults(&root, &mut reg, &defaults);
        assert_eq!(reg.modules["demo"].version, "1.0.0");
        // the same copy again changes nothing, even a switch the user turned off
        reg.modules.get_mut("demo").unwrap().enabled = false;
        install_defaults(&root, &mut reg, &defaults);
        assert!(!reg.modules["demo"].enabled);
        // a newer copy (from an app update) replaces it and keeps the switch
        module(&defaults.join("demo"), "demo", "1.1.0", "two");
        install_defaults(&root, &mut reg, &defaults);
        assert_eq!(reg.modules["demo"].version, "1.1.0");
        assert!(!reg.modules["demo"].enabled);
        // an older copy never replaces a newer one (a module updated on its own)
        module(&defaults.join("demo"), "demo", "1.0.5", "old");
        install_defaults(&root, &mut reg, &defaults);
        assert_eq!(reg.modules["demo"].version, "1.1.0");
        // removed by the user: never put back
        uninstall(&root, &mut reg, "demo").unwrap();
        install_defaults(&root, &mut reg, &defaults);
        assert!(reg.modules.is_empty());
        // nothing carried, or a folder that will not install, is not an error
        install_defaults(&root, &mut reg, &root.join("nowhere"));
        fs::create_dir_all(defaults.join("broken")).unwrap();
        fs::write(defaults.join("broken/manifest.json"), "{}").unwrap();
        install_defaults(&root, &mut reg, &defaults);
    }

    #[test]
    fn versions_compare_by_number_not_text() {
        assert!(newer("1.10.0", "1.9.0") && newer("2.0.0", "1.99.99") && !newer("1.0.0", "1.0.0") && !newer("1.0.1", "1.0.2"));
    }

    #[test]
    fn a_new_version_replaces_the_old_and_keeps_the_switch() {
        let (root, src) = (temp("d"), temp("d-src"));
        let mut reg = Registry::default();
        module(&src, "demo", "1.0.0", "one");
        install_folder(&root, &mut reg, &src).unwrap();
        reg.modules.get_mut("demo").unwrap().enabled = false;
        module(&src, "demo", "1.1.0", "two");
        install_folder(&root, &mut reg, &src).unwrap();
        assert_eq!(reg.modules["demo"].version, "1.1.0");
        assert!(!reg.modules["demo"].enabled);
        assert!(!root.join("demo/1.0.0").exists());
        assert_eq!(serve(&root, &reg, "/demo/1.0.0/main.js").0, 404);
        assert_eq!(serve(&root, &reg, "/demo/1.1.0/main.js").2, b"two");
    }

    #[test]
    fn a_damaged_registry_is_kept_aside_and_reported_not_silently_forgotten() {
        let root = temp("bad");
        assert_eq!(load(&root), Registry::default());
        fs::write(root.join("modules.json"), "{ not json").unwrap();
        let reg = load(&root);
        assert!(reg.modules.is_empty() && reg.load_error.as_deref().is_some_and(|m| m.contains("modules.json.bad")));
        assert_eq!(fs::read_to_string(root.join("modules.json.bad")).unwrap(), "{ not json");
        assert!(!root.join("modules.json").exists());
        // the notice is shown, never written back
        save(&root, &reg).unwrap();
        assert!(load(&root).load_error.is_none());
    }

    #[test]
    fn an_older_version_never_replaces_a_newer_one_and_the_same_version_repairs() {
        let (root, src) = (temp("down"), temp("down-src"));
        let mut reg = Registry::default();
        module(&src, "demo", "1.2.0", "new");
        install_folder(&root, &mut reg, &src).unwrap();
        module(&src, "demo", "1.1.0", "old");
        assert!(install_folder(&root, &mut reg, &src).unwrap_err().contains("newer"));
        assert_eq!(reg.modules["demo"].version, "1.2.0");
        assert_eq!(serve(&root, &reg, "/demo/1.2.0/main.js").2, b"new");
        fs::write(root.join("demo/1.2.0/main.js"), "tampered").unwrap();
        module(&src, "demo", "1.2.0", "new");
        install_folder(&root, &mut reg, &src).unwrap();
        assert_eq!(serve(&root, &reg, "/demo/1.2.0/main.js").2, b"new");
        assert!(!root.join("demo/.replaced-1.2.0").exists());
    }

    #[test]
    fn a_failed_save_puts_the_old_install_back() {
        let (root, src) = (temp("fail"), temp("fail-src"));
        let mut reg = Registry::default();
        module(&src, "demo", "1.0.0", "one");
        install_folder(&root, &mut reg, &src).unwrap();
        let before = reg.clone();
        module(&src, "demo", "1.0.0", "two");
        fs::remove_file(root.join("modules.json")).unwrap();
        fs::create_dir(root.join("modules.json")).unwrap(); // (saving over a folder fails)
        assert!(install_folder(&root, &mut reg, &src).is_err());
        assert_eq!(reg, before);
        assert_eq!(serve(&root, &reg, "/demo/1.0.0/main.js").2, b"one");
        assert!(!root.join("demo/.replaced-1.0.0").exists());
    }

    #[test]
    fn uninstall_remembers_the_choice_and_the_state_survives_a_restart() {
        let (root, src) = (temp("e"), temp("e-src"));
        let mut reg = Registry::default();
        module(&src, "demo", "1.0.0", "x");
        install_folder(&root, &mut reg, &src).unwrap();
        assert_eq!(load(&root), reg);
        uninstall(&root, &mut reg, "demo").unwrap();
        assert!(reg.modules.is_empty() && reg.removed == vec!["demo".to_string()]);
        assert!(!root.join("demo").exists());
        assert_eq!(load(&root), reg);
        install_folder(&root, &mut reg, &src).unwrap();
        assert!(reg.removed.is_empty());
    }
}
