//! File-safety primitives shared by every module that touches the disk: one error constructor for refused input,
//! one hash, and one atomic writer. (Path validators stay beside the code that owns each kind of path; each says
//! how it differs from the others.)

use sha2::{Digest, Sha256};
use std::{fs, io, path::Path, sync::atomic::{AtomicU64, Ordering}};

/// The error for input that is refused (a bad path, name, size or kind of file).
pub(crate) fn bad(msg: impl Into<String>) -> io::Error { io::Error::new(io::ErrorKind::InvalidInput, msg.into()) }

/// Lowercase hex SHA-256 of `bytes`.
pub(crate) fn sha256_hex(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// Writes a file whole or not at all: to a hidden temp file beside it (one name per write, from the process id and a
/// counter, so overlapping writes to the same target cannot trample each other), then renamed into place. Missing
/// parent folders are made. A failed write leaves no temp file behind.
pub(crate) fn write_atomic(path: &Path, content: impl AsRef<[u8]>) -> io::Result<()> {
    static COUNT: AtomicU64 = AtomicU64::new(0);
    if let Some(parent) = path.parent() { fs::create_dir_all(parent)?; }
    let name = path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let tmp = path.with_file_name(format!(".{name}.{}-{}.tmp", std::process::id(), COUNT.fetch_add(1, Ordering::Relaxed)));
    let done = fs::write(&tmp, content).and_then(|_| fs::rename(&tmp, path));
    if done.is_err() { let _ = fs::remove_file(&tmp); }
    done
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{sync::Arc, thread};

    fn scratch(tag: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("vega-fsafe-{tag}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn hashes_known_input() {
        assert_eq!(sha256_hex(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        assert_eq!(sha256_hex(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    }

    #[test]
    fn bad_is_invalid_input() {
        assert_eq!(bad("x").kind(), io::ErrorKind::InvalidInput);
        assert_eq!(bad(String::from("y")).to_string(), "y");
    }

    #[test]
    fn concurrent_writes_to_one_target_do_not_collide() {
        let dir = scratch("concurrent");
        let target = Arc::new(dir.join("sub").join("a.png"));
        let handles: Vec<_> = (0..8u8).map(|t| {
            let target = target.clone();
            thread::spawn(move || for i in 0..50u8 { write_atomic(&target, vec![t; 1000 + i as usize]).unwrap(); })
        }).collect();
        for h in handles { h.join().unwrap(); }
        let got = fs::read(&*target).unwrap();
        assert!(got.iter().all(|b| *b == got[0]), "the file is one writer's whole content");
        let left: Vec<_> = fs::read_dir(target.parent().unwrap()).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(left.len(), 1, "no temp files left: {left:?}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn failed_write_leaves_no_temp_file() {
        let dir = scratch("failed");
        fs::create_dir_all(dir.join("target")).unwrap(); // a folder: the rename onto it fails
        assert!(write_atomic(&dir.join("target"), "x").is_err());
        let names: Vec<_> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name()).collect();
        assert_eq!(names.len(), 1, "{names:?}");
        let _ = fs::remove_dir_all(&dir);
    }
}
