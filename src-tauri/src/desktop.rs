//! Desktop panels (the `desktop` part of the host): small frameless windows pinned behind everything else, whose content
//! a module hands over as HTML and CSS, and a tray icon so Vega can stay running with its main window closed.
//! The module decides what to draw and where; this only keeps the OS windows in step with it (`desktop_sync`).

use std::{collections::HashMap, sync::Mutex};
use serde::Deserialize;
use tauri::{
    menu::{Menu, MenuItem}, tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent,
};

const TRAY: &str = "vega-tray";
/// Windows: every window of Vega shares one WebView2 and must be made with the same arguments (see tauri.windows.conf.json,
/// which holds the same text). One renderer for all of them, instead of one more process for each widget.
#[cfg(windows)]
const BROWSER_ARGS: &str = "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection --renderer-process-limit=1";
const PREFIX: &str = "dw-";

#[derive(Deserialize, Clone, PartialEq)]
pub struct Panel { id: String, x: f64, y: f64, w: f64, h: f64, html: String, css: String }

#[derive(Default)]
pub struct Desktop(Mutex<Inner>);
#[derive(Default)]
struct Inner { keep_running: bool, panels: HashMap<String, Panel> }

fn label(id: &str) -> String { format!("{PREFIX}{id}") }
/// Ids are plain names (a window label allows little else).
fn valid(id: &str) -> bool { !id.is_empty() && id.len() <= 40 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-') }

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") { let _ = w.show(); let _ = w.unminimize(); let _ = w.set_focus(); }
}

fn tray_on(app: &AppHandle) -> Result<(), String> {
    if app.tray_by_id(TRAY).is_some() { return Ok(()); }
    let open = MenuItem::with_id(app, "open", "Open Vega", true, None::<&str>).map_err(|e| e.to_string())?;
    let quit = MenuItem::with_id(app, "quit", "Quit Vega", true, None::<&str>).map_err(|e| e.to_string())?;
    let menu = Menu::with_items(app, &[&open, &quit]).map_err(|e| e.to_string())?;
    let mut b = TrayIconBuilder::with_id(TRAY).tooltip("Vega").menu(&menu).show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id.as_ref() { "open" => show_main(app), "quit" => app.exit(0), _ => {} })
        .on_tray_icon_event(|t, e| if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e { show_main(t.app_handle()) });
    if let Some(i) = app.default_window_icon() { b = b.icon(i.clone()); }
    b.build(app).map(|_| ()).map_err(|e| e.to_string())
}

fn place(w: &WebviewWindow, p: &Panel) {
    let _ = w.set_size(LogicalSize::new(p.w, p.h));
    let _ = w.set_position(LogicalPosition::new(p.x, p.y));
}

fn open(app: &AppHandle, p: &Panel) -> Result<(), String> {
    let id = p.id.clone();
    let handle = app.clone();
    let builder = WebviewWindowBuilder::new(app, label(&p.id), WebviewUrl::App("desktop".into()));
    #[cfg(windows)]
    let builder = builder.additional_browser_args(BROWSER_ARGS);
    let win = builder
        .title("Vega widget").inner_size(p.w, p.h).position(p.x, p.y)
        .decorations(false).transparent(true).shadow(false).resizable(false).skip_taskbar(true).always_on_bottom(true).focused(false)
        .build().map_err(|e| e.to_string())?;
    // A drag by the user is told to the module (which saves it); the module's own placements are not echoed back.
    win.on_window_event(move |e| if let WindowEvent::Moved(pos) = e {
        if let Some(w) = handle.get_webview_window(&label(&id)) {
            let s = w.scale_factor().unwrap_or(1.0);
            let _ = handle.emit_to("main", "desktop:moved", (id.clone(), pos.x as f64 / s, pos.y as f64 / s));
        }
    });
    Ok(())
}

/// Makes the panels on the desktop exactly `panels`: opens new ones, closes the ones left out, moves or resizes the ones whose
/// place changed (a panel the user dragged keeps its place until the module places it elsewhere), and updates what changed in content.
#[tauri::command(async)]
pub fn desktop_sync(app: AppHandle, state: State<Desktop>, panels: Vec<Panel>, keep_running: bool) -> Result<(), String> {
    if panels.iter().any(|p| !valid(&p.id)) { return Err("A panel has no valid id.".into()); }
    let mut s = state.0.lock().map_err(|_| "busy")?;
    if keep_running { tray_on(&app)?; } else { let _ = app.remove_tray_by_id(TRAY); }
    s.keep_running = keep_running;
    let gone: Vec<String> = s.panels.keys().filter(|k| !panels.iter().any(|p| &p.id == *k)).cloned().collect();
    for id in gone {
        s.panels.remove(&id);
        if let Some(w) = app.get_webview_window(&label(&id)) { let _ = w.destroy(); }
    }
    for p in panels {
        let old = s.panels.get(&p.id).cloned();
        let win = app.get_webview_window(&label(&p.id));
        match (&old, &win) {
            (Some(o), Some(w)) => {
                if (o.x, o.y, o.w, o.h) != (p.x, p.y, p.w, p.h) { place(w, &p); }
                if o.html != p.html || o.css != p.css { let _ = w.emit("desktop:set", ()); }
            }
            _ => open(&app, &p)?,
        }
        s.panels.insert(p.id.clone(), p);
    }
    Ok(())
}

/// What a panel's window should show (it asks when it starts, and again after each `desktop:set`).
#[tauri::command]
pub fn desktop_content(state: State<Desktop>, id: String) -> Option<(String, String)> {
    state.0.lock().ok()?.panels.get(&id).map(|p| (p.html.clone(), p.css.clone()))
}

/// A click on something in a panel marked as an action: told to the module.
#[tauri::command]
pub fn desktop_action(app: AppHandle, id: String, action: String) { let _ = app.emit_to("main", "desktop:action", (id, action)); }

/// Brings the main window forward.
#[tauri::command]
pub fn desktop_show_main(app: AppHandle) { show_main(&app); }

/// Starts moving a panel with the mouse.
#[tauri::command]
pub fn desktop_drag(app: AppHandle, id: String) { if let Some(w) = app.get_webview_window(&label(&id)) { let _ = w.start_dragging(); } }

/// Called when the main window is asked to close (after its data was saved): hides it and returns true when Vega should
/// keep running in the tray, else false and the window closes.
#[tauri::command]
pub fn desktop_hide_main(app: AppHandle, state: State<Desktop>) -> bool {
    let keep = state.0.lock().map(|s| s.keep_running).unwrap_or(false);
    if keep { if let Some(w) = app.get_webview_window("main") { let _ = w.hide(); } }
    keep
}

#[cfg(test)]
mod tests {
    /// The main window (tauri.windows.conf.json) and the panels must start WebView2 with the same arguments, or the panels fail to open.
    #[test]
    fn the_windows_config_and_the_panels_use_the_same_browser_arguments() {
        let conf: serde_json::Value = serde_json::from_str(include_str!("../tauri.windows.conf.json")).unwrap();
        let args = conf["app"]["windows"][0]["additionalBrowserArgs"].as_str().expect("the main window sets its browser arguments");
        let src = include_str!("desktop.rs");
        assert!(src.contains(&format!("const BROWSER_ARGS: &str = \"{args}\";")));
    }
}
