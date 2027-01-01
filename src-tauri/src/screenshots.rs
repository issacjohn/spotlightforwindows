use arboard::{Clipboard, ImageData};
use base64::Engine as _;
use serde::Serialize;
use std::borrow::Cow;
use std::ffi::c_void;
use std::fs;
use std::mem::size_of;
use std::path::PathBuf;
use std::sync::atomic::Ordering;
use std::time::Duration;
use tauri::{
    AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Position, Size, State, WebviewUrl,
    WebviewWindowBuilder,
};
use windows_sys::Win32::Foundation::{HWND, RECT, SYSTEMTIME};
use windows_sys::Win32::Graphics::Gdi::{
    BitBlt, CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetDC, ReleaseDC,
    SelectObject, BITMAPINFO, BITMAPINFOHEADER, BI_RGB, CAPTUREBLT, DIB_RGB_COLORS, SRCCOPY,
};
use windows_sys::Win32::System::SystemInformation::GetLocalTime;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    GetSystemMetrics, GetWindowRect, IsIconic, IsWindow, SetForegroundWindow, ShowWindow,
    SM_CXVIRTUALSCREEN, SM_CYVIRTUALSCREEN, SM_XVIRTUALSCREEN, SM_YVIRTUALSCREEN, SW_RESTORE,
};

use crate::AppState;

const OVERLAY_LABEL: &str = "screenshot";

#[derive(Clone)]
pub struct PendingCapture {
    pub png: Vec<u8>,
    pub width: u32,
    pub height: u32,
}

#[derive(Serialize)]
pub struct PendingCapturePayload {
    #[serde(rename = "dataUrl")]
    pub data_url: String,
    pub width: u32,
    pub height: u32,
}

struct Capture {
    width: i32,
    height: i32,
    bgra: Vec<u8>,
}

fn virtual_screen_bounds() -> (i32, i32, i32, i32) {
    unsafe {
        let x = GetSystemMetrics(SM_XVIRTUALSCREEN);
        let y = GetSystemMetrics(SM_YVIRTUALSCREEN);
        let w = GetSystemMetrics(SM_CXVIRTUALSCREEN).max(1);
        let h = GetSystemMetrics(SM_CYVIRTUALSCREEN).max(1);
        (x, y, w, h)
    }
}

fn capture_rect(x: i32, y: i32, width: i32, height: i32) -> Result<Capture, String> {
    if width <= 0 || height <= 0 {
        return Err("The capture area is empty.".into());
    }
    if width > 32_000 || height > 32_000 {
        return Err("The capture area is too large.".into());
    }
    unsafe {
        let screen = GetDC(std::ptr::null_mut());
        if screen.is_null() {
            return Err("Could not access the screen for capture.".into());
        }
        let mem = CreateCompatibleDC(screen);
        if mem.is_null() {
            ReleaseDC(std::ptr::null_mut(), screen);
            return Err("Could not create a capture device context.".into());
        }
        let mut bmi = BITMAPINFO::default();
        bmi.bmiHeader = BITMAPINFOHEADER {
            biSize: size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: width,
            biHeight: -height,
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB,
            ..Default::default()
        };
        let mut bits: *mut c_void = std::ptr::null_mut();
        let bitmap = CreateDIBSection(
            mem,
            &bmi,
            DIB_RGB_COLORS,
            &mut bits,
            std::ptr::null_mut(),
            0,
        );
        if bitmap.is_null() || bits.is_null() {
            let _ = DeleteDC(mem);
            ReleaseDC(std::ptr::null_mut(), screen);
            return Err("Could not allocate the screenshot bitmap.".into());
        }
        let old = SelectObject(mem, bitmap);
        let ok = BitBlt(
            mem,
            0,
            0,
            width,
            height,
            screen,
            x,
            y,
            SRCCOPY | CAPTUREBLT,
        );
        let len = width as usize * height as usize * 4;
        let mut bgra = Vec::new();
        if ok != 0 {
            bgra = vec![0u8; len];
            std::ptr::copy_nonoverlapping(bits as *const u8, bgra.as_mut_ptr(), len);
        }
        SelectObject(mem, old);
        let _ = DeleteObject(bitmap);
        let _ = DeleteDC(mem);
        ReleaseDC(std::ptr::null_mut(), screen);
        if ok == 0 {
            return Err("BitBlt failed while capturing the screen.".into());
        }
        Ok(Capture {
            width,
            height,
            bgra,
        })
    }
}

fn bgra_to_rgba(cap: &Capture) -> Vec<u8> {
    let mut rgba = vec![0u8; cap.bgra.len()];
    for (src, dst) in cap.bgra.chunks_exact(4).zip(rgba.chunks_exact_mut(4)) {
        dst[0] = src[2];
        dst[1] = src[1];
        dst[2] = src[0];
        dst[3] = 255;
    }
    rgba
}

fn encode_rgba_png(width: u32, height: u32, rgba: &[u8]) -> Result<Vec<u8>, String> {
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

fn encode_capture_png(cap: &Capture) -> Result<Vec<u8>, String> {
    let rgba = bgra_to_rgba(cap);
    encode_rgba_png(cap.width as u32, cap.height as u32, &rgba)
}

fn screenshot_dir() -> PathBuf {
    let base = dirs::picture_dir()
        .or_else(dirs::home_dir)
        .unwrap_or_else(|| PathBuf::from("."));
    let dir = base.join("Screenshots");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn timestamp_label() -> String {
    let mut st = SYSTEMTIME::default();
    unsafe {
        GetLocalTime(&mut st);
    }
    format!(
        "{:04}-{:02}-{:02} {:02}{:02}{:02}",
        st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond
    )
}

fn unique_screenshot_path() -> PathBuf {
    let dir = screenshot_dir();
    let stamp = timestamp_label();
    let first = dir.join(format!("Screenshot {stamp}.png"));
    if !first.exists() {
        return first;
    }
    for n in 2..1000 {
        let candidate = dir.join(format!("Screenshot {stamp} ({n}).png"));
        if !candidate.exists() {
            return candidate;
        }
    }
    dir.join(format!("Screenshot {stamp} {}.png", std::process::id()))
}

fn save_png(png: &[u8]) -> Result<String, String> {
    let path = unique_screenshot_path();
    fs::write(&path, png).map_err(|e| format!("Could not save the screenshot: {e}"))?;
    Ok(path.to_string_lossy().to_string())
}

fn copy_png_to_clipboard(png: &[u8]) -> Result<(), String> {
    let img = image::load_from_memory_with_format(png, image::ImageFormat::Png)
        .map_err(|e| format!("Could not decode the screenshot: {e}"))?;
    let rgba = img.to_rgba8();
    let (width, height) = rgba.dimensions();
    let mut clipboard =
        Clipboard::new().map_err(|e| format!("Clipboard unavailable: {e}"))?;
    clipboard
        .set_image(ImageData {
            width: width as usize,
            height: height as usize,
            bytes: Cow::Owned(rgba.into_raw()),
        })
        .map_err(|e| format!("Could not copy the screenshot to the clipboard: {e}"))
}

fn restore_previous_window(prev: isize) {
    if prev == 0 {
        return;
    }
    unsafe {
        let hwnd = prev as HWND;
        if IsWindow(hwnd) != 0 {
            if IsIconic(hwnd) != 0 {
                ShowWindow(hwnd, SW_RESTORE);
            }
            SetForegroundWindow(hwnd);
        }
    }
}

fn overlay_open(app: &AppHandle) -> bool {
    app.get_webview_window(OVERLAY_LABEL)
        .map(|w| w.is_visible().unwrap_or(false))
        .unwrap_or(false)
}

fn open_overlay(
    app: &AppHandle,
    vx: i32,
    vy: i32,
    vw: i32,
    vh: i32,
) -> Result<(), String> {
    let window = match app.get_webview_window(OVERLAY_LABEL) {
        Some(window) => window,
        None => WebviewWindowBuilder::new(
            app,
            OVERLAY_LABEL,
            WebviewUrl::App("index.html?screenshot=1".into()),
        )
        .title("SpotlightForWindows Screenshot")
        .decorations(false)
        .resizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .visible(false)
        .build()
        .map_err(|e| format!("Could not open the screenshot overlay: {e}"))?,
    };
    window
        .set_position(Position::Physical(PhysicalPosition::new(vx, vy)))
        .map_err(|e| format!("Could not position the screenshot overlay: {e}"))?;
    window
        .set_size(Size::Physical(PhysicalSize::new(vw.max(1) as u32, vh.max(1) as u32)))
        .map_err(|e| format!("Could not size the screenshot overlay: {e}"))?;
    let _ = window.set_always_on_top(true);
    window
        .show()
        .map_err(|e| format!("Could not show the screenshot overlay: {e}"))?;
    let _ = window.set_focus();
    if let Ok(hwnd) = window.hwnd() {
        crate::windowing::force_foreground(hwnd.0);
    }
    Ok(())
}

fn start_region_overlay(app: &AppHandle) -> Result<(), String> {
    let (vx, vy, vw, vh) = virtual_screen_bounds();
    let capture = capture_rect(vx, vy, vw, vh)?;
    let png = encode_capture_png(&capture)?;
    {
        let state = app.state::<AppState>();
        let mut guard = state
            .pending_capture
            .lock()
            .map_err(|_| "Screenshot state is unavailable.".to_string())?;
        *guard = Some(PendingCapture {
            png,
            width: capture.width as u32,
            height: capture.height as u32,
        });
    }
    let app_main = app.clone();
    app.run_on_main_thread(move || {
        if let Err(err) = open_overlay(&app_main, vx, vy, vw, vh) {
            crate::store::append_log("screenshots", &err);
            let _ = crate::reminders::show_toast("Screenshot failed", &err);
            let prev = app_main.state::<AppState>().prev_hwnd.load(Ordering::SeqCst);
            restore_previous_window(prev);
        }
    })
    .map_err(|e| format!("Could not schedule the screenshot overlay: {e}"))
}

fn save_and_copy(png: &[u8], copy: bool) -> Result<String, String> {
    let path = save_png(png)?;
    if copy {
        copy_png_to_clipboard(png)?;
    }
    Ok(path)
}

fn capture_screen_direct(app: &AppHandle, prev: isize) -> Result<(), String> {
    let (vx, vy, vw, vh) = virtual_screen_bounds();
    let capture = capture_rect(vx, vy, vw, vh)?;
    let png = encode_capture_png(&capture)?;
    let path = save_and_copy(&png, true)?;
    let _ = crate::reminders::show_toast("Screenshot saved & copied", &path);
    let _ = app.emit("screenshot://saved", &path);
    restore_previous_window(prev);
    Ok(())
}

fn capture_window_direct(app: &AppHandle, prev: isize) -> Result<(), String> {
    if prev == 0 {
        return Err("No previous window to capture. Open a window first.".into());
    }
    unsafe {
        let hwnd = prev as HWND;
        if IsWindow(hwnd) == 0 {
            return Err("The previous window is no longer available.".into());
        }
        if IsIconic(hwnd) != 0 {
            ShowWindow(hwnd, SW_RESTORE);
        }
        SetForegroundWindow(hwnd);
    }
    std::thread::sleep(Duration::from_millis(220));
    let mut rect = RECT::default();
    unsafe {
        if GetWindowRect(prev as HWND, &mut rect) == 0 {
            return Err("Could not read the window bounds.".into());
        }
    }
    let (vx, vy, vw, vh) = virtual_screen_bounds();
    let left = rect.left.max(vx);
    let top = rect.top.max(vy);
    let right = rect.right.min(vx + vw);
    let bottom = rect.bottom.min(vy + vh);
    let width = right - left;
    let height = bottom - top;
    if width < 8 || height < 8 {
        return Err("That window is outside the visible screen.".into());
    }
    let capture = capture_rect(left, top, width, height)?;
    let png = encode_capture_png(&capture)?;
    let path = save_and_copy(&png, true)?;
    let _ = crate::reminders::show_toast("Window screenshot saved & copied", &path);
    let _ = app.emit("screenshot://saved", &path);
    restore_previous_window(prev);
    Ok(())
}

/// Start a screenshot capture. Modes:
/// - `region`: Lightshot-style overlay with selection + annotation tools
/// - `screen`: capture the full desktop, save to Pictures\Screenshots and copy
/// - `window`: capture the previous foreground window, save and copy
pub fn start_capture(app: AppHandle, mode: &str) -> Result<(), String> {
    if !matches!(mode, "region" | "screen" | "window") {
        return Err("Unknown screenshot mode.".into());
    }
    if overlay_open(&app) {
        return Ok(());
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    let mode = mode.to_string();
    let app_thread = app.clone();
    std::thread::spawn(move || {
        // Give the hidden launcher (or previous app) a moment to repaint before
        // grabbing the screen.
        std::thread::sleep(Duration::from_millis(240));
        let prev = app_thread.state::<AppState>().prev_hwnd.load(Ordering::SeqCst);
        let result = match mode.as_str() {
            "region" => start_region_overlay(&app_thread),
            "screen" => capture_screen_direct(&app_thread, prev),
            "window" => capture_window_direct(&app_thread, prev),
            _ => Err("Unknown screenshot mode.".into()),
        };
        if let Err(err) = result {
            crate::store::append_log("screenshots", &err);
            let _ = crate::reminders::show_toast("Screenshot failed", &err);
            restore_previous_window(prev);
        }
    });
    Ok(())
}

#[tauri::command]
pub fn capture_screenshot(app: AppHandle, mode: String) -> Result<(), String> {
    start_capture(app, &mode)
}

#[tauri::command]
pub fn get_pending_capture(state: State<'_, AppState>) -> Result<PendingCapturePayload, String> {
    let guard = state
        .pending_capture
        .lock()
        .map_err(|_| "Screenshot state is unavailable.".to_string())?;
    let pending = guard
        .as_ref()
        .ok_or_else(|| "No screenshot is waiting to be edited.".to_string())?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(&pending.png);
    Ok(PendingCapturePayload {
        data_url: format!("data:image/png;base64,{encoded}"),
        width: pending.width,
        height: pending.height,
    })
}

fn decode_png_base64(input: &str) -> Result<Vec<u8>, String> {
    let payload = input
        .rsplit_once(',')
        .map(|(_, data)| data)
        .unwrap_or(input)
        .trim();
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(payload)
        .map_err(|_| "The screenshot data was invalid.".to_string())?;
    if !bytes.starts_with(&[0x89, b'P', b'N', b'G']) {
        return Err("The screenshot data was not a PNG image.".into());
    }
    Ok(bytes)
}

/// Save and/or copy the annotated PNG exported by the screenshot overlay,
/// close the overlay and return focus to the previous window.
#[tauri::command]
pub fn finish_screenshot(
    app: AppHandle,
    state: State<'_, AppState>,
    png_base64: String,
    save: bool,
    copy: bool,
) -> Result<String, String> {
    if !save && !copy {
        return Err("Choose copy or save.".into());
    }
    if png_base64.len() > 80 * 1024 * 1024 {
        return Err("The screenshot is too large.".into());
    }
    let png = decode_png_base64(&png_base64)?;
    let mut saved_path: Option<String> = None;
    if save {
        saved_path = Some(save_png(&png)?);
    }
    if copy {
        copy_png_to_clipboard(&png)?;
    }
    if let Ok(mut guard) = state.pending_capture.lock() {
        *guard = None;
    }
    if let Some(window) = app.get_webview_window(OVERLAY_LABEL) {
        let _ = window.close();
    }
    let prev = state.prev_hwnd.load(Ordering::SeqCst);
    std::thread::sleep(Duration::from_millis(60));
    restore_previous_window(prev);
    let (title, body) = match (save, copy, &saved_path) {
        (true, true, Some(path)) => ("Screenshot saved & copied", path.clone()),
        (true, false, Some(path)) => ("Screenshot saved", path.clone()),
        (false, true, _) => ("Screenshot copied", "Ready to paste anywhere".to_string()),
        _ => ("Screenshot ready", String::new()),
    };
    let _ = crate::reminders::show_toast(title, &body);
    Ok(saved_path.unwrap_or_default())
}

#[tauri::command]
pub fn cancel_screenshot(app: AppHandle, state: State<'_, AppState>) {
    if let Ok(mut guard) = state.pending_capture.lock() {
        *guard = None;
    }
    if let Some(window) = app.get_webview_window(OVERLAY_LABEL) {
        let _ = window.close();
    }
    let prev = state.prev_hwnd.load(Ordering::SeqCst);
    std::thread::sleep(Duration::from_millis(50));
    restore_previous_window(prev);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "requires a live desktop session"]
    fn captures_primary_screen_and_encodes_png() {
        let (vx, vy, vw, vh) = virtual_screen_bounds();
        let capture = capture_rect(vx, vy, vw, vh).expect("screen capture should work");
        assert_eq!(capture.bgra.len(), (vw * vh * 4) as usize);
        let png = encode_capture_png(&capture).expect("png encode");
        assert!(png.starts_with(&[0x89, b'P', b'N', b'G']));
        assert!(png.len() > 1000);
    }
}
