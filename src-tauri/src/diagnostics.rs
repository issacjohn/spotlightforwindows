use serde::Serialize;
use tauri::State;

use crate::AppState;

#[derive(Serialize)]
pub struct Diagnostics {
    pub version: String,
    #[serde(rename = "dataDir")]
    pub data_dir: String,
    #[serde(rename = "cacheDir")]
    pub cache_dir: String,
    #[serde(rename = "logPath")]
    pub log_path: String,
    #[serde(rename = "externalHotkey")]
    pub external_hotkey: String,
    #[serde(rename = "appsCount")]
    pub apps_count: usize,
    #[serde(rename = "fileIndexCount")]
    pub file_index_count: usize,
    #[serde(rename = "fileIndexRoots")]
    pub file_index_roots: Vec<String>,
    #[serde(rename = "fileIndexIndexing")]
    pub file_index_indexing: bool,
    #[serde(rename = "fileIndexFromCache")]
    pub file_index_from_cache: bool,
    #[serde(rename = "clipboardCount")]
    pub clipboard_count: usize,
    #[serde(rename = "reminderCount")]
    pub reminder_count: usize,
    #[serde(rename = "memoryMb")]
    pub memory_mb: f64,
    #[serde(rename = "logTail")]
    pub log_tail: Vec<String>,
}

#[tauri::command]
pub fn get_diagnostics(state: State<'_, AppState>) -> Diagnostics {
    let apps_count = state.apps.lock().map(|g| g.as_ref().map(|a| a.len()).unwrap_or(0)).unwrap_or(0);
    let (file_index_count, file_index_roots, file_index_indexing, file_index_from_cache) = state
        .file_index
        .lock()
        .map(|g| (g.entries.len(), g.roots.clone(), g.indexing, g.from_cache))
        .unwrap_or((0, Vec::new(), false, false));
    let clipboard_count = state.clipboard.lock().map(|g| g.entries.len()).unwrap_or(0);
    let reminder_count = state.reminders.lock().map(|g| g.len()).unwrap_or(0);
    let external_hotkey = std::fs::read_to_string(crate::store::data_dir().join("external-hotkey.txt"))
        .unwrap_or_default()
        .trim()
        .to_string();
    Diagnostics {
        version: env!("CARGO_PKG_VERSION").to_string(),
        data_dir: crate::store::data_dir().to_string_lossy().to_string(),
        cache_dir: crate::store::cache_dir().to_string_lossy().to_string(),
        log_path: crate::store::log_path().to_string_lossy().to_string(),
        external_hotkey,
        apps_count,
        file_index_count,
        file_index_roots,
        file_index_indexing,
        file_index_from_cache,
        clipboard_count,
        reminder_count,
        memory_mb: crate::processes::working_set_mb(),
        log_tail: crate::store::read_log_tail(12),
    }
}
