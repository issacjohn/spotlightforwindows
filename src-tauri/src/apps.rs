use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::os::windows::process::CommandExt;
use std::path::Path;
use std::process::Command;
use tauri::{AppHandle, State};

use crate::AppState;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AppEntry {
    pub id: String,
    pub name: String,
    #[serde(rename = "appId")]
    pub app_id: String,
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
        } else if path.extension().and_then(|e| e.to_str()).map(|e| e.eq_ignore_ascii_case("lnk")) == Some(true) {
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

#[tauri::command]
pub async fn index_apps(
    _app: AppHandle,
    state: State<'_, AppState>,
) -> Result<Vec<AppEntry>, String> {
    if let Some(cached) = state.apps.lock().ok().and_then(|c| c.clone()) {
        return Ok(cached);
    }
    let apps = tauri::async_runtime::spawn_blocking(scan_start_apps)
        .await
        .map_err(|e| format!("App indexing failed: {e}"))??;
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
