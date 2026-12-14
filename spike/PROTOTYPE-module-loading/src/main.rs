// PROTOTYPE, throwaway. Writes fixture modules to the app data dir, serves them through (A) the asset protocol and
// (B) a custom `vegamod` scheme that checks a SHA-256 on every read, and writes what the page found to $SPIKE_OUT.
use sha2::{Digest, Sha256};
use std::{collections::HashMap, fs, path::PathBuf, sync::Mutex};
use tauri::{http::Response, Manager};

const FILES: [(&str, &str); 3] = [
    ("figure/solo.js", include_str!("../fixtures/figure/solo.js")),
    ("figure/main.js", include_str!("../fixtures/figure/main.js")),
    ("figure/helper.js", include_str!("../fixtures/figure/helper.js")),
];
type Hashes = Mutex<HashMap<String, String>>;

fn dir(app: &tauri::AppHandle) -> PathBuf { app.path().app_data_dir().unwrap().join("modules") }
fn hex(b: &[u8]) -> String { Sha256::digest(b).iter().map(|x| format!("{x:02x}")).collect() }

#[tauri::command]
fn prepare(app: tauri::AppHandle, hashes: tauri::State<Hashes>) -> String {
    let d = dir(&app);
    let mut h = hashes.lock().unwrap();
    for (rel, body) in FILES {
        let p = d.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(&p, body).unwrap();
        h.insert(rel.to_string(), hex(body.as_bytes()));
    }
    d.to_string_lossy().into_owned()
}

#[tauri::command]
fn tamper(app: tauri::AppHandle) {
    let p = dir(&app).join("figure/main.js");
    let mut s = fs::read_to_string(&p).unwrap();
    s.push_str("\n// tampered\n");
    fs::write(p, s).unwrap();
}

#[tauri::command]
fn report(app: tauri::AppHandle, json: String) {
    if let Ok(out) = std::env::var("SPIKE_OUT") { fs::write(out, json).unwrap(); }
    app.exit(0);
}

fn main() {
    tauri::Builder::default()
        .manage(Hashes::default())
        .register_uri_scheme_protocol("vegamod", |ctx, req| {
            let app = ctx.app_handle();
            let rel = req.uri().path().trim_start_matches('/').to_string();
            let status = |c: u16, m: &str| Response::builder().status(c).header("Content-Type", "text/plain").header("Access-Control-Allow-Origin", "*").body(m.as_bytes().to_vec()).unwrap();
            let want = app.state::<Hashes>().lock().unwrap().get(&rel).cloned();
            let Some(want) = want else { return status(404, "unknown file") };
            let Ok(bytes) = fs::read(dir(app).join(&rel)) else { return status(404, "missing") };
            if hex(&bytes) != want { return status(403, "hash mismatch"); }
            Response::builder().header("Content-Type", "text/javascript").header("Access-Control-Allow-Origin", "*").body(bytes).unwrap()
        })
        .invoke_handler(tauri::generate_handler![prepare, tamper, report])
        .run(tauri::generate_context!())
        .expect("run");
}
