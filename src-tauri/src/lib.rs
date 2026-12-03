mod files;

use std::{fs, io, path::{Path, PathBuf}, sync::Mutex};
use tauri::{AppHandle, Manager};

fn data_file(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("vega.json"))
}

/// Reads the file, treating "doesn't exist yet" as an empty workspace.
fn read_data(path: &Path) -> io::Result<String> {
    match fs::read_to_string(path) {
        Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(String::new()),
        other => other,
    }
}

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

/// Returns the saved workspace JSON, or an empty string on first run.
#[tauri::command]
fn load_data(app: AppHandle) -> Result<String, String> {
    read_data(&data_file(&app)?).map_err(|e| e.to_string())
}

#[tauri::command]
fn save_data(app: AppHandle, json: String) -> Result<(), String> {
    write_data(&data_file(&app)?, &json)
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

/// Keeps a copy of the current data next to it before an import replaces it. Each import gets its own
/// copy (the newest few are kept), so a second import can't destroy the safety copy of the first.
#[tauri::command]
fn copy_pre_import(app: AppHandle) -> Result<(), String> {
    let file = data_file(&app)?;
    if !file.exists() { return Ok(()); }
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    fs::copy(&file, file.with_file_name(format!("vega.pre-import-{secs:012}.json"))).map_err(|e| e.to_string())?;
    prune_pre_import(&file, 5);
    Ok(())
}

fn prune_pre_import(data: &Path, keep: usize) {
    let Some(dir) = data.parent() else { return };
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

/// Copies the data file to `dir/vega-<date>.json` once per day and keeps only the newest `keep`.
fn backup_into(data: &Path, dir: &Path, today: &str, keep: usize) -> io::Result<()> {
    if fs::metadata(data).map(|m| m.len()).unwrap_or(0) == 0 {
        return Ok(());
    }
    fs::create_dir_all(dir)?;
    let target = dir.join(format!("vega-{today}.json"));
    if !target.exists() {
        // Copy under a temporary name first, so a half-written file is never mistaken for a backup.
        let tmp = dir.join(format!("vega-{today}.json.tmp"));
        fs::copy(data, &tmp)?;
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

/// The built-in backups, kept next to the data file.
fn auto_backup(data: &Path, today: &str, keep: usize) -> io::Result<()> {
    backup_into(data, &data.with_file_name("backups"), today, keep)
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

/// Chooses (or with `None` stops using) the extra backup folder. A chosen folder gets today's backup right away.
#[tauri::command]
fn set_backup_folder(app: AppHandle, folder: Option<String>) -> Result<(), String> {
    if let Some(f) = &folder {
        fs::create_dir_all(f).map_err(|e| format!("Could not use that folder: {e}"))?;
    }
    write_backup_folder(&settings_file(&app)?, folder.as_deref())?;
    run_daily_backup(app)
}

/// Makes today's backups (the built-in ones and the chosen folder) if they are not there yet. Safe to call often.
#[tauri::command]
fn run_daily_backup(app: AppHandle) -> Result<(), String> {
    let file = data_file(&app)?;
    let today = today_utc();
    auto_backup(&file, &today, 7).map_err(|e| format!("Automatic backup failed: {e}"))?;
    if let Some(folder) = read_backup_folder(&settings_file(&app)?) {
        backup_into(&file, Path::new(&folder), &today, EXTERNAL_KEEP)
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
            if let Ok(dir) = data_dir(app.handle()) {
                files::purge_trash(&dir);
            }
            // A failed backup must never stop the app from starting.
            if let Err(e) = run_daily_backup(app.handle().clone()) {
                eprintln!("{e}");
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_data, save_data, backup_dir, get_backup_folder, set_backup_folder, run_daily_backup, export_backup, read_backup, copy_pre_import,
            files::add_file, files::export_backup_files, files::import_backup_files, files::trash_file, files::restore_file, files::open_file, files::open_link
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

    #[test]
    fn missing_file_is_empty() {
        assert_eq!(read_data(&temp_path("missing.json")).unwrap(), "");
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
    fn auto_backup_copies_once_and_prunes() {
        let dir = temp_path("auto");
        fs::create_dir_all(&dir).unwrap();
        let data = dir.join("vega.json");
        fs::write(&data, r#"{"version":3}"#).unwrap();

        auto_backup(&data, "2026-01-01", 3).unwrap();
        fs::write(&data, r#"{"version":3,"changed":true}"#).unwrap();
        auto_backup(&data, "2026-01-01", 3).unwrap(); // same day: keeps the first copy
        let first = fs::read_to_string(dir.join("backups/vega-2026-01-01.json")).unwrap();
        assert_eq!(first, r#"{"version":3}"#);

        for day in ["2026-01-02", "2026-01-03", "2026-01-04", "2026-01-05"] {
            auto_backup(&data, day, 3).unwrap();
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
        let out = dir.join("sync");
        fs::create_dir_all(&out).unwrap();
        fs::write(out.join("notes.txt"), "mine").unwrap();
        let data = dir.join("vega.json");
        fs::write(&data, r#"{"version":6}"#).unwrap();
        for day in ["2026-01-01", "2026-01-02", "2026-01-03"] {
            backup_into(&data, &out, day, 2).unwrap();
        }
        let mut names: Vec<_> = fs::read_dir(&out).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        names.sort();
        assert_eq!(names, ["notes.txt", "vega-2026-01-02.json", "vega-2026-01-03.json"]);
        assert!(!out.join("vega-2026-01-03.json.tmp").exists());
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
    fn auto_backup_skips_missing_or_empty_data() {
        let dir = temp_path("auto-empty");
        fs::create_dir_all(&dir).unwrap();
        let data = dir.join("vega.json");
        auto_backup(&data, "2026-01-01", 3).unwrap();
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
