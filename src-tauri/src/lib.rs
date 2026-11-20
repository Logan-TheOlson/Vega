use std::{fs, io, path::{Path, PathBuf}};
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
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json).map_err(|e| e.to_string())?;
    fs::rename(&tmp, path).map_err(|e| e.to_string())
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![load_data, save_data])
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
        assert!(!p.with_extension("json.tmp").exists());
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
