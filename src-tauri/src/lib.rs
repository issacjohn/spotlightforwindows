mod apps;
mod clipboard;
mod custom;
mod diagnostics;
mod files;
mod hotkey;
mod icons;
mod processes;
mod reminders;
mod screenshots;
mod store;
mod system;
mod updates;
mod windowing;

use serde::Serialize;
use serde_json::{json, Value};
use std::fs;
use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicIsize, AtomicU64, Ordering};
use std::sync::Mutex;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, Position, Size, State, WindowEvent,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub struct AppState {
    pub prev_hwnd: AtomicIsize,
    pub hide_on_blur: AtomicBool,
    pub clipboard_enabled: AtomicBool,
    pub quitting: AtomicBool,
    pub file_index: Mutex<files::FileIndexState>,
    pub clipboard: Mutex<clipboard::ClipboardStore>,
    pub apps: Mutex<Option<Vec<apps::AppEntry>>>,
    pub icon_cache: icons::IconCache,
    pub reminders: Mutex<Vec<reminders::Reminder>>,
    pub pending_capture: Mutex<Option<screenshots::PendingCapture>>,
    pub initial_hotkey: String,
    pub clipboard_hotkey: String,
    pub screenshot_hotkey: String,
    pub hide_guard_until: AtomicU64,
    pub focused_at: AtomicU64,
}

impl AppState {
    fn load() -> Self {
        let mut hotkey = "Win+Space".to_string();
        let mut clipboard_hotkey = "Alt+Shift+V".to_string();
        let mut screenshot_hotkey = "PrintScreen".to_string();
        let mut hide_on_blur = true;
        let mut clipboard_enabled = true;
        if let Ok(raw) = fs::read_to_string(store::store_path()) {
            if let Ok(value) = serde_json::from_str::<Value>(&raw) {
                if let Some(settings) = value.get("settings") {
                    if let Some(h) = settings.get("hotkey").and_then(|v| v.as_str()) {
                        if !h.trim().is_empty() {
                            hotkey = h.to_string();
                        }
                    }
                    if let Some(h) = settings.get("clipboardHotkey").and_then(|v| v.as_str()) {
                        clipboard_hotkey = h.to_string();
                    }
                    if let Some(h) = settings.get("screenshotHotkey").and_then(|v| v.as_str()) {
                        screenshot_hotkey = h.to_string();
                    }
                    if let Some(v) = settings.get("hideOnBlur").and_then(|v| v.as_bool()) {
                        hide_on_blur = v;
                    }
                    if let Some(v) = settings.get("clipboardEnabled").and_then(|v| v.as_bool()) {
                        clipboard_enabled = v;
                    }
                }
            }
        }
        let entries = clipboard::load_entries();
        Self {
            prev_hwnd: AtomicIsize::new(0),
            hide_on_blur: AtomicBool::new(hide_on_blur),
            clipboard_enabled: AtomicBool::new(clipboard_enabled),
            quitting: AtomicBool::new(false),
            file_index: Mutex::new(files::FileIndexState::default()),
            clipboard: Mutex::new(clipboard::ClipboardStore {
                entries,
                last_signature: None,
            }),
            apps: Mutex::new(None),
            icon_cache: icons::IconCache::default(),
            reminders: Mutex::new(reminders::load_reminders()),
            pending_capture: Mutex::new(None),
            initial_hotkey: hotkey,
            clipboard_hotkey,
            screenshot_hotkey,
            hide_guard_until: AtomicU64::new(0),
            focused_at: AtomicU64::new(0),
        }
    }
}

#[derive(Serialize)]
struct AppInfo {
    version: String,
    name: String,
    platform: String,
    #[serde(rename = "dataDir")]
    data_dir: String,
}

#[tauri::command]
fn get_app_info() -> AppInfo {
    AppInfo {
        version: env!("CARGO_PKG_VERSION").to_string(),
        name: "SpotlightForWindows".to_string(),
        platform: "windows".to_string(),
        data_dir: store::data_dir().to_string_lossy().to_string(),
    }
}

fn position_window(window: &tauri::WebviewWindow, width: f64, height: f64) -> Result<(), String> {
    // Open on the monitor that currently contains the mouse cursor, falling
    // back to the primary monitor. This makes multi-monitor setups feel native.
    let monitors = window.available_monitors().unwrap_or_default();
    let cursor = window.cursor_position().ok();
    let cursor_monitor = cursor.and_then(|c| {
        monitors.into_iter().find(|m| {
            let p = m.position();
            let s = m.size();
            c.x >= p.x as f64
                && c.x < (p.x + s.width as i32) as f64
                && c.y >= p.y as f64
                && c.y < (p.y + s.height as i32) as f64
        })
    });
    let monitor = cursor_monitor
        .or_else(|| window.primary_monitor().ok().flatten())
        .or_else(|| window.current_monitor().ok().flatten());
    let (pos, size, scale) = if let Some(monitor) = monitor {
        (
            *monitor.position(),
            *monitor.size(),
            monitor.scale_factor(),
        )
    } else {
        (
            PhysicalPosition::new(0, 0),
            tauri::PhysicalSize::new(1920u32, 1080u32),
            1.0,
        )
    };
    let mon_w = size.width as f64;
    let mon_h = size.height as f64;
    let max_logical_w = (mon_w / scale - 32.0).max(640.0);
    let max_logical_h = (mon_h / scale - 56.0).max(480.0);
    let w = width.min(max_logical_w);
    let h = height.min(max_logical_h);
    window
        .set_size(Size::Logical(LogicalSize::new(w, h)))
        .map_err(|e| format!("Could not resize window: {e}"))?;
    let phys_w = (w * scale).round() as i32;
    let phys_h = (h * scale).round() as i32;
    let x = pos.x + ((mon_w as i32 - phys_w) / 2).max(0);
    let y = pos.y + (((mon_h - phys_h as f64) * 0.16).max(0.0) as i32);
    window
        .set_position(Position::Physical(PhysicalPosition::new(x, y)))
        .map_err(|e| format!("Could not position window: {e}"))?;
    Ok(())
}

fn now_millis() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn show_launcher_window(app: &AppHandle, view: Option<&str>, section: Option<&str>) {
    // Refresh the Start Menu apps in the background whenever the launcher opens
    // so freshly installed apps appear automatically.
    apps::refresh_on_show(app);
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let state = app.state::<AppState>();
    let fg_pid = windowing::foreground_process_id();
    if fg_pid != 0 && fg_pid != std::process::id() {
        let fg = windowing::foreground_window();
        if fg != 0 {
            state.prev_hwnd.store(fg, Ordering::SeqCst);
        }
    }
    let (w, h) = match view {
        Some("settings") => (1000.0, 660.0),
        Some("help") => (920.0, 660.0),
        _ => (860.0, 600.0),
    };
    let _ = position_window(&window, w, h);
    // Guard against focus-bounce events right as the window appears.
    state.hide_guard_until.store(now_millis() + 500, Ordering::SeqCst);
    state.focused_at.store(0, Ordering::SeqCst);
    let _ = window.set_always_on_top(true);
    let _ = window.show();
    let _ = window.set_focus();
    if let Ok(hwnd) = window.hwnd() {
        windowing::force_foreground(hwnd.0);
    }
    let _ = app.emit(
        "launcher://shown",
        json!({ "view": view, "section": section }),
    );
    // Always hand the frontend the latest indexed app list when the launcher
    // opens. This covers events emitted while the webview was still booting
    // and keeps newly installed apps available without a restart.
    if let Some(apps) = app
        .state::<AppState>()
        .apps
        .lock()
        .ok()
        .and_then(|guard| guard.clone())
    {
        if !apps.is_empty() {
            let _ = app.emit("apps://changed", &apps);
        }
    }
    let retry_app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_millis(180));
        if let Some(win) = retry_app.get_webview_window("main") {
            if win.is_visible().unwrap_or(false) && !win.is_focused().unwrap_or(false) {
                let _ = win.set_focus();
                if let Ok(h) = win.hwnd() {
                    windowing::force_foreground(h.0);
                }
            }
        }
    });
}

pub fn toggle_launcher(app: &AppHandle) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if window.is_visible().unwrap_or(false) {
        let _ = window.hide();
    } else {
        show_launcher_window(app, None, None);
    }
}

#[tauri::command]
fn resize_window(app: AppHandle, width: f64, height: f64) -> Result<(), String> {
    let Some(window) = app.get_webview_window("main") else {
        return Err("Main window is unavailable".into());
    };
    position_window(&window, width, height)
}

#[tauri::command]
fn hide_window(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        window.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    let state = app.state::<AppState>();
    state.quitting.store(true, Ordering::SeqCst);
    app.exit(0);
}

#[tauri::command]
fn set_hide_on_blur(state: State<'_, AppState>, enabled: bool) {
    state.hide_on_blur.store(enabled, Ordering::SeqCst);
}

#[tauri::command]
fn open_path(path: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    if !p.exists() {
        return Err("That file or folder no longer exists.".into());
    }
    open::that(p).map_err(|e| format!("Could not open: {e}"))
}

#[tauri::command]
fn reveal_path(path: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    if !p.exists() {
        return Err("That file or folder no longer exists.".into());
    }
    Command::new("explorer.exe")
        .arg(format!("/select,{}", path))
        .spawn()
        .map_err(|e| format!("Could not open Explorer: {e}"))?;
    Ok(())
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    let trimmed = url.trim();
    let allowed = trimmed.starts_with("https://")
        || trimmed.starts_with("http://")
        || trimmed.starts_with("mailto:");
    if !allowed {
        return Err("Only web links can be opened.".into());
    }
    open::that(trimmed).map_err(|e| format!("Could not open the link: {e}"))
}

const RUN_KEY: &str = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run";
const RUN_VALUE: &str = "SpotlightForWindows";

#[tauri::command]
fn get_startup() -> bool {
    let output = Command::new("reg.exe")
        .args(["query", RUN_KEY, "/v", RUN_VALUE])
        .creation_flags(CREATE_NO_WINDOW)
        .output();
    match output {
        Ok(out) => out.status.success(),
        Err(_) => false,
    }
}

#[tauri::command]
fn set_startup(enabled: bool) -> Result<bool, String> {
    if enabled {
        let exe = std::env::current_exe().map_err(|e| format!("Could not locate the app: {e}"))?;
        let exe_path = exe.to_string_lossy();
        let value = if exe_path.contains(' ') {
            format!("\"{}\" --autostart", exe_path)
        } else {
            format!("{} --autostart", exe_path)
        };
        let output = Command::new("reg.exe")
            .args(["add", RUN_KEY, "/v", RUN_VALUE, "/t", "REG_SZ", "/d", &value, "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Could not update startup settings: {e}"))?;
        if !output.status.success() {
            return Err("Windows refused to update the startup setting.".into());
        }
    } else {
        let output = Command::new("reg.exe")
            .args(["delete", RUN_KEY, "/v", RUN_VALUE, "/f"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Could not update startup settings: {e}"))?;
        if !output.status.success() {
            // Not existing is fine.
        }
    }
    Ok(get_startup())
}

#[tauri::command]
fn list_windows() -> Result<Vec<windowing::WindowInfo>, String> {
    Ok(windowing::list_open_windows())
}

#[tauri::command]
fn focus_window(app: AppHandle, hwnd: isize) -> Result<(), String> {
    windowing::focus_window(hwnd)?;
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    Ok(())
}

#[tauri::command]
fn window_action(app: AppHandle, state: State<'_, AppState>, action: String) -> Result<(), String> {
    let target = state.prev_hwnd.load(Ordering::SeqCst);
    windowing::apply_window_action(target, &action)?;
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    Ok(())
}

fn setup_tray(app: &tauri::App) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Open SpotlightForWindows", true, None::<&str>)?;
    let clipboard = MenuItem::with_id(app, "clipboard", "Clipboard History", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "settings", "Settings", true, None::<&str>)?;
    let updates = MenuItem::with_id(app, "updates", "Check for Updates", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let menu = Menu::with_items(app, &[&show, &clipboard, &settings, &updates, &sep, &quit])?;

    let mut builder = TrayIconBuilder::with_id("main-tray")
        .tooltip("SpotlightForWindows")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_launcher_window(app, None, None),
            "clipboard" => show_launcher_window(app, Some("clipboard"), None),
            "settings" => show_launcher_window(app, Some("settings"), None),
            "updates" => show_launcher_window(app, Some("settings"), Some("updates")),
            "quit" => {
                app.state::<AppState>().quitting.store(true, Ordering::SeqCst);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                toggle_launcher(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let state = AppState::load();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _cwd| {
            if args.iter().any(|arg| arg == "--toggle") {
                toggle_launcher(app);
            } else {
                show_launcher_window(app, None, None);
            }
        }))
        .manage(state)
        .setup(|app| {
            let handle = app.handle().clone();
            setup_tray(app)?;
            clipboard::start_monitor(handle.clone());
            reminders::start_scheduler(handle.clone());
            apps::start_watcher(handle.clone());
            let (hotkey_value, clipboard_hotkey, screenshot_hotkey) = {
                let state = app.state::<AppState>();
                (
                    state.initial_hotkey.clone(),
                    state.clipboard_hotkey.clone(),
                    state.screenshot_hotkey.clone(),
                )
            };
            hotkey::install(
                handle.clone(),
                &hotkey_value,
                &clipboard_hotkey,
                &screenshot_hotkey,
            );
            store::append_log("app", &format!("SpotlightForWindows {} started", env!("CARGO_PKG_VERSION")));

            let autostart = std::env::args().any(|arg| arg == "--autostart");
            if !autostart {
                show_launcher_window(&handle, None, None);
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            // Only the launcher window should hide-on-blur and close-to-tray.
            // The screenshot overlay manages its own lifetime and closes for real.
            if window.label() != "main" {
                return;
            }
            let app = window.app_handle();
            match event {
                WindowEvent::CloseRequested { api, .. } => {
                    let state = app.state::<AppState>();
                    if !state.quitting.load(Ordering::SeqCst) {
                        api.prevent_close();
                        let _ = window.hide();
                    }
                }
                WindowEvent::Focused(true) => {
                    let state = app.state::<AppState>();
                    state.focused_at.store(now_millis(), Ordering::SeqCst);
                }
                WindowEvent::Focused(false) => {
                    let state = app.state::<AppState>();
                    let now = now_millis();
                    let guard = state.hide_guard_until.load(Ordering::SeqCst);
                    let focused_at = state.focused_at.load(Ordering::SeqCst);
                    if now < guard || focused_at == 0 || now.saturating_sub(focused_at) < 240 {
                        return;
                    }
                    if state.hide_on_blur.load(Ordering::SeqCst)
                        && window.is_visible().unwrap_or(false)
                    {
                        let _ = window.hide();
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            get_app_info,
            resize_window,
            hide_window,
            quit_app,
            set_hide_on_blur,
            open_path,
            reveal_path,
            open_url,
            get_startup,
            set_startup,
            list_windows,
            focus_window,
            window_action,
            store::load_store,
            store::save_store,
            store::log_client_error,
            apps::index_apps,
            apps::launch_app,
            icons::get_app_icon,
            icons::get_path_icon,
            custom::run_custom_command,
            diagnostics::get_diagnostics,
            files::start_file_index,
            files::get_file_index_status,
            files::search_files,
            files::open_with_path,
            files::trash_path,
            files::read_file_preview,
            clipboard::get_clipboard_history,
            clipboard::get_clip_entry_image,
            clipboard::copy_text,
            clipboard::paste_text,
            clipboard::copy_clip_entry,
            clipboard::paste_clip_entry,
            clipboard::read_clipboard_text,
            clipboard::delete_clip_entry,
            clipboard::toggle_pin_clip_entry,
            clipboard::clear_clip_history,
            clipboard::set_clipboard_monitor,
            processes::list_top_processes,
            processes::kill_process,
            reminders::add_reminder,
            reminders::list_reminders,
            reminders::cancel_reminder,
            reminders::test_notification,
            system::system_action,
            system::schedule_power,
            system::cancel_power_timer,
            system::open_settings_page,
            updates::check_for_updates,
            updates::download_update,
            updates::run_update_installer,
            hotkey::set_hotkey,
            hotkey::set_clipboard_hotkey,
            hotkey::set_screenshot_hotkey,
            screenshots::capture_screenshot,
            screenshots::get_pending_capture,
            screenshots::finish_screenshot,
            screenshots::cancel_screenshot,
        ])
        .run(tauri::generate_context!())
        .expect("error while running SpotlightForWindows");
}
