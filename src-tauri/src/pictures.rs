//! Pictures pasted into notes. Each is a file in its subject's hidden folder, `<Subject>/.images/<name>`, where the name
//! is made from the picture's content (16 hex digits and the type), so the same picture is only ever stored once.
//! The folder is Vega's own: pictures no note links to any more are moved to `Unused images/<Subject>/` in the
//! workspace, where they stay until they are deleted from Settings. They are brought back if something asks for
//! them again, which is what Undo does.
//! The bytes travel as a raw request body and a raw response, not as text.

use std::{collections::{HashMap, HashSet}, fs, io, path::{Path, PathBuf}};
use tauri::{ipc::{InvokeBody, Request, Response}, AppHandle};

use crate::{fsafe::{bad, write_atomic}, paths::valid_name, workspace::workspace_dir};

const MAX_BYTES: usize = 12 * 1024 * 1024;

/// `0123456789abcdef.png`: the only names a picture can have, so nothing can point outside the folder. Stricter than
/// the other validators on purpose: a fixed shape (16 hex digits and an image extension), not just plain names.
fn valid_picture(name: &str) -> bool {
    let Some((stem, ext)) = name.split_once('.') else { return false };
    stem.len() == 16 && stem.chars().all(|c| matches!(c, '0'..='9' | 'a'..='f')) && matches!(ext, "png" | "jpg" | "gif" | "webp")
}

fn path_of(ws: &Path, dir: &str, name: &str) -> io::Result<PathBuf> {
    if !valid_name(dir) || !valid_picture(name) { return Err(bad("invalid picture location")); }
    Ok(ws.join(dir).join(".images").join(name))
}

/// Where pictures that no note uses are kept. Subjects cannot be given this folder name (see `assignDirs`).
pub const UNUSED: &str = "Unused images";

fn trashed(ws: &Path, dir: &str, name: &str) -> PathBuf { ws.join(UNUSED).join(dir).join(name) }

/// Brings a picture back from the trash, if it is there.
fn restore(ws: &Path, dir: &str, name: &str) -> io::Result<bool> {
    let from = trashed(ws, dir, name);
    if !from.is_file() { return Ok(false); }
    let to = path_of(ws, dir, name)?;
    fs::create_dir_all(to.parent().unwrap())?;
    fs::rename(from, to)?;
    Ok(true)
}

fn save(ws: &Path, dir: &str, name: &str, bytes: &[u8]) -> io::Result<()> {
    if bytes.is_empty() || bytes.len() > MAX_BYTES { return Err(bad("that picture is empty or too large")); }
    let path = path_of(ws, dir, name)?;
    if path.is_file() || restore(ws, dir, name)? { return Ok(()); } // the same picture is already there
    fs::create_dir_all(path.parent().unwrap())?;
    write_atomic(&path, bytes)
}

fn read(ws: &Path, dir: &str, name: &str) -> io::Result<Vec<u8>> {
    let path = path_of(ws, dir, name)?;
    if !path.is_file() { restore(ws, dir, name)?; }
    fs::read(path)
}

/// Every subject folder that has pictures, with the pictures in it.
fn stored(ws: &Path) -> io::Result<Vec<(String, Vec<String>)>> {
    let mut out = Vec::new();
    for e in fs::read_dir(ws)? {
        let e = e?;
        let dir = e.file_name().to_string_lossy().into_owned();
        let pictures = e.path().join(".images");
        if dir.starts_with('.') || dir == UNUSED || !pictures.is_dir() { continue; }
        let names = fs::read_dir(&pictures)?.filter_map(|f| f.ok()).map(|f| f.file_name().to_string_lossy().into_owned()).filter(|n| valid_picture(n)).collect();
        out.push((dir, names));
    }
    Ok(out)
}

/// Moves the pictures no note uses to the trash. `keep` lists, per subject folder, the pictures still in use.
fn prune(ws: &Path, keep: &HashMap<String, HashSet<String>>) -> io::Result<usize> {
    let mut moved = 0;
    for (dir, names) in stored(ws)? {
        for name in names {
            if keep.get(&dir).is_some_and(|k| k.contains(&name)) { continue; }
            let to = trashed(ws, &dir, &name);
            fs::create_dir_all(to.parent().unwrap())?;
            fs::rename(path_of(ws, &dir, &name)?, to)?;
            moved += 1;
        }
        let _ = fs::remove_dir(ws.join(&dir).join(".images")); // only if now empty
    }
    Ok(moved)
}

/// Earlier versions kept pictures in a visible `images` folder; they belong in `.images` now.
pub fn move_legacy(ws: &Path) {
    let Ok(entries) = fs::read_dir(ws) else { return };
    for e in entries.flatten() {
        let old = e.path().join("images");
        if e.file_name().to_string_lossy().starts_with('.') || !old.is_dir() { continue; }
        let Ok(files) = fs::read_dir(&old) else { continue };
        for f in files.flatten() {
            let name = f.file_name().to_string_lossy().into_owned();
            if !valid_picture(&name) { continue; } // not one of ours: left alone
            let to = e.path().join(".images").join(&name);
            if fs::create_dir_all(to.parent().unwrap()).is_ok() { let _ = fs::rename(f.path(), to); }
        }
        let _ = fs::remove_dir(&old); // only if now empty
    }
}

/// Undoes `encodeURIComponent`: header values are plain text, but a subject's folder name may not be.
fn percent_decode(s: &str) -> Option<String> {
    let b = s.as_bytes();
    let mut out = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] == b'%' {
            let hex = std::str::from_utf8(b.get(i + 1..i + 3)?).ok()?;
            out.push(u8::from_str_radix(hex, 16).ok()?);
            i += 3;
        } else { out.push(b[i]); i += 1; }
    }
    String::from_utf8(out).ok()
}

/// Stores a picture. The body is the bytes; the `x-dir` and `x-name` headers say where.
#[tauri::command(async)]
pub fn save_picture(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("expected the picture's bytes".into()) };
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(str::to_owned).ok_or_else(|| format!("missing {k}"));
    let dir = percent_decode(&header("x-dir")?).ok_or("bad folder name")?;
    save(&workspace_dir(&app)?, &dir, &header("x-name")?, bytes).map_err(|e| e.to_string())
}

/// How many pictures sit in the unused folder, and how many bytes they take.
fn unused_stats(ws: &Path) -> (usize, u64) {
    let (mut count, mut bytes) = (0, 0);
    let Ok(subjects) = fs::read_dir(ws.join(UNUSED)) else { return (0, 0) };
    for s in subjects.flatten() {
        let Ok(files) = fs::read_dir(s.path()) else { continue };
        for f in files.flatten() {
            if let Ok(m) = f.metadata() && m.is_file() { count += 1; bytes += m.len(); }
        }
    }
    (count, bytes)
}

#[derive(serde::Serialize)]
pub struct UnusedInfo { count: usize, bytes: u64 }

#[tauri::command(async)]
pub fn unused_pictures(app: AppHandle) -> Result<UnusedInfo, String> {
    let (count, bytes) = unused_stats(&workspace_dir(&app)?);
    Ok(UnusedInfo { count, bytes })
}

/// Opens the folder of unused pictures in the file manager.
#[tauri::command(async)]
pub fn open_unused_pictures(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_opener::OpenerExt;
    let dir = workspace_dir(&app)?.join(UNUSED);
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    app.opener().open_path(dir.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

/// Deletes every unused picture for good.
#[tauri::command(async)]
pub fn delete_unused_pictures(app: AppHandle) -> Result<usize, String> {
    let ws = workspace_dir(&app)?;
    let (count, _) = unused_stats(&ws);
    match fs::remove_dir_all(ws.join(UNUSED)) { Ok(()) => Ok(count), Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(0), Err(e) => Err(e.to_string()) }
}

/// Moves pictures that no note links to into the unused folder. `keep` maps a subject folder to the pictures still in use.
#[tauri::command(async)]
pub fn prune_pictures(app: AppHandle, keep: HashMap<String, Vec<String>>) -> Result<usize, String> {
    let keep = keep.into_iter().map(|(k, v)| (k, v.into_iter().collect())).collect();
    prune(&workspace_dir(&app)?, &keep).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn read_picture(app: AppHandle, dir: String, name: String) -> Result<Response, String> {
    read(&workspace_dir(&app)?, &dir, &name).map(Response::new).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vega-img-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn only_content_names_are_accepted() {
        for ok in ["0123456789abcdef.png", "ffffffffffffffff.webp", "0000000000000000.jpg"] { assert!(valid_picture(ok), "{ok}"); }
        for no in ["../0123456789abcdef.png", "0123456789ABCDEF.png", "short.png", "0123456789abcdef.exe", "0123456789abcdef", "0123456789abcdef.png/x", ""] { assert!(!valid_picture(no), "{no}"); }
    }

    #[test]
    fn decodes_header_text() {
        assert_eq!(percent_decode("Math%20%26%20Physics").unwrap(), "Math & Physics");
        assert_eq!(percent_decode("%C3%A9cole").unwrap(), "école");
        assert!(percent_decode("%zz").is_none());
        assert!(percent_decode("%4").is_none());
    }

    #[test]
    fn saves_once_and_reads_back() {
        let ws = temp("save");
        save(&ws, "Math", "0123456789abcdef.png", b"first").unwrap();
        save(&ws, "Math", "0123456789abcdef.png", b"second").unwrap(); // same name: kept as is
        assert_eq!(read(&ws, "Math", "0123456789abcdef.png").unwrap(), b"first");
        assert!(!ws.join("Math/.images/0123456789abcdef.tmp").exists());
        let _ = fs::remove_dir_all(&ws);
    }

    #[test]
    fn unused_pictures_go_to_the_trash_and_come_back_when_asked_for() {
        let ws = temp("prune");
        save(&ws, "Math", "aaaaaaaaaaaaaaaa.png", b"a").unwrap();
        save(&ws, "Math", "bbbbbbbbbbbbbbbb.png", b"b").unwrap();
        save(&ws, "Old", "cccccccccccccccc.png", b"c").unwrap(); // a subject with no notes any more
        let keep = HashMap::from([("Math".to_string(), HashSet::from(["aaaaaaaaaaaaaaaa.png".to_string()]))]);
        assert_eq!(prune(&ws, &keep).unwrap(), 2);
        assert!(ws.join("Math/.images/aaaaaaaaaaaaaaaa.png").is_file());
        assert!(!ws.join("Math/.images/bbbbbbbbbbbbbbbb.png").exists());
        assert!(!ws.join("Old/.images").exists()); // emptied folders go
        assert!(ws.join("Unused images/Math/bbbbbbbbbbbbbbbb.png").is_file());
        assert_eq!(unused_stats(&ws), (2, 2));
        // asking for it again (Undo) brings it back
        assert_eq!(read(&ws, "Math", "bbbbbbbbbbbbbbbb.png").unwrap(), b"b");
        assert!(ws.join("Math/.images/bbbbbbbbbbbbbbbb.png").is_file());
        // saving the same picture again does too
        save(&ws, "Old", "cccccccccccccccc.png", b"c").unwrap();
        assert!(ws.join("Old/.images/cccccccccccccccc.png").is_file());
        let _ = fs::remove_dir_all(&ws);
    }

    #[test]
    fn moves_the_old_visible_folder() {
        let ws = temp("legacy");
        fs::create_dir_all(ws.join("Math/images")).unwrap();
        fs::write(ws.join("Math/images/0123456789abcdef.png"), b"x").unwrap();
        fs::write(ws.join("Math/images/mine.png"), b"y").unwrap();
        move_legacy(&ws);
        assert!(ws.join("Math/.images/0123456789abcdef.png").is_file());
        assert!(ws.join("Math/images/mine.png").is_file()); // not ours
        let _ = fs::remove_dir_all(&ws);
    }

    #[test]
    fn refuses_bad_locations_and_sizes() {
        let ws = temp("bad");
        assert!(save(&ws, "..", "0123456789abcdef.png", b"x").is_err());
        assert!(save(&ws, "a/b", "0123456789abcdef.png", b"x").is_err());
        assert!(save(&ws, "Math", "evil.png", b"x").is_err());
        assert!(save(&ws, "Math", "0123456789abcdef.png", b"").is_err());
        assert!(read(&ws, "Math", "0123456789abcdef.png").is_err());
        let _ = fs::remove_dir_all(&ws);
    }
}
