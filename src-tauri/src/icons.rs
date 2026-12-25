use base64::Engine as _;
use std::cell::Cell;
use std::collections::HashMap;
use std::mem::size_of;
use std::sync::Mutex;
use tauri::State;
use windows::core::PCWSTR;
use windows::Win32::Foundation::SIZE;
use windows::Win32::Graphics::Gdi::{
    CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits, GetObjectW, ReleaseDC, BITMAP,
    BITMAPINFO, BITMAPINFOHEADER, BI_RGB, DIB_RGB_COLORS, HBITMAP, HGDIOBJ,
};
use windows::Win32::System::Com::{CoInitializeEx, COINIT_APARTMENTTHREADED};
use windows::Win32::UI::Shell::{
    IShellItemImageFactory, SHCreateItemFromParsingName, SIIGBF_BIGGERSIZEOK, SIIGBF_ICONONLY,
};

use crate::AppState;

const ICON_SIZE: i32 = 64;

thread_local! {
    static COM_READY: Cell<bool> = const { Cell::new(false) };
}

/// In-memory cache of resolved icon data URLs (or `None` when an item has no
/// usable icon, so we do not pay for repeated failed shell lookups).
#[derive(Default)]
pub struct IconCache {
    entries: Mutex<HashMap<String, Option<String>>>,
}

impl IconCache {
    fn get(&self, key: &str) -> Option<Option<String>> {
        self.entries
            .lock()
            .ok()
            .and_then(|entries| entries.get(key).cloned())
    }

    fn set(&self, key: String, value: Option<String>) {
        if let Ok(mut entries) = self.entries.lock() {
            // Keep the cache bounded: each PNG data URL is a few kilobytes and
            // the launcher may touch hundreds of files in one session.
            if entries.len() >= 512 && !entries.contains_key(&key) {
                entries.clear();
            }
            entries.insert(key, value);
        }
    }
}

fn ensure_com() {
    COM_READY.with(|ready| {
        if !ready.get() {
            // A blocking worker may already be initialized in another mode; the
            // shell item APIs still work there, so the HRESULT is intentionally
            // ignored rather than treated as fatal.
            unsafe {
                let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
            }
            ready.set(true);
        }
    });
}

fn wide(value: &str) -> Vec<u16> {
    value.encode_utf16().chain(std::iter::once(0)).collect()
}

/// Convert a 32-bit BGRA shell bitmap into RGBA pixels.
///
/// The shell image factory returns straight (non-premultiplied) alpha: sampled
/// anti-aliased edges routinely have colour channels brighter than alpha (for
/// example `[85, 85, 85, 30]`), which is impossible for premultiplied data.
/// Un-premultiplying those edges would blow them out to white, so only the
/// channel order is swapped and alpha is preserved as-is.
fn bgra_to_rgba(pixels: &mut [u8]) {
    for px in pixels.chunks_exact_mut(4) {
        px.swap(0, 2);
    }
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

/// Copy a 32bpp shell HBITMAP into row-major BGRA bytes.
///
/// The returned pixels are top-down, matching screen orientation.
unsafe fn hbitmap_to_bgra(hbm: HBITMAP) -> Result<(i32, i32, Vec<u8>), String> {
    let mut bmp = BITMAP::default();
    let got = GetObjectW(
        HGDIOBJ(hbm.0),
        size_of::<BITMAP>() as i32,
        Some(&mut bmp as *mut _ as *mut _),
    );
    if got == 0 {
        return Err("GetObjectW failed for icon bitmap".into());
    }
    let width = bmp.bmWidth;
    let height = bmp.bmHeight;
    if !(1..=1024).contains(&width) || !(1..=1024).contains(&height) {
        return Err(format!("Unexpected icon bitmap size {width}x{height}"));
    }

    let screen = GetDC(None);
    if screen.is_invalid() {
        return Err("GetDC failed".into());
    }
    let mem = CreateCompatibleDC(Some(screen));
    if mem.is_invalid() {
        ReleaseDC(None, screen);
        return Err("CreateCompatibleDC failed".into());
    }

    let mut bmi = BITMAPINFO::default();
    bmi.bmiHeader = BITMAPINFOHEADER {
        biSize: size_of::<BITMAPINFOHEADER>() as u32,
        biWidth: width,
        biHeight: -height, // negative height requests a top-down DIB
        biPlanes: 1,
        biBitCount: 32,
        biCompression: BI_RGB.0,
        ..Default::default()
    };
    let mut pixels = vec![0u8; width as usize * height as usize * 4];
    let lines = GetDIBits(
        mem,
        hbm,
        0,
        height as u32,
        Some(pixels.as_mut_ptr() as *mut _),
        &mut bmi,
        DIB_RGB_COLORS,
    );

    let _ = DeleteDC(mem);
    ReleaseDC(None, screen);

    if lines == 0 {
        return Err("GetDIBits failed for icon bitmap".into());
    }
    Ok((width, height, pixels))
}

unsafe fn hbitmap_to_png(hbm: HBITMAP) -> Result<Vec<u8>, String> {
    let (width, height, mut pixels) = hbitmap_to_bgra(hbm)?;
    bgra_to_rgba(&mut pixels);
    encode_png(width as u32, height as u32, &pixels)
}

/// Render a shell parsing name (for example `shell:AppsFolder\<AppID>` or an
/// absolute `.lnk`/`.exe` path) to a PNG using the same icons Explorer shows.
fn extract_icon_png(parsing_name: &str) -> Result<Vec<u8>, String> {
    ensure_com();
    let name = wide(parsing_name);
    unsafe {
        let factory: IShellItemImageFactory =
            SHCreateItemFromParsingName(PCWSTR(name.as_ptr()), None)
                .map_err(|e| format!("Could not resolve shell item '{parsing_name}': {e}"))?;
        let hbm = factory
            .GetImage(
                SIZE {
                    cx: ICON_SIZE,
                    cy: ICON_SIZE,
                },
                SIIGBF_ICONONLY | SIIGBF_BIGGERSIZEOK,
            )
            .map_err(|e| format!("Could not render icon for '{parsing_name}': {e}"))?;
        let result = hbitmap_to_png(hbm);
        let _ = DeleteObject(HGDIOBJ(hbm.0));
        result
    }
}

fn to_data_url(png: Vec<u8>) -> String {
    let encoded = base64::engine::general_purpose::STANDARD.encode(png);
    format!("data:image/png;base64,{encoded}")
}

fn icon_data_url(app_id: &str) -> Option<String> {
    let app_id = app_id.trim();
    if app_id.is_empty() {
        return None;
    }

    let mut candidates = vec![format!("shell:AppsFolder\\{app_id}")];
    // Fallback app indexes (Start Menu .lnk scan) store absolute paths as the
    // app id, which cannot be prefixed with the AppsFolder namespace.
    if app_id.contains('\\') || app_id.contains('/') {
        if std::path::Path::new(app_id).exists() {
            candidates.push(app_id.to_string());
        }
    }

    for candidate in candidates {
        if let Ok(png) = extract_icon_png(&candidate) {
            return Some(to_data_url(png));
        }
    }
    None
}

fn path_icon_data_url(path: &str) -> Option<String> {
    let path = path.trim();
    if path.is_empty() || !std::path::Path::new(path).exists() {
        return None;
    }
    extract_icon_png(path).ok().map(to_data_url)
}

/// Resolve the real Windows icon for a Start Menu app id.
///
/// Returns `Ok(None)` when the shell has no icon for the item so the UI can
/// fall back to its monogram tile without surfacing an error toast.
#[tauri::command]
pub async fn get_app_icon(
    state: State<'_, AppState>,
    app_id: String,
) -> Result<Option<String>, String> {
    let app_id = app_id.trim().to_string();
    if app_id.is_empty() {
        return Ok(None);
    }
    if let Some(cached) = state.icon_cache.get(&format!("app:{app_id}")) {
        return Ok(cached);
    }

    let lookup = app_id.clone();
    let icon = tauri::async_runtime::spawn_blocking(move || icon_data_url(&lookup))
        .await
        .unwrap_or(None);
    state.icon_cache.set(format!("app:{app_id}"), icon.clone());
    Ok(icon)
}

/// Resolve the real Windows shell icon for any file, folder or executable path.
/// The cached key is lowercased because Windows paths are case-insensitive.
#[tauri::command]
pub async fn get_path_icon(
    state: State<'_, AppState>,
    path: String,
) -> Result<Option<String>, String> {
    let path = path.trim().to_string();
    if path.is_empty() || path.len() > 1024 {
        return Ok(None);
    }
    let key = format!("path:{}", path.to_lowercase());
    if let Some(cached) = state.icon_cache.get(&key) {
        return Ok(cached);
    }

    let lookup = path.clone();
    let icon = tauri::async_runtime::spawn_blocking(move || path_icon_data_url(&lookup))
        .await
        .unwrap_or(None);
    state.icon_cache.set(key, icon.clone());
    Ok(icon)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn swaps_bgra_to_rgba_and_preserves_straight_alpha() {
        let mut px = vec![10, 20, 30, 255, 5, 6, 7, 0, 85, 85, 85, 30];
        bgra_to_rgba(&mut px);
        assert_eq!(&px[..4], &[30, 20, 10, 255]);
        assert_eq!(&px[4..8], &[7, 6, 5, 0]);
        // Straight alpha is preserved: an anti-aliased edge pixel keeps its
        // original colour instead of being brightened toward white.
        assert_eq!(&px[8..], &[85, 85, 85, 30]);
    }

    #[test]
    #[ignore = "requires a live Windows shell"]
    fn extracts_calculator_icon() {
        let png = extract_icon_png("shell:AppsFolder\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App")
            .expect("calculator icon should resolve");
        assert!(png.starts_with(&[0x89, b'P', b'N', b'G']));
        assert!(png.len() > 200);
    }
}
