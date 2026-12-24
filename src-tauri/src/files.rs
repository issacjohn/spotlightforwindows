use serde::Serialize;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use walkdir::WalkDir;

use crate::AppState;

const MAX_ENTRIES: usize = 90_000;
const MAX_DEPTH: usize = 11;

#[derive(Clone, Debug)]
pub struct FileEntry {
    pub path: String,
    pub name_lower: String,
    pub path_lower: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: u64,
    pub depth: usize,
}

#[derive(Default)]
pub struct FileIndexState {
    pub entries: Vec<FileEntry>,
    pub indexing: bool,
    pub done: bool,
    pub roots: Vec<String>,
    pub root_paths: Vec<PathBuf>,
}

#[derive(Clone, Serialize)]
pub struct FileHit {
    pub path: String,
    pub name: String,
    pub is_dir: bool,
    pub size: u64,
    pub modified: u64,
    pub score: f64,
}

#[derive(Clone, Serialize)]
pub struct FileIndexStatus {
    pub indexing: bool,
    pub done: bool,
    pub count: usize,
    pub roots: Vec<String>,
}

#[derive(Clone, Serialize)]
pub struct FileIndexProgress {
    pub indexing: bool,
    pub done: bool,
    pub count: usize,
    pub roots: Vec<String>,
}

fn default_roots() -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    let candidates = [
        dirs::desktop_dir(),
        dirs::document_dir(),
        dirs::download_dir(),
        dirs::picture_dir(),
        dirs::audio_dir(),
        dirs::video_dir(),
    ];
    for candidate in candidates.into_iter().flatten() {
        if candidate.exists() && !roots.contains(&candidate) {
            roots.push(candidate);
        }
    }
    roots
}

fn ignored_dir(name: &str) -> bool {
    if name.starts_with('.') {
        return true;
    }
    matches!(
        name.to_lowercase().as_str(),
        "node_modules"
            | "target"
            | "dist"
            | "build"
            | "out"
            | "appdata"
            | "application data"
            | "$recycle.bin"
            | "system volume information"
            | "__pycache__"
            | "venv"
            | ".venv"
            | "site-packages"
            | "vendor"
            | "coverage"
            | "bin"
            | "obj"
    )
}

fn modified_millis(meta: &std::fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn now_ms() -> u128 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0)
}

#[tauri::command]
pub fn start_file_index(
    app: AppHandle,
    state: State<'_, AppState>,
    roots: Option<Vec<String>>,
) -> Result<(), String> {
    {
        let mut guard = state
            .file_index
            .lock()
            .map_err(|_| "File index state is unavailable".to_string())?;
        if guard.indexing {
            return Ok(());
        }
        guard.indexing = true;
        guard.done = false;
        guard.entries.clear();
        let root_paths: Vec<PathBuf> = match roots {
            Some(list) if !list.is_empty() => list.into_iter().map(PathBuf::from).collect(),
            _ => default_roots(),
        };
        guard.roots = root_paths
            .iter()
            .map(|p| {
                p.file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| p.to_string_lossy().to_string())
            })
            .collect();
        guard.root_paths = root_paths;
    }

    let app_handle = app.clone();
    std::thread::spawn(move || {
        let (roots, root_labels) = {
            let state = app_handle.state::<AppState>();
            let Ok(guard) = state.file_index.lock() else {
                return;
            };
            (guard.root_paths.clone(), guard.roots.clone())
        };

        let mut collected: Vec<FileEntry> = Vec::new();
        let mut last_emit = 0usize;

        'outer: for root in roots {
            let walker = WalkDir::new(&root)
                .max_depth(MAX_DEPTH)
                .follow_links(false)
                .into_iter()
                .filter_entry(|e| {
                    if e.depth() == 0 {
                        return true;
                    }
                    let name = e.file_name().to_string_lossy();
                    if e.file_type().is_dir() {
                        !ignored_dir(&name)
                    } else {
                        !name.starts_with(".tmp")
                    }
                });
            for entry in walker.flatten() {
                let depth = entry.depth();
                if depth == 0 {
                    continue;
                }
                let Ok(meta) = entry.metadata() else {
                    continue;
                };
                let is_dir = meta.is_dir();
                let path = entry.path();
                let Some(name) = path.file_name().and_then(|n| n.to_str()) else {
                    continue;
                };
                let path_string = path.to_string_lossy().to_string();
                collected.push(FileEntry {
                    name_lower: name.to_lowercase(),
                    path_lower: path_string.to_lowercase(),
                    path: path_string,
                    is_dir,
                    size: if is_dir { 0 } else { meta.len() },
                    modified: modified_millis(&meta),
                    depth,
                });
                if collected.len() >= MAX_ENTRIES {
                    break 'outer;
                }
                if collected.len() - last_emit >= 900 {
                    last_emit = collected.len();
                    let _ = app_handle.emit(
                        "file-index://progress",
                        FileIndexProgress {
                            indexing: true,
                            done: false,
                            count: collected.len(),
                            roots: root_labels.clone(),
                        },
                    );
                }
            }
        }

        let total = collected.len();
        let state = app_handle.state::<AppState>();
        if let Ok(mut guard) = state.file_index.lock() {
            guard.entries = collected;
            guard.indexing = false;
            guard.done = true;
        }
        let _ = app_handle.emit(
            "file-index://progress",
            FileIndexProgress {
                indexing: false,
                done: true,
                count: total,
                roots: root_labels,
            },
        );
    });

    Ok(())
}

#[tauri::command]
pub fn get_file_index_status(state: State<'_, AppState>) -> FileIndexStatus {
    match state.file_index.lock() {
        Ok(guard) => FileIndexStatus {
            indexing: guard.indexing,
            done: guard.done,
            count: guard.entries.len(),
            roots: guard.roots.clone(),
        },
        Err(_) => FileIndexStatus {
            indexing: false,
            done: false,
            count: 0,
            roots: vec![],
        },
    }
}

fn token_file_score(name_lower: &str, path_lower: &str, token: &str) -> f64 {
    if name_lower == token {
        return 240.0;
    }
    if name_lower.starts_with(token) {
        return 190.0;
    }
    let word_prefix = name_lower
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .any(|word| word.starts_with(token));
    if word_prefix {
        return 160.0;
    }
    if name_lower.contains(token) {
        return 125.0;
    }
    if path_lower.contains(token) {
        return 50.0;
    }
    0.0
}

#[tauri::command]
pub fn search_files(state: State<'_, AppState>, query: String, limit: Option<usize>) -> Vec<FileHit> {
    let query = query.trim().to_lowercase();
    if query.is_empty() || query.len() > 100 {
        return Vec::new();
    }
    let limit = limit.unwrap_or(30).clamp(1, 100);
    let tokens: Vec<&str> = query.split_whitespace().filter(|t| !t.is_empty()).collect();
    if tokens.is_empty() {
        return Vec::new();
    }

    let guard = match state.file_index.lock() {
        Ok(g) => g,
        Err(_) => return Vec::new(),
    };

    let mut hits: Vec<FileHit> = Vec::new();
    for entry in &guard.entries {
        let mut total = 0.0;
        let mut matched_all = true;
        for token in &tokens {
            let token_score = token_file_score(&entry.name_lower, &entry.path_lower, token);
            if token_score <= 0.0 {
                matched_all = false;
                break;
            }
            total += token_score;
        }
        if !matched_all {
            continue;
        }
        // Whole-query exactness bonuses
        if entry.name_lower == query {
            total += 120.0;
        } else if entry.name_lower.starts_with(&query) {
            total += 70.0;
        }
        // Prefer shallower paths and recent files slightly
        total -= (entry.depth as f64) * 1.5;
        let age_days = if entry.modified > 0 {
            ((now_ms() as u64).saturating_sub(entry.modified) as f64) / 86_400_000.0
        } else {
            365.0
        };
        total += (30.0 - age_days.min(30.0)) * 0.2;
        if entry.is_dir {
            total -= 2.0;
        }
        hits.push(FileHit {
            path: entry.path.clone(),
            name: entry
                .path
                .rsplit(['\\', '/'])
                .next()
                .unwrap_or(&entry.path)
                .to_string(),
            is_dir: entry.is_dir,
            size: entry.size,
            modified: entry.modified,
            score: total,
        });
    }
    drop(guard);

    hits.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
    hits.truncate(limit);
    hits
}

#[cfg(test)]
mod tests {
    use super::token_file_score;

    #[test]
    fn token_matching_prefers_names_and_rejects_loose_noise() {
        assert_eq!(token_file_score("readme.md", "c:\\x\\readme.md", "readme"), 190.0);
        assert_eq!(token_file_score("readme.md", "c:\\x\\readme.md", "md"), 160.0);
        assert_eq!(token_file_score("installer.exe", "c:\\downloads\\installer.exe", "all"), 125.0);
        assert_eq!(
            token_file_score(
                "windows sound recorder installer.exe",
                "c:\\users\\me\\downloads\\windows sound recorder installer.exe",
                "center"
            ),
            0.0
        );
        assert_eq!(token_file_score("notes.md", "c:\\docs\\notes.md", "docs"), 50.0);
    }
}
