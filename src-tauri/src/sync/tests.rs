use super::*;
use std::{path::PathBuf, sync::Mutex};

/// A drive in memory: folders and files by id. `fail_after` makes it fail once that many uploads were made.
#[derive(Default)]
struct Fake { state: Mutex<FakeState>, fail_after: Mutex<Option<usize>>, corrupt: Mutex<bool>, glitch_once: Mutex<bool>, no_checksums: Mutex<bool>, with_sigs: Mutex<bool>, downloads: Mutex<usize>, edit_on_download: Mutex<Option<(PathBuf, String)>> }
#[derive(Default)]
struct FakeState { next: usize, folders: HashMap<String, (Option<String>, String)>, files: HashMap<String, (String, String, Vec<u8>)>, puts: usize, trashes: usize }

impl Fake {
    /// The drive's change token for some content, if this drive has one.
    fn sig(&self, bytes: &[u8]) -> String { if *self.with_sigs.lock().unwrap() { format!("v-{}", &hash_bytes(bytes)[..8]) } else { String::new() } }
    fn puts(&self) -> usize { self.state.lock().unwrap().puts }
    fn folder_path(s: &FakeState, mut id: String) -> String {
        let mut parts = vec![];
        while let Some((p, n)) = s.folders.get(&id) { parts.push(n.clone()); match p { Some(p) => id = p.clone(), None => break } }
        parts.reverse();
        parts.join("/")
    }
    /// "Vega/Math/notes/Limits.md" for every file on the drive.
    fn tree(&self) -> Vec<String> {
        let s = self.state.lock().unwrap();
        let mut v: Vec<_> = s.files.values().map(|(parent, name, _)| format!("{}/{name}", Self::folder_path(&s, parent.clone()))).collect();
        v.sort();
        v
    }
    fn content(&self, path: &str) -> Option<String> {
        let s = self.state.lock().unwrap();
        s.files.values().find(|(parent, name, _)| format!("{}/{name}", Self::folder_path(&s, parent.clone())) == format!("Vega/{path}")).map(|(_, _, b)| String::from_utf8_lossy(b).into_owned())
    }
    fn folder(s: &mut FakeState, parent: Option<&str>, name: &str) -> String {
        if let Some((id, _)) = s.folders.iter().find(|(_, (p, n))| p.as_deref() == parent && n == name) { return id.clone(); }
        s.next += 1;
        let id = format!("d{}", s.next);
        s.folders.insert(id.clone(), (parent.map(str::to_string), name.to_string()));
        id
    }
    /// Someone else's change on the drive: sets a file (made if need be) by workspace path.
    fn set_remote(&self, path: &str, content: &str) {
        let mut s = self.state.lock().unwrap();
        let mut parent = Self::folder(&mut s, None, REMOTE_ROOT);
        let parts: Vec<_> = path.split('/').collect();
        for dir in &parts[..parts.len() - 1] { parent = Self::folder(&mut s, Some(&parent), dir); }
        let name = parts[parts.len() - 1].to_string();
        let found = s.files.iter().find(|(_, (p, n, _))| *p == parent && *n == name).map(|(k, _)| k.clone());
        let id = found.unwrap_or_else(|| { s.next += 1; format!("f{}", s.next) });
        s.files.insert(id, (parent, name, content.as_bytes().to_vec()));
    }
    fn remove_remote(&self, path: &str) {
        let mut s = self.state.lock().unwrap();
        let (dir, name) = path.rsplit_once('/').map_or(("", path), |x| x);
        let full = format!("Vega/{}", if dir.is_empty() { String::new() } else { format!("{dir}") });
        let target = s.files.iter().find(|(_, (p, n, _))| n == name && Self::folder_path(&s, p.clone()) == full.trim_end_matches('/')).map(|(k, _)| k.clone());
        if let Some(t) = target { s.files.remove(&t); }
    }
}

impl Drive for Fake {
    async fn list(&self) -> Result<RemoteTree, String> {
        let s = self.state.lock().unwrap();
        let mut t = RemoteTree::default();
        let Some((root, _)) = s.folders.iter().find(|(_, (p, n))| p.is_none() && n == REMOTE_ROOT) else { return Ok(t) };
        let base = Self::folder_path(&s, root.clone());
        let rel = |full: String| full.strip_prefix(&base).unwrap_or("").trim_start_matches('/').to_string();
        for id in s.folders.keys() {
            let full = Self::folder_path(&s, id.clone());
            if full == base || full.starts_with(&format!("{base}/")) { t.folders.insert(rel(full), id.clone()); }
        }
        for (id, (parent, name, bytes)) in &s.files {
            let dir = rel(Self::folder_path(&s, parent.clone()));
            if t.folders.values().any(|f| f == parent) { t.files.insert(if dir.is_empty() { name.clone() } else { format!("{dir}/{name}") }, Remote { id: id.clone(), hash: if *self.no_checksums.lock().unwrap() { format!("{UNKNOWN}{id}") } else { hash_bytes(bytes) }, sig: Self::sig(&self, bytes) }); }
        }
        Ok(t)
    }
    async fn download(&self, id: &str) -> Result<Vec<u8>, String> {
        *self.downloads.lock().unwrap() += 1;
        // (a local edit landing after the scan, while the sync is busy)
        if let Some((p, text)) = self.edit_on_download.lock().unwrap().take() { fs::write(p, text).unwrap(); }
        let mut b = self.state.lock().unwrap().files.get(id).map(|f| f.2.clone()).ok_or("gone")?;
        if *self.corrupt.lock().unwrap() || std::mem::take(&mut *self.glitch_once.lock().unwrap()) { b.push(b'!'); }
        Ok(b)
    }
    async fn ensure_folder(&self, parent: Option<&str>, name: &str) -> Result<String, String> { Ok(Self::folder(&mut self.state.lock().unwrap(), parent, name)) }
    async fn put_file(&self, parent: &str, name: &str, existing: Option<&str>, bytes: Vec<u8>) -> Result<Uploaded, String> {
        if let Some(n) = *self.fail_after.lock().unwrap() { if self.puts() >= n { return Err("offline".into()); } }
        let mut s = self.state.lock().unwrap();
        s.puts += 1;
        let id = match existing { Some(id) => id.to_string(), None => { s.next += 1; format!("f{}", s.next) } };
        let sig = if *self.with_sigs.lock().unwrap() { format!("v-{}", &hash_bytes(&bytes)[..8]) } else { String::new() };
        s.files.insert(id.clone(), (parent.to_string(), name.to_string(), bytes));
        Ok(Uploaded { id, sig })
    }
    async fn trash(&self, id: &str) -> Result<(), String> {
        let mut s = self.state.lock().unwrap();
        s.trashes += 1;
        // (a folder takes what is in it along, as on the real drive)
        let mut gone = vec![id.to_string()];
        while let Some(g) = gone.pop() {
            s.files.remove(&g);
            s.folders.remove(&g);
            let kids: Vec<_> = s.folders.iter().filter(|(_, (p, _))| p.as_deref() == Some(&g)).map(|(k, _)| k.clone()).chain(s.files.iter().filter(|(_, (p, _, _))| *p == g).map(|(k, _)| k.clone())).collect();
            gone.extend(kids);
        }
        Ok(())
    }
    async fn rename(&self, id: &str, name: &str) -> Result<(), String> {
        if let Some(f) = self.state.lock().unwrap().folders.get_mut(id) { f.1 = name.to_string(); }
        Ok(())
    }
}

fn temp(name: &str) -> PathBuf {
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
fn read(ws: &Path, rel: &str) -> Option<String> { fs::read_to_string(ws.join(rel)).ok() }
fn run(d: &Fake, ws: &Path, m: &mut Manifest) -> Result<Summary, String> { tauri::async_runtime::block_on(sync(d, ws, m, "2026-12-15", |_| {}, |_| Ok(()))) }

/// A workspace with three files worth syncing and four things that are not.
fn workspace(name: &str) -> PathBuf {
    let ws = temp(name);
    put(&ws, "settings.json", "{}");
    put(&ws, "Math/notes/Limits.md", "a");
    put(&ws, "Math/.images/abc.png", "png");
    put(&ws, ".trash/Math/old.txt", "x");
    put(&ws, "Unused images/Math/u.png", "x");
    put(&ws, "Deleted by sync/old.md", "x");
    put(&ws, "Math/notes/.Limits.md.1-2.tmp", "half");
    ws
}
/// The workspace after a first sync.
fn synced(name: &str) -> (PathBuf, Fake, Manifest) {
    let (ws, d, mut m) = (workspace(name), Fake::default(), Manifest::default());
    run(&d, &ws, &mut m).unwrap();
    (ws, d, m)
}

// ---- Deciding ----

#[test]
fn decisions_follow_which_side_changed() {
    use Act::*;
    let t = [
        // base, local, remote
        (None, None, None, Nothing), (None, Some("l"), None, Upload), (None, None, Some("r"), Download),
        (None, Some("x"), Some("x"), Adopt), (None, Some("l"), Some("r"), Conflict),
        (Some("b"), None, None, Forget),
        (Some("b"), Some("b"), None, TrashLocal), (Some("b"), Some("l"), None, Upload),
        (Some("b"), None, Some("b"), TrashRemote), (Some("b"), None, Some("r"), Download),
        (Some("b"), Some("b"), Some("b"), Nothing), (Some("b"), Some("x"), Some("x"), Adopt),
        (Some("b"), Some("b"), Some("r"), Download), (Some("b"), Some("l"), Some("b"), Upload), (Some("b"), Some("l"), Some("r"), Conflict),
    ];
    for (b, l, r, want) in t { assert_eq!(decide(b, l, r), want, "base {b:?}, local {l:?}, remote {r:?}"); }
}

#[test]
fn conflicted_copies_are_named_beside_the_original_and_never_collide() {
    assert_eq!(conflicted_name("Math/Limits.md", "2026-12-15", |_| false), "Math/Limits (conflicted copy 2026-12-15).md");
    assert_eq!(conflicted_name("README", "2026-12-15", |_| false), "README (conflicted copy 2026-12-15)");
    assert_eq!(conflicted_name(".env", "2026-12-15", |_| false), ".env (conflicted copy 2026-12-15)");
    assert_eq!(conflicted_name("a.md", "d", |p| p == "a (conflicted copy d).md"), "a (conflicted copy d 2).md");
}

#[test]
fn only_paths_inside_the_workspace_are_safe() {
    for ok in ["a.md", "Math/notes/a.md", "Math/.images/x.png"] { assert!(safe_path(ok), "{ok}"); }
    for bad in ["", "../a", "a/../b", "/abs", "a//b", "a\\b", "./a"] { assert!(!safe_path(bad), "{bad}"); }
}

#[test]
fn today_is_a_date() {
    let t = today();
    assert!(t.len() == 10 && t.starts_with("20") && &t[4..5] == "-" && &t[7..8] == "-", "{t}");
}

// ---- Sending ----

#[test]
fn the_first_sync_sends_everything_worth_keeping_in_its_layout() {
    let (ws, d, mut m) = (workspace("first"), Fake::default(), Manifest::default());
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.uploaded, s.downloaded, s.unchanged), (3, 0, 0));
    assert_eq!(d.tree(), ["Vega/Math/.images/abc.png", "Vega/Math/notes/Limits.md", "Vega/settings.json"]);
}

#[test]
fn a_second_sync_with_no_changes_does_nothing() {
    let (ws, d, mut m) = synced("again");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.uploaded, s.downloaded, s.removed, s.unchanged, d.puts()), (0, 0, 0, 3, 3));
}

#[test]
fn an_edit_sends_only_that_file_and_replaces_it_on_the_drive() {
    let (ws, d, mut m) = synced("edit");
    let id = m.files["Math/notes/Limits.md"].remote_id.clone();
    put(&ws, "Math/notes/Limits.md", "a longer note");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.uploaded, s.unchanged, d.puts()), (1, 2, 4));
    assert_eq!(m.files["Math/notes/Limits.md"].remote_id, id);
    assert_eq!(d.content("Math/notes/Limits.md").unwrap(), "a longer note");
}

#[test]
fn a_changed_time_with_the_same_content_sends_nothing() {
    let (ws, d, mut m) = synced("touch");
    let f = fs::File::options().write(true).open(ws.join("settings.json")).unwrap();
    f.set_modified(std::time::SystemTime::now() + std::time::Duration::from_secs(60)).unwrap();
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.uploaded, s.unchanged, d.puts()), (0, 3, 3));
    assert_eq!(m.files["settings.json"].mtime, mtime_of(&fs::metadata(ws.join("settings.json")).unwrap())); // (remembered: not read again)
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
    let r = tauri::async_runtime::block_on(sync(&d, &ws, &mut m, "d", |_| {}, |m| { *saved.lock().unwrap() = Some(m.files.len()); Ok(()) }));
    assert!(r.is_err());
    assert_eq!(*saved.lock().unwrap(), Some(1));
}

#[test]
fn huge_files_are_reported_not_sent() {
    let (l, big) = read_local(vec![Stat { path: "big.bin".into(), size: MAX_FILE + 1, mtime: 1 }], &Manifest::default(), |_| unreachable!());
    assert_eq!((l.len(), big), (0, vec!["big.bin".to_string()]));
}

// ---- Deleting ----

#[test]
fn a_file_deleted_here_is_trashed_on_the_drive() {
    let (ws, d, mut m) = synced("del");
    fs::remove_file(ws.join("Math/notes/Limits.md")).unwrap();
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.uploaded, s.removed), (0, 1));
    assert_eq!(d.tree(), ["Vega/Math/.images/abc.png", "Vega/settings.json"]);
    assert!(!m.files.contains_key("Math/notes/Limits.md") && !m.folders.contains_key("Math/notes"));
    assert_eq!(run(&d, &ws, &mut m).unwrap().removed, 0);
}

#[test]
fn a_folder_deleted_here_goes_from_the_drive_with_its_files() {
    let (ws, d, mut m) = synced("deldir");
    fs::remove_dir_all(ws.join("Math")).unwrap();
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!(s.removed, 2);
    assert_eq!(d.tree(), ["Vega/settings.json"]);
    assert_eq!(m.files.keys().collect::<Vec<_>>(), ["settings.json"]);
    assert!(m.folders.keys().all(|k| !k.starts_with("Math")));
    assert!(d.state.lock().unwrap().folders.len() == 1);
}

#[test]
fn a_moved_file_arrives_in_its_new_place_and_leaves_the_old_one() {
    let (ws, d, mut m) = synced("move");
    fs::create_dir_all(ws.join("Math/archive")).unwrap();
    fs::rename(ws.join("Math/notes/Limits.md"), ws.join("Math/archive/Limits.md")).unwrap();
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.uploaded, s.removed), (1, 1));
    assert_eq!(d.tree(), ["Vega/Math/.images/abc.png", "Vega/Math/archive/Limits.md", "Vega/settings.json"]);
}

#[test]
fn an_empty_looking_workspace_never_empties_the_drive_or_itself() {
    let (ws, d, mut m) = synced("empty");
    fs::remove_dir_all(&ws).unwrap();
    fs::create_dir_all(&ws).unwrap();
    assert!(run(&d, &ws, &mut m).unwrap_err().contains("looks empty"));
    assert_eq!(d.tree().len(), 3);
}

#[test]
fn a_drive_made_with_another_top_folder_name_is_renamed() {
    let (ws, d, mut m) = synced("rename");
    m.root_name = ".Vega".into(); // (as kept by a version that called it that)
    d.state.lock().unwrap().folders.get_mut(&m.folders[""]).unwrap().1 = ".Vega".into();
    run(&d, &ws, &mut m).unwrap();
    assert!(d.tree().iter().all(|t| t.starts_with("Vega/")));
    assert_eq!(d.state.lock().unwrap().folders.len(), 4);
}

// ---- Receiving ----

#[test]
fn a_note_edited_on_the_drive_arrives_here() {
    let (ws, d, mut m) = synced("pull");
    d.set_remote("Math/notes/Limits.md", "edited elsewhere");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.downloaded, s.uploaded), (1, 0));
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "edited elsewhere");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.downloaded, s.uploaded, s.unchanged), (0, 0, 3)); // (and it is not sent back)
}

#[test]
fn a_new_file_on_the_drive_appears_here_with_its_folders() {
    let (ws, d, mut m) = synced("new");
    d.set_remote("Physics/notes/Waves.md", "new subject");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!(s.downloaded, 1);
    assert_eq!(read(&ws, "Physics/notes/Waves.md").unwrap(), "new subject");
}

#[test]
fn a_file_deleted_on_the_drive_is_kept_in_deleted_by_sync() {
    let (ws, d, mut m) = synced("remote-del");
    d.remove_remote("Math/notes/Limits.md");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.removed_here, s.uploaded), (1, 0));
    assert!(!ws.join("Math/notes/Limits.md").exists());
    assert_eq!(read(&ws, "Deleted by sync/Math/notes/Limits.md").unwrap(), "a");
    assert_eq!(d.tree().len(), 2); // (not sent back)
}

#[test]
fn a_change_on_both_sides_keeps_both_versions() {
    let (ws, d, mut m) = synced("conflict");
    put(&ws, "Math/notes/Limits.md", "my local edit");
    d.set_remote("Math/notes/Limits.md", "their edit");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.conflicts, s.uploaded), (1, 0));
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "my local edit");
    assert_eq!(read(&ws, "Math/notes/Limits (conflicted copy 2026-12-15).md").unwrap(), "their edit");
    assert_eq!(d.content("Math/notes/Limits.md").unwrap(), "my local edit");
    let s = run(&d, &ws, &mut m).unwrap(); // (the copy goes up as a file of its own, and nothing more happens)
    assert_eq!((s.uploaded, s.conflicts), (1, 0));
    assert_eq!(d.content("Math/notes/Limits (conflicted copy 2026-12-15).md").unwrap(), "their edit");
}

#[test]
fn an_edit_beats_a_deletion_on_the_other_side() {
    let (ws, d, mut m) = synced("edit-vs-del");
    fs::remove_file(ws.join("Math/notes/Limits.md")).unwrap();
    d.set_remote("Math/notes/Limits.md", "edited on the drive");
    run(&d, &ws, &mut m).unwrap();
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "edited on the drive"); // (brought back)

    put(&ws, "settings.json", "{\"a\":1}");
    d.remove_remote("settings.json");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!(s.uploaded, 1);
    assert_eq!(d.content("settings.json").unwrap(), "{\"a\":1}"); // (sent again)
}

#[test]
fn the_same_file_on_both_sides_without_a_record_is_adopted_not_a_conflict() {
    let (ws, d, _) = synced("adopt");
    let mut fresh = Manifest::default(); // (as on a second computer, or after the record was lost)
    let s = run(&d, &ws, &mut fresh).unwrap();
    assert_eq!((s.uploaded, s.downloaded, s.conflicts, s.unchanged, d.puts()), (0, 0, 0, 3, 3));
    assert_eq!(fresh.files.len(), 3);
}

#[test]
fn a_drive_copy_that_is_gone_is_sent_up_again_not_taken_as_a_deletion() {
    let (ws, d, mut m) = synced("gone");
    let root = m.folders[""].clone();
    tauri::async_runtime::block_on(d.trash(&root)).unwrap();
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.uploaded, s.removed_here), (3, 0));
    assert_eq!(d.tree().len(), 3);
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "a");
}

#[test]
fn a_download_that_does_not_match_the_listing_is_refused_and_writes_nothing() {
    let (ws, d, mut m) = synced("corrupt");
    d.set_remote("Math/notes/Limits.md", "new");
    *d.corrupt.lock().unwrap() = true;
    assert!(run(&d, &ws, &mut m).unwrap_err().contains("did not match"));
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "a");
}

#[test]
fn a_drive_name_that_would_leave_the_workspace_is_ignored() {
    let (ws, d, mut m) = synced("evil");
    d.set_remote("../outside.md", "x");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!(s.downloaded, 0);
    assert!(!ws.parent().unwrap().join("outside.md").exists());
}

#[test]
fn a_download_that_is_wrong_once_is_tried_again() {
    let (ws, d, mut m) = synced("glitch");
    d.set_remote("Math/notes/Limits.md", "edited on the drive");
    *d.glitch_once.lock().unwrap() = true;
    assert_eq!(run(&d, &ws, &mut m).unwrap().downloaded, 1);
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "edited on the drive");
}

#[test]
fn a_download_error_names_the_file() {
    let (ws, d, mut m) = synced("named");
    d.set_remote("Math/notes/Limits.md", "new");
    *d.corrupt.lock().unwrap() = true;
    assert!(run(&d, &ws, &mut m).unwrap_err().contains("Math/notes/Limits.md"));
}

#[test]
fn files_the_drive_lists_without_a_checksum_are_read_for_it() {
    let (ws, d, mut m) = synced("nosum");
    *d.no_checksums.lock().unwrap() = true;
    // not edited: nothing to do, and nothing written
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.downloaded, s.uploaded, s.conflicts, s.unchanged), (0, 0, 0, 3));
    // edited on the drive: it arrives, once
    d.set_remote("Math/notes/Limits.md", "saved by the drive's own editor");
    assert_eq!(run(&d, &ws, &mut m).unwrap().downloaded, 1);
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "saved by the drive's own editor");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.downloaded, s.uploaded, s.unchanged), (0, 0, 3));
    // edited on both sides: kept both
    put(&ws, "settings.json", "{\"mine\":1}");
    d.set_remote("settings.json", "theirs");
    assert_eq!(run(&d, &ws, &mut m).unwrap().conflicts, 1);
}

#[test]
fn a_drive_with_change_tokens_but_no_hashes_is_not_read_again_while_nothing_changes() {
    let (ws, d, mut m) = (workspace("sigs"), Fake::default(), Manifest::default());
    *d.with_sigs.lock().unwrap() = true;
    run(&d, &ws, &mut m).unwrap(); // (sent with tokens)
    *d.no_checksums.lock().unwrap() = true; // (from now on the drive lists no hashes, as OneDrive does)
    let before = *d.downloads.lock().unwrap();
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.downloaded, s.uploaded, s.unchanged, *d.downloads.lock().unwrap() - before), (0, 0, 3, 0));
    // edited on the drive: its token changes, so it is read, and arrives
    d.set_remote("Math/notes/Limits.md", "edited elsewhere");
    assert_eq!(run(&d, &ws, &mut m).unwrap().downloaded, 1);
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "edited elsewhere");
    // edited here: it goes up, its new token is kept, and it is not read back
    put(&ws, "settings.json", "{\"changed\":true}");
    let before = *d.downloads.lock().unwrap();
    assert_eq!(run(&d, &ws, &mut m).unwrap().uploaded, 1);
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.downloaded, s.uploaded, *d.downloads.lock().unwrap() - before), (0, 0, 0));
}

#[test]
fn an_edit_made_after_the_scan_is_not_overwritten_by_a_download() {
    let (ws, d, mut m) = synced("race-download");
    d.set_remote("Math/notes/Limits.md", "from the drive");
    *d.edit_on_download.lock().unwrap() = Some((ws.join("Math/notes/Limits.md"), "typed meanwhile".into()));
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!((s.downloaded, s.conflicts), (0, 1));
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "typed meanwhile");
    assert_eq!(read(&ws, "Math/notes/Limits (conflicted copy 2026-12-15).md").unwrap(), "from the drive");
    // the next run sends the local edit up
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!(s.uploaded, 2); // the edit, and the conflicted copy
    assert_eq!(d.content("Math/notes/Limits.md").unwrap(), "typed meanwhile");
}

#[test]
fn a_file_edited_after_the_scan_is_not_trashed_when_the_drive_deleted_it() {
    let (ws, d, mut m) = synced("race-trash");
    d.remove_remote("Math/notes/Limits.md");
    // a second remote file to download, whose download makes the edit
    d.set_remote("Other.md", "new");
    *d.edit_on_download.lock().unwrap() = Some((ws.join("Math/notes/Limits.md"), "typed meanwhile".into()));
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!(s.removed_here, 0);
    assert_eq!(read(&ws, "Math/notes/Limits.md").unwrap(), "typed meanwhile");
    let s = run(&d, &ws, &mut m).unwrap();
    assert_eq!(s.uploaded, 1);
}
