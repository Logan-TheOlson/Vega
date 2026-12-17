//! The iNiR integration's files (see docs/adr/0003-inir-file-channel.md): a Snapshot Vega writes, an Inbox the iNiR
//! widgets append to, and the widgets themselves, which Vega copies into iNiR's widgets folder on request.
//! All of it sits outside the workspace, so Cloud sync never carries it.

use std::{fs, io, path::{Path, PathBuf}};
use tauri::AppHandle;

use crate::{data_dir, workspace::write_atomic};

const SNAPSHOT: &str = "snapshot.json";
const INBOX: &str = "inbox.jsonl";
/// An inbox being applied. It stays until Vega says it is done, so a crash in between loses no tick.
const TAKING: &str = "inbox.taking";

/// The widgets Vega carries: (folder, [(file, contents)]).
const WIDGETS: &[(&str, &[(&str, &str)])] = &[
    ("vega-tasks", &[
        ("widget.json", include_str!("../inir-widgets/vega-tasks/widget.json")),
        ("VegaTasks.qml", include_str!("../inir-widgets/vega-tasks/VegaTasks.qml")),
        ("VegaTasksView.qml", include_str!("../inir-widgets/vega-tasks/VegaTasksView.qml")),
        ("IrisFace.qml", include_str!("../inir-widgets/vega-tasks/IrisFace.qml")),
        ("PrismFace.qml", include_str!("../inir-widgets/vega-tasks/PrismFace.qml")),
        ("TaskRow.qml", include_str!("../inir-widgets/vega-tasks/TaskRow.qml")),
        ("TaskList.qml", include_str!("../inir-widgets/vega-tasks/TaskList.qml")),
    ]),
    ("vega-day", &[
        ("widget.json", include_str!("../inir-widgets/vega-day/widget.json")),
        ("VegaDay.qml", include_str!("../inir-widgets/vega-day/VegaDay.qml")),
        ("VegaDayView.qml", include_str!("../inir-widgets/vega-day/VegaDayView.qml")),
        ("IrisFace.qml", include_str!("../inir-widgets/vega-day/IrisFace.qml")),
        ("PrismFace.qml", include_str!("../inir-widgets/vega-day/PrismFace.qml")),
        ("DayLine.qml", include_str!("../inir-widgets/vega-day/DayLine.qml")),
        ("DayRow.qml", include_str!("../inir-widgets/vega-day/DayRow.qml")),
    ]),
    ("vega-dates", &[
        ("widget.json", include_str!("../inir-widgets/vega-dates/widget.json")),
        ("VegaDates.qml", include_str!("../inir-widgets/vega-dates/VegaDates.qml")),
        ("VegaDatesView.qml", include_str!("../inir-widgets/vega-dates/VegaDatesView.qml")),
        ("IrisFace.qml", include_str!("../inir-widgets/vega-dates/IrisFace.qml")),
        ("PrismFace.qml", include_str!("../inir-widgets/vega-dates/PrismFace.qml")),
        ("DateRow.qml", include_str!("../inir-widgets/vega-dates/DateRow.qml")),
    ]),
];

fn channel_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let d = data_dir(app)?.join("inir");
    fs::create_dir_all(&d).map_err(|e| e.to_string())?;
    Ok(d)
}

/// iNiR's own config folder (`~/.config/inir`).
fn inir_config() -> Option<PathBuf> {
    let base = std::env::var_os("XDG_CONFIG_HOME").map(PathBuf::from).filter(|p| p.is_absolute())
        .or_else(|| std::env::var_os("HOME").map(|h| PathBuf::from(h).join(".config")))?;
    Some(base.join("inir"))
}

fn take_inbox(dir: &Path) -> io::Result<String> {
    let (inbox, taking) = (dir.join(INBOX), dir.join(TAKING));
    let mut text = fs::read_to_string(&taking).unwrap_or_default(); // left over from a crash
    if inbox.exists() {
        // A rename claims the file whole: the widgets append to a fresh inbox from then on.
        let claimed = dir.join(format!("{INBOX}.claimed"));
        fs::rename(&inbox, &claimed)?;
        if !text.is_empty() && !text.ends_with('\n') { text.push('\n'); }
        text.push_str(&fs::read_to_string(&claimed)?);
        write_atomic(&taking, &text)?;
        fs::remove_file(&claimed)?;
    }
    Ok(text)
}

/// Copies the widgets in, each pointed at `channel` (the folder this Vega writes to, which differs between builds).
fn install(widgets: &Path, channel: &Path) -> io::Result<()> {
    let channel = channel.to_string_lossy().replace('\\', "\\\\").replace('"', "\\\"");
    for (name, files) in WIDGETS {
        for (file, text) in *files { write_atomic(&widgets.join(name).join(file), &text.replace("@CHANNEL_DIR@", &channel))?; }
    }
    Ok(())
}

fn remove(widgets: &Path) -> io::Result<()> {
    for (name, _) in WIDGETS {
        match fs::remove_dir_all(widgets.join(name)) { Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e), _ => {} }
    }
    Ok(())
}

#[derive(serde::Serialize)]
pub struct InirStatus { found: bool, installed: bool }

#[tauri::command(async)]
pub fn inir_status() -> InirStatus {
    let cfg = inir_config();
    InirStatus {
        found: cfg.as_ref().is_some_and(|c| c.is_dir()),
        installed: cfg.is_some_and(|c| WIDGETS.iter().all(|(n, _)| c.join("widgets").join(n).join("widget.json").is_file())),
    }
}

#[tauri::command(async)]
pub fn inir_install_widgets(app: AppHandle) -> Result<(), String> {
    let cfg = inir_config().filter(|c| c.is_dir()).ok_or("iNiR was not found on this computer.")?;
    install(&cfg.join("widgets"), &channel_dir(&app)?).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn inir_remove_widgets() -> Result<(), String> {
    match inir_config() { Some(c) => remove(&c.join("widgets")).map_err(|e| e.to_string()), None => Ok(()) }
}

#[tauri::command(async)]
pub fn inir_write_snapshot(app: AppHandle, json: String) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(&json).map_err(|e| e.to_string())?;
    write_atomic(&channel_dir(&app)?.join(SNAPSHOT), &json).map_err(|e| e.to_string())
}

/// What the widgets have recorded since the last time (and anything an interrupted run left). Call `inir_inbox_done` once applied.
#[tauri::command(async)]
pub fn inir_take_inbox(app: AppHandle) -> Result<String, String> {
    take_inbox(&channel_dir(&app)?).map_err(|e| e.to_string())
}

#[tauri::command(async)]
pub fn inir_inbox_done(app: AppHandle) -> Result<(), String> {
    match fs::remove_file(channel_dir(&app)?.join(TAKING)) { Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.to_string()), _ => Ok(()) }
}

/// Switching the integration off: nothing of it is left behind.
#[tauri::command(async)]
pub fn inir_clear(app: AppHandle) -> Result<(), String> {
    let dir = channel_dir(&app)?;
    for f in [SNAPSHOT, INBOX, TAKING] {
        match fs::remove_file(dir.join(f)) { Err(e) if e.kind() != io::ErrorKind::NotFound => return Err(e.to_string()), _ => {} }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("vega-inir-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    #[test]
    fn every_widget_file_is_embedded() {
        for (dir, files) in WIDGETS {
            let on_disk = fs::read_dir(format!("{}/inir-widgets/{dir}", env!("CARGO_MANIFEST_DIR"))).unwrap().count();
            assert_eq!(on_disk, files.len(), "{dir}: a file in the folder is not in WIDGETS");
        }
    }

    #[test]
    fn inbox_is_claimed_whole_and_kept_until_done() {
        let d = temp("inbox");
        fs::write(d.join(INBOX), "{\"task\":\"a\"}\n").unwrap();
        assert_eq!(take_inbox(&d).unwrap(), "{\"task\":\"a\"}\n");
        assert!(!d.join(INBOX).exists());
        // Not marked done: the next call still has it, plus anything new.
        fs::write(d.join(INBOX), "{\"task\":\"b\"}\n").unwrap();
        assert_eq!(take_inbox(&d).unwrap(), "{\"task\":\"a\"}\n{\"task\":\"b\"}\n");
        fs::remove_file(d.join(TAKING)).unwrap();
        assert_eq!(take_inbox(&d).unwrap(), "");
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn widgets_install_and_remove_only_their_own_folders() {
        let w = temp("widgets");
        fs::create_dir_all(w.join("someone-elses")).unwrap();
        install(&w, Path::new("/data/app.vega.desktop.dev/inir")).unwrap();
        for (n, files) in WIDGETS { for (f, _) in *files { assert!(w.join(n).join(f).is_file()); } }
        let qml = fs::read_to_string(w.join("vega-tasks/VegaTasks.qml")).unwrap();
        assert!(qml.contains("\"/data/app.vega.desktop.dev/inir\"") && !qml.contains("@CHANNEL_DIR@"));
        remove(&w).unwrap();
        remove(&w).unwrap(); // already gone is fine
        assert!(w.join("someone-elses").is_dir() && !w.join("vega-tasks").exists());
        fs::remove_dir_all(w).unwrap();
    }

    #[test]
    fn the_widget_manifests_are_json() {
        for (_, files) in WIDGETS { for (f, t) in *files { if f.ends_with(".json") { serde_json::from_str::<serde_json::Value>(t).unwrap(); } } }
    }
}
