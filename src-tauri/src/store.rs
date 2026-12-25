use serde_json::Value;
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::State;

use crate::AppState;

const MAX_LOG_BYTES: u64 = 256 * 1024;

pub fn data_dir() -> PathBuf {
    let dir = dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("SpotlightForWindows");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn cache_dir() -> PathBuf {
    let dir = dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("SpotlightForWindows")
        .join("cache");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn logs_dir() -> PathBuf {
    let dir = data_dir().join("logs");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn log_path() -> PathBuf {
    logs_dir().join("app.log")
}

pub fn clipboard_path() -> PathBuf {
    data_dir().join("clipboard.json")
}

pub fn store_path() -> PathBuf {
    data_dir().join("store.json")
}

fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

/// Append one line to the local diagnostics log. The log is bounded so it can
/// never grow without limit.
pub fn append_log(scope: &str, message: &str) {
    let path = log_path();
    if fs::metadata(&path).map(|m| m.len() > MAX_LOG_BYTES).unwrap_or(false) {
        let old = logs_dir().join("app.log.old");
        let _ = fs::remove_file(&old);
        let _ = fs::rename(&path, &old);
    }
    let clean: String = message
        .chars()
        .map(|c| if c == '\r' || c == '\n' { ' ' } else { c })
        .take(4000)
        .collect();
    if let Ok(mut file) = fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(file, "[{}] {scope}: {clean}", now_ms());
    }
}

pub fn read_log_tail(max_lines: usize) -> Vec<String> {
    let Ok(raw) = fs::read_to_string(log_path()) else {
        return Vec::new();
    };
    let lines: Vec<&str> = raw.lines().collect();
    lines
        .iter()
        .skip(lines.len().saturating_sub(max_lines))
        .map(|s| s.to_string())
        .collect()
}

#[tauri::command]
pub fn log_client_error(message: String) {
    append_log("client", &message);
}

#[tauri::command]
pub fn load_store(_state: State<'_, AppState>) -> Result<Value, String> {
    let path = store_path();
    if !path.exists() {
        return Ok(Value::Null);
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Could not read settings: {e}"))?;
    match serde_json::from_str::<Value>(&raw) {
        Ok(value) => Ok(value),
        Err(_) => Ok(Value::Null),
    }
}

#[tauri::command]
pub fn save_store(_state: State<'_, AppState>, data: Value) -> Result<(), String> {
    let dir = data_dir();
    let path = store_path();
    let tmp = dir.join("store.json.tmp");
    let bytes =
        serde_json::to_vec_pretty(&data).map_err(|e| format!("Could not encode settings: {e}"))?;
    fs::write(&tmp, bytes).map_err(|e| format!("Could not write settings: {e}"))?;
    if fs::rename(&tmp, &path).is_err() {
        let _ = fs::remove_file(&path);
        fs::rename(&tmp, &path).map_err(|e| format!("Could not save settings: {e}"))?;
    }
    Ok(())
}
