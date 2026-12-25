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
const CACHE_TTL_MS: u64 = 6 * 60 * 60 * 1000;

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

fn scan_start_apps() -> Result<Vec<AppEntry>, String> {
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

    if apps.is_empty() {
        return Err("No Start Menu apps were found.".into());
    }

    let mut seen = HashSet::new();
    apps.retain(|app| seen.insert(app.app_id.to_lowercase()));
    apps.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
    Ok(apps)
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

fn refresh_in_background(app: AppHandle) {
    if REFRESHING.swap(true, Ordering::SeqCst) {
        return;
    }
    std::thread::spawn(move || {
        let result = scan_start_apps();
        REFRESHING.store(false, Ordering::SeqCst);
        match result {
            Ok(apps) => {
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
            }
            Err(err) => {
                crate::store::append_log("apps", &format!("Background app refresh failed: {err}"));
            }
        }
    });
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
        let age = now_ms().saturating_sub(CACHE_SAVED_AT.load(Ordering::SeqCst));
        if force || age > CACHE_TTL_MS {
            refresh_in_background(app);
        }
        return Ok(cached);
    }

    if !force {
        if let Some(cache) = load_cache() {
            CACHE_SAVED_AT.store(cache.saved_at, Ordering::SeqCst);
            if let Ok(mut guard) = state.apps.lock() {
                *guard = Some(cache.apps.clone());
            }
            if now_ms().saturating_sub(cache.saved_at) > CACHE_TTL_MS {
                refresh_in_background(app);
            }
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
