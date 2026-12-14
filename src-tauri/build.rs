fn main() {
    // The default modules are built into this folder (`npm run modules`); the app build wants it to exist.
    let _ = std::fs::create_dir_all("default-modules");
    tauri_build::build()
}
