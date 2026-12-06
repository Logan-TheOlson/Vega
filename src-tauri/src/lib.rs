mod files;
mod images;
mod workspace;

use std::{fs, io, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Manager};

/// Validates the JSON, then writes atomically (temp file + rename) so a crash can't corrupt data.
fn write_data(path: &Path, json: &str) -> Result<(), String> {
    serde_json::from_str::<serde_json::Value>(json).map_err(|e| e.to_string())?;
    // One write at a time, each with its own temp file, so overlapping saves can't trample each other.
    static WRITE_LOCK: Mutex<()> = Mutex::new(());
    let _guard = WRITE_LOCK.lock().unwrap_or_else(|e| e.into_inner());
    let mut name = path.file_name().map(|n| n.to_os_string()).unwrap_or_default();
    name.push(format!(".{}.tmp", std::process::id()));
    let tmp = path.with_file_name(name);
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| { let _ = fs::remove_file(&tmp); e.to_string() })
}

pub(crate) fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

/// Where the automatic daily backups are kept.
#[tauri::command]
fn backup_dir(app: AppHandle) -> Result<String, String> {
    Ok(data_dir(&app)?.join("backups").to_string_lossy().into_owned())
}

/// Saves a backup file chosen by the user (the JSON is validated first).
#[tauri::command]
fn export_backup(path: String, json: String) -> Result<(), String> {
    write_data(Path::new(&path), &json)
}

/// Reads a backup file chosen by the user. The frontend validates and upgrades it.
#[tauri::command]
fn read_backup(path: String) -> Result<String, String> {
    const MAX: u64 = 64 * 1024 * 1024;
    let p = Path::new(&path);
    if fs::metadata(p).map_err(|e| e.to_string())?.len() > MAX {
        return Err("That file is too large to be a Vega backup.".into());
    }
    fs::read_to_string(p).map_err(|e| e.to_string())
}

/// Keeps a copy of the current data (as a backup file) before an import replaces it. Each import gets its own
/// copy (the newest few are kept), so a second import can't destroy the safety copy of the first.
#[tauri::command]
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

/// Days since 1970-01-01 to a (year, month, day) civil date (Howard Hinnant's algorithm).
fn civil_from_days(days: i64) -> (i64, u32, u32) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z.rem_euclid(146_097);
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = (doy - (153 * mp + 2) / 5 + 1) as u32;
    let m = if mp < 10 { mp + 3 } else { mp - 9 } as u32;
    (yoe + era * 400 + i64::from(m <= 2), m, d)
}

fn today_utc() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let (y, m, d) = civil_from_days(secs.div_euclid(86_400));
    format!("{y:04}-{m:02}-{d:02}")
}

/// Writes `json` to `dir/vega-<date>.json` once per day and keeps only the newest `keep`.
fn backup_into(json: &str, dir: &Path, today: &str, keep: usize) -> io::Result<()> {
    if json.trim().is_empty() {
        return Ok(());
    }
    fs::create_dir_all(dir)?;
    let target = dir.join(format!("vega-{today}.json"));
    if !target.exists() {
        // Write under a temporary name first, so a half-written file is never mistaken for a backup.
        let tmp = dir.join(format!("vega-{today}.json.tmp"));
        fs::write(&tmp, json)?;
        fs::rename(&tmp, &target)?;
    }
    let mut files: Vec<_> = fs::read_dir(dir)?
        .filter_map(|e| e.ok())
        .filter(|e| {
            let n = e.file_name().to_string_lossy().into_owned();
            n.starts_with("vega-") && n.ends_with(".json")
        })
        .collect();
    files.sort_by_key(|e| e.file_name());
    for old in files.iter().take(files.len().saturating_sub(keep)) {
        let _ = fs::remove_file(old.path());
    }
    Ok(())
}

/// The built-in backups, kept in the data folder.
fn auto_backup(data_dir: &Path, json: &str, today: &str, keep: usize) -> io::Result<()> {
    backup_into(json, &data_dir.join("backups"), today, keep)
}

const EXTERNAL_KEEP: usize = 30;

fn settings_file(app: &AppHandle) -> Result<PathBuf, String> {
    Ok(data_dir(app)?.join("settings.json"))
}

/// The folder chosen for extra daily backups, if any.
fn read_backup_folder(settings: &Path) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(&fs::read_to_string(settings).ok()?).ok()?;
    v.get("backup_folder")?.as_str().filter(|s| !s.is_empty()).map(str::to_owned)
}

fn write_backup_folder(settings: &Path, folder: Option<&str>) -> Result<(), String> {
    let json = serde_json::json!({ "backup_folder": folder });
    write_data(settings, &json.to_string())
}

/// The folder where extra daily backups go (for example a synced folder), or none.
#[tauri::command]
fn get_backup_folder(app: AppHandle) -> Result<Option<String>, String> {
    Ok(read_backup_folder(&settings_file(&app)?))
}

/// Chooses (or with `None` stops using) the extra backup folder. The app then makes today's backup there.
#[tauri::command]
fn set_backup_folder(app: AppHandle, folder: Option<String>) -> Result<(), String> {
    if let Some(f) = &folder {
        fs::create_dir_all(f).map_err(|e| format!("Could not use that folder: {e}"))?;
    }
    write_backup_folder(&settings_file(&app)?, folder.as_deref())
}

/// Makes today's backups (the built-in ones and the chosen folder) from `json`, the app's current data, if they
/// are not there yet. Safe to call often.
#[tauri::command]
fn run_daily_backup(app: AppHandle, json: String) -> Result<(), String> {
    let today = today_utc();
    auto_backup(&data_dir(&app)?, &json, &today, 7).map_err(|e| format!("Automatic backup failed: {e}"))?;
    if let Some(folder) = read_backup_folder(&settings_file(&app)?) {
        backup_into(&json, Path::new(&folder), &today, EXTERNAL_KEEP)
            .map_err(|e| format!("Could not back up to {folder}: {e}"))?;
    }
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Files deleted last session are gone for good now (their Undo has long expired).
            if let Ok(ws) = workspace::workspace_dir(app.handle()) {
                files::purge_trash(&ws);
                images::move_legacy(&ws);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            workspace::read_workspace, workspace::write_workspace, workspace::read_legacy, workspace::finish_migration,
            workspace::workspace_location, workspace::set_workspace_location, workspace::move_workspace, workspace::read_settings, workspace::write_settings,
            backup_dir, get_backup_folder, set_backup_folder, run_daily_backup, export_backup, read_backup, save_pre_import,
            files::add_file, files::export_backup_files, files::import_backup_files, files::migrate_files, files::trash_file, files::restore_file, files::open_file, files::open_link, images::save_image, images::read_image, images::prune_images, images::unused_images, images::open_unused_images, images::delete_unused_images
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vega");
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_path(name: &str) -> PathBuf {
        std::env::temp_dir().join(format!("vega-test-{}-{name}", std::process::id()))
    }

    fn read_data(path: &Path) -> io::Result<String> {
        fs::read_to_string(path)
    }

    #[test]
    fn round_trips_and_leaves_no_temp_file() {
        let p = temp_path("ok.json");
        write_data(&p, r#"{"version":1}"#).unwrap();
        assert_eq!(read_data(&p).unwrap(), r#"{"version":1}"#);
        assert!(!p.with_file_name(format!("{}.{}.tmp", p.file_name().unwrap().to_string_lossy(), std::process::id())).exists());
        fs::remove_file(p).unwrap();
    }

    #[test]
    fn civil_dates_are_correct() {
        assert_eq!(civil_from_days(0), (1970, 1, 1));
        assert_eq!(civil_from_days(19_723), (2024, 1, 1));
        assert_eq!(civil_from_days(20_413), (2025, 11, 21));
        assert_eq!(civil_from_days(11_016), (2000, 2, 29));
    }

    #[test]
    fn auto_backup_writes_once_and_prunes() {
        let dir = temp_path("auto");
        fs::create_dir_all(&dir).unwrap();

        auto_backup(&dir, r#"{"version":6}"#, "2026-01-01", 3).unwrap();
        auto_backup(&dir, r#"{"version":6,"changed":true}"#, "2026-01-01", 3).unwrap(); // same day: keeps the first copy
        assert_eq!(fs::read_to_string(dir.join("backups/vega-2026-01-01.json")).unwrap(), r#"{"version":6}"#);

        for day in ["2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05"] {
            auto_backup(&dir, r#"{"version":6}"#, day, 3).unwrap();
        }
        let mut names: Vec<_> = fs::read_dir(dir.join("backups")).unwrap()
            .map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        names.sort();
        assert_eq!(names, ["vega-2026-01-03.json", "vega-2026-01-04.json", "vega-2026-01-05.json"]);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn backs_up_into_a_chosen_folder_and_prunes_only_backups() {
        let dir = temp_path("ext");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("notes.txt"), "mine").unwrap();
        for day in ["2026-01-01", "2026-01-02", "2026-01-03"] {
            backup_into(r#"{"version":6}"#, &dir, day, 2).unwrap();
        }
        let mut names: Vec<_> = fs::read_dir(&dir).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        names.sort();
        assert_eq!(names, ["notes.txt", "vega-2026-01-02.json", "vega-2026-01-03.json"]);
        assert!(!dir.join("vega-2026-01-03.json.tmp").exists());
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn backup_folder_setting_round_trips() {
        let dir = temp_path("settings");
        fs::create_dir_all(&dir).unwrap();
        let f = dir.join("settings.json");
        assert_eq!(read_backup_folder(&f), None);
        write_backup_folder(&f, Some("/tmp/x")).unwrap();
        assert_eq!(read_backup_folder(&f).as_deref(), Some("/tmp/x"));
        write_backup_folder(&f, None).unwrap();
        assert_eq!(read_backup_folder(&f), None);
        fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn auto_backup_skips_empty_data() {
        let dir = temp_path("auto-empty");
        fs::create_dir_all(&dir).unwrap();
        auto_backup(&dir, "  ", "2026-01-01", 3).unwrap();
        assert!(!dir.join("backups").exists());
        fs::remove_dir_all(dir).unwrap();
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
