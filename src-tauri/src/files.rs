use serde::Serialize;
use std::collections::HashSet;
use std::fs::File;
use std::io::{BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use walkdir::WalkDir;

use crate::AppState;

const MAX_ENTRIES: usize = 90_000;
const MAX_DEPTH: usize = 11;
const INDEX_MAGIC: &[u8; 4] = b"SFW2";
const INDEX_VERSION: u32 = 2;
const CACHE_TTL_MS: u64 = 6 * 60 * 60 * 1000;
const MAX_PREVIEW_TEXT: u64 = 64 * 1024;
const MAX_PREVIEW_BINARY: u64 = 12 * 1024 * 1024;

#[derive(Clone, Debug)]
pub struct FileEntry {
    pub path: Box<str>,
    pub path_lower: Box<str>,
    pub name_lower: Box<str>,
    pub is_dir: bool,
    pub depth: u8,
    pub size: u64,
    pub modified: u64,
}

impl FileEntry {
    fn from_path(path: String, is_dir: bool, size: u64, modified: u64, depth: usize) -> Self {
        let name = path
            .rsplit(['\\', '/'])
            .next()
            .unwrap_or(&path)
            .to_lowercase();
        let path_lower = path.to_lowercase();
        Self {
            path: path.into_boxed_str(),
            path_lower: path_lower.into_boxed_str(),
            name_lower: name.into_boxed_str(),
            is_dir,
            depth: depth.min(u8::MAX as usize) as u8,
            size,
            modified,
        }
    }

    fn name_original(&self) -> String {
        self.path
            .rsplit(['\\', '/'])
            .next()
            .unwrap_or(&self.path)
            .to_string()
    }
}

#[derive(Default)]
pub struct FileIndexState {
    pub entries: Vec<FileEntry>,
    pub indexing: bool,
    pub done: bool,
    pub roots: Vec<String>,
    pub root_paths: Vec<PathBuf>,
    pub from_cache: bool,
    pub cached_at: u64,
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
    #[serde(rename = "fromCache")]
    pub from_cache: bool,
}

#[derive(Clone, Serialize)]
pub struct FileIndexProgress {
    pub indexing: bool,
    pub done: bool,
    pub count: usize,
    pub roots: Vec<String>,
    #[serde(rename = "fromCache")]
    pub from_cache: bool,
}

#[derive(Clone, Debug, Default)]
pub struct FileSearchFilters {
    pub ext: Option<String>,
    pub folder_prefix: Option<String>,
    pub kind: Option<String>,
    pub modified_days: Option<u32>,
}

impl FileSearchFilters {
    fn is_empty(&self) -> bool {
        self.ext.is_none()
            && self.folder_prefix.is_none()
            && self.kind.is_none()
            && self.modified_days.is_none()
    }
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

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn root_label(path: &Path) -> String {
    path.file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.to_string_lossy().to_string())
}

fn normalize_roots(input: Option<Vec<String>>) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = match input {
        Some(list) if !list.is_empty() => list
            .into_iter()
            .map(|s| s.trim().to_string())
            .filter(|s| !s.is_empty())
            .map(PathBuf::from)
            .filter(|p| p.is_dir())
            .collect(),
        _ => default_roots(),
    };
    let mut seen = HashSet::new();
    roots.retain(|p| seen.insert(p.to_string_lossy().to_lowercase()));
    roots
}

fn index_cache_path() -> PathBuf {
    crate::store::cache_dir().join("file-index-v2.bin")
}

fn write_u32<W: Write>(w: &mut W, v: u32) -> std::io::Result<()> {
    w.write_all(&v.to_le_bytes())
}

fn write_u64<W: Write>(w: &mut W, v: u64) -> std::io::Result<()> {
    w.write_all(&v.to_le_bytes())
}

fn write_str<W: Write>(w: &mut W, value: &str) -> std::io::Result<()> {
    write_u32(w, value.len() as u32)?;
    w.write_all(value.as_bytes())
}

fn save_index_cache(roots: &[PathBuf], entries: &[FileEntry], saved_at: u64) -> std::io::Result<()> {
    let path = index_cache_path();
    let tmp = path.with_extension("bin.tmp");
    {
        let file = File::create(&tmp)?;
        let mut w = BufWriter::with_capacity(256 * 1024, file);
        w.write_all(INDEX_MAGIC)?;
        write_u32(&mut w, INDEX_VERSION)?;
        write_u64(&mut w, saved_at)?;
        write_u32(&mut w, roots.len() as u32)?;
        for root in roots {
            write_str(&mut w, &root.to_string_lossy())?;
        }
        write_u32(&mut w, entries.len() as u32)?;
        for entry in entries {
            write_str(&mut w, &entry.path)?;
            w.write_all(&[
                if entry.is_dir { 1u8 } else { 0u8 },
                entry.depth,
            ])?;
            write_u64(&mut w, entry.size)?;
            write_u64(&mut w, entry.modified)?;
        }
        w.flush()?;
    }
    if std::fs::rename(&tmp, &path).is_err() {
        let _ = std::fs::remove_file(&path);
        std::fs::rename(&tmp, &path)?;
    }
    Ok(())
}

fn read_u32<R: Read>(r: &mut R) -> std::io::Result<u32> {
    let mut b = [0u8; 4];
    r.read_exact(&mut b)?;
    Ok(u32::from_le_bytes(b))
}

fn read_u64<R: Read>(r: &mut R) -> std::io::Result<u64> {
    let mut b = [0u8; 8];
    r.read_exact(&mut b)?;
    Ok(u64::from_le_bytes(b))
}

fn read_str<R: Read>(r: &mut R) -> std::io::Result<String> {
    let len = read_u32(r)? as usize;
    if len > 64 * 1024 {
        return Err(std::io::Error::new(
            std::io::ErrorKind::InvalidData,
            "string too long",
        ));
    }
    let mut buf = vec![0u8; len];
    r.read_exact(&mut buf)?;
    String::from_utf8(buf).map_err(|_| std::io::Error::new(std::io::ErrorKind::InvalidData, "utf8"))
}

struct CachedIndex {
    saved_at: u64,
    entries: Vec<FileEntry>,
}

fn load_index_cache(expected_roots: &[PathBuf]) -> Option<CachedIndex> {
    let file = File::open(index_cache_path()).ok()?;
    let mut r = BufReader::with_capacity(256 * 1024, file);
    let mut magic = [0u8; 4];
    r.read_exact(&mut magic).ok()?;
    if &magic != INDEX_MAGIC || read_u32(&mut r).ok()? != INDEX_VERSION {
        return None;
    }
    let saved_at = read_u64(&mut r).ok()?;
    let root_count = read_u32(&mut r).ok()? as usize;
    if root_count > 64 {
        return None;
    }
    let mut cached_roots: Vec<String> = Vec::with_capacity(root_count);
    for _ in 0..root_count {
        cached_roots.push(read_str(&mut r).ok()?.to_lowercase());
    }
    let mut expected: Vec<String> = expected_roots
        .iter()
        .map(|p| p.to_string_lossy().to_lowercase())
        .collect();
    expected.sort();
    cached_roots.sort();
    if expected != cached_roots {
        return None;
    }
    let count = read_u32(&mut r).ok()? as usize;
    if count > MAX_ENTRIES + 10_000 {
        return None;
    }
    let mut entries = Vec::with_capacity(count);
    for _ in 0..count {
        let path = read_str(&mut r).ok()?;
        let mut flags = [0u8; 2];
        r.read_exact(&mut flags).ok()?;
        let size = read_u64(&mut r).ok()?;
        let modified = read_u64(&mut r).ok()?;
        entries.push(FileEntry::from_path(
            path,
            flags[0] != 0,
            size,
            modified,
            flags[1] as usize,
        ));
    }
    Some(CachedIndex { saved_at, entries })
}

fn collect_entries(roots: Vec<PathBuf>, labels: Vec<String>, app: AppHandle) -> Vec<FileEntry> {
    let mut collected: Vec<FileEntry> = Vec::with_capacity(4096);
    let mut last_emit = 0usize;

    'outer: for root in &roots {
        let walker = WalkDir::new(root)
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
            let path = entry.path().to_string_lossy().to_string();
            collected.push(FileEntry::from_path(
                path,
                is_dir,
                if is_dir { 0 } else { meta.len() },
                modified_millis(&meta),
                depth,
            ));
            if collected.len() >= MAX_ENTRIES {
                break 'outer;
            }
            if collected.len() - last_emit >= 1000 {
                last_emit = collected.len();
                let _ = app.emit(
                    "file-index://progress",
                    FileIndexProgress {
                        indexing: true,
                        done: false,
                        count: collected.len(),
                        roots: labels.clone(),
                        from_cache: false,
                    },
                );
            }
        }
    }
    collected
}

#[tauri::command]
pub fn start_file_index(
    app: AppHandle,
    state: State<'_, AppState>,
    roots: Option<Vec<String>>,
    force: Option<bool>,
) -> Result<(), String> {
    let force = force.unwrap_or(false);
    let root_paths = normalize_roots(roots);
    if root_paths.is_empty() {
        return Err("No readable folders are configured for file search.".into());
    }
    let labels: Vec<String> = root_paths.iter().map(|p| root_label(p)).collect();

    {
        let mut guard = state
            .file_index
            .lock()
            .map_err(|_| "File index state is unavailable".to_string())?;
        if guard.indexing {
            return Ok(());
        }
        let roots_changed = guard.root_paths.len() != root_paths.len()
            || guard
                .root_paths
                .iter()
                .zip(root_paths.iter())
                .any(|(a, b)| {
                    a.to_string_lossy().to_lowercase() != b.to_string_lossy().to_lowercase()
                });
        if roots_changed {
            guard.root_paths = root_paths.clone();
            guard.roots = labels.clone();
            guard.entries.clear();
            guard.done = false;
            guard.from_cache = false;
            guard.cached_at = 0;
        }

        if guard.entries.is_empty() && !force {
            if let Some(cache) = load_index_cache(&root_paths) {
                guard.entries = cache.entries;
                guard.cached_at = cache.saved_at;
                guard.from_cache = true;
                guard.done = true;
            }
        }

        let cache_age = now_ms().saturating_sub(guard.cached_at);
        let need_scan =
            force || guard.entries.is_empty() || guard.cached_at == 0 || cache_age > CACHE_TTL_MS;
        if !need_scan {
            guard.indexing = false;
            guard.done = true;
            let progress = FileIndexProgress {
                indexing: false,
                done: true,
                count: guard.entries.len(),
                roots: labels,
                from_cache: true,
            };
            drop(guard);
            let _ = app.emit("file-index://progress", progress);
            return Ok(());
        }
        guard.indexing = true;
        if guard.entries.is_empty() {
            guard.done = false;
        }
    }

    std::thread::spawn(move || {
        let collected = collect_entries(root_paths.clone(), labels.clone(), app.clone());
        let saved_at = now_ms();
        if !collected.is_empty() {
            if let Err(err) = save_index_cache(&root_paths, &collected, saved_at) {
                crate::store::append_log("files", &format!("Could not save index cache: {err}"));
            }
        }
        let state = app.state::<AppState>();
        let total = collected.len();
        if let Ok(mut guard) = state.file_index.lock() {
            guard.entries = collected;
            guard.indexing = false;
            guard.done = true;
            guard.from_cache = false;
            guard.cached_at = saved_at;
        }
        let _ = app.emit(
            "file-index://progress",
            FileIndexProgress {
                indexing: false,
                done: true,
                count: total,
                roots: labels,
                from_cache: false,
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
            from_cache: guard.from_cache,
        },
        Err(_) => FileIndexStatus {
            indexing: false,
            done: false,
            count: 0,
            roots: vec![],
            from_cache: false,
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
    if let Some(pos) = name_lower.find(token) {
        if pos > 0 && name_lower.contains(token) {
            // Word-prefix bonus: the match starts right after a separator.
            let prev = name_lower[..pos].chars().next_back();
            if prev.map(|c| !c.is_alphanumeric()).unwrap_or(true) {
                return 160.0;
            }
        }
        return 125.0;
    }
    if path_lower.contains(token) {
        return 50.0;
    }
    0.0
}

fn extension_of(name_lower: &str) -> &str {
    name_lower.rsplit_once('.').map(|(_, ext)| ext).unwrap_or("")
}

fn file_kind_matches(name_lower: &str, is_dir: bool, kind: &str) -> bool {
    let ext = extension_of(name_lower);
    match kind {
        "folder" | "dir" => is_dir,
        "image" => matches!(ext, "jpg" | "jpeg" | "png" | "gif" | "bmp" | "webp" | "ico" | "svg" | "heic" | "tif" | "tiff" | "raw"),
        "video" => matches!(ext, "mp4" | "mkv" | "avi" | "mov" | "wmv" | "flv" | "webm" | "m4v" | "mpg" | "mpeg" | "ts"),
        "audio" => matches!(ext, "mp3" | "wav" | "flac" | "aac" | "ogg" | "m4a" | "wma" | "opus" | "mid" | "midi"),
        "doc" | "document" => matches!(ext, "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "md" | "rtf" | "odt" | "ods" | "odp" | "csv"),
        "code" => matches!(ext, "rs" | "ts" | "tsx" | "js" | "jsx" | "py" | "java" | "c" | "cc" | "cpp" | "h" | "hpp" | "cs" | "go" | "rb" | "php" | "html" | "htm" | "css" | "scss" | "json" | "xml" | "yml" | "yaml" | "toml" | "sh" | "ps1" | "bat" | "cmd" | "sql"),
        "archive" => matches!(ext, "zip" | "rar" | "7z" | "tar" | "gz" | "bz2" | "xz" | "iso"),
        "app" => matches!(ext, "exe" | "msi" | "lnk" | "msix" | "appref-ms"),
        "text" => matches!(ext, "txt" | "md" | "json" | "csv" | "log" | "xml" | "yml" | "yaml" | "toml" | "ini") || ext.is_empty(),
        _ => true,
    }
}

fn passes_filters(entry: &FileEntry, filters: &FileSearchFilters, now: u64) -> bool {
    if let Some(ext) = filters.ext.as_deref() {
        if entry.is_dir || extension_of(&entry.name_lower) != ext {
            return false;
        }
    }
    if let Some(prefix) = filters.folder_prefix.as_deref() {
        if !entry.path_lower.starts_with(prefix) {
            return false;
        }
    }
    if let Some(kind) = filters.kind.as_deref() {
        if !file_kind_matches(&entry.name_lower, entry.is_dir, kind) {
            return false;
        }
    }
    if let Some(days) = filters.modified_days {
        let cutoff = now.saturating_sub(days as u64 * 86_400_000);
        if entry.modified == 0 || entry.modified < cutoff {
            return false;
        }
    }
    true
}

/// Pure search kernel so filters, ranking and top-K selection can be unit tested
/// without Tauri state. Only the final `limit` hits allocate paths/names.
pub fn search_entries(
    entries: &[FileEntry],
    query: &str,
    limit: usize,
    filters: &FileSearchFilters,
    now: u64,
) -> Vec<FileHit> {
    let query = query.trim().to_lowercase();
    if query.len() > 100 {
        return Vec::new();
    }
    let tokens: Vec<&str> = query.split_whitespace().filter(|t| !t.is_empty()).collect();
    if tokens.is_empty() && filters.is_empty() {
        return Vec::new();
    }
    let limit = limit.clamp(1, 200);
    let mut matches: Vec<(f64, usize)> = Vec::new();

    for (idx, entry) in entries.iter().enumerate() {
        if !passes_filters(entry, filters, now) {
            continue;
        }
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
        if tokens.is_empty() {
            total = 10.0;
        }
        if !query.is_empty() {
            if entry.name_lower.as_ref() == query {
                total += 120.0;
            } else if entry.name_lower.starts_with(&query) {
                total += 70.0;
            }
        }
        total -= (entry.depth as f64) * 1.5;
        let age_days = if entry.modified > 0 {
            now.saturating_sub(entry.modified) as f64 / 86_400_000.0
        } else {
            365.0
        };
        total += (30.0 - age_days.min(30.0)) * 0.2;
        if entry.is_dir {
            total -= 2.0;
        }
        matches.push((total, idx));
    }

    if matches.len() > limit {
        matches.select_nth_unstable_by(limit, |a, b| b.0.total_cmp(&a.0));
        matches.truncate(limit);
    }
    matches.sort_by(|a, b| b.0.total_cmp(&a.0));
    matches
        .into_iter()
        .filter_map(|(score, idx)| {
            let entry = &entries[idx];
            if entry.path.is_empty() {
                return None;
            }
            Some(FileHit {
                path: entry.path.to_string(),
                name: entry.name_original(),
                is_dir: entry.is_dir,
                size: entry.size,
                modified: entry.modified,
                score,
            })
        })
        .collect()
}

#[tauri::command]
pub fn search_files(
    state: State<'_, AppState>,
    query: String,
    limit: Option<usize>,
    ext: Option<String>,
    folder: Option<String>,
    kind: Option<String>,
    modified_days: Option<u32>,
) -> Vec<FileHit> {
    let limit = limit.unwrap_or(30);
    let guard = match state.file_index.lock() {
        Ok(g) => g,
        Err(_) => return Vec::new(),
    };
    let ext = ext
        .map(|e| e.trim().trim_start_matches('.').to_lowercase())
        .filter(|e| !e.is_empty() && e.len() <= 12);
    let kind = kind
        .map(|k| k.trim().to_lowercase())
        .filter(|k| !k.is_empty() && k.len() <= 16);
    let modified_days = modified_days.filter(|d| *d > 0 && *d <= 3650);
    let folder_prefix = folder
        .map(|f| f.trim().to_lowercase())
        .filter(|f| !f.is_empty())
        .map(|f| {
            let normalized = f.trim_end_matches(['\\', '/']);
            if let Some(root) = guard.root_paths.iter().find(|r| {
                r.file_name()
                    .map(|n| n.to_string_lossy().to_lowercase() == normalized)
                    .unwrap_or(false)
            }) {
                format!("{}\\", root.to_string_lossy().to_lowercase().trim_end_matches(['\\', '/']))
            } else {
                normalized.to_string()
            }
        });
    let filters = FileSearchFilters {
        ext,
        folder_prefix,
        kind,
        modified_days,
    };
    search_entries(&guard.entries, &query, limit, &filters, now_ms())
}

/* ------------------------------ file actions ------------------------------ */

fn validate_existing(path: &str) -> Result<PathBuf, String> {
    let p = PathBuf::from(path);
    if !p.exists() {
        return Err("That file or folder no longer exists.".into());
    }
    Ok(p)
}

#[tauri::command]
pub fn open_with_path(path: String) -> Result<(), String> {
    let p = validate_existing(&path)?;
    std::process::Command::new("rundll32.exe")
        .args([
            "shell32.dll,OpenAs_RunDLL",
            p.to_string_lossy().as_ref(),
        ])
        .spawn()
        .map_err(|e| format!("Could not open the Open With dialog: {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn trash_path(path: String) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::UI::Shell::{
        SHFileOperationW, SHFILEOPSTRUCTW, FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI,
        FOF_SILENT, FO_DELETE,
    };

    let p = validate_existing(&path)?;
    if p.parent().is_none() {
        return Err("Refusing to move a drive root to the Recycle Bin.".into());
    }
    let mut wide: Vec<u16> = p.as_os_str().encode_wide().collect();
    wide.push(0);
    wide.push(0); // SHFileOperation expects a double-NUL terminated list.
    let flags = (FOF_ALLOWUNDO | FOF_NOCONFIRMATION | FOF_NOERRORUI | FOF_SILENT) as u16;
    let mut op = SHFILEOPSTRUCTW {
        wFunc: FO_DELETE,
        pFrom: wide.as_ptr(),
        fFlags: flags,
        ..Default::default()
    };
    let result = unsafe { SHFileOperationW(&mut op) };
    if result != 0 || op.fAnyOperationsAborted != 0 {
        return Err("Windows could not move that item to the Recycle Bin.".into());
    }
    Ok(())
}

#[derive(Serialize)]
pub struct FilePreview {
    pub kind: String,
    pub name: String,
    pub path: String,
    pub size: u64,
    pub modified: u64,
    pub text: Option<String>,
    #[serde(rename = "dataUrl")]
    pub data_url: Option<String>,
    pub truncated: bool,
    pub note: Option<String>,
}

fn preview_kind(ext: &str) -> &'static str {
    match ext {
        "png" | "jpg" | "jpeg" | "gif" | "webp" | "bmp" | "ico" | "svg" => "image",
        "pdf" => "pdf",
        "txt" | "md" | "markdown" | "json" | "js" | "mjs" | "cjs" | "ts" | "tsx" | "jsx" | "css"
        | "scss" | "html" | "htm" | "xml" | "yml" | "yaml" | "toml" | "ini" | "cfg" | "conf"
        | "log" | "rs" | "py" | "java" | "c" | "h" | "cc" | "cpp" | "hpp" | "cs" | "go" | "rb"
        | "php" | "sh" | "ps1" | "bat" | "cmd" | "csv" | "tsv" | "sql" | "env" | "gitignore" => {
            "text"
        }
        _ => "unsupported",
    }
}

fn read_preview_text(path: &Path, size: u64) -> Result<(String, bool), String> {
    let file = File::open(path).map_err(|e| format!("Could not open file: {e}"))?;
    let mut buf = Vec::new();
    file.take(MAX_PREVIEW_TEXT).read_to_end(&mut buf).map_err(|e| format!("Could not read file: {e}"))?;
    let text = String::from_utf8_lossy(&buf).to_string();
    Ok((text, size > MAX_PREVIEW_TEXT))
}

fn read_preview_data_url(path: &Path, mime: &str, size: u64) -> Result<String, String> {
    use base64::Engine as _;
    if size > MAX_PREVIEW_BINARY {
        return Err("File is too large to preview inline.".into());
    }
    let bytes = std::fs::read(path).map_err(|e| format!("Could not read file: {e}"))?;
    let encoded = base64::engine::general_purpose::STANDARD.encode(bytes);
    Ok(format!("data:{mime};base64,{encoded}"))
}

#[tauri::command]
pub fn read_file_preview(path: String) -> Result<FilePreview, String> {
    let p = validate_existing(&path)?;
    if p.is_dir() {
        return Err("Folders cannot be previewed. Enter opens them in Explorer.".into());
    }
    let meta = std::fs::metadata(&p).map_err(|e| format!("Could not inspect file: {e}"))?;
    let size = meta.len();
    let modified = modified_millis(&meta);
    let name = p
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| path.clone());
    let ext = p
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    let mut kind = preview_kind(&ext);
    // Files without an extension are treated as text when small enough.
    if kind == "unsupported" && ext.is_empty() && size <= 512 * 1024 {
        kind = "text";
    }
    let mut preview = FilePreview {
        kind: kind.to_string(),
        name,
        path: p.to_string_lossy().to_string(),
        size,
        modified,
        text: None,
        data_url: None,
        truncated: false,
        note: None,
    };
    match kind {
        "text" => {
            let (text, truncated) = read_preview_text(&p, size)?;
            preview.text = Some(text);
            preview.truncated = truncated;
        }
        "image" => {
            let mime = match ext.as_str() {
                "png" => "image/png",
                "jpg" | "jpeg" => "image/jpeg",
                "gif" => "image/gif",
                "webp" => "image/webp",
                "bmp" => "image/bmp",
                "ico" => "image/x-icon",
                "svg" => "image/svg+xml",
                _ => "application/octet-stream",
            };
            preview.data_url = Some(read_preview_data_url(&p, mime, size)?);
        }
        "pdf" => {
            preview.data_url = Some(read_preview_data_url(&p, "application/pdf", size)?);
            preview.note = Some("PDF preview uses the built-in viewer. Enter opens it in your default app.".into());
        }
        _ => {
            preview.note = Some("Inline preview is available for text, images and PDF files. Press Enter to open this file in its default app.".into());
        }
    }
    Ok(preview)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn entry(path: &str, is_dir: bool, modified: u64) -> FileEntry {
        FileEntry::from_path(path.to_string(), is_dir, 0, modified, 2)
    }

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

    #[test]
    fn filters_apply_ext_folder_kind_and_age() {
        let now = 10_000_000_000u64;
        let day = 86_400_000u64;
        let entries = vec![
            entry("c:\\users\\me\\documents\\report.pdf", false, now - day),
            entry("c:\\users\\me\\documents\\photo.png", false, now - day * 10),
            entry("c:\\users\\me\\downloads\\report final.pdf", false, now - day * 20),
            entry("c:\\users\\me\\documents\\projects", true, now),
        ];
        let defaults = FileSearchFilters::default();
        let hits = search_entries(&entries, "report", 10, &defaults, now);
        assert_eq!(hits.len(), 2);
        assert_eq!(hits[0].name, "report.pdf");

        let filters = FileSearchFilters {
            ext: Some("png".into()),
            ..Default::default()
        };
        let hits = search_entries(&entries, "photo", 10, &filters, now);
        assert_eq!(hits.len(), 1);

        let filters = FileSearchFilters {
            folder_prefix: Some("c:\\users\\me\\downloads\\".into()),
            ..Default::default()
        };
        let hits = search_entries(&entries, "report", 10, &filters, now);
        assert_eq!(hits.len(), 1);
        assert!(hits[0].path.contains("downloads"));

        let filters = FileSearchFilters {
            kind: Some("image".into()),
            ..Default::default()
        };
        let hits = search_entries(&entries, "", 10, &filters, now);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].name, "photo.png");

        let filters = FileSearchFilters {
            modified_days: Some(7),
            ..Default::default()
        };
        let hits = search_entries(&entries, "", 10, &filters, now);
        assert_eq!(hits.len(), 2); // recent report.pdf and the fresh folder

        let filters = FileSearchFilters {
            kind: Some("folder".into()),
            ..Default::default()
        };
        let hits = search_entries(&entries, "projects", 10, &filters, now);
        assert_eq!(hits.len(), 1);
        assert!(hits[0].is_dir);
    }

    #[test]
    fn top_k_keeps_best_matches() {
        let entries: Vec<FileEntry> = (0..50)
            .map(|i| entry(&format!("c:\\docs\\note-{i:02}.md"), false, 0))
            .collect();
        let hits = search_entries(&entries, "note", 5, &FileSearchFilters::default(), 1);
        assert_eq!(hits.len(), 5);
        // All ties retain deterministic insertion order through selection.
        assert!(hits.iter().all(|h| h.name.starts_with("note-")));
    }
}
