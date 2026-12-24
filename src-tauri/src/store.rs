use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use tauri::State;

use crate::AppState;

pub fn data_dir() -> PathBuf {
    let dir = dirs::data_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("SpotlightForWindows");
    let _ = fs::create_dir_all(&dir);
    dir
}

pub fn clipboard_path() -> PathBuf {
    data_dir().join("clipboard.json")
}

pub fn store_path() -> PathBuf {
    data_dir().join("store.json")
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
    let bytes = serde_json::to_vec_pretty(&data).map_err(|e| format!("Could not encode settings: {e}"))?;
    fs::write(&tmp, bytes).map_err(|e| format!("Could not write settings: {e}"))?;
    if fs::rename(&tmp, &path).is_err() {
        let _ = fs::remove_file(&path);
        fs::rename(&tmp, &path).map_err(|e| format!("Could not save settings: {e}"))?;
    }
    Ok(())
}
