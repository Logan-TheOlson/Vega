/// Every app command. Listing them makes each need a permission (`allow-<name>`), so a window only gets the ones its
/// capability grants (`capabilities/`): the main window all of them, the `dw-*` panels (which show module-supplied HTML)
/// only the four they use. Keep this in step with `generate_handler!` in `src/lib.rs`.
const COMMANDS: &[&str] = &[
        "read_workspace",
        "write_workspace",
        "read_legacy",
        "finish_migration",
        "workspace_location",
        "set_workspace_location",
        "backup_workspace",
        "read_settings",
        "write_settings",
        "cloud_status",
        "cloud_connect",
        "cloud_connect_webdav",
        "cloud_cancel",
        "cloud_sync",
        "cloud_disconnect",
        "module_files",
        "desktop_sync",
        "desktop_content",
        "desktop_action",
        "desktop_drag",
        "desktop_show_main",
        "desktop_hide_main",
        "read_backup",
        "write_text_file",
        "save_pre_import",
        "update_check",
        "modules_index",
        "modules_install_from_index",
        "modules_docs",
        "modules_state",
        "modules_install_folder",
        "modules_set_enabled",
        "modules_uninstall",
        "modules_verify",
        "read_pdf_file",
        "slides_to_pdf",
        "add_file",
        "import_backup_files",
        "migrate_files",
        "trash_file",
        "restore_file",
        "open_file",
        "open_subject_folder",
        "open_link",
        "save_picture",
        "read_picture",
        "prune_pictures",
        "unused_pictures",
        "open_unused_pictures",
        "delete_unused_pictures",
];

fn main() {
    // The default modules are built into this folder (`npm run modules`); the app build wants it to exist.
    let _ = std::fs::create_dir_all("default-modules");
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS)))
        .expect("failed to run the tauri build script");
}
