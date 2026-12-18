//! Keeping a drive and the workspace in step, both ways. This is the drive-independent part: working out, for every
//! file, what to do (`decide`), doing it, and what is remembered between runs (the manifest). A drive only has to list,
//! download, make folders, put files and trash things (`Drive`).
//!
//! A file's content hash is the same on both sides (the drive reports a SHA-256 too), so "the same" is a plain compare.
//! The manifest holds the hash both sides had after the last sync; comparing each side with it says which side changed.
//! Nothing is ever lost to a sync: a file deleted on one side goes to a trash on the other (the drive's own, or the
//! workspace's `Deleted by sync` folder), and when both sides changed, the drive's version is kept beside the local one.

use serde::{Deserialize, Serialize};
use std::{collections::{BTreeSet, HashMap}, fs, future::Future, io, path::Path};

/// Files above this are left out (they are held in memory while transferring) and reported instead.
pub const MAX_FILE: u64 = 100 * 1024 * 1024;
/// The folder on the drive that holds the workspace.
pub const REMOTE_ROOT: &str = "Vega";
/// Where files the drive deleted are put here, until the user deletes them.
pub const SYNC_TRASH: &str = "Deleted by sync";
/// How many transfers between saves of the manifest, so a crash costs little.
const SAVE_EVERY: usize = 25;
/// Tries at a download that does not match its listing, and the wait between them.
const FETCH_TRIES: usize = 3;
const FETCH_WAIT: std::time::Duration = if cfg!(test) { std::time::Duration::ZERO } else { std::time::Duration::from_secs(2) };

/// What a drive puts in place of a file's hash when it gives none.
pub const UNKNOWN: &str = "unknown:";

/// What the drive holds of the workspace: its folders (`""` is the top one) and files, by `/`-separated path.
#[derive(Default, Clone, Debug)]
pub struct RemoteTree { pub folders: HashMap<String, String>, pub files: HashMap<String, Remote> }
/// One file on the drive. `hash` is its SHA-256 if the drive says (else `UNKNOWN…`). `sig` is the drive's own token
/// that changes whenever the content does (empty if it has none): a file whose `sig` is as at the last sync is
/// unchanged, so it need not be downloaded just to learn its hash.
#[derive(Clone, Debug, PartialEq)]
pub struct Remote { pub id: String, pub hash: String, pub sig: String }
/// What a drive says of a file it was just given.
pub struct Uploaded { pub id: String, pub sig: String }

/// A drive that can be read and written. Ids are the drive's own.
pub trait Drive: Send + Sync {
    /// Everything in the drive's copy of the workspace (empty if it has none yet).
    fn list(&self) -> impl Future<Output = Result<RemoteTree, String>> + Send;
    fn download(&self, id: &str) -> impl Future<Output = Result<Vec<u8>, String>> + Send;
    /// The folder `name` inside `parent` (the drive's top when `None`), made if it is not there.
    fn ensure_folder(&self, parent: Option<&str>, name: &str) -> impl Future<Output = Result<String, String>> + Send;
    /// Puts a file into `parent`: replaces `existing` if given, else makes it (or finds the one already made).
    fn put_file(&self, parent: &str, name: &str, existing: Option<&str>, bytes: Vec<u8>) -> impl Future<Output = Result<Uploaded, String>> + Send;
    /// Moves a file or folder (with what is in it) to the drive's trash. Already gone is fine.
    fn trash(&self, id: &str) -> impl Future<Output = Result<(), String>> + Send;
    fn rename(&self, id: &str, name: &str) -> impl Future<Output = Result<(), String>> + Send;
}

/// What both sides had after the last sync, for one file.
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Entry { pub hash: String, pub size: u64, pub mtime: u64, pub remote_id: String, #[serde(default)] pub remote_sig: String }

/// What is remembered of one drive. Kept on this computer, never in the workspace.
#[derive(Serialize, Deserialize, Default, Clone, Debug)]
pub struct Manifest {
    /// What the top folder on the drive is called, so a changed name can be applied to it. Empty before this was kept.
    #[serde(default)]
    pub root_name: String,
    /// The drive's folders as of the last run (`""` is the top one).
    pub folders: HashMap<String, String>,
    pub files: HashMap<String, Entry>,
}

/// The manifest kept at `path`; empty if there is none yet (or it cannot be read: then every file is compared afresh).
pub fn load_manifest(path: &Path) -> Manifest { fs::read_to_string(path).ok().and_then(|t| serde_json::from_str(&t).ok()).unwrap_or_default() }

pub fn save_manifest(path: &Path, m: &Manifest) -> Result<(), String> {
    crate::fsafe::write_atomic(path, &serde_json::to_string(m).map_err(|e| e.to_string())?).map_err(|e| format!("Could not save the sync record: {e}"))
}

#[derive(Clone, Debug, PartialEq)]
pub struct Stat { pub path: String, pub size: u64, pub mtime: u64 }
#[derive(Clone, Debug, PartialEq)]
pub struct Local { pub path: String, pub size: u64, pub mtime: u64, pub hash: String }

/// Every file worth syncing, by `/`-separated path from the workspace. Leaves out the trash, unused pictures, files the
/// drive deleted and half-written files.
pub fn scan(ws: &Path) -> io::Result<Vec<Stat>> {
    fn walk(dir: &Path, rel: &str, out: &mut Vec<Stat>) -> io::Result<()> {
        for e in fs::read_dir(dir)? {
            let e = e?;
            let kind = e.file_type()?;
            let name = e.file_name().to_string_lossy().into_owned();
            if kind.is_symlink() || (rel.is_empty() && (name == ".trash" || name == crate::pictures::UNUSED || name == SYNC_TRASH)) { continue; }
            let path = if rel.is_empty() { name.clone() } else { format!("{rel}/{name}") };
            if kind.is_dir() { walk(&e.path(), &path, out)?; continue; }
            if name.starts_with('.') && name.ends_with(".tmp") { continue; }
            let meta = e.metadata()?;
            out.push(Stat { path, size: meta.len(), mtime: mtime_of(&meta) });
        }
        Ok(())
    }
    let mut out = vec![];
    walk(ws, "", &mut out)?;
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

fn mtime_of(meta: &fs::Metadata) -> u64 {
    meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map_or(0, |d| d.as_millis() as u64)
}

pub fn hash_bytes(b: &[u8]) -> String { crate::fsafe::sha256_hex(b) }

/// A path that stays inside the workspace. The drive's names are not trusted. Deliberately allows dot-folders (unlike
/// `workspace::valid_rel`): the synced workspace may hold hidden entries such as each subject's `.images`.
pub fn safe_path(p: &str) -> bool {
    !p.is_empty() && !p.contains('\\') && p.split('/').all(|c| !c.is_empty() && c != "." && c != ".." && !c.contains('\0'))
}

/// The files with their hashes. A file with the same size and time as last run is not read: its old hash stands.
/// Files over the limit are returned apart. One that vanished since the scan is left out.
pub fn read_local(stats: Vec<Stat>, m: &Manifest, hash: impl Fn(&str) -> io::Result<String>) -> (Vec<Local>, Vec<String>) {
    let (mut files, mut too_large) = (vec![], vec![]);
    for s in stats {
        if s.size > MAX_FILE { too_large.push(s.path); continue; }
        let hash = match m.files.get(&s.path) {
            Some(e) if e.size == s.size && e.mtime == s.mtime => e.hash.clone(),
            _ => match hash(&s.path) { Ok(h) => h, Err(_) => continue },
        };
        files.push(Local { path: s.path, size: s.size, mtime: s.mtime, hash });
    }
    (files, too_large)
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Act { Nothing, Adopt, Upload, Download, Conflict, TrashRemote, TrashLocal, Forget }

/// What to do with one file, from its hash at the last sync (`base`) and now on each side (`None`: not there).
pub fn decide(base: Option<&str>, local: Option<&str>, remote: Option<&str>) -> Act {
    match (base, local, remote) {
        (None, None, None) => Act::Nothing,
        (None, Some(_), None) => Act::Upload,
        (None, None, Some(_)) => Act::Download,
        (None, Some(l), Some(r)) => if l == r { Act::Adopt } else { Act::Conflict },
        (Some(_), None, None) => Act::Forget,
        // the drive's copy is gone: that is a deletion if this side did not change since, else the changes are kept
        (Some(b), Some(l), None) => if l == b { Act::TrashLocal } else { Act::Upload },
        (Some(b), None, Some(r)) => if r == b { Act::TrashRemote } else { Act::Download },
        (Some(b), Some(l), Some(r)) => if l == r { if l == b { Act::Nothing } else { Act::Adopt } } else if l == b { Act::Download } else if r == b { Act::Upload } else { Act::Conflict },
    }
}

/// What a run has to do, file by file (in path order). Files already in step (or only needing their record updated) are counted.
#[derive(Debug, Default, PartialEq)]
pub struct Plan { pub acts: Vec<(String, Act)>, pub unchanged: usize }

pub fn plan(locals: &[Local], remote: &HashMap<String, Remote>, m: &Manifest, skip: &[String]) -> Plan {
    let local: HashMap<&str, &Local> = locals.iter().map(|l| (l.path.as_str(), l)).collect();
    let paths: BTreeSet<&str> = local.keys().copied().chain(remote.keys().map(String::as_str)).chain(m.files.keys().map(String::as_str)).filter(|p| !skip.iter().any(|s| s == p)).collect();
    let mut plan = Plan::default();
    for p in paths {
        let act = decide(m.files.get(p).map(|e| e.hash.as_str()), local.get(p).map(|l| l.hash.as_str()), remote.get(p).map(|r| r.hash.as_str()));
        match act { Act::Nothing | Act::Adopt if local.contains_key(p) => plan.unchanged += 1, Act::Nothing | Act::Adopt => {} a => plan.acts.push((p.to_string(), a)) }
    }
    plan
}

/// `Notes/Limits.md` → `Notes/Limits (conflicted copy 2026-12-15).md`, numbered if that is taken too.
pub fn conflicted_name(path: &str, date: &str, taken: impl Fn(&str) -> bool) -> String {
    let (dir, name) = path.rsplit_once('/').map_or(("", path), |(d, n)| (d, n));
    let (stem, ext) = match name.rfind('.') { Some(i) if i > 0 => name.split_at(i), _ => (name, "") };
    let join = |n: &str| if dir.is_empty() { n.to_string() } else { format!("{dir}/{n}") };
    let first = join(&format!("{stem} (conflicted copy {date}){ext}"));
    if !taken(&first) { return first; }
    (2..).map(|i| join(&format!("{stem} (conflicted copy {date} {i}){ext}"))).find(|c| !taken(c)).unwrap()
}

/// Today as `YYYY-MM-DD` (UTC).
pub fn today() -> String {
    let days = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0, |d| d.as_secs() / 86400) as i64;
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = z.rem_euclid(146097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    format!("{:04}-{:02}-{:02}", yoe + era * 400 + i64::from(m <= 2), m, d)
}

#[derive(Serialize, Clone, Copy, Debug)]
pub struct Progress { pub done: usize, pub total: usize }

#[derive(Serialize, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Summary {
    pub uploaded: usize,
    pub downloaded: usize,
    /// Files trashed on the drive because they were deleted here.
    pub removed: usize,
    /// Files moved to `Deleted by sync` because they were deleted on the drive.
    pub removed_here: usize,
    /// Files changed on both sides: the drive's version was kept beside the local one.
    pub conflicts: usize,
    pub unchanged: usize,
    pub too_large: Vec<String>,
}

/// The drive's id for a folder, making it and the folders above it as needed.
async fn folder_id<D: Drive>(d: &D, m: &mut Manifest, dir: &str) -> Result<String, String> {
    if let Some(id) = m.folders.get(dir) { return Ok(id.clone()); }
    let id = match dir.rsplit_once('/') {
        Some((parent, name)) => { let p = Box::pin(folder_id(d, m, parent)).await?; d.ensure_folder(Some(&p), name).await? }
        None if dir.is_empty() => { m.root_name = REMOTE_ROOT.into(); d.ensure_folder(None, REMOTE_ROOT).await? }
        None => { let p = Box::pin(folder_id(d, m, "")).await?; d.ensure_folder(Some(&p), dir).await? }
    };
    m.folders.insert(dir.to_string(), id.clone());
    Ok(id)
}

/// Writes a file whole or not at all, and says what its time is now.
fn write_bytes(path: &Path, bytes: &[u8]) -> io::Result<u64> {
    crate::fsafe::write_atomic(path, bytes)?;
    Ok(mtime_of(&fs::metadata(path)?))
}

/// Whether the local file is still what the scan saw (`want` is its hash then; `None` if it was not there).
fn unchanged_since(ws: &Path, rel: &str, want: Option<&str>) -> bool {
    match fs::read(ws.join(rel)) {
        Ok(b) => want == Some(hash_bytes(&b).as_str()),
        Err(e) if e.kind() == io::ErrorKind::NotFound => want.is_none(),
        Err(_) => false,
    }
}

/// Moves a file the drive deleted into `Deleted by sync`, and tidies away folders it leaves empty.
fn trash_local(ws: &Path, rel: &str) -> io::Result<()> {
    let to = ws.join(SYNC_TRASH).join(rel);
    if let Some(parent) = to.parent() { fs::create_dir_all(parent)?; }
    if to.is_dir() { fs::remove_dir_all(&to)?; }
    fs::rename(ws.join(rel), &to)?;
    let mut dir = ws.join(rel);
    while dir.pop() && dir != ws && fs::remove_dir(&dir).is_ok() {}
    Ok(())
}

struct Run<'a, D, P, S> { d: &'a D, ws: &'a Path, m: &'a mut Manifest, on_progress: &'a P, save: &'a S, done: usize, total: usize, since_save: usize, /** Files already downloaded to learn their hash. */ cache: HashMap<String, Vec<u8>> }

impl<D: Drive, P: Fn(Progress), S: Fn(&Manifest) -> Result<(), String>> Run<'_, D, P, S> {
    async fn step(&mut self) -> Result<(), String> {
        self.done += 1;
        (self.on_progress)(Progress { done: self.done, total: self.total });
        self.since_save += 1;
        if self.since_save >= SAVE_EVERY { self.since_save = 0; (self.save)(self.m)?; }
        Ok(())
    }

    async fn upload(&mut self, l: &Local, remote_id: Option<&str>) -> Result<(), String> {
        let bytes = fs::read(self.ws.join(&l.path)).map_err(|e| format!("Could not read {}: {e}", l.path))?;
        let (dir, name) = l.path.rsplit_once('/').unwrap_or(("", &l.path));
        let parent = folder_id(self.d, self.m, dir).await?;
        let existing = remote_id.map(str::to_string).or_else(|| self.m.files.get(&l.path).map(|e| e.remote_id.clone()));
        let (hash, size) = (hash_bytes(&bytes), bytes.len() as u64);
        let up = self.d.put_file(&parent, name, existing.as_deref(), bytes).await?;
        self.m.files.insert(l.path.clone(), Entry { hash, size, mtime: l.mtime, remote_id: up.id, remote_sig: up.sig });
        Ok(())
    }

    /// Fetches a file and checks it is what the drive listed. The drive's checksum can lag a fresh edit, so a mismatch
    /// is tried again a few times with a fresh listing before it is called an error. Returns the bytes.
    async fn fetch(&mut self, path: &str, first: &Remote) -> Result<Vec<u8>, String> {
        if let Some(b) = self.cache.remove(path) { return Ok(b); }
        let mut listed = first.clone();
        for attempt in 0..FETCH_TRIES {
            let bytes = self.d.download(&listed.id).await?;
            let got = hash_bytes(&bytes);
            if got == listed.hash { return Ok(bytes); }
            if attempt + 1 == FETCH_TRIES {
                let short = |h: &str| h.chars().take(8).collect::<String>();
                return Err(format!("A download of {path} did not match what Google Drive listed (listed {}, received {}). Run the sync again.", short(&listed.hash), short(&got)));
            }
            tauri::async_runtime::spawn_blocking(|| std::thread::sleep(FETCH_WAIT)).await.map_err(|e| e.to_string())?;
            if let Some(fresh) = self.d.list().await?.files.get(path) { listed = fresh.clone(); }
        }
        unreachable!("the last attempt returns")
    }
}

/// Brings the workspace and the drive in step. The manifest is saved whether the run finishes or stops on an error,
/// so a retry carries on with what is left. `today` dates conflicted copies.
pub async fn sync<D: Drive>(d: &D, ws: &Path, m: &mut Manifest, today: &str, on_progress: impl Fn(Progress), save: impl Fn(&Manifest) -> Result<(), String>) -> Result<Summary, String> {
    let mut summary = Summary::default();
    let run = run(d, ws, m, today, &on_progress, &save, &mut summary).await;
    let saved = save(m);
    run?;
    saved?;
    Ok(summary)
}

async fn run<D: Drive>(d: &D, ws: &Path, m: &mut Manifest, today: &str, on_progress: &impl Fn(Progress), save: &impl Fn(&Manifest) -> Result<(), String>, summary: &mut Summary) -> Result<(), String> {
    // The top folder keeps the name this version gives it (a drive made by another version had another).
    if let Some(id) = m.folders.get("").cloned() {
        if m.root_name != REMOTE_ROOT { d.rename(&id, REMOTE_ROOT).await?; m.root_name = REMOTE_ROOT.into(); }
    }
    let mut tree = d.list().await?;
    tree.files.retain(|p, _| safe_path(p));
    m.folders = tree.folders.clone();
    // Some files come with no checksum (as saved by a drive's own text editor, or on drives that give none): the
    // hash is the one of the last sync if the drive's change token says nothing changed, else it is read from the content.
    let mut cache = HashMap::new();
    let unknown: Vec<String> = tree.files.iter().filter(|(_, r)| r.hash.starts_with(UNKNOWN)).map(|(p, _)| p.clone()).collect();
    for path in unknown {
        let r = tree.files.get_mut(&path).expect("listed");
        // (the drive says the content is as at the last sync, so its hash is the one then)
        if let Some(e) = m.files.get(&path).filter(|e| !r.sig.is_empty() && e.remote_sig == r.sig) { r.hash = e.hash.clone(); continue; }
        let bytes = d.download(&r.id).await?;
        r.hash = hash_bytes(&bytes);
        cache.insert(path, bytes);
    }
    // A drive copy that is gone altogether is not a deletion of everything: it is sent up again.
    if tree.files.is_empty() { m.files.clear(); }

    let (root, snapshot) = (ws.to_path_buf(), m.clone());
    let (locals, too_large) = tauri::async_runtime::spawn_blocking(move || -> Result<_, String> {
        let stats = scan(&root).map_err(|e| format!("Could not read the workspace: {e}"))?;
        // A workspace that has suddenly no files (a folder not mounted, say) must not empty the drive.
        if stats.is_empty() && !snapshot.files.is_empty() { return Err("The workspace looks empty, so nothing was changed.".to_string()); }
        Ok(read_local(stats, &snapshot, |p| Ok(hash_bytes(&fs::read(root.join(p))?))))
    }).await.map_err(|e| e.to_string())??;
    summary.too_large = too_large.clone();
    let plan = plan(&locals, &tree.files, m, &too_large);
    summary.unchanged = plan.unchanged;
    let by_path: HashMap<&str, &Local> = locals.iter().map(|l| (l.path.as_str(), l)).collect();

    // Files that are the same on both sides but whose time moved: only the memory of them changes.
    for l in &locals {
        let Some(r) = tree.files.get(&l.path) else { continue };
        if r.hash == l.hash && m.files.get(&l.path).is_none_or(|e| e.hash != l.hash || e.mtime != l.mtime || e.remote_id != r.id || e.remote_sig != r.sig) {
            m.files.insert(l.path.clone(), Entry { hash: l.hash.clone(), size: l.size, mtime: l.mtime, remote_id: r.id.clone(), remote_sig: r.sig.clone() });
        }
    }

    let total = plan.acts.iter().filter(|(_, a)| matches!(a, Act::Upload | Act::Download | Act::Conflict | Act::TrashRemote | Act::TrashLocal)).count();
    on_progress(Progress { done: 0, total });
    let mut r = Run { d, ws, m, on_progress, save, done: 0, total, since_save: 0, cache };
    let mut trash_remote = vec![];
    let mut trash_here = vec![];
    for (path, act) in &plan.acts {
        let remote = tree.files.get(path);
        match act {
            Act::Upload => { r.upload(by_path[path.as_str()], remote.map(|x| x.id.as_str())).await?; summary.uploaded += 1; r.step().await?; }
            Act::Download => {
                let rem = remote.expect("a download has a drive file");
                let bytes = r.fetch(path, rem).await?;
                let seen = by_path.get(path.as_str()).map(|l| l.hash.as_str());
                let entry = {
                    // Under the workspace lock, and only if the file is still as it was scanned: else the drive's version goes beside it.
                    let _lock = crate::workspace::write_lock();
                    if unchanged_since(ws, path, seen) {
                        let mtime = write_bytes(&ws.join(path), &bytes).map_err(|e| format!("Could not write {path}: {e}"))?;
                        summary.downloaded += 1;
                        Entry { hash: hash_bytes(&bytes), size: bytes.len() as u64, mtime, remote_id: rem.id.clone(), remote_sig: rem.sig.clone() }
                    } else {
                        let copy = conflicted_name(path, today, |p| ws.join(p).exists() || tree.files.contains_key(p));
                        write_bytes(&ws.join(&copy), &bytes).map_err(|e| format!("Could not write {copy}: {e}"))?;
                        summary.conflicts += 1;
                        // The record is the drive's version, so the local edit goes up on the next run. (mtime 0: its hash is read afresh)
                        Entry { hash: hash_bytes(&bytes), size: bytes.len() as u64, mtime: 0, remote_id: rem.id.clone(), remote_sig: rem.sig.clone() }
                    }
                };
                r.m.files.insert(path.clone(), entry);
                r.step().await?;
            }
            Act::Conflict => {
                // The local version stays and goes up; the drive's version is kept beside it, so no text is lost.
                let rem = remote.expect("a conflict has a drive file");
                let bytes = r.fetch(path, rem).await?;
                {
                    let _lock = crate::workspace::write_lock();
                    let copy = conflicted_name(path, today, |p| ws.join(p).exists() || tree.files.contains_key(p));
                    write_bytes(&ws.join(&copy), &bytes).map_err(|e| format!("Could not write {copy}: {e}"))?;
                }
                r.upload(by_path[path.as_str()], Some(&rem.id)).await?;
                summary.conflicts += 1;
                r.step().await?;
            }
            Act::Forget => { r.m.files.remove(path); }
            Act::TrashRemote => trash_remote.push(path),
            Act::TrashLocal => trash_here.push(path),
            Act::Nothing | Act::Adopt => {}
        }
    }
    // Deletions come last, so a file that was moved is in its new place before the old one goes.
    for path in trash_here {
        let moved = {
            let _lock = crate::workspace::write_lock();
            // Edited since the scan: it stays, and goes up on the next run (the drive's copy is gone, its record is kept).
            let seen = by_path.get(path.as_str()).map(|l| l.hash.as_str());
            if unchanged_since(ws, path, seen) { trash_local(ws, path).map_err(|e| format!("Could not move {path} out of the workspace: {e}"))?; true } else { false }
        };
        if moved { r.m.files.remove(path); summary.removed_here += 1; }
        r.step().await?;
    }
    let mut touched = BTreeSet::new();
    for path in trash_remote {
        if let Some(e) = r.m.files.remove(path) { r.d.trash(&e.remote_id).await?; }
        let mut dir = path.as_str();
        while let Some((parent, _)) = dir.rsplit_once('/') { touched.insert(parent.to_string()); dir = parent; }
        summary.removed += 1;
        r.step().await?;
    }
    // A folder emptied by those deletions goes too, deepest first.
    for dir in touched.iter().rev() {
        let below = format!("{dir}/");
        if r.m.files.keys().any(|k| k.starts_with(&below)) { continue; }
        if let Some(id) = r.m.folders.remove(dir) { r.d.trash(&id).await?; }
        r.m.folders.retain(|k, _| !k.starts_with(&below));
    }
    Ok(())
}

#[cfg(test)]
mod tests;
