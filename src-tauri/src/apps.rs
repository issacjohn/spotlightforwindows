use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};

use crate::AppState;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

static CACHE_SAVED_AT: AtomicU64 = AtomicU64::new(0);
static REFRESHING: AtomicBool = AtomicBool::new(false);

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AppEntry {
    pub id: String,
    pub name: String,
    #[serde(rename = "appId")]
    pub app_id: String,
}

#[derive(Serialize, Deserialize)]
struct AppsCache {
    saved_at: u64,
    apps: Vec<AppEntry>,
}

#[derive(Deserialize)]
struct RawStartApp {
    #[serde(rename = "Name")]
    name: Option<String>,
    #[serde(rename = "AppID")]
    app_id: Option<String>,
    #[serde(alias = "name")]
    name_alt: Option<String>,
    #[serde(alias = "appId")]
    app_id_alt: Option<String>,
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn cache_path() -> std::path::PathBuf {
    crate::store::cache_dir().join("apps-cache.json")
}

fn load_cache() -> Option<AppsCache> {
    let raw = std::fs::read_to_string(cache_path()).ok()?;
    let cache = serde_json::from_str::<AppsCache>(&raw).ok()?;
    if cache.apps.is_empty() {
        return None;
    }
    Some(cache)
}

fn save_cache(apps: &[AppEntry]) {
    let cache = AppsCache {
        saved_at: now_ms(),
        apps: apps.to_vec(),
    };
    let Ok(bytes) = serde_json::to_vec(&cache) else {
        return;
    };
    let path = cache_path();
    let tmp = path.with_extension("json.tmp");
    if std::fs::write(&tmp, bytes).is_ok() && std::fs::rename(&tmp, &path).is_err() {
        let _ = std::fs::remove_file(&path);
        let _ = std::fs::rename(&tmp, &path);
    }
    CACHE_SAVED_AT.store(cache.saved_at, Ordering::SeqCst);
}

/// Enumerate `shell:AppsFolder` directly through COM. This is the same data
/// source as `Get-StartApps` but takes milliseconds and does not spawn
/// PowerShell, so we can refresh when apps are installed or removed.
fn scan_start_apps_shell() -> Result<Vec<AppEntry>, String> {
    use windows::core::{PCWSTR, PWSTR};
    use windows::Win32::System::Com::{CoInitializeEx, CoTaskMemFree, COINIT_APARTMENTTHREADED};
    use windows::Win32::UI::Shell::{
        BHID_EnumItems, IEnumShellItems, IShellItem, SHCreateItemFromParsingName,
        SIGDN_NORMALDISPLAY, SIGDN_PARENTRELATIVEPARSING,
    };

    unsafe fn take_string(value: windows::core::Result<PWSTR>) -> Option<String> {
        let ptr = value.ok()?;
        if ptr.is_null() {
            return None;
        }
        let text = ptr.to_string().ok();
        CoTaskMemFree(Some(ptr.0 as *const core::ffi::c_void));
        text
    }

    unsafe {
        let _ = CoInitializeEx(None, COINIT_APARTMENTTHREADED);
        let folder_name: Vec<u16> = "shell:AppsFolder\0".encode_utf16().collect();
        let folder: IShellItem =
            SHCreateItemFromParsingName(PCWSTR(folder_name.as_ptr()), None)
                .map_err(|e| format!("Could not open AppsFolder: {e}"))?;
        let enumerator: IEnumShellItems = folder
            .BindToHandler(None, &BHID_EnumItems)
            .map_err(|e| format!("Could not enumerate AppsFolder: {e}"))?;
        let mut apps: Vec<AppEntry> = Vec::new();
        loop {
            let mut items: [Option<IShellItem>; 1] = [None];
            let mut fetched = 0u32;
            if enumerator.Next(&mut items, Some(&mut fetched)).is_err() || fetched == 0 {
                break;
            }
            let Some(item) = items[0].take() else {
                continue;
            };
            let Some(name) = take_string(item.GetDisplayName(SIGDN_NORMALDISPLAY)) else {
                continue;
            };
            let Some(app_id) = take_string(item.GetDisplayName(SIGDN_PARENTRELATIVEPARSING)) else {
                continue;
            };
            let name = name.trim().to_string();
            let app_id = app_id.trim().to_string();
            if name.is_empty() || app_id.is_empty() {
                continue;
            }
            apps.push(AppEntry {
                id: format!("app-{app_id}"),
                name,
                app_id,
            });
        }
        Ok(apps)
    }
}

fn finalize_apps(mut apps: Vec<AppEntry>) -> Result<Vec<AppEntry>, String> {
    if apps.is_empty() {
        return Err("No Start Menu apps were found.".into());
    }
    let mut seen = HashSet::new();
    apps.retain(|app| seen.insert(app.app_id.to_lowercase()));
    apps.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(apps)
}

fn scan_start_apps() -> Result<Vec<AppEntry>, String> {
    if let Ok(apps) = scan_start_apps_shell() {
        if let Ok(finalized) = finalize_apps(apps) {
            return Ok(finalized);
        }
    }
    let script = "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress";
    let output = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            script,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Could not query Start Menu apps: {e}"))?;

    let mut apps: Vec<AppEntry> = Vec::new();
    if output.status.success() {
        let stdout = String::from_utf8_lossy(&output.stdout);
        let trimmed = stdout.trim().trim_start_matches('\u{feff}');
        if !trimmed.is_empty() {
            if let Ok(value) = serde_json::from_str::<serde_json::Value>(trimmed) {
                let items: Vec<serde_json::Value> = match value {
                    serde_json::Value::Array(arr) => arr,
                    other => vec![other],
                };
                for item in items {
                    let raw: RawStartApp = match serde_json::from_value(item) {
                        Ok(v) => v,
                        Err(_) => continue,
                    };
                    let name = raw.name.or(raw.name_alt).unwrap_or_default().trim().to_string();
                    let app_id = raw.app_id.or(raw.app_id_alt).unwrap_or_default().trim().to_string();
                    if name.is_empty() || app_id.is_empty() {
                        continue;
                    }
                    apps.push(AppEntry {
                        id: format!("app-{}", app_id),
                        name,
                        app_id,
                    });
                }
            }
        }
    }

    if apps.is_empty() {
        // Fallback: scan Start Menu .lnk files if PowerShell is unavailable.
        let mut dirs_to_scan: Vec<std::path::PathBuf> = Vec::new();
        if let Some(dir) = dirs::data_dir() {
            dirs_to_scan.push(dir.join("Microsoft\\Windows\\Start Menu\\Programs"));
        }
        if let Some(dir) = std::env::var_os("ProgramData").map(std::path::PathBuf::from) {
            dirs_to_scan.push(dir.join("Microsoft\\Windows\\Start Menu\\Programs"));
        }
        for dir in dirs_to_scan {
            collect_lnks(&dir, &mut apps);
        }
    }

    finalize_apps(apps)
}

fn collect_lnks(dir: &Path, out: &mut Vec<AppEntry>) {
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if path.is_dir() {
            collect_lnks(&path, out);
        } else if path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("lnk"))
            == Some(true)
        {
            if let Some(name) = path.file_stem().and_then(|s| s.to_str()) {
                out.push(AppEntry {
                    id: format!("lnk-{}", name.to_lowercase()),
                    name: name.to_string(),
                    app_id: path.to_string_lossy().to_string(),
                });
            }
        }
    }
}

fn apps_changed(old: &[AppEntry], new: &[AppEntry]) -> bool {
    if old.len() != new.len() {
        return true;
    }
    old.iter()
        .zip(new.iter())
        .any(|(a, b)| a.app_id != b.app_id || a.name != b.name)
}

fn store_scanned_apps(app: &AppHandle, apps: Vec<AppEntry>) -> bool {
    save_cache(&apps);
    let state = app.state::<AppState>();
    let changed = match state.apps.lock() {
        Ok(mut guard) => {
            let changed = guard
                .as_deref()
                .map(|old| apps_changed(old, &apps))
                .unwrap_or(true);
            *guard = Some(apps.clone());
            changed
        }
        Err(_) => false,
    };
    if changed {
        let _ = app.emit("apps://changed", &apps);
    }
    changed
}

fn refresh_in_background(app: AppHandle) {
    if REFRESHING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        let result = scan_start_apps();
        REFRESHING.store(false, Ordering::SeqCst);
        match result {
            Ok(apps) => {
                store_scanned_apps(&app, apps);
            }
            Err(err) => {
                crate::store::append_log("apps", &format!("Background app refresh failed: {err}"));
            }
        }
    });
}

fn start_menu_roots() -> Vec<std::path::PathBuf> {
    let mut roots = Vec::new();
    if let Some(dir) = dirs::data_dir() {
        roots.push(dir.join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    if let Some(dir) = std::env::var_os("ProgramData").map(std::path::PathBuf::from) {
        roots.push(dir.join("Microsoft\\Windows\\Start Menu\\Programs"));
    }
    roots
}

/// Cheap fingerprint of the Start Menu shortcut folders. New Win32 installs
/// add or change `.lnk` files, which changes this hash so the watcher can do a
/// full shell enumeration only when something actually happened.
fn start_menu_fingerprint() -> u64 {
    let mut hash: u64 = 0xcbf29ce484222325;
    let mut mix = |bytes: &[u8]| {
        for b in bytes {
            hash ^= *b as u64;
            hash = hash.wrapping_mul(0x100000001b3);
        }
    };
    for root in start_menu_roots() {
        for entry in walkdir::WalkDir::new(&root)
            .max_depth(6)
            .follow_links(false)
            .into_iter()
            .flatten()
            .take(4000)
        {
            if entry.depth() == 0 {
                continue;
            }
            mix(entry.path().to_string_lossy().as_bytes());
            if let Ok(meta) = entry.metadata() {
                mix(&meta.len().to_le_bytes());
                if let Ok(modified) = meta.modified() {
                    if let Ok(duration) = modified.duration_since(UNIX_EPOCH) {
                        mix(&(duration.as_millis() as u64).to_le_bytes());
                    }
                }
            }
        }
    }
    hash
}

fn apply_watcher_scan(app: &AppHandle) -> bool {
    let Ok(apps) = scan_start_apps_shell().and_then(finalize_apps) else {
        return false;
    };
    let state = app.state::<AppState>();
    let current = state.apps.lock().ok().and_then(|g| g.clone());
    let changed = current
        .as_deref()
        .map(|old| apps_changed(old, &apps))
        .unwrap_or(true);
    if changed {
        store_scanned_apps(app, apps);
    }
    changed
}

/// Keep the app list in sync with installs/removals:
/// - poll a cheap Start Menu fingerprint every 4 seconds (zero shell overhead),
/// - run a full shell enumeration when shortcuts changed and once more shortly
///   after (the shell can register a new app a moment after its shortcut),
/// - refresh from the shell every 60 seconds to pick up Store/UWP changes that
///   do not touch the Start Menu folders.
pub fn start_watcher(app: AppHandle) {
    std::thread::spawn(move || {
        let mut fingerprint = start_menu_fingerprint();
        let mut last_full = std::time::Instant::now();
        let mut followup = false;
        loop {
            std::thread::sleep(std::time::Duration::from_secs(4));
            if REFRESHING.load(Ordering::SeqCst) {
                continue;
            }
            let current_fp = start_menu_fingerprint();
            let dirs_changed = current_fp != fingerprint;
            let full_due = last_full.elapsed() >= std::time::Duration::from_secs(60);
            if !dirs_changed && !full_due && !followup {
                continue;
            }
            if dirs_changed {
                fingerprint = current_fp;
            }
            let was_followup = followup;
            followup = false;
            if dirs_changed {
                // Re-check once more on the next tick in case the shell needed
                // a moment to publish the newly installed app.
                followup = true;
            }
            if full_due {
                last_full = std::time::Instant::now();
            }
            let changed = apply_watcher_scan(&app);
            if was_followup && changed {
                followup = false;
            }
        }
    });
}

static LAST_SHOW_REFRESH: AtomicU64 = AtomicU64::new(0);

/// Called when the launcher becomes visible. Debounced background refresh so
/// an app installed a second ago shows up without waiting for the watcher.
pub fn refresh_on_show(app: &AppHandle) {
    let now = now_ms();
    let last = LAST_SHOW_REFRESH.load(Ordering::Relaxed);
    if now.saturating_sub(last) < 1500 {
        return;
    }
    LAST_SHOW_REFRESH.store(now, Ordering::Relaxed);
    refresh_in_background(app.clone());
}

#[tauri::command]
pub async fn index_apps(
    app: AppHandle,
    state: State<'_, AppState>,
    force: Option<bool>,
) -> Result<Vec<AppEntry>, String> {
    let force = force.unwrap_or(false);
    let existing = state.apps.lock().ok().and_then(|c| c.clone());
    if let Some(cached) = existing {
        // Always refresh in the background; shell enumeration is fast, so apps
        // installed while SpotlightForWindows was closed show up moments after
        // launch without delaying the first paint.
        let _ = force;
        refresh_in_background(app);
        return Ok(cached);
    }

    if !force {
        if let Some(cache) = load_cache() {
            CACHE_SAVED_AT.store(cache.saved_at, Ordering::SeqCst);
            if let Ok(mut guard) = state.apps.lock() {
                *guard = Some(cache.apps.clone());
            }
            refresh_in_background(app);
            return Ok(cache.apps);
        }
    }

    let apps = tauri::async_runtime::spawn_blocking(scan_start_apps)
        .await
        .map_err(|e| format!("App indexing failed: {e}"))??;
    save_cache(&apps);
    if let Ok(mut guard) = state.apps.lock() {
        *guard = Some(apps.clone());
    }
    Ok(apps)
}

pub fn launch_app_id(app_id: &str) -> Result<(), String> {
    let app_id = app_id.trim();
    if app_id.is_empty() {
        return Err("Missing app id".into());
    }
    if app_id.to_lowercase().ends_with(".lnk") && Path::new(app_id).exists() {
        open::that(app_id).map_err(|e| format!("Could not open app: {e}"))?;
        return Ok(());
    }
    Command::new("explorer.exe")
        .arg(format!("shell:AppsFolder\\{app_id}"))
        .spawn()
        .map_err(|e| format!("Could not launch app: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn launch_app(app_id: String) -> Result<(), String> {
    launch_app_id(&app_id)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore = "diagnostic: requires a live Windows shell"]
    fn shell_enumeration_probe() {
        let start = std::time::Instant::now();
        let shell = scan_start_apps_shell().and_then(finalize_apps).expect("shell enum");
        let first_ms = start.elapsed().as_millis();
        let start2 = std::time::Instant::now();
        let shell2 = scan_start_apps_shell().and_then(finalize_apps).expect("shell enum 2");
        let second_ms = start2.elapsed().as_millis();
        println!("shell apps: {} (first {first_ms}ms, second {second_ms}ms)", shell.len());
        for app in shell.iter().take(12) {
            println!("  {} => {}", app.name, app.app_id);
        }
        assert_eq!(shell.len(), shell2.len());
        let ps = scan_start_apps().expect("powershell scan");
        println!("powershell apps: {}", ps.len());
        for app in &ps {
            if !shell.iter().any(|s| s.app_id.eq_ignore_ascii_case(&app.app_id)) {
                println!("  only-in-powershell: {} => {}", app.name, app.app_id);
            }
        }
        for app in &shell {
            if !ps.iter().any(|p| p.app_id.eq_ignore_ascii_case(&app.app_id)) {
                println!("  only-in-shell: {} => {}", app.name, app.app_id);
            }
        }
    }
}
