//! Files attached to subjects. Each attachment is copied into the app's data folder under
//! `files/<id>/<name>`, so it keeps working if the original is moved or deleted. Deleted files
//! go to `files/.trash/<id>` first so that an Undo can bring them back; the trash is emptied at startup.

use serde::Serialize;
use std::{fs, io, path::{Path, PathBuf}};
use tauri::AppHandle;
use tauri_plugin_opener::OpenerExt;

const MAX_BYTES: u64 = 512 * 1024 * 1024;

/// Ids come from the app (UUIDs); anything else could be an attempt to reach outside the files folder.
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn files_root(base: &Path) -> PathBuf { base.join("files") }
fn file_dir(base: &Path, id: &str) -> PathBuf { files_root(base).join(id) }
fn trash_dir(base: &Path, id: &str) -> PathBuf { files_root(base).join(".trash").join(id) }

fn check_id(id: &str) -> io::Result<()> {
    if valid_id(id) { Ok(()) } else { Err(io::Error::new(io::ErrorKind::InvalidInput, "invalid file id")) }
}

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

/// Copies `source` into the attachment folder for `id`; returns the stored name and size.
fn copy_in(base: &Path, id: &str, source: &Path) -> io::Result<(String, u64)> {
    check_id(id)?;
    let meta = fs::metadata(source)?;
    if !meta.is_file() {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "that is not a file"));
    }
    if meta.len() > MAX_BYTES {
        return Err(io::Error::new(io::ErrorKind::InvalidInput, "that file is larger than 512 MB"));
    }
    let name = safe_name(&source.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default());
    let dir = file_dir(base, id);
    fs::create_dir_all(&dir)?;
    fs::copy(source, dir.join(&name))?;
    Ok((name, meta.len()))
}

/// The stored file for `id`.
fn find_file(base: &Path, id: &str) -> io::Result<PathBuf> {
    check_id(id)?;
    for entry in fs::read_dir(file_dir(base, id))? {
        let p = entry?.path();
        if p.is_file() { return Ok(p); }
    }
    Err(io::Error::new(io::ErrorKind::NotFound, "the file is missing from Vega's folder"))
}

fn move_to_trash(base: &Path, id: &str) -> io::Result<()> {
    check_id(id)?;
    let from = file_dir(base, id);
    if !from.exists() { return Ok(()); }
    let to = trash_dir(base, id);
    if let Some(parent) = to.parent() { fs::create_dir_all(parent)?; }
    if to.exists() { fs::remove_dir_all(&to)?; }
    fs::rename(from, to)
}

fn restore(base: &Path, id: &str) -> io::Result<()> {
    check_id(id)?;
    let from = trash_dir(base, id);
    if !from.exists() { return Ok(()); }
    fs::create_dir_all(files_root(base))?;
    fs::rename(from, file_dir(base, id))
}

/// Copies the stored files for `ids` into `dest/<id>/<name>`. Ids with no stored file are skipped.
fn export_files(base: &Path, ids: &[String], dest: &Path) -> io::Result<()> {
    for id in ids {
        check_id(id)?;
        let Ok(src) = find_file(base, id) else { continue };
        let dir = dest.join(id);
        fs::create_dir_all(&dir)?;
        fs::copy(&src, dir.join(src.file_name().unwrap_or_default()))?;
    }
    Ok(())
}

/// Copies files for `ids` from a backup's `src/<id>/` folders into the app's folder; returns the ids that had none.
fn import_files(base: &Path, ids: &[String], src: &Path) -> io::Result<Vec<String>> {
    let mut missing = Vec::new();
    for id in ids {
        check_id(id)?;
        let from = src.join(id);
        let found = fs::read_dir(&from).ok().and_then(|rd| rd.filter_map(|e| e.ok()).map(|e| e.path()).find(|p| p.is_file()));
        match found {
            Some(p) => { copy_in(base, id, &p)?; }
            None if find_file(base, id).is_ok() => {}
            None => missing.push(id.clone()),
        }
    }
    Ok(missing)
}

/// The folder that sits beside a backup file and holds its attached files: `name.json` → `name-files`.
fn files_folder_for(backup: &Path) -> PathBuf {
    let stem = backup.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_else(|| "backup".into());
    backup.with_file_name(format!("{stem}-files"))
}

pub fn purge_trash(base: &Path) {
    let _ = fs::remove_dir_all(files_root(base).join(".trash"));
}

#[derive(Serialize)]
pub struct FileInfo { name: String, size: u64 }

#[tauri::command]
pub fn add_file(app: AppHandle, id: String, source: String) -> Result<FileInfo, String> {
    let base = crate::data_dir(&app)?;
    copy_in(&base, &id, Path::new(&source)).map(|(name, size)| FileInfo { name, size }).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn trash_file(app: AppHandle, id: String) -> Result<(), String> {
    move_to_trash(&crate::data_dir(&app)?, &id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn restore_file(app: AppHandle, id: String) -> Result<(), String> {
    restore(&crate::data_dir(&app)?, &id).map_err(|e| e.to_string())
}

/// Copies the stored files for `ids` next to a backup file (see `files_folder_for`).
#[tauri::command]
pub fn export_backup_files(app: AppHandle, path: String, ids: Vec<String>) -> Result<(), String> {
    if ids.is_empty() { return Ok(()); }
    export_files(&crate::data_dir(&app)?, &ids, &files_folder_for(Path::new(&path))).map_err(|e| e.to_string())
}

/// Brings in the files that sit beside a backup; returns the ids whose file was not in the backup.
#[tauri::command]
pub fn import_backup_files(app: AppHandle, path: String, ids: Vec<String>) -> Result<Vec<String>, String> {
    import_files(&crate::data_dir(&app)?, &ids, &files_folder_for(Path::new(&path))).map_err(|e| e.to_string())
}

/// Opens a stored file with the system's default app.
#[tauri::command]
pub fn open_file(app: AppHandle, id: String) -> Result<(), String> {
    let path = find_file(&crate::data_dir(&app)?, &id).map_err(|e| e.to_string())?;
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
    fn backup_files_round_trip() {
        let base = temp("bk");
        let src = base.join("a.txt");
        fs::write(&src, b"data").unwrap();
        copy_in(&base, "id-1", &src).unwrap();
        let dest = base.join("out-files");
        export_files(&base, &["id-1".into(), "ghost".into()], &dest).unwrap();
        let other = temp("bk2");
        let missing = import_files(&other, &["id-1".into(), "ghost".into()], &dest).unwrap();
        assert_eq!(missing, ["ghost"]);
        assert_eq!(fs::read(find_file(&other, "id-1").unwrap()).unwrap(), b"data");
        assert!(export_files(&base, &["../x".into()], &dest).is_err());
        fs::remove_dir_all(base).unwrap();
        fs::remove_dir_all(other).unwrap();
    }

    #[test]
    fn copies_a_file_in_and_finds_it() {
        let base = temp("copy");
        let src = base.join("syllabus.pdf");
        fs::write(&src, b"hello").unwrap();
        let (name, size) = copy_in(&base, "abc-123", &src).unwrap();
        assert_eq!((name.as_str(), size), ("syllabus.pdf", 5));
        let stored = find_file(&base, "abc-123").unwrap();
        assert_eq!(fs::read(&stored).unwrap(), b"hello");
        assert!(stored.starts_with(base.join("files").join("abc-123")));
        // the original is untouched
        assert!(src.exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn refuses_bad_ids_and_directories() {
        let base = temp("refuse");
        let src = base.join("a.txt");
        fs::write(&src, b"x").unwrap();
        assert!(copy_in(&base, "../escape", &src).is_err());
        assert!(copy_in(&base, "ok-id", &base).is_err()); // a directory
        assert!(copy_in(&base, "ok-id", &base.join("missing.txt")).is_err());
        assert!(find_file(&base, "..").is_err());
        assert!(!base.join("escape").exists());
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn missing_file_is_a_clear_error() {
        let base = temp("missing");
        assert_eq!(find_file(&base, "nope").unwrap_err().kind(), io::ErrorKind::NotFound);
        fs::remove_dir_all(base).unwrap();
    }

    #[test]
    fn trash_and_restore_round_trip() {
        let base = temp("trash");
        let src = base.join("a.txt");
        fs::write(&src, b"data").unwrap();
        copy_in(&base, "id-1", &src).unwrap();

        move_to_trash(&base, "id-1").unwrap();
        assert!(find_file(&base, "id-1").is_err());
        assert!(trash_dir(&base, "id-1").exists());

        restore(&base, "id-1").unwrap();
        assert_eq!(fs::read(find_file(&base, "id-1").unwrap()).unwrap(), b"data");

        // trashing something that isn't there, or restoring what isn't trashed, is harmless
        move_to_trash(&base, "unknown").unwrap();
        restore(&base, "unknown").unwrap();

        move_to_trash(&base, "id-1").unwrap();
        purge_trash(&base);
        assert!(!trash_dir(&base, "id-1").exists());
        assert!(restore(&base, "id-1").is_ok()); // nothing left to restore
        assert!(find_file(&base, "id-1").is_err());
        fs::remove_dir_all(base).unwrap();
    }
}
