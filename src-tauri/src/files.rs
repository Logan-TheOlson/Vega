//! Files attached to subjects. Each one is copied into its subject's folder, `<Subject>/files/<name>`, so it keeps
//! working if the original is moved or deleted and sits beside the subject's notes. Deleted files go to
//! `.trash/<Subject>/<name>` first so that an Undo can bring them back; the trash is emptied at startup.

use serde::{Deserialize, Serialize};
use std::{fs, io, path::{Path, PathBuf}};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

use crate::workspace::{valid_name, workspace_dir};

const MAX_BYTES: u64 = 512 * 1024 * 1024;

/// Ids come from the app (UUIDs); they name folders inside a backup, so anything else is refused.
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Where a file lives: the subject's folder (as named on disk) and the file's name in it.
#[derive(Deserialize)]
pub struct FileRef { id: String, dir: String, name: String }

fn check(dir: &str, name: &str) -> io::Result<()> {
    if valid_name(dir) && valid_name(name) { Ok(()) } else { Err(io::Error::new(io::ErrorKind::InvalidInput, "invalid file location")) }
}
fn check_id(id: &str) -> io::Result<()> {
    if valid_id(id) { Ok(()) } else { Err(io::Error::new(io::ErrorKind::InvalidInput, "invalid file id")) }
}

fn files_dir(ws: &Path, dir: &str) -> PathBuf { ws.join(dir).join("files") }
fn stored(ws: &Path, dir: &str, name: &str) -> PathBuf { files_dir(ws, dir).join(name) }
fn trashed(ws: &Path, dir: &str, name: &str) -> PathBuf { ws.join(".trash").join(dir).join(name) }

/// A file name that cannot point outside its folder or be hidden.
fn safe_name(name: &str) -> String {
    let cleaned: String = name.chars().map(|c| if matches!(c, '/' | '\\' | ':' | '\0') { '_' } else { c }).collect();
    let cleaned = cleaned.trim().trim_start_matches('.').trim_end_matches(['.', ' ']).trim().to_string();
    if cleaned.is_empty() { return "file".into(); }
    // Windows device names (CON, NUL, COM1 …) cannot be file names, with or without an extension.
    let stem = cleaned.split('.').next().unwrap_or("").to_ascii_uppercase();
    let reserved = matches!(stem.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || ((stem.starts_with("COM") || stem.starts_with("LPT")) && stem.len() == 4 && stem.as_bytes()[3].is_ascii_digit());
    let cleaned = if reserved { format!("_{cleaned}") } else { cleaned };
    // Keep within common 255-byte limits, trimming the middle of the name and keeping the extension.
    if cleaned.len() <= 200 { return cleaned; }
    let (stem, ext) = match cleaned.rfind('.') { Some(i) if cleaned.len() - i <= 20 => cleaned.split_at(i), _ => (cleaned.as_str(), "") };
    let mut end = 200usize.saturating_sub(ext.len());
    while !stem.is_char_boundary(end) { end -= 1; }
    format!("{}{ext}", &stem[..end])
}

/// `name`, or `name (2).ext`, `name (3).ext` … the first that does not exist in `folder`.
fn unique_in(folder: &Path, name: &str) -> String {
    if !folder.join(name).exists() { return name.to_string(); }
    let (stem, ext) = match name.rfind('.') { Some(i) if i > 0 => name.split_at(i), _ => (name, "") };
    (2..).map(|n| format!("{stem} ({n}){ext}")).find(|c| !folder.join(c).exists()).unwrap()
}

/// Copies `source` into the subject's files folder; returns the stored name and size.
fn copy_in(ws: &Path, dir: &str, source: &Path) -> io::Result<(String, u64)> {
    check(dir, "x")?;
    let meta = fs::metadata(source)?;
    if !meta.is_file() {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "that is not a file"));
    }
    if meta.len() > MAX_BYTES {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "that file is larger than 512 MB"));
    }
    let folder = files_dir(ws, dir);
    fs::create_dir_all(&folder)?;
    let name = unique_in(&folder, &safe_name(&source.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()));
    fs::copy(source, folder.join(&name))?;
    Ok((name, meta.len()))
}

/// The stored file.
fn find_file(ws: &Path, dir: &str, name: &str) -> io::Result<PathBuf> {
    check(dir, name)?;
    let p = stored(ws, dir, name);
    if p.is_file() { Ok(p) } else { Err(io::Error::new(io::ErrorKind::NotFound, "the file is missing from the subject's folder")) }
}

fn move_to_trash(ws: &Path, dir: &str, name: &str) -> io::Result<()> {
    check(dir, name)?;
    let from = stored(ws, dir, name);
    if !from.exists() { return Ok(()); }
    let to = trashed(ws, dir, name);
    if let Some(parent) = to.parent() { fs::create_dir_all(parent)?; }
    fs::rename(from, to)
}

fn restore(ws: &Path, dir: &str, name: &str) -> io::Result<()> {
    check(dir, name)?;
    let from = trashed(ws, dir, name);
    if !from.exists() { return Ok(()); }
    fs::create_dir_all(files_dir(ws, dir))?;
    fs::rename(from, stored(ws, dir, name))
}

/// Copies the stored files into `dest/<id>/<name>`. Files that are missing are skipped.
fn export_files(ws: &Path, items: &[FileRef], dest: &Path) -> io::Result<()> {
    for it in items {
        check_id(&it.id)?;
        let Ok(src) = find_file(ws, &it.dir, &it.name) else { continue };
        let folder = dest.join(&it.id);
        fs::create_dir_all(&folder)?;
        fs::copy(&src, folder.join(&it.name))?;
    }
    Ok(())
}

/// Copies files from a backup's `src/<id>/` folders into their subject folders; returns the ids that had none.
fn import_files(ws: &Path, items: &[FileRef], src: &Path) -> io::Result<Vec<String>> {
    let mut missing = Vec::new();
    for it in items {
        check_id(&it.id)?;
        check(&it.dir, &it.name)?;
        let found = fs::read_dir(src.join(&it.id)).ok().and_then(|rd| rd.filter_map(|e| e.ok()).map(|e| e.path()).find(|p| p.is_file()));
        match found {
            Some(p) => {
                let target = stored(ws, &it.dir, &it.name);
                if !target.exists() {
                    fs::create_dir_all(files_dir(ws, &it.dir))?;
                    fs::copy(&p, &target)?;
                }
            }
            None if find_file(ws, &it.dir, &it.name).is_ok() => {}
            None => missing.push(it.id.clone()),
        }
    }
    Ok(missing)
}

/// Moves files from the old layout (`<data>/files/<id>/<name>`) into their subject folders. Returns each moved
/// file's id and its new name; a file that is already moved, or is missing, is left out.
fn migrate(data: &Path, ws: &Path, items: &[FileRef]) -> io::Result<Vec<(String, String)>> {
    let mut moved = Vec::new();
    for it in items {
        check_id(&it.id)?;
        check(&it.dir, "x")?;
        let old = data.join("files").join(&it.id);
        let Some(src) = fs::read_dir(&old).ok().and_then(|rd| rd.filter_map(|e| e.ok()).map(|e| e.path()).find(|p| p.is_file())) else { continue };
        let folder = files_dir(ws, &it.dir);
        fs::create_dir_all(&folder)?;
        let name = unique_in(&folder, &safe_name(&src.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default()));
        if fs::rename(&src, folder.join(&name)).is_err() {
            fs::copy(&src, folder.join(&name))?;
            fs::remove_file(&src)?;
        }
        let _ = fs::remove_dir(&old);
        moved.push((it.id.clone(), name));
    }
    let _ = fs::remove_dir(data.join("files")); // only succeeds once nothing is left
    Ok(moved)
}

pub fn purge_trash(ws: &Path) {
    let _ = fs::remove_dir_all(ws.join(".trash"));
}

#[derive(Serialize)]
pub struct FileInfo { name: String, size: u64 }

#[tauri::command]
pub fn add_file(app: AppHandle, dir: String, source: String) -> Result<FileInfo, String> {
    copy_in(&workspace_dir(&app)?, &dir, Path::new(&source)).map(|(name, size)| FileInfo { name, size }).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn trash_file(app: AppHandle, dir: String, name: String) -> Result<(), String> {
    move_to_trash(&workspace_dir(&app)?, &dir, &name).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn restore_file(app: AppHandle, dir: String, name: String) -> Result<(), String> {
    restore(&workspace_dir(&app)?, &dir, &name).map_err(|e| e.to_string())
}

/// The folder that sits beside a backup file and holds its attached files: `name.json` → `name-files`.
fn files_folder_for(backup: &Path) -> PathBuf {
    let stem = backup.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "backup".into());
    backup.with_file_name(format!("{stem}-files"))
}

/// Copies the stored files next to a backup file (see `files_folder_for`).
#[tauri::command]
pub fn export_backup_files(app: AppHandle, path: String, items: Vec<FileRef>) -> Result<(), String> {
    if items.is_empty() { return Ok(()); }
    export_files(&workspace_dir(&app)?, &items, &files_folder_for(Path::new(&path))).map_err(|e| e.to_string())
}

/// Brings in the files that sit beside a backup; returns the ids whose file was not in the backup.
#[tauri::command]
pub fn import_backup_files(app: AppHandle, path: String, items: Vec<FileRef>) -> Result<Vec<String>, String> {
    import_files(&workspace_dir(&app)?, &items, &files_folder_for(Path::new(&path))).map_err(|e| e.to_string())
}

/// Moves files from the single-file layout into the subject folders; see `migrate`.
#[tauri::command]
pub fn migrate_files(app: AppHandle, items: Vec<FileRef>) -> Result<Vec<(String, String)>, String> {
    migrate(&crate::data_dir(&app)?, &workspace_dir(&app)?, &items).map_err(|e| e.to_string())
}

/// Opens a stored file with the system's default app.
#[tauri::command]
pub fn open_file(app: AppHandle, dir: String, name: String) -> Result<(), String> {
    let path = find_file(&workspace_dir(&app)?, &dir, &name).map_err(|e| e.to_string())?;
    app.opener().open_path(path.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

/// Opens a web or mail link in the default app. Other kinds of address are refused.
#[tauri::command]
pub fn open_link(app: AppHandle, url: String) -> Result<(), String> {
    let lower = url.trim().to_ascii_lowercase();
    if !(lower.starts_with("https://") || lower.starts_with("http://") || lower.starts_with("mailto:")) {
        return Err("Only web (http, https) and mail links can be opened.".into());
    }
    app.opener().open_url(url.trim(), None::<&str>).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vega-files-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }
    fn item(id: &str, dir: &str, name: &str) -> FileRef { FileRef { id: id.into(), dir: dir.into(), name: name.into() } }

    #[test]
    fn ids_must_be_plain() {
        assert!(valid_id("3f2a9c1e-77aa-4b6d-9a40-0d1d2c3e4f5a"));
        for bad in ["", "..", "a/b", "a\\b", "../x", "a b", "é"] {
            assert!(!valid_id(bad), "{bad:?} should be rejected");
        }
        assert!(!valid_id(&"a".repeat(65)));
    }

    #[test]
    fn names_are_made_safe() {
        assert_eq!(safe_name("notes.pdf"), "notes.pdf");
        let traversal = safe_name("../../etc/passwd");
        assert_eq!(traversal, "_.._etc_passwd");
        assert!(!traversal.contains('/') && !traversal.starts_with('.'));
        assert_eq!(safe_name(".hidden"), "hidden");
        assert_eq!(safe_name("a/b\\c:d"), "a_b_c_d");
        assert_eq!(safe_name("   "), "file");
        assert_eq!(safe_name(".."), "file");
        assert_eq!(safe_name("report."), "report");
        assert_eq!(safe_name("NUL.txt"), "_NUL.txt");
        assert_eq!(safe_name("com1"), "_com1");
        assert_eq!(safe_name("console.txt"), "console.txt");
        assert!(safe_name(&format!("{}.pdf", "a".repeat(300))).len() <= 200);
    }

    #[test]
    fn copies_a_file_into_its_subject_and_numbers_repeats() {
        let ws = temp("copy");
        let src = ws.join("syllabus.pdf");
        fs::write(&src, b"hello").unwrap();
        let (name, size) = copy_in(&ws, "Math", &src).unwrap();
        assert_eq!((name.as_str(), size), ("syllabus.pdf", 5));
        assert_eq!(fs::read(find_file(&ws, "Math", "syllabus.pdf").unwrap()).unwrap(), b"hello");
        assert!(ws.join("Math/files/syllabus.pdf").exists());
        assert_eq!(copy_in(&ws, "Math", &src).unwrap().0, "syllabus (2).pdf");
        assert_eq!(copy_in(&ws, "Math", &src).unwrap().0, "syllabus (3).pdf");
        assert_eq!(copy_in(&ws, "Other", &src).unwrap().0, "syllabus.pdf");
        assert!(src.exists()); // the original is untouched
        fs::remove_dir_all(ws).unwrap();
    }

    #[test]
    fn refuses_bad_locations_and_directories() {
        let ws = temp("refuse");
        let src = ws.join("a.txt");
        fs::write(&src, b"x").unwrap();
        assert!(copy_in(&ws, "../escape", &src).is_err());
        assert!(copy_in(&ws, "a/b", &src).is_err());
        assert!(copy_in(&ws, "Ok", &ws).is_err()); // a directory
        assert!(copy_in(&ws, "Ok", &ws.join("missing.txt")).is_err());
        assert!(find_file(&ws, "Ok", "..").is_err());
        assert!(find_file(&ws, "..", "x").is_err());
        fs::remove_dir_all(ws).unwrap();
    }

    #[test]
    fn missing_file_is_a_clear_error() {
        let ws = temp("missing");
        assert_eq!(find_file(&ws, "Math", "nope.txt").unwrap_err().kind(), io::ErrorKind::NotFound);
        fs::remove_dir_all(ws).unwrap();
    }

    #[test]
    fn trash_and_restore_round_trip() {
        let ws = temp("trash");
        let src = ws.join("a.txt");
        fs::write(&src, b"data").unwrap();
        copy_in(&ws, "Math", &src).unwrap();

        move_to_trash(&ws, "Math", "a.txt").unwrap();
        assert!(find_file(&ws, "Math", "a.txt").is_err());
        assert!(trashed(&ws, "Math", "a.txt").exists());
        restore(&ws, "Math", "a.txt").unwrap();
        assert_eq!(fs::read(find_file(&ws, "Math", "a.txt").unwrap()).unwrap(), b"data");

        // trashing something that isn't there, or restoring what isn't trashed, is harmless
        move_to_trash(&ws, "Math", "unknown").unwrap();
        restore(&ws, "Math", "unknown").unwrap();

        move_to_trash(&ws, "Math", "a.txt").unwrap();
        purge_trash(&ws);
        assert!(!trashed(&ws, "Math", "a.txt").exists());
        assert!(restore(&ws, "Math", "a.txt").is_ok()); // nothing left to restore
        assert!(find_file(&ws, "Math", "a.txt").is_err());
        fs::remove_dir_all(ws).unwrap();
    }

    #[test]
    fn backup_files_round_trip() {
        let ws = temp("bk");
        let src = ws.join("a.txt");
        fs::write(&src, b"data").unwrap();
        copy_in(&ws, "Math", &src).unwrap();
        let dest = ws.join("out-files");
        export_files(&ws, &[item("id-1", "Math", "a.txt"), item("ghost", "Math", "nope.txt")], &dest).unwrap();
        assert_eq!(fs::read(dest.join("id-1/a.txt")).unwrap(), b"data");

        // into another workspace, and under a different name
        let other = temp("bk2");
        let missing = import_files(&other, &[item("id-1", "Algebra", "b.txt"), item("ghost", "Algebra", "c.txt")], &dest).unwrap();
        assert_eq!(missing, ["ghost"]);
        assert_eq!(fs::read(find_file(&other, "Algebra", "b.txt").unwrap()).unwrap(), b"data");
        assert!(export_files(&ws, &[item("../x", "Math", "a.txt")], &dest).is_err());
        fs::remove_dir_all(ws).unwrap();
        fs::remove_dir_all(other).unwrap();
    }

    #[test]
    fn moves_old_files_into_subject_folders() {
        let base = temp("migrate");
        let ws = base.join("workspace");
        for (id, name) in [("id-1", "syllabus.pdf"), ("id-2", "syllabus.pdf")] {
            fs::create_dir_all(base.join("files").join(id)).unwrap();
            fs::write(base.join("files").join(id).join(name), id).unwrap();
        }
        let moved = migrate(&base, &ws, &[item("id-1", "Math", ""), item("id-2", "Math", ""), item("gone", "Math", "")]).unwrap();
        assert_eq!(moved, [("id-1".to_string(), "syllabus.pdf".to_string()), ("id-2".to_string(), "syllabus (2).pdf".to_string())]);
        assert_eq!(fs::read(ws.join("Math/files/syllabus (2).pdf")).unwrap(), b"id-2");
        assert!(!base.join("files").exists());
        // running it again changes nothing
        assert!(migrate(&base, &ws, &[item("id-1", "Math", "")]).unwrap().is_empty());
        fs::remove_dir_all(base).unwrap();
    }
}
