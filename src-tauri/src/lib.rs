mod cloud;
mod cloud_dropbox;
mod cloud_google;
mod cloud_microsoft;
mod cloud_webdav;
mod convert;
mod desktop;
mod files;
mod fsafe;
mod pictures;
mod module_files;
mod modules;
mod modules_net;
mod paths;
mod sync;
mod workspace;

use std::{fs, path::{Path, PathBuf}};
use tauri::{AppHandle, Manager};

/// Validates the JSON, then writes it atomically so a crash can't corrupt data.
fn write_data(path: &Path, json: &str) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(json).map_err(|e| e.to_string())?;
    fsafe::write_atomic(path, json).map_err(|e| e.to_string())
}

pub(crate) fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Whether `p` ends in one of `exts` (any case). The save and open dialogs only offer these, so any other file is
/// not one the user chose through them.
fn has_ext(p: &Path, exts: &[&str]) -> bool {
    p.extension().and_then(|e| e.to_str()).is_some_and(|e| exts.iter().any(|x| e.eq_ignore_ascii_case(x)))
}

/// Reads a backup (`.json`) or calendar (`.ics`) file chosen by the user. The frontend validates and upgrades it.
#[tauri::command(async)]
fn read_backup(path: String) -> Result<String, String> {
    const MAX: u64 = 64 * 1024 * 1024;
    let p = Path::new(&path);
    if !has_ext(p, &["json", "ics"]) { return Err("That is not a Vega backup or calendar file.".into()); }
    if fs::metadata(p).map_err(|e| e.to_string())?.len() > MAX {
        return Err("That file is too large to be a Vega backup.".into());
    }
    fs::read_to_string(p).map_err(|e| e.to_string())
}

/// Writes a calendar file (`.ics`) the user chose in a save dialog, whole or not at all.
#[tauri::command(async)]
fn write_text_file(path: String, text: String) -> Result<(), String> {
    let p = Path::new(&path);
    if !has_ext(p, &["ics"]) { return Err("Only calendar (.ics) files can be saved here.".into()); }
    fsafe::write_atomic(p, text).map_err(|e| e.to_string())
}

/// Keeps a copy of the current data (as a backup file) before an import replaces it. Each import gets its own
/// copy (the newest few are kept), so a second import can't destroy the safety copy of the first.
#[tauri::command(async)]
fn save_pre_import(app: AppHandle, json: String) -> Result<(), String> {
    let dir = data_dir(&app)?;
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    write_data(&dir.join(format!("vega.pre-import-{secs:012}.json")), &json)?;
    prune_pre_import(&dir, 5);
    Ok(())
}

fn prune_pre_import(dir: &Path, keep: usize) {
    let Ok(rd) = fs::read_dir(dir) else { return };
    let mut copies: Vec<_> = rd.filter_map(|e| e.ok())
        .filter(|e| { let n = e.file_name().to_string_lossy().into_owned(); n.starts_with("vega.pre-import-") && n.ends_with(".json") })
        .collect();
    copies.sort_by_key(|e| e.file_name());
    for old in copies.iter().take(copies.len().saturating_sub(keep)) { let _ = fs::remove_file(old.path()); }
}

/// A pinch on the touchpad would zoom the whole page. Stop that and hand the pinch to the app instead (as `pinch`: the
/// scale since the pinch began, and its phase), so the calendar can use it to change views.
#[cfg(target_os = "linux")]
fn pinch_to_app(app: &tauri::App) {
    use gtk::{gdk, glib::Propagation, prelude::WidgetExt};
    use tauri::Emitter;
    let Some(win) = app.get_webview_window("main") else { return };
    let handle = app.handle().clone();
    let _ = win.with_webview(move |wv| {
        wv.inner().connect_event(move |_, ev| {
            let Some(p) = ev.downcast_ref::<gdk::EventTouchpadPinch>() else { return Propagation::Proceed };
            let (x, y) = p.position();
            let _ = handle.emit("pinch", (p.scale(), p.as_ref().phase, x, y));
            Propagation::Stop
        });
    });
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(desktop::Desktop::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        // Downloaded modules are served to the app, each file checked against its recorded hash, under their own scheme.
        .register_uri_scheme_protocol("vegamod", |ctx, req| modules::respond(ctx.app_handle(), req.uri().path()))
        .setup(|app| {
            modules::manage(app)?;
            #[cfg(target_os = "linux")]
            pinch_to_app(app);
            // Files deleted last session are gone for good now (their Undo has long expired).
            if let Ok(ws) = workspace::workspace_dir(app.handle()) {
                files::purge_trash(&ws);
                pictures::move_legacy(&ws);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            workspace::read_workspace, workspace::write_workspace, workspace::read_legacy, workspace::finish_migration,
            workspace::workspace_location, workspace::set_workspace_location, workspace::backup_workspace, workspace::read_settings, workspace::write_settings,
            cloud::cloud_status, cloud::cloud_connect, cloud::cloud_connect_webdav, cloud::cloud_cancel, cloud::cloud_sync, cloud::cloud_disconnect,
            module_files::module_files,
            desktop::desktop_sync, desktop::desktop_content, desktop::desktop_action, desktop::desktop_drag, desktop::desktop_show_main, desktop::desktop_hide_main,
            read_backup, write_text_file, save_pre_import,
            modules_net::update_check, modules_net::modules_index, modules_net::modules_install_from_index,
            modules::modules_docs,
            modules::modules_state, modules::modules_install_folder, modules::modules_set_enabled, modules::modules_uninstall, modules::modules_verify,
            convert::read_pdf_file, convert::slides_to_pdf, files::add_file, files::import_backup_files, files::migrate_files, files::trash_file, files::restore_file, files::open_file, files::open_subject_folder, files::open_link, pictures::save_picture, pictures::read_picture, pictures::prune_pictures, pictures::unused_pictures, pictures::open_unused_pictures, pictures::delete_unused_pictures
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vega");
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io;

    fn temp_path(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("vega-test-{}-{name}", std::process::id()))
    }

    fn read_data(path: &Path) -> io::Result<String> {
        fs::read_to_string(path)
    }

    /// `build.rs` lists every command for the app manifest; one missing there would be callable from any window.
    #[test]
    fn the_app_manifest_lists_every_command() {
        let (lib, build) = (include_str!("lib.rs"), include_str!("../build.rs"));
        let handler = lib.split("generate_handler![").nth(1).unwrap().split("])").next().unwrap();
        for name in handler.split(',').map(|c| c.trim().rsplit("::").next().unwrap()).filter(|n| !n.is_empty()) {
            assert!(build.contains(&format!("\"{name}\"")), "{name} is missing from build.rs COMMANDS");
        }
    }

    #[test]
    fn only_dialog_file_types_can_be_read_or_written() {
        assert!(has_ext(Path::new("/x/a.ICS"), &["ics"]) && has_ext(Path::new("b.json"), &["json", "ics"]));
        assert!(!has_ext(Path::new("/home/u/.bashrc"), &["json", "ics"]) && !has_ext(Path::new("/etc/passwd"), &["ics"]));
        assert!(write_text_file("/tmp/vega-nope.sh".into(), "x".into()).is_err());
        assert!(read_backup("/etc/passwd".into()).is_err());
        let p = temp_path("cal.ics");
        write_text_file(p.to_string_lossy().into_owned(), "BEGIN".into()).unwrap();
        assert_eq!(read_backup(p.to_string_lossy().into_owned()).unwrap(), "BEGIN");
        fs::remove_file(p).unwrap();
    }

    #[test]
    fn round_trips_and_leaves_no_temp_file() {
        let p = temp_path("ok.json");
        write_data(&p, r#"{"version":1}"#).unwrap();
        assert_eq!(read_data(&p).unwrap(), r#"{"version":1}"#);
        assert!(fs::read_dir(p.parent().unwrap()).unwrap().flatten().all(|e| !e.file_name().to_string_lossy().ends_with(".tmp") || !e.file_name().to_string_lossy().contains("ok.json")));
        fs::remove_file(p).unwrap();
    }

    #[test]
    fn rejects_invalid_json_without_touching_existing_file() {
        let p = temp_path("bad.json");
        write_data(&p, "{}").unwrap();
        assert!(write_data(&p, "{nope").is_err());
        assert_eq!(read_data(&p).unwrap(), "{}");
        fs::remove_file(p).unwrap();
    }
}
