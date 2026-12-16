//! Keeping a drive in step with the workspace. This is the drive-independent part: what to upload, in what order, and
//! what is remembered between runs (the manifest). A drive only has to make folders and put files (`Drive`).
//! One direction for now: the workspace goes up. Nothing is downloaded, and nothing on the drive is ever deleted.

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{collections::HashMap, fs, future::Future, io, path::Path};

/// Files above this are left out (they are held in memory while uploading) and reported instead.
pub const MAX_FILE: u64 = 100 * 1024 * 1024;
/// The folder on the drive that holds the workspace.
pub const REMOTE_ROOT: &str = "Vega";
/// How many uploads between saves of the manifest, so a crash costs little.
const SAVE_EVERY: usize = 25;

/// A drive that can make folders and put files. Ids are the drive's own.
pub trait Drive: Send + Sync {
    /// The folder `name` inside `parent` (the drive's top when `None`), made if it is not there.
    fn ensure_folder(&self, parent: Option<&str>, name: &str) -> impl Future<Output = Result<String, String>> + Send;
    /// Puts a file into `parent`: replaces `existing` if given, else makes it (or finds the one already made).
    fn put_file(&self, parent: &str, name: &str, existing: Option<&str>, bytes: Vec<u8>) -> impl Future<Output = Result<String, String>> + Send;
}

/// What was uploaded for one file.
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Entry { pub hash: String, pub size: u64, pub mtime: u64, pub remote_id: String }

/// What is remembered of one drive: its folders and the files sent. Kept on this computer, never in the workspace.
#[derive(Serialize, Deserialize, Default, Clone, Debug)]
pub struct Manifest {
    /// Folder path (`""` is the root) → the drive's id for it.
    pub folders: HashMap<String, String>,
    pub files: HashMap<String, Entry>,
}

/// The manifest kept at `path`; empty if there is none yet (or it cannot be read: then everything is checked again).
pub fn load_manifest(path: &Path) -> Manifest { fs::read_to_string(path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() }

pub fn save_manifest(path: &Path, m: &Manifest) -> Result<(), String> {
    crate::workspace::write_atomic(path, &serde_json::to_string(m).map_err(|e| e.to_string())?).map_err(|e| format!("Could not save the sync record: {e}"))
}

#[derive(Clone, Debug, PartialEq)]
pub struct Local { pub path: String, pub size: u64, pub mtime: u64 }

/// Every file worth sending, by `/`-separated path from the workspace. Leaves out the trash, unused pictures and half-written files.
pub fn scan(ws: &Path) -> io::Result<Vec<Local>> {
    fn walk(dir: &Path, rel: &str, out: &mut Vec<Local>) -> io::Result<()> {
        for e in fs::read_dir(dir)? {
            let e = e?;
            let kind = e.file_type()?;
            let name = e.file_name().to_string_lossy().into_owned();
            if kind.is_symlink() || (rel.is_empty() && (name == ".trash" || name == crate::images::UNUSED)) { continue; }
            let path = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
            if kind.is_dir() { walk(&e.path(), &path, out)?; continue; }
            if name.starts_with('.') && name.ends_with(".tmp") { continue; }
            let meta = e.metadata()?;
            let mtime = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64);
            out.push(Local { path, size: meta.len(), mtime });
        }
        Ok(())
    }
    let mut out = vec![];
    walk(ws, "", &mut out)?;
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

pub fn hash_bytes(b: &[u8]) -> String { format!("{:x}", Sha256::digest(b)) }

/// What a run has to do.
#[derive(Debug, Default, PartialEq)]
pub struct Plan {
    pub upload: Vec<Local>,
    /// Files whose time changed but not their content: only the memory of their time is updated.
    pub touch: Vec<(String, u64)>,
    pub unchanged: usize,
    pub too_large: Vec<String>,
}

/// Compares the workspace with the manifest. A file with the same size and time as last run is not even read; one that
/// looks changed is hashed, and sent only if its content differs. `hash` reads a file's hash by path.
pub fn plan(locals: Vec<Local>, m: &Manifest, hash: impl Fn(&str) -> io::Result<String>) -> Plan {
    let mut p = Plan::default();
    for l in locals {
        if l.size > MAX_FILE { p.too_large.push(l.path); continue; }
        match m.files.get(&l.path) {
            Some(e) if e.size == l.size && e.mtime == l.mtime => p.unchanged += 1,
            Some(e) => match hash(&l.path) {
                Ok(h) if h == e.hash => { p.unchanged += 1; p.touch.push((l.path, l.mtime)); }
                Ok(_) => p.upload.push(l),
                Err(_) => {} // (gone since the scan)
            },
            None => p.upload.push(l),
        }
    }
    p
}

#[derive(Serialize, Clone, Copy, Debug)]
pub struct Progress { pub done: usize, pub total: usize }

#[derive(Serialize, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Summary { pub uploaded: usize, pub unchanged: usize, pub too_large: Vec<String> }

/// The drive's id for a folder, making it and the folders above it as needed.
async fn folder_id<D: Drive>(d: &D, m: &mut Manifest, dir: &str) -> Result<String, String> {
    if let Some(id) = m.folders.get(dir) { return Ok(id.clone()); }
    let id = match dir.rsplit_once('/') {
        Some((parent, name)) => { let p = Box::pin(folder_id(d, m, parent)).await?; d.ensure_folder(Some(&p), name).await? }
        None if dir.is_empty() => d.ensure_folder(None, REMOTE_ROOT).await?,
        None => { let p = Box::pin(folder_id(d, m, "")).await?; d.ensure_folder(Some(&p), dir).await? }
    };
    m.folders.insert(dir.to_string(), id.clone());
    Ok(id)
}

async fn upload_all<D: Drive>(d: &D, ws: &Path, m: &mut Manifest, plan: &Plan, on_progress: &impl Fn(Progress), save: &impl Fn(&Manifest) -> Result<(), String>) -> Result<(), String> {
    for (path, mtime) in &plan.touch { if let Some(e) = m.files.get_mut(path) { e.mtime = *mtime; } }
    let total = plan.upload.len();
    on_progress(Progress { done: 0, total });
    for (i, l) in plan.upload.iter().enumerate() {
        let Ok(bytes) = fs::read(ws.join(&l.path)) else { continue }; // (gone since the scan)
        let (dir, name) = l.path.rsplit_once('/').unwrap_or(("", &l.path));
        let parent = folder_id(d, m, dir).await?;
        let existing = m.files.get(&l.path).map(|e| e.remote_id.clone());
        let (hash, size) = (hash_bytes(&bytes), bytes.len() as u64);
        let remote_id = d.put_file(&parent, name, existing.as_deref(), bytes).await?;
        m.files.insert(l.path.clone(), Entry { hash, size, mtime: l.mtime, remote_id });
        on_progress(Progress { done: i + 1, total });
        if (i + 1) % SAVE_EVERY == 0 { save(m)?; }
    }
    Ok(())
}

/// Sends what changed. The manifest is saved whether the run finishes or stops on an error, so a retry carries on
/// with what is left rather than starting over.
pub async fn sync<D: Drive>(d: &D, ws: &Path, m: &mut Manifest, on_progress: impl Fn(Progress), save: impl Fn(&Manifest) -> Result<(), String>) -> Result<Summary, String> {
    let (root, snapshot) = (ws.to_path_buf(), m.clone());
    let plan = tauri::async_runtime::spawn_blocking(move || -> io::Result<Plan> {
        let locals = scan(&root)?;
        Ok(self::plan(locals, &snapshot, |p| Ok(hash_bytes(&fs::read(root.join(p))?))))
    }).await.map_err(|e| e.to_string())?.map_err(|e| format!("Could not read the workspace: {e}"))?;
    let run = upload_all(d, ws, m, &plan, &on_progress, &save).await;
    let saved = save(m);
    run?;
    saved?;
    Ok(Summary { uploaded: plan.upload.len(), unchanged: plan.unchanged, too_large: plan.too_large })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    /// A drive in memory: folders and files by id, and a switch that makes it fail after a number of uploads.
    #[derive(Default)]
    struct Fake { state: Mutex<FakeState>, fail_after: Mutex<Option<usize>> }
    #[derive(Default)]
    struct FakeState { next: usize, folders: HashMap<String, (Option<String>, String)>, files: HashMap<String, (String, String, Vec<u8>)>, puts: usize }
    impl Fake {
        fn puts(&self) -> usize { self.state.lock().unwrap().puts }
        /// "parent/child/name" of every file on the drive.
        fn tree(&self) -> Vec<String> {
            let s = self.state.lock().unwrap();
            let path = |mut id: String| { let mut parts = vec![]; while let Some((p, n)) = s.folders.get(&id) { parts.push(n.clone()); match p { Some(p) => id = p.clone(), None => break } } parts.reverse(); parts.join("/") };
            let mut v: Vec<_> = s.files.values().map(|(parent, name, _)| format!("{}/{name}", path(parent.clone()))).collect();
            v.sort();
            v
        }
    }
    impl Drive for Fake {
        async fn ensure_folder(&self, parent: Option<&str>, name: &str) -> Result<String, String> {
            let mut s = self.state.lock().unwrap();
            if let Some((id, _)) = s.folders.iter().find(|(_, (p, n))| p.as_deref() == parent && n == name) { return Ok(id.clone()); }
            s.next += 1;
            let id = format!("d{}", s.next);
            s.folders.insert(id.clone(), (parent.map(str::to_string), name.to_string()));
            Ok(id)
        }
        async fn put_file(&self, parent: &str, name: &str, existing: Option<&str>, bytes: Vec<u8>) -> Result<String, String> {
            if let Some(n) = *self.fail_after.lock().unwrap() { if self.puts() >= n { return Err("offline".into()); } }
            let mut s = self.state.lock().unwrap();
            s.puts += 1;
            let id = match existing { Some(id) => id.to_string(), None => { s.next += 1; format!("f{}", s.next) } };
            s.files.insert(id.clone(), (parent.to_string(), name.to_string(), bytes));
            Ok(id)
        }
    }

    fn temp(name: &str) -> std::path::PathBuf {
        let p = std::env::temp_dir().join(format!("vega-sync-{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }
    fn put(ws: &Path, rel: &str, content: &str) {
        let p = ws.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, content).unwrap();
    }
    fn run(d: &Fake, ws: &Path, m: &mut Manifest) -> Result<Summary, String> { tauri::async_runtime::block_on(sync(d, ws, m, |_| {}, |_| Ok(()))) }

    fn workspace(name: &str) -> std::path::PathBuf {
        let ws = temp(name);
        put(&ws, "settings.json", "{}");
        put(&ws, "Math/notes/Limits.md", "a");
        put(&ws, "Math/.images/abc.png", "png");
        put(&ws, ".trash/Math/old.txt", "x");
        put(&ws, "Unused images/Math/u.png", "x");
        put(&ws, "Math/notes/.Limits.md.1-2.tmp", "half");
        ws
    }

    #[test]
    fn the_first_sync_sends_everything_worth_keeping_in_its_layout() {
        let (ws, d, mut m) = (workspace("first"), Fake::default(), Manifest::default());
        let s = run(&d, &ws, &mut m).unwrap();
        assert_eq!(s, Summary { uploaded: 3, unchanged: 0, too_large: vec![] });
        assert_eq!(d.tree(), ["Vega/Math/.images/abc.png", "Vega/Math/notes/Limits.md", "Vega/settings.json"]);
    }

    #[test]
    fn a_second_sync_with_no_changes_sends_nothing() {
        let (ws, d, mut m) = (workspace("again"), Fake::default(), Manifest::default());
        run(&d, &ws, &mut m).unwrap();
        let s = run(&d, &ws, &mut m).unwrap();
        assert_eq!((s.uploaded, s.unchanged, d.puts()), (0, 3, 3));
    }

    #[test]
    fn an_edit_sends_only_that_file_and_replaces_it_on_the_drive() {
        let (ws, d, mut m) = (workspace("edit"), Fake::default(), Manifest::default());
        run(&d, &ws, &mut m).unwrap();
        let id = m.files["Math/notes/Limits.md"].remote_id.clone();
        put(&ws, "Math/notes/Limits.md", "a longer note");
        let s = run(&d, &ws, &mut m).unwrap();
        assert_eq!((s.uploaded, s.unchanged, d.puts()), (1, 2, 4));
        assert_eq!(m.files["Math/notes/Limits.md"].remote_id, id);
        assert_eq!(d.tree().len(), 3);
    }

    #[test]
    fn a_changed_time_with_the_same_content_sends_nothing() {
        let (ws, d, mut m) = (workspace("touch"), Fake::default(), Manifest::default());
        run(&d, &ws, &mut m).unwrap();
        let f = fs::File::options().write(true).open(ws.join("settings.json")).unwrap();
        f.set_modified(std::time::SystemTime::now() + std::time::Duration::from_secs(60)).unwrap();
        let s = run(&d, &ws, &mut m).unwrap();
        assert_eq!((s.uploaded, d.puts()), (0, 3));
        run(&d, &ws, &mut m).unwrap(); // (and the new time is remembered: still nothing read or sent)
        assert_eq!(d.puts(), 3);
    }

    #[test]
    fn a_failure_part_way_keeps_what_was_sent_and_a_retry_finishes_the_rest() {
        let (ws, d, mut m) = (workspace("retry"), Fake::default(), Manifest::default());
        *d.fail_after.lock().unwrap() = Some(2);
        assert_eq!(run(&d, &ws, &mut m).unwrap_err(), "offline");
        assert_eq!(m.files.len(), 2);
        *d.fail_after.lock().unwrap() = None;
        let s = run(&d, &ws, &mut m).unwrap();
        assert_eq!((s.uploaded, s.unchanged, d.puts()), (1, 2, 3));
        assert_eq!(d.tree().len(), 3);
    }

    #[test]
    fn the_manifest_is_saved_even_when_the_run_fails() {
        let (ws, d, mut m) = (workspace("saved"), Fake::default(), Manifest::default());
        *d.fail_after.lock().unwrap() = Some(1);
        let saved = Mutex::new(None);
        let r = tauri::async_runtime::block_on(sync(&d, &ws, &mut m, |_| {}, |m| { *saved.lock().unwrap() = Some(m.files.len()); Ok(()) }));
        assert!(r.is_err());
        assert_eq!(*saved.lock().unwrap(), Some(1));
    }

    #[test]
    fn deleting_a_local_file_deletes_nothing_on_the_drive() {
        let (ws, d, mut m) = (workspace("keep"), Fake::default(), Manifest::default());
        run(&d, &ws, &mut m).unwrap();
        fs::remove_file(ws.join("Math/notes/Limits.md")).unwrap();
        run(&d, &ws, &mut m).unwrap();
        assert_eq!(d.tree().len(), 3);
    }

    #[test]
    fn huge_files_are_reported_not_sent() {
        let local = vec![Local { path: "big.bin".into(), size: MAX_FILE + 1, mtime: 1 }];
        let p = plan(local, &Manifest::default(), |_| unreachable!());
        assert_eq!((p.upload.len(), p.too_large), (0, vec!["big.bin".to_string()]));
    }
}
