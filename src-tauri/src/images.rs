//! Pictures pasted into notes. Each is a file in its subject's folder, `<Subject>/images/<name>`, where the name is
//! made from the picture's content (16 hex digits and the type), so the same picture is only ever stored once.
//! The bytes travel as a raw request body and a raw response, not as text.

use std::{fs, io, path::{Path, PathBuf}};
use tauri::{ipc::{InvokeBody, Request, Response}, AppHandle};

use crate::workspace::{valid_name, workspace_dir};

const MAX_BYTES: usize = 12 * 1024 * 1024;

fn bad(msg: &str) -> io::Error { io::Error::new(io::ErrorKind::InvalidInput, msg.to_string()) }

/// `0123456789abcdef.png`: the only names a picture can have, so nothing can point outside the folder.
fn valid_image(name: &str) -> bool {
    let Some((stem, ext)) = name.split_once('.') else { return false };
    stem.len() == 16 && stem.chars().all(|c| matches!(c, '0'..='9' | 'a'..='f')) && matches!(ext, "png" | "jpg" | "gif" | "webp")
}

fn path_of(ws: &Path, dir: &str, name: &str) -> io::Result<PathBuf> {
    if !valid_name(dir) || !valid_image(name) { return Err(bad("invalid picture location")); }
    Ok(ws.join(dir).join("images").join(name))
}

fn save(ws: &Path, dir: &str, name: &str, bytes: &[u8]) -> io::Result<()> {
    if bytes.is_empty() || bytes.len() > MAX_BYTES { return Err(bad("that picture is empty or too large")); }
    let path = path_of(ws, dir, name)?;
    if path.is_file() { return Ok(()); } // the same picture is already there
    fs::create_dir_all(path.parent().unwrap())?;
    let tmp = path.with_extension("tmp");
    fs::write(&tmp, bytes)?;
    fs::rename(&tmp, &path)
}

fn read(ws: &Path, dir: &str, name: &str) -> io::Result<Vec<u8>> { fs::read(path_of(ws, dir, name)?) }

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
#[tauri::command]
pub fn save_image(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let InvokeBody::Raw(bytes) = request.body() else { return Err("expected the picture's bytes".into()) };
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).map(str::to_owned).ok_or_else(|| format!("missing {k}"));
    let dir = percent_decode(&header("x-dir")?).ok_or("bad folder name")?;
    save(&workspace_dir(&app)?, &dir, &header("x-name")?, bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn read_image(app: AppHandle, dir: String, name: String) -> Result<Response, String> {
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
        for ok in ["0123456789abcdef.png", "ffffffffffffffff.webp", "0000000000000000.jpg"] { assert!(valid_image(ok), "{ok}"); }
        for no in ["../0123456789abcdef.png", "0123456789ABCDEF.png", "short.png", "0123456789abcdef.exe", "0123456789abcdef", "0123456789abcdef.png/x", ""] { assert!(!valid_image(no), "{no}"); }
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
        assert!(!ws.join("Math/images/0123456789abcdef.tmp").exists());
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
