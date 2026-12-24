use arboard::Clipboard;
use serde::{Deserialize, Serialize};
use std::fs;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    keybd_event, KEYEVENTF_KEYUP, VK_CONTROL, VK_V,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{SetForegroundWindow, ShowWindow, SW_RESTORE};

use crate::store::clipboard_path;
use crate::AppState;

const MAX_ENTRIES: usize = 80;
const MAX_TEXT_CHARS: usize = 200_000;

static CLIP_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ClipEntry {
    pub id: String,
    pub text: String,
    #[serde(rename = "createdAt")]
    pub created_at: u64,
    pub pinned: bool,
}

#[derive(Default)]
pub struct ClipboardStore {
    pub entries: Vec<ClipEntry>,
    pub last_text: Option<String>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn truncate_text(text: &str) -> String {
    if text.chars().count() > MAX_TEXT_CHARS {
        text.chars().take(MAX_TEXT_CHARS).collect()
    } else {
        text.to_string()
    }
}

pub fn load_entries() -> Vec<ClipEntry> {
    let path = clipboard_path();
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<ClipEntry>>(&raw).unwrap_or_default()
}

fn save_entries(entries: &[ClipEntry]) {
    let path = clipboard_path();
    if let Ok(bytes) = serde_json::to_vec(entries) {
        let _ = fs::write(path, bytes);
    }
}

pub fn record_clip(app: &AppHandle, state: &AppState, text: &str) -> bool {
    if text.is_empty() {
        return false;
    }
    let stored = truncate_text(text);
    let Ok(mut store) = state.clipboard.lock() else {
        return false;
    };
    if store.last_text.as_deref() == Some(text) {
        return false;
    }
    store.last_text = Some(text.to_string());
    let was_pinned = store
        .entries
        .iter()
        .find(|e| e.text == stored)
        .map(|e| e.pinned)
        .unwrap_or(false);
    store.entries.retain(|e| e.text != stored);
    store.entries.insert(
        0,
        ClipEntry {
            id: format!("clip-{}-{}", now_ms(), CLIP_COUNTER.fetch_add(1, Ordering::Relaxed)),
            text: stored,
            created_at: now_ms(),
            pinned: was_pinned,
        },
    );
    // Keep every pinned entry; retain only the newest MAX_ENTRIES unpinned entries.
    let mut unpinned_kept = 0usize;
    store.entries.retain(|e| {
        if e.pinned {
            true
        } else {
            unpinned_kept += 1;
            unpinned_kept <= MAX_ENTRIES
        }
    });
    save_entries(&store.entries);
    let count = store.entries.len();
    drop(store);
    let _ = app.emit("clipboard://changed", serde_json::json!({ "count": count }));
    true
}

pub fn start_monitor(app: AppHandle) {
    std::thread::spawn(move || {
        let mut clipboard: Option<Clipboard> = None;
        loop {
            std::thread::sleep(Duration::from_millis(420));
            let state = app.state::<AppState>();
            if !state.clipboard_enabled.load(Ordering::SeqCst) {
                continue;
            }
            if clipboard.is_none() {
                clipboard = Clipboard::new().ok();
            }
            let Some(cb) = clipboard.as_mut() else {
                clipboard = None;
                continue;
            };
            match cb.get_text() {
                Ok(text) if !text.is_empty() => {
                    record_clip(&app, &state, &text);
                }
                Ok(_) => {}
                Err(_) => {
                    // The clipboard may be temporarily locked by another process.
                }
            }
        }
    });
}

fn set_clipboard_text(text: &str) -> Result<(), String> {
    let mut clipboard = Clipboard::new().map_err(|e| format!("Clipboard unavailable: {e}"))?;
    clipboard
        .set_text(text.to_string())
        .map_err(|e| format!("Could not copy to clipboard: {e}"))
}

#[tauri::command]
pub fn get_clipboard_history(state: State<'_, AppState>) -> Vec<ClipEntry> {
    state
        .clipboard
        .lock()
        .map(|s| s.entries.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn copy_text(app: AppHandle, state: State<'_, AppState>, text: String) -> Result<(), String> {
    set_clipboard_text(&text)?;
    record_clip(&app, &state, &text);
    Ok(())
}

#[tauri::command]
pub fn paste_text(app: AppHandle, state: State<'_, AppState>, text: String) -> Result<(), String> {
    set_clipboard_text(&text)?;
    record_clip(&app, &state, &text);

    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    std::thread::sleep(Duration::from_millis(130));

    let prev = state.prev_hwnd.load(Ordering::SeqCst);
    if prev != 0 {
        unsafe {
            let hwnd = prev as *mut core::ffi::c_void;
            // Restore and focus the previously active window before pasting.
            let _ = ShowWindow(hwnd, SW_RESTORE);
            let _ = SetForegroundWindow(hwnd);
        }
        std::thread::sleep(Duration::from_millis(70));
    }

    unsafe {
        keybd_event(VK_CONTROL as u8, 0, 0, 0);
        std::thread::sleep(Duration::from_millis(15));
        keybd_event(VK_V as u8, 0, 0, 0);
        std::thread::sleep(Duration::from_millis(15));
        keybd_event(VK_V as u8, 0, KEYEVENTF_KEYUP, 0);
        std::thread::sleep(Duration::from_millis(15));
        keybd_event(VK_CONTROL as u8, 0, KEYEVENTF_KEYUP, 0);
    }
    Ok(())
}

#[tauri::command]
pub fn delete_clip_entry(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<ClipEntry>, String> {
    let mut store = state.clipboard.lock().map_err(|_| "Clipboard store unavailable".to_string())?;
    store.entries.retain(|e| e.id != id);
    save_entries(&store.entries);
    let result = store.entries.clone();
    drop(store);
    let _ = app.emit("clipboard://changed", serde_json::json!({ "count": result.len() }));
    Ok(result)
}

#[tauri::command]
pub fn toggle_pin_clip_entry(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<ClipEntry>, String> {
    let mut store = state.clipboard.lock().map_err(|_| "Clipboard store unavailable".to_string())?;
    for entry in &mut store.entries {
        if entry.id == id {
            entry.pinned = !entry.pinned;
            break;
        }
    }
    save_entries(&store.entries);
    let result = store.entries.clone();
    drop(store);
    let _ = app.emit("clipboard://changed", serde_json::json!({ "count": result.len() }));
    Ok(result)
}

#[tauri::command]
pub fn clear_clip_history(
    app: AppHandle,
    state: State<'_, AppState>,
    keep_pinned: bool,
) -> Result<Vec<ClipEntry>, String> {
    let mut store = state.clipboard.lock().map_err(|_| "Clipboard store unavailable".to_string())?;
    if keep_pinned {
        store.entries.retain(|e| e.pinned);
    } else {
        store.entries.clear();
    }
    save_entries(&store.entries);
    let result = store.entries.clone();
    drop(store);
    let _ = app.emit("clipboard://changed", serde_json::json!({ "count": result.len() }));
    Ok(result)
}

#[tauri::command]
pub fn set_clipboard_monitor(state: State<'_, AppState>, enabled: bool) {
    state.clipboard_enabled.store(enabled, Ordering::SeqCst);
}
