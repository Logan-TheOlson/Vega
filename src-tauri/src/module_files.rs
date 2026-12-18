//! The files a module may touch (the `files` part of the host). A module has a folder of its own in the app's data, and a
//! manifest can ask for folders under the user's config folder (`"access": { "config": ["inir"] }`), which is how the
//! iNiR module reaches iNiR. Nothing else on the disk is reachable, and paths cannot climb out of what is allowed.

use std::{fs, io, path::{Component, Path, PathBuf}};
use serde_json::{json, Value};
use tauri::{AppHandle, State};

use crate::{data_dir, fsafe::write_atomic, modules::Modules};

/// A relative path with plain names only (no `..`, no root). Checks path components, not text like
/// `workspace::valid_rel`; hidden names are allowed here since module files are the module's own.
fn clean(rel: &str) -> Result<PathBuf, String> {
    let p = Path::new(rel);
    if p.components().any(|c| !matches!(c, Component::Normal(_))) { return Err("That path is not allowed.".into()); }
    Ok(p.to_path_buf())
}

fn config_home() -> Option<PathBuf> {
    std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).filter(|p| p.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))
}

/// Whether the manifest asks for the config folder `rel` starts in.
fn allowed(manifest: &Value, rel: &Path) -> bool {
    let Some(first) = rel.components().next().and_then(|c| c.as_os_str().to_str()) else { return false };
    manifest["access"]["config"].as_array().is_some_and(|a| a.iter().any(|x| x.as_str() == Some(first)))
}

/// Removing needs a path inside an allowed folder (two names at least), never the folder itself: `"inir"` alone would
/// wipe all of `~/.config/inir`, and a module may only touch what it made there.
fn removable(rel: &Path) -> bool { rel.components().count() >= 2 }

/// Does `op` on `rel` under `base`. Reading what is not there gives null, and removing it is fine.
fn run(op: &str, base: &Path, rel: &str, text: Option<&str>, to: Option<&str>) -> Result<Value, String> {
    let at = base.join(clean(rel)?);
    let e = |e: io::Error| e.to_string();
    Ok(match op {
        "read" => match fs::read_to_string(&at) { Ok(t) => json!(t), Err(x) if x.kind() == io::ErrorKind::NotFound => Value::Null, Err(x) => return Err(e(x)) },
        "write" => { write_atomic(&at, text.ok_or("Nothing to write.")?).map_err(e)?; Value::Null }
        "remove" => { match if at.is_dir() { fs::remove_dir_all(&at) } else { fs::remove_file(&at) } { Err(x) if x.kind() != io::ErrorKind::NotFound => return Err(e(x)), _ => Value::Null } }
        "rename" => { let to = base.join(clean(to.ok_or("No target.")?)?); fs::rename(&at, to).map_err(e)?; Value::Null }
        "exists" => json!(at.exists()),
        "dir" => json!(at.is_dir()),
        "list" => match fs::read_dir(&at) {
            Ok(d) => json!(d.filter_map(|x| x.ok()?.file_name().into_string().ok()).collect::<Vec<_>>()),
            Err(x) if x.kind() == io::ErrorKind::NotFound => json!([]),
            Err(x) => return Err(e(x)),
        },
        "path" => json!(at.to_string_lossy()),
        _ => return Err("Unknown operation.".into()),
    })
}

/// `root` is "own" (the module's folder in the app's data) or "config" (the user's config folder, for what the manifest asked for).
#[tauri::command(async)]
#[allow(clippy::too_many_arguments)]
pub fn module_files(app: AppHandle, state: State<Modules>, id: String, op: String, root: String, path: String, text: Option<String>, to: Option<String>) -> Result<Value, String> {
    let entry = state.0.lock().map_err(|_| "busy")?.modules.get(&id).cloned().ok_or("That module is not installed.")?;
    let base = match root.as_str() {
        "own" => data_dir(&app)?.join("module-data").join(&id),
        "config" => {
            let rel = clean(&path)?;
            if !allowed(&entry.manifest, &rel) { return Err("The module did not ask for that folder.".into()); }
            // A module's whole config folder is never removed, only what is inside it.
            if op == "remove" && !removable(&rel) { return Err("A whole config folder cannot be removed.".into()); }
            if let Some(t) = &to { if !allowed(&entry.manifest, &clean(t)?) { return Err("The module did not ask for that folder.".into()); } }
            config_home().ok_or("No config folder.")?
        }
        _ => return Err("Unknown folder.".into()),
    };
    if root == "own" { fs::create_dir_all(&base).map_err(|e| e.to_string())?; }
    run(&op, &base, &path, text.as_deref(), to.as_deref())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vega-modfiles-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn paths_cannot_climb_out_or_start_at_the_root() {
        for bad in ["../x", "a/../../x", "/etc/passwd"] { assert!(clean(bad).is_err(), "{bad}"); }
        assert!(clean("a/b.txt").is_ok() && clean("").is_ok());
    }

    #[test]
    fn only_the_config_folders_the_manifest_asked_for_are_allowed() {
        let m = json!({ "access": { "config": ["inir"] } });
        assert!(allowed(&m, Path::new("inir/widgets/x")) && allowed(&m, Path::new("inir")));
        assert!(!allowed(&m, Path::new("inirx/a")) && !allowed(&m, Path::new("other")) && !allowed(&m, Path::new("")));
        assert!(!allowed(&json!({}), Path::new("inir")));
    }

    #[test]
    fn a_config_folder_itself_cannot_be_removed() {
        assert!(!removable(Path::new("inir")) && !removable(Path::new("")));
        assert!(removable(Path::new("inir/widgets")) && removable(Path::new("inir/a/b")));
    }

    #[test]
    fn files_are_written_read_listed_renamed_and_removed() {
        let b = temp("ops");
        assert_eq!(run("read", &b, "a/x.txt", None, None).unwrap(), Value::Null);
        run("write", &b, "a/x.txt", Some("hi"), None).unwrap();
        assert_eq!(run("read", &b, "a/x.txt", None, None).unwrap(), json!("hi"));
        run("rename", &b, "a/x.txt", None, Some("a/y.txt")).unwrap();
        assert_eq!(run("list", &b, "a", None, None).unwrap(), json!(["y.txt"]));
        assert_eq!(run("dir", &b, "a", None, None).unwrap(), json!(true));
        run("remove", &b, "a", None, None).unwrap();
        run("remove", &b, "a", None, None).unwrap(); // already gone is fine
        assert_eq!(run("list", &b, "a", None, None).unwrap(), json!([]));
        assert!(run("nope", &b, "a", None, None).is_err());
        fs::remove_dir_all(b).unwrap();
    }
}
