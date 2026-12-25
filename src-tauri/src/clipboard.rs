use arboard::{Clipboard, ImageData};
use base64::Engine as _;
use serde::{Deserialize, Serialize};
use std::borrow::Cow;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::OnceLock;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use windows_sys::Win32::Foundation::HANDLE;
use windows_sys::Win32::System::DataExchange::{
    CloseClipboard, EmptyClipboard, GetClipboardData, GetClipboardSequenceNumber,
    IsClipboardFormatAvailable, OpenClipboard, RegisterClipboardFormatW, SetClipboardData,
};
use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    keybd_event, KEYEVENTF_KEYUP, VK_CONTROL, VK_V,
};
use windows_sys::Win32::UI::Shell::{DragQueryFileW, HDROP};
use windows_sys::Win32::UI::WindowsAndMessaging::{SetForegroundWindow, ShowWindow, SW_RESTORE};

use crate::store::clipboard_path;
use crate::AppState;

const MAX_ENTRIES: usize = 80;
const MAX_TEXT_CHARS: usize = 200_000;
const MAX_IMAGE_EDGE: usize = 10_000;
const MAX_IMAGE_PIXELS: usize = 40_000_000;
const CF_HDROP: u32 = 15;

static CLIP_COUNTER: AtomicU64 = AtomicU64::new(1);

fn text_kind() -> String {
    "text".to_string()
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ClipEntry {
    pub id: String,
    #[serde(default = "text_kind")]
    pub kind: String,
    #[serde(default)]
    pub text: String,
    #[serde(default)]
    pub files: Vec<String>,
    #[serde(default, rename = "imageFile")]
    pub image_file: String,
    #[serde(default)]
    pub width: u32,
    #[serde(default)]
    pub height: u32,
    #[serde(rename = "createdAt")]
    pub created_at: u64,
    pub pinned: bool,
}

#[derive(Default)]
pub struct ClipboardStore {
    pub entries: Vec<ClipEntry>,
    pub last_signature: Option<String>,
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

fn images_dir() -> PathBuf {
    let dir = crate::store::data_dir().join("clipboard-images");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn safe_image_path(name: &str) -> Option<PathBuf> {
    if name.is_empty() || name.contains(['/', '\\', '.']) {
        return None;
    }
    Some(images_dir().join(format!("{name}.png")))
}

fn image_path_for(entry: &ClipEntry) -> Option<PathBuf> {
    safe_image_path(&entry.image_file)
}

fn remove_image_for(entry: &ClipEntry) {
    if entry.kind == "image" {
        if let Some(path) = image_path_for(entry) {
            let _ = fs::remove_file(path);
        }
    }
}

pub fn load_entries() -> Vec<ClipEntry> {
    let path = clipboard_path();
    let Ok(raw) = fs::read_to_string(path) else {
        return Vec::new();
    };
    let mut entries: Vec<ClipEntry> = serde_json::from_str::<Vec<ClipEntry>>(&raw).unwrap_or_default();
    // Drop image records whose backing PNG disappeared.
    entries.retain(|entry| {
        entry.kind != "image" || image_path_for(entry).map(|p| p.exists()).unwrap_or(false)
    });
    entries
}

fn save_entries(entries: &[ClipEntry]) {
    let path = clipboard_path();
    if let Ok(bytes) = serde_json::to_vec(entries) {
        let _ = fs::write(path, bytes);
    }
}

fn fnv1a(bytes: &[u8]) -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    for b in bytes {
        hash ^= *b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn text_signature(text: &str) -> String {
    format!("t:{:x}:{}", fnv1a(text.as_bytes()), text.len())
}

fn files_signature(files: &[String]) -> String {
    format!("f:{:x}", fnv1a(files.join("\0").as_bytes()))
}

fn image_signature(image: &ImageData) -> String {
    format!(
        "i:{}x{}:{:x}",
        image.width,
        image.height,
        fnv1a(image.bytes.as_ref())
    )
}

fn emit_changed(app: &AppHandle, count: usize) {
    let _ = app.emit("clipboard://changed", serde_json::json!({ "count": count }));
}

fn prune_unpinned(entries: &mut Vec<ClipEntry>) {
    let mut unpinned_kept = 0usize;
    entries.retain(|entry| {
        if entry.pinned {
            true
        } else {
            unpinned_kept += 1;
            if unpinned_kept <= MAX_ENTRIES {
                true
            } else {
                remove_image_for(entry);
                false
            }
        }
    });
}

fn record_text(app: &AppHandle, state: &AppState, text: &str) -> bool {
    if text.is_empty() {
        return false;
    }
    let stored = truncate_text(text);
    let signature = text_signature(&stored);
    let Ok(mut store) = state.clipboard.lock() else {
        return false;
    };
    if store.last_signature.as_deref() == Some(signature.as_str()) {
        return false;
    }
    store.last_signature = Some(signature);
    let was_pinned = store
        .entries
        .iter()
        .find(|e| e.kind == "text" && e.text == stored)
        .map(|e| e.pinned)
        .unwrap_or(false);
    store.entries.retain(|e| !(e.kind == "text" && e.text == stored));
    store.entries.insert(
        0,
        ClipEntry {
            id: format!("clip-{}-{}", now_ms(), CLIP_COUNTER.fetch_add(1, Ordering::Relaxed)),
            kind: "text".into(),
            text: stored,
            files: Vec::new(),
            image_file: String::new(),
            width: 0,
            height: 0,
            created_at: now_ms(),
            pinned: was_pinned,
        },
    );
    prune_unpinned(&mut store.entries);
    save_entries(&store.entries);
    let count = store.entries.len();
    drop(store);
    emit_changed(app, count);
    true
}

fn encode_png(width: u32, height: u32, rgba: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    {
        let mut encoder = png::Encoder::new(&mut out, width, height);
        encoder.set_color(png::ColorType::Rgba);
        encoder.set_depth(png::BitDepth::Eight);
        let mut writer = encoder
            .write_header()
            .map_err(|e| format!("PNG header failed: {e}"))?;
        writer
            .write_image_data(rgba)
            .map_err(|e| format!("PNG encode failed: {e}"))?;
    }
    Ok(out)
}

fn record_image(app: &AppHandle, state: &AppState, image: ImageData<'static>) -> bool {
    if image.width == 0 || image.height == 0 {
        return false;
    }
    if image.width > MAX_IMAGE_EDGE
        || image.height > MAX_IMAGE_EDGE
        || image.width.saturating_mul(image.height) as usize > MAX_IMAGE_PIXELS
    {
        return false;
    }
    let signature = image_signature(&image);
    {
        let Ok(store) = state.clipboard.lock() else {
            return false;
        };
        if store.last_signature.as_deref() == Some(signature.as_str()) {
            return false;
        }
    }
    let Ok(png) = encode_png(image.width as u32, image.height as u32, image.bytes.as_ref()) else {
        return false;
    };
    let id = format!("clip-{}-{}", now_ms(), CLIP_COUNTER.fetch_add(1, Ordering::Relaxed));
    let file_name = id.trim_start_matches("clip-").to_string();
    let Some(path) = safe_image_path(&file_name) else {
        return false;
    };
    if fs::write(&path, png).is_err() {
        return false;
    }
    let Ok(mut store) = state.clipboard.lock() else {
        return false;
    };
    store.last_signature = Some(signature);
    store.entries.insert(
        0,
        ClipEntry {
            id,
            kind: "image".into(),
            text: String::new(),
            files: Vec::new(),
            image_file: file_name,
            width: image.width as u32,
            height: image.height as u32,
            created_at: now_ms(),
            pinned: false,
        },
    );
    prune_unpinned(&mut store.entries);
    save_entries(&store.entries);
    let count = store.entries.len();
    drop(store);
    emit_changed(app, count);
    true
}

fn record_files(app: &AppHandle, state: &AppState, files: Vec<String>) -> bool {
    if files.is_empty() {
        return false;
    }
    let signature = files_signature(&files);
    let Ok(mut store) = state.clipboard.lock() else {
        return false;
    };
    if store.last_signature.as_deref() == Some(signature.as_str()) {
        return false;
    }
    store.last_signature = Some(signature);
    store.entries.retain(|e| !(e.kind == "files" && e.files == files));
    store.entries.insert(
        0,
        ClipEntry {
            id: format!("clip-{}-{}", now_ms(), CLIP_COUNTER.fetch_add(1, Ordering::Relaxed)),
            kind: "files".into(),
            text: String::new(),
            files,
            image_file: String::new(),
            width: 0,
            height: 0,
            created_at: now_ms(),
            pinned: false,
        },
    );
    prune_unpinned(&mut store.entries);
    save_entries(&store.entries);
    let count = store.entries.len();
    drop(store);
    emit_changed(app, count);
    true
}

/* ------------------------- native clipboard formats ------------------------ */

fn registered_formats() -> (u32, u32, u32) {
    static FORMATS: OnceLock<(u32, u32, u32)> = OnceLock::new();
    *FORMATS.get_or_init(|| unsafe {
        let reg = |name: &str| -> u32 {
            let wide: Vec<u16> = name.encode_utf16().chain(std::iter::once(0)).collect();
            RegisterClipboardFormatW(wide.as_ptr())
        };
        (
            reg("ExcludeClipboardContentFromMonitorProcessing"),
            reg("CanIncludeInClipboardHistory"),
            reg("Clipboard Viewer Ignore"),
        )
    })
}

/// Apps such as password managers can mark clipboard data as excluded from
/// history/monitoring. Respect those markers so secrets never enter our store.
fn clipboard_is_sensitive() -> bool {
    let (exclude, include, viewer_ignore) = registered_formats();
    unsafe {
        if exclude != 0 && IsClipboardFormatAvailable(exclude) != 0 {
            return true;
        }
        if viewer_ignore != 0 && IsClipboardFormatAvailable(viewer_ignore) != 0 {
            return true;
        }
        if include != 0 && IsClipboardFormatAvailable(include) != 0 {
            if OpenClipboard(std::ptr::null_mut()) == 0 {
                return true; // Conservative: skip if we cannot inspect the marker.
            }
            let handle = GetClipboardData(include);
            let mut excluded = true;
            if !handle.is_null() {
                let ptr = GlobalLock(handle as _);
                if !ptr.is_null() {
                    let mut bytes = [0u8; 4];
                    std::ptr::copy_nonoverlapping(ptr as *const u8, bytes.as_mut_ptr(), 4);
                    GlobalUnlock(handle as _);
                    excluded = u32::from_ne_bytes(bytes) == 0;
                }
            }
            CloseClipboard();
            if excluded {
                return true;
            }
        }
    }
    false
}

fn read_clipboard_files() -> Vec<String> {
    unsafe {
        if IsClipboardFormatAvailable(CF_HDROP) == 0 {
            return Vec::new();
        }
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return Vec::new();
        }
        let handle = GetClipboardData(CF_HDROP);
        if handle.is_null() {
            CloseClipboard();
            return Vec::new();
        }
        let hdrop = handle as HDROP;
        let count = DragQueryFileW(hdrop, u32::MAX, std::ptr::null_mut(), 0);
        let mut out = Vec::new();
        for i in 0..count.min(200) {
            let len = DragQueryFileW(hdrop, i, std::ptr::null_mut(), 0);
            if len == 0 {
                continue;
            }
            let mut buf = vec![0u16; len as usize + 1];
            let copied = DragQueryFileW(hdrop, i, buf.as_mut_ptr(), len + 1);
            if copied > 0 {
                out.push(String::from_utf16_lossy(&buf[..copied as usize]));
            }
        }
        CloseClipboard();
        out
    }
}

fn set_clipboard_files(files: &[String]) -> Result<(), String> {
    if files.is_empty() {
        return Err("No files to copy.".into());
    }
    let mut payload: Vec<u8> = Vec::new();
    payload.extend_from_slice(&20u32.to_ne_bytes()); // DROPFILES.pFiles
    payload.extend_from_slice(&0i32.to_ne_bytes()); // pt.x
    payload.extend_from_slice(&0i32.to_ne_bytes()); // pt.y
    payload.extend_from_slice(&0i32.to_ne_bytes()); // fNC
    payload.extend_from_slice(&1i32.to_ne_bytes()); // fWide
    for path in files {
        for unit in path.encode_utf16() {
            payload.extend_from_slice(&unit.to_ne_bytes());
        }
        payload.extend_from_slice(&0u16.to_ne_bytes());
    }
    payload.extend_from_slice(&0u16.to_ne_bytes());

    unsafe {
        if OpenClipboard(std::ptr::null_mut()) == 0 {
            return Err("The clipboard is busy. Try again.".into());
        }
        let _ = EmptyClipboard();
        let hmem = GlobalAlloc(GMEM_MOVEABLE, payload.len());
        if hmem.is_null() {
            CloseClipboard();
            return Err("Could not allocate clipboard memory.".into());
        }
        let ptr = GlobalLock(hmem);
        if ptr.is_null() {
            CloseClipboard();
            return Err("Could not lock clipboard memory.".into());
        }
        std::ptr::copy_nonoverlapping(payload.as_ptr(), ptr as *mut u8, payload.len());
        GlobalUnlock(hmem);
        let ok = SetClipboardData(CF_HDROP, hmem as HANDLE);
        CloseClipboard();
        if ok.is_null() {
            return Err("Windows refused the file clipboard data.".into());
        }
    }
    Ok(())
}

/* ------------------------------- monitor ---------------------------------- */

pub fn start_monitor(app: AppHandle) {
    std::thread::spawn(move || {
        let mut clipboard: Option<Clipboard> = None;
        let mut last_seq: u32 = unsafe { GetClipboardSequenceNumber() };
        loop {
            std::thread::sleep(Duration::from_millis(180));
            let state = app.state::<AppState>();
            if !state.clipboard_enabled.load(Ordering::SeqCst) {
                last_seq = unsafe { GetClipboardSequenceNumber() };
                continue;
            }
            let seq = unsafe { GetClipboardSequenceNumber() };
            if seq == 0 || seq == last_seq {
                continue;
            }
            last_seq = seq;
            if clipboard_is_sensitive() {
                continue;
            }
            let files = read_clipboard_files();
            if !files.is_empty() {
                record_files(&app, &state, files);
                continue;
            }
            if clipboard.is_none() {
                clipboard = Clipboard::new().ok();
            }
            let Some(cb) = clipboard.as_mut() else {
                clipboard = None;
                continue;
            };
            if let Ok(text) = cb.get_text() {
                if !text.is_empty() {
                    record_text(&app, &state, &text);
                    continue;
                }
            }
            if let Ok(image) = cb.get_image() {
                record_image(&app, &state, image);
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

fn load_image_rgba(image_file: &str) -> Result<(u32, u32, Vec<u8>), String> {
    let path = safe_image_path(image_file).ok_or_else(|| "Invalid image entry.".to_string())?;
    let bytes = fs::read(&path).map_err(|_| "That clipboard image is no longer available.".to_string())?;
    let decoded = image::load_from_memory_with_format(&bytes, image::ImageFormat::Png)
        .map_err(|e| format!("Could not decode clipboard image: {e}"))?;
    let rgba = decoded.to_rgba8();
    let (w, h) = rgba.dimensions();
    Ok((w, h, rgba.into_raw()))
}

fn set_clipboard_image(image_file: &str) -> Result<(), String> {
    let (width, height, bytes) = load_image_rgba(image_file)?;
    let mut clipboard = Clipboard::new().map_err(|e| format!("Clipboard unavailable: {e}"))?;
    clipboard
        .set_image(ImageData {
            width: width as usize,
            height: height as usize,
            bytes: Cow::Owned(bytes),
        })
        .map_err(|e| format!("Could not copy image to clipboard: {e}"))
}

fn apply_entry_to_clipboard(entry: &ClipEntry) -> Result<String, String> {
    match entry.kind.as_str() {
        "image" => {
            let (_, _, bytes) = load_image_rgba(&entry.image_file)?;
            let signature = format!(
                "i:{}x{}:{:x}",
                entry.width,
                entry.height,
                fnv1a(&bytes)
            );
            set_clipboard_image(&entry.image_file)?;
            Ok(signature)
        }
        "files" => {
            set_clipboard_files(&entry.files)?;
            Ok(files_signature(&entry.files))
        }
        _ => {
            set_clipboard_text(&entry.text)?;
            Ok(text_signature(&entry.text))
        }
    }
}

fn find_entry(state: &AppState, id: &str) -> Result<ClipEntry, String> {
    state
        .clipboard
        .lock()
        .ok()
        .and_then(|store| store.entries.iter().find(|e| e.id == id).cloned())
        .ok_or_else(|| "That clipboard entry no longer exists.".to_string())
}

fn send_paste_shortcut(app: &AppHandle, state: &AppState) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    std::thread::sleep(Duration::from_millis(130));
    let prev = state.prev_hwnd.load(Ordering::SeqCst);
    if prev != 0 {
        unsafe {
            let hwnd = prev as *mut core::ffi::c_void;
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
}

/* -------------------------------- commands -------------------------------- */

#[tauri::command]
pub fn get_clipboard_history(state: State<'_, AppState>) -> Vec<ClipEntry> {
    state
        .clipboard
        .lock()
        .map(|s| s.entries.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn get_clip_entry_image(state: State<'_, AppState>, id: String) -> Result<String, String> {
    let entry = find_entry(&state, &id)?;
    if entry.kind != "image" {
        return Err("Not an image entry.".into());
    }
    let path = image_path_for(&entry).ok_or_else(|| "Invalid image entry.".to_string())?;
    let bytes = fs::read(path).map_err(|_| "That clipboard image is no longer available.".to_string())?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(format!("data:image/png;base64,{encoded}"))
}

#[tauri::command]
pub fn copy_text(app: AppHandle, state: State<'_, AppState>, text: String) -> Result<(), String> {
    set_clipboard_text(&text)?;
    record_text(&app, &state, &text);
    Ok(())
}

#[tauri::command]
pub fn paste_text(app: AppHandle, state: State<'_, AppState>, text: String) -> Result<(), String> {
    set_clipboard_text(&text)?;
    record_text(&app, &state, &text);
    send_paste_shortcut(&app, &state);
    Ok(())
}

#[tauri::command]
pub fn copy_clip_entry(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let entry = find_entry(&state, &id)?;
    let signature = apply_entry_to_clipboard(&entry)?;
    if let Ok(mut store) = state.clipboard.lock() {
        store.last_signature = Some(signature);
    }
    Ok(())
}

#[tauri::command]
pub fn paste_clip_entry(app: AppHandle, state: State<'_, AppState>, id: String) -> Result<(), String> {
    let entry = find_entry(&state, &id)?;
    let signature = apply_entry_to_clipboard(&entry)?;
    if let Ok(mut store) = state.clipboard.lock() {
        store.last_signature = Some(signature);
    }
    send_paste_shortcut(&app, &state);
    Ok(())
}

/// Read the current clipboard's plain text (used by settings import).
#[tauri::command]
pub fn read_clipboard_text() -> Result<String, String> {
    let mut clipboard = Clipboard::new().map_err(|e| format!("Clipboard unavailable: {e}"))?;
    clipboard
        .get_text()
        .map_err(|_| "The clipboard does not contain any text.".into())
}

#[tauri::command]
pub fn delete_clip_entry(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<ClipEntry>, String> {
    let mut store = state
        .clipboard
        .lock()
        .map_err(|_| "Clipboard store unavailable".to_string())?;
    let before = store.entries.len();
    store.entries.retain(|e| {
        if e.id == id {
            remove_image_for(e);
            false
        } else {
            true
        }
    });
    if store.entries.len() != before {
        save_entries(&store.entries);
    }
    let result = store.entries.clone();
    drop(store);
    emit_changed(&app, result.len());
    Ok(result)
}

#[tauri::command]
pub fn toggle_pin_clip_entry(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<Vec<ClipEntry>, String> {
    let mut store = state
        .clipboard
        .lock()
        .map_err(|_| "Clipboard store unavailable".to_string())?;
    for entry in &mut store.entries {
        if entry.id == id {
            entry.pinned = !entry.pinned;
            break;
        }
    }
    save_entries(&store.entries);
    let result = store.entries.clone();
    drop(store);
    emit_changed(&app, result.len());
    Ok(result)
}

#[tauri::command]
pub fn clear_clip_history(
    app: AppHandle,
    state: State<'_, AppState>,
    keep_pinned: bool,
) -> Result<Vec<ClipEntry>, String> {
    let mut store = state
        .clipboard
        .lock()
        .map_err(|_| "Clipboard store unavailable".to_string())?;
    if keep_pinned {
        store.entries.retain(|e| {
            if e.pinned {
                true
            } else {
                remove_image_for(e);
                false
            }
        });
    } else {
        for entry in &store.entries {
            remove_image_for(entry);
        }
        store.entries.clear();
    }
    save_entries(&store.entries);
    let result = store.entries.clone();
    drop(store);
    emit_changed(&app, result.len());
    Ok(result)
}

#[tauri::command]
pub fn set_clipboard_monitor(state: State<'_, AppState>, enabled: bool) {
    state.clipboard_enabled.store(enabled, Ordering::SeqCst);
}
