//! The workspace folder: one folder per subject holding its notes, dates, tasks and files (see `src/lib/workspace.ts`
//! for the layout). This module only moves text files; the app decides what they say. Paths are always relative to
//! the workspace and are checked so nothing can reach outside it.

use serde::{Deserialize, Serialize};
use std::{fs, io, path::{Path, PathBuf}, sync::Mutex};
use tauri::AppHandle;

const MAX_TEXT: u64 = 64 * 1024 * 1024;

#[derive(Serialize, Deserialize, Debug, PartialEq)]
pub struct Entry { pub path: String, pub content: String }

#[derive(Deserialize)]
pub struct Change { pub path: String, pub content: Option<String> }

fn bad(msg: &str) -> io::Error { io::Error::new(io::ErrorKind::InvalidInput, msg.to_string()) }

/// A relative path made of plain, visible names. A trailing "/" marks an empty folder.
pub(crate) fn valid_rel(path: &str) -> bool {
    let p = path.strip_suffix('/').unwrap_or(path);
    !p.is_empty() && p.len() <= 1000 && !path.contains('\\') && !path.contains('\0')
        && p.split('/').all(|c| !c.is_empty() && c != "." && c != ".." && !c.starts_with('.'))
}

/// One plain folder or file name (no slashes, not hidden).
pub(crate) fn valid_name(name: &str) -> bool { valid_rel(name) && !name.contains('/') }

fn is_text(name: &str) -> bool { name.ends_with(".json") || name.ends_with(".md") }

/// Every text file the app owns, plus empty folders (as paths ending in "/"). Hidden entries, links and each
/// subject's `files` folder are skipped.
pub fn read_tree(base: &Path) -> io::Result<Vec<Entry>> {
    let mut out = Vec::new();
    if base.exists() { walk(base, "", &mut out)?; }
    Ok(out)
}

fn walk(dir: &Path, rel: &str, out: &mut Vec<Entry>) -> io::Result<()> {
    let mut any = false;
    for e in fs::read_dir(dir)? {
        let e = e?;
        any = true;
        let name = e.file_name().to_string_lossy().into_owned();
        if name.starts_with('.') { continue; }
        let kind = e.file_type()?;
        if kind.is_symlink() { continue; }
        let path = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
        if kind.is_dir() {
            // Inside a subject folder the attached files are not text we manage.
            if !rel.is_empty() && !rel.contains('/') && name == "files" { continue; }
            walk(&e.path(), &path, out)?;
        } else if kind.is_file() && is_text(&name) {
            if e.metadata()?.len() > MAX_TEXT { return Err(io::Error::other(format!("{path} is too large"))); }
            match fs::read_to_string(e.path()) {
                Ok(content) => out.push(Entry { path, content }),
                Err(err) => return Err(io::Error::new(err.kind(), format!("could not read {path}: {err}"))),
            }
        }
    }
    if !any && !rel.is_empty() { out.push(Entry { path: format!("{rel}/"), content: String::new() }); }
    Ok(())
}

fn write_atomic(path: &Path, content: &str) -> io::Result<()> {
    if let Some(parent) = path.parent() { fs::create_dir_all(parent)?; }
    let mut name = path.file_name().map(|n| n.to_os_string()).unwrap_or_default();
    name.push(format!(".{}.tmp", std::process::id()));
    let tmp = path.with_file_name(format!(".{}", name.to_string_lossy()));
    fs::write(&tmp, content)?;
    fs::rename(&tmp, path).inspect_err(|_| { let _ = fs::remove_file(&tmp); })
}

/// Removes `dir` and its parents while they are empty, stopping at `base`.
fn prune(base: &Path, mut dir: PathBuf) {
    while dir != base && dir.starts_with(base) && fs::remove_dir(&dir).is_ok() {
        if !dir.pop() { break; }
    }
}

/// Renames subject folders, deletes files, then writes files and creates empty folders. A rename whose source is
/// missing is skipped; one whose target exists is refused before anything changes.
pub fn apply(base: &Path, renames: &[(String, String)], changes: &[Change]) -> io::Result<()> {
    static LOCK: Mutex<()> = Mutex::new(());
    let _guard = LOCK.lock().unwrap_or_else(|e| e.into_inner());
    for (from, to) in renames {
        if !valid_name(from) || !valid_name(to) { return Err(bad("invalid folder name")); }
        if base.join(from).exists() && base.join(to).exists() && !from.eq_ignore_ascii_case(to) {
            return Err(io::Error::new(io::ErrorKind::AlreadyExists, format!("“{to}” already exists, so “{from}” could not be renamed")));
        }
    }
    for c in changes { if !valid_rel(&c.path) { return Err(bad(&format!("invalid path {}", c.path))); } }
    fs::create_dir_all(base)?;
    for (from, to) in renames {
        if base.join(from).exists() { fs::rename(base.join(from), base.join(to))?; }
    }
    let mut stale_dirs = Vec::new();
    for c in changes.iter().filter(|c| c.content.is_none()) {
        let p = base.join(&c.path);
        if c.path.ends_with('/') { stale_dirs.push(p); continue; }
        match fs::remove_file(&p) {
            Ok(()) => { if let Some(parent) = p.parent() { prune(base, parent.to_path_buf()); } }
            Err(e) if e.kind() == io::ErrorKind::NotFound => {}
            Err(e) => return Err(e),
        }
    }
    for c in changes {
        let Some(content) = &c.content else { continue };
        if c.path.ends_with('/') { fs::create_dir_all(base.join(&c.path))?; } else { write_atomic(&base.join(&c.path), content)?; }
    }
    // Folders that are no longer wanted: removed only if they are empty, so nothing inside is ever lost.
    for p in stale_dirs { prune(base, p); }
    Ok(())
}

const LOCATION: &str = "location.json";
const SETTINGS: &str = "settings.json";

/// The folder the user chose for the workspace, if any. The choice lives in the app's own data folder, since it
/// is about this computer, not about the workspace.
fn read_location(data: &Path) -> Option<PathBuf> {
    let v: serde_json::Value = serde_json::from_str(&fs::read_to_string(data.join(LOCATION)).ok()?).ok()?;
    let p = PathBuf::from(v.get("path")?.as_str()?);
    (p.is_absolute() && p.is_dir()).then_some(p)
}

fn write_location(data: &Path, ws: &Path) -> io::Result<()> {
    write_atomic(&data.join(LOCATION), &serde_json::json!({ "path": ws.to_string_lossy() }).to_string())
}

/// Copies a folder's contents (not the trash, not links) into `to`.
fn copy_tree(from: &Path, to: &Path) -> io::Result<()> {
    fs::create_dir_all(to)?;
    for e in fs::read_dir(from)? {
        let e = e?;
        let kind = e.file_type()?;
        if kind.is_symlink() || e.file_name() == ".trash" { continue; }
        let target = to.join(e.file_name());
        if kind.is_dir() { copy_tree(&e.path(), &target)?; } else { fs::copy(e.path(), target)?; }
    }
    Ok(())
}

/// Copies the workspace into an empty folder. Refuses a folder that holds anything or sits inside the workspace.
fn copy_workspace(from: &Path, to: &Path) -> io::Result<()> {
    if !to.is_absolute() { return Err(bad("choose a full folder path")); }
    if to.exists() && fs::read_dir(to)?.next().is_some() { return Err(bad("that folder is not empty")); }
    let (src, dst) = (from.canonicalize()?, if to.exists() { to.canonicalize()? } else { to.to_path_buf() });
    if dst.starts_with(&src) { return Err(bad("that folder is inside the current workspace")); }
    copy_tree(from, to)
}

pub fn workspace_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let data = crate::data_dir(app)?;
    let dir = read_location(&data).unwrap_or_else(|| data.join("workspace"));
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Where the workspace is.
#[tauri::command]
pub fn workspace_location(app: AppHandle) -> Result<String, String> {
    Ok(workspace_dir(&app)?.to_string_lossy().into_owned())
}

/// Points the app at another folder (an existing workspace, or an empty folder to start a new one).
#[tauri::command]
pub fn set_workspace_location(app: AppHandle, path: String) -> Result<(), String> {
    let p = PathBuf::from(path);
    if !p.is_absolute() { return Err("Choose a full folder path.".into()); }
    fs::create_dir_all(&p).map_err(|e| e.to_string())?;
    write_location(&crate::data_dir(&app)?, &p).map_err(|e| e.to_string())
}

/// Copies the workspace into an empty folder and switches to it. The old folder is left as it was.
#[tauri::command]
pub fn move_workspace(app: AppHandle, path: String) -> Result<(), String> {
    let to = PathBuf::from(path);
    copy_workspace(&workspace_dir(&app)?, &to).map_err(|e| e.to_string())?;
    write_location(&crate::data_dir(&app)?, &to).map_err(|e| e.to_string())
}

fn zip_dir(z: &mut zip::ZipWriter<fs::File>, dir: &Path, rel: &str) -> io::Result<()> {
    let opts = zip::write::SimpleFileOptions::default().compression_method(zip::CompressionMethod::Deflated);
    let mut any = false;
    for e in fs::read_dir(dir)? {
        let e = e?;
        let kind = e.file_type()?;
        let name = e.file_name().to_string_lossy().into_owned();
        if kind.is_symlink() || (rel.is_empty() && name == ".trash") { continue; }
        any = true;
        let path = if rel.is_empty() { name } else { format!("{rel}/{name}") };
        if kind.is_dir() { zip_dir(z, &e.path(), &path)?; } else {
            z.start_file(path, opts).map_err(io::Error::other)?;
            io::copy(&mut fs::File::open(e.path())?, z)?;
        }
    }
    if !any && !rel.is_empty() { z.add_directory(rel, opts).map_err(io::Error::other)?; }
    Ok(())
}

/// Writes the whole workspace (notes, settings, files, pictures) into one zip file. A zip that would land inside the
/// workspace is refused, since it would contain itself.
fn zip_workspace(base: &Path, out: &Path) -> io::Result<()> {
    if !out.is_absolute() { return Err(bad("choose a full file path")); }
    let root = base.canonicalize()?;
    if out.parent().and_then(|p| p.canonicalize().ok()).is_some_and(|p| p.starts_with(&root)) {
        return Err(bad("choose a place outside the workspace folder"));
    }
    let tmp = out.with_extension("zip.part");
    let result = (|| {
        let mut z = zip::ZipWriter::new(fs::File::create(&tmp)?);
        zip_dir(&mut z, base, "")?;
        z.finish().map_err(io::Error::other)?;
        fs::rename(&tmp, out)
    })();
    if result.is_err() { let _ = fs::remove_file(&tmp); }
    result
}

/// A one-time copy of the workspace as a zip file, wherever the user puts it.
#[tauri::command]
pub fn backup_workspace(app: AppHandle, path: String) -> Result<(), String> {
    zip_workspace(&workspace_dir(&app)?, Path::new(&path)).map_err(|e| e.to_string())
}

/// The workspace's settings file (empty if there is none yet).
#[tauri::command]
pub fn read_settings(app: AppHandle) -> Result<String, String> {
    match fs::read_to_string(workspace_dir(&app)?.join(SETTINGS)) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(String::new()),
        other => other.map_err(|e| e.to_string()),
    }
}

#[tauri::command]
pub fn write_settings(app: AppHandle, json: String) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(&json).map_err(|e| e.to_string())?;
    write_atomic(&workspace_dir(&app)?.join(SETTINGS), &json).map_err(|e| e.to_string())
}

/// The text files in the workspace folder, for the app to read.
#[tauri::command]
pub fn read_workspace(app: AppHandle) -> Result<Vec<Entry>, String> {
    read_tree(&workspace_dir(&app)?).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn write_workspace(app: AppHandle, renames: Vec<(String, String)>, changes: Vec<Change>) -> Result<(), String> {
    apply(&workspace_dir(&app)?, &renames, &changes).map_err(|e| e.to_string())
}

/// The single-file data of earlier versions (empty if there is none).
#[tauri::command]
pub fn read_legacy(app: AppHandle) -> Result<String, String> {
    match fs::read_to_string(crate::data_dir(&app)?.join("vega.json")) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(String::new()),
        other => other.map_err(|e| e.to_string()),
    }
}

/// Sets the old data file aside once its contents are safely in the workspace. It is kept, never overwritten.
#[tauri::command]
pub fn finish_migration(app: AppHandle) -> Result<(), String> {
    let dir = crate::data_dir(&app)?;
    let old = dir.join("vega.json");
    if !old.exists() { return Ok(()); }
    let mut target = dir.join("vega.single-file.json");
    for n in 2.. { if !target.exists() { break; } target = dir.join(format!("vega.single-file-{n}.json")); }
    fs::rename(old, target).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vega-ws-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }
    fn put(path: &str, content: &str) -> Change { Change { path: path.into(), content: Some(content.into()) } }
    fn del(path: &str) -> Change { Change { path: path.into(), content: None } }
    fn paths(base: &Path) -> Vec<String> {
        let mut v: Vec<String> = read_tree(base).unwrap().into_iter().map(|e| e.path).collect();
        v.sort();
        v
    }

    #[test]
    fn only_plain_relative_paths() {
        for ok in ["vega.json", "Math/notes/a.md", "Math/notes/F/"] { assert!(valid_rel(ok), "{ok}"); }
        for bad in ["", "/etc/passwd", "../x", "a/../b", "a//b", "a\\b", ".hidden", "a/.git/x", "a/./b", "/"] { assert!(!valid_rel(bad), "{bad:?}"); }
        assert!(valid_name("Math") && !valid_name("a/b") && !valid_name(".x"));
    }

    #[test]
    fn writes_reads_and_removes() {
        let base = temp("rw");
        apply(&base, &[], &[put("vega.json", "{}"), put("Math/subject.json", "{\"id\":\"m\"}"), put("Math/notes/F/a.md", "hi"), put("Math/notes/Empty/", "")]).unwrap();
        assert_eq!(paths(&base), ["Math/notes/Empty/", "Math/notes/F/a.md", "Math/subject.json", "vega.json"]);
        assert_eq!(fs::read_to_string(base.join("Math/notes/F/a.md")).unwrap(), "hi");
        // no temp files left behind
        assert!(fs::read_dir(base.join("Math/notes/F")).unwrap().all(|e| !e.unwrap().file_name().to_string_lossy().contains("tmp")));

        // deleting the last note of a folder cleans the folder up, unless it is asked to stay
        apply(&base, &[], &[del("Math/notes/F/a.md"), put("Math/notes/F/", "")]).unwrap();
        assert!(base.join("Math/notes/F").is_dir());
        apply(&base, &[], &[del("Math/notes/F/"), del("Math/notes/Empty/")]).unwrap();
        assert_eq!(paths(&base), ["Math/subject.json", "vega.json"]);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn deleting_a_folder_marker_never_removes_content() {
        let base = temp("marker");
        apply(&base, &[], &[put("S/notes/F/a.md", "keep")]).unwrap();
        apply(&base, &[], &[del("S/notes/F/")]).unwrap();
        assert!(base.join("S/notes/F/a.md").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn ignores_what_it_does_not_own() {
        let base = temp("skip");
        apply(&base, &[], &[put("S/subject.json", "{}")]).unwrap();
        fs::create_dir_all(base.join("S/files")).unwrap();
        fs::write(base.join("S/files/readme.md"), "an attachment").unwrap();
        fs::write(base.join("S/notes.txt"), "mine").unwrap();
        fs::write(base.join("S/.hidden.json"), "{}").unwrap();
        fs::create_dir_all(base.join(".trash/x")).unwrap();
        assert_eq!(paths(&base), ["S/subject.json"]);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn renames_a_subject_folder_with_its_files() {
        let base = temp("rename");
        apply(&base, &[], &[put("Math/subject.json", "{}")]).unwrap();
        fs::create_dir_all(base.join("Math/files")).unwrap();
        fs::write(base.join("Math/files/a.pdf"), "pdf").unwrap();
        apply(&base, &[("Math".into(), "Algebra".into()), ("Missing".into(), "Whatever".into())], &[put("Algebra/tasks.json", "[]")]).unwrap();
        assert_eq!(fs::read(base.join("Algebra/files/a.pdf")).unwrap(), b"pdf");
        assert!(!base.join("Math").exists());
        // a target that exists is refused and nothing else happens
        apply(&base, &[], &[put("Other/subject.json", "{}")]).unwrap();
        let err = apply(&base, &[("Algebra".into(), "Other".into())], &[put("Algebra/new.json", "1")]).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::AlreadyExists);
        assert!(!base.join("Algebra/new.json").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn refuses_paths_outside_the_workspace() {
        let base = temp("escape");
        assert!(apply(&base, &[], &[put("../escape.json", "x")]).is_err());
        assert!(apply(&base, &[], &[put("ok.json", "1"), put("/abs.json", "x")]).is_err());
        assert!(!base.join("ok.json").exists()); // validated before anything is written
        assert!(apply(&base, &[("a".into(), "../b".into())], &[]).is_err());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn location_is_remembered_only_while_the_folder_exists() {
        let data = temp("loc-data");
        let ws = temp("loc-ws");
        assert_eq!(read_location(&data), None);
        write_location(&data, &ws).unwrap();
        assert_eq!(read_location(&data), Some(ws.clone()));
        fs::remove_dir_all(&ws).unwrap();
        assert_eq!(read_location(&data), None);
        fs::write(data.join(LOCATION), "not json").unwrap();
        assert_eq!(read_location(&data), None);
    }

    #[test]
    fn copying_the_workspace_needs_an_empty_folder_outside_it() {
        let from = temp("cp-from");
        fs::create_dir_all(from.join("Math/.images")).unwrap();
        fs::write(from.join("Math/.images/a.png"), [1u8, 2, 3]).unwrap();
        fs::write(from.join("settings.json"), "{}").unwrap();
        fs::create_dir_all(from.join(".trash")).unwrap();
        fs::write(from.join(".trash/x"), "x").unwrap();
        let to = std::env::temp_dir().join(format!("vega-ws-{}-cp-to", std::process::id()));
        let _ = fs::remove_dir_all(&to);
        copy_workspace(&from, &to).unwrap();
        assert_eq!(fs::read(to.join("Math/.images/a.png")).unwrap(), vec![1, 2, 3]);
        assert!(to.join("settings.json").exists() && !to.join(".trash").exists());
        assert!(copy_workspace(&from, &to).is_err(), "not empty any more");
        assert!(copy_workspace(&from, &from.join("inside")).is_err());
        assert!(copy_workspace(&from, Path::new("relative")).is_err());
    }

    #[test]
    fn zips_everything_except_the_trash_and_refuses_to_land_inside() {
        let ws = temp("zip-ws");
        fs::create_dir_all(ws.join("Math/.images")).unwrap();
        fs::create_dir_all(ws.join("Math/notes/Empty")).unwrap();
        fs::create_dir_all(ws.join(".trash")).unwrap();
        fs::write(ws.join("Math/.images/a.png"), [1u8, 2, 3]).unwrap();
        fs::write(ws.join("settings.json"), "{}").unwrap();
        fs::write(ws.join(".trash/x"), "x").unwrap();
        let out = temp("zip-out").join("backup.zip");
        zip_workspace(&ws, &out).unwrap();
        let a = zip::ZipArchive::new(fs::File::open(&out).unwrap()).unwrap();
        let mut names: Vec<String> = (0..a.len()).map(|i| a.name_for_index(i).unwrap().unwrap().to_string()).collect();
        names.sort();
        assert_eq!(names, vec!["Math/.images/a.png", "Math/notes/Empty/", "settings.json"]);
        assert!(zip_workspace(&ws, &ws.join("in.zip")).is_err());
        assert!(!out.with_extension("zip.part").exists());
    }
}
