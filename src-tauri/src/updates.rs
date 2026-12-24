use serde::Serialize;
use std::fs;
use std::os::windows::process::CommandExt;
use std::path::PathBuf;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Clone, Debug, Serialize)]
pub struct UpdateAsset {
    pub name: String,
    pub url: String,
    pub size: u64,
}

#[derive(Clone, Debug, Serialize)]
pub struct UpdateRelease {
    pub tag: String,
    pub name: String,
    pub notes: String,
    #[serde(rename = "publishedAt")]
    pub published_at: String,
    #[serde(rename = "htmlUrl")]
    pub html_url: String,
    pub assets: Vec<UpdateAsset>,
}

fn fetch_latest_release(repo: &str) -> Result<UpdateRelease, String> {
    let repo = repo.trim().trim_matches('/');
    if repo.is_empty() || !repo.contains('/') {
        return Err("Set a GitHub repository first (format: owner/repo).".into());
    }
    let url = format!("https://api.github.com/repos/{repo}/releases/latest");
    let output = Command::new("curl.exe")
        .args([
            "-sSL",
            "--max-time",
            "25",
            "-H",
            "User-Agent: SpotlightForWindows",
            "-H",
            "Accept: application/vnd.github+json",
            &url,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .map_err(|e| format!("Could not check for updates: {e}"))?;

    let body = String::from_utf8_lossy(&output.stdout);
    let value: serde_json::Value = serde_json::from_str(&body)
        .map_err(|_| "Could not reach GitHub to check for updates.".to_string())?;

    if let Some(tag) = value.get("tag_name").and_then(|v| v.as_str()) {
        let name = value
            .get("name")
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .unwrap_or(tag)
            .to_string();
        let notes = value
            .get("body")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let published_at = value
            .get("published_at")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let html_url = value
            .get("html_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let assets = value
            .get("assets")
            .and_then(|v| v.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|asset| {
                        let name = asset.get("name")?.as_str()?.to_string();
                        let url = asset.get("browser_download_url")?.as_str()?.to_string();
                        let size = asset.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
                        Some(UpdateAsset { name, url, size })
                    })
                    .collect()
            })
            .unwrap_or_default();
        return Ok(UpdateRelease {
            tag: tag.to_string(),
            name,
            notes,
            published_at,
            html_url,
            assets,
        });
    }

    if let Some(message) = value.get("message").and_then(|v| v.as_str()) {
        if message.eq_ignore_ascii_case("Not Found") {
            return Err(format!("No releases found for {repo} yet."));
        }
        return Err(format!("GitHub: {message}"));
    }
    if !output.status.success() {
        return Err("Could not check for updates right now.".into());
    }
    Err(format!("No releases found for {repo} yet."))
}

#[tauri::command]
pub async fn check_for_updates(repo: String) -> Result<UpdateRelease, String> {
    tauri::async_runtime::spawn_blocking(move || fetch_latest_release(&repo))
        .await
        .map_err(|e| format!("Update check failed: {e}"))?
}

fn updater_dir() -> PathBuf {
    let dir = dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("SpotlightForWindows")
        .join("Updates");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn sanitize_file_name(name: &str) -> String {
    let base = name
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("update.exe")
        .chars()
        .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ' '))
        .collect::<String>();
    if base.is_empty() {
        "update.exe".into()
    } else {
        base
    }
}

#[tauri::command]
pub async fn download_update(url: String, file_name: String) -> Result<String, String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Refusing to download from an unsupported URL.".into());
    }
    let safe_name = sanitize_file_name(&file_name);
    tauri::async_runtime::spawn_blocking(move || {
        let dest = updater_dir().join(&safe_name);
        let _ = fs::remove_file(&dest);
        let output = Command::new("curl.exe")
            .args([
                "-L",
                "--fail",
                "--silent",
                "--show-error",
                "--max-time",
                "300",
                "--output",
                dest.to_string_lossy().as_ref(),
                &url,
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Could not download the update: {e}"))?;
        if !output.status.success() {
            let err = String::from_utf8_lossy(&output.stderr);
            return Err(format!("Update download failed: {}", err.trim()));
        }
        let meta = fs::metadata(&dest).map_err(|e| format!("Update file missing: {e}"))?;
        if meta.len() == 0 {
            return Err("The downloaded update file was empty.".into());
        }
        Ok(dest.to_string_lossy().to_string())
    })
    .await
    .map_err(|e| format!("Update download failed: {e}"))?
}

#[tauri::command]
pub fn run_update_installer(path: String) -> Result<(), String> {
    let file = PathBuf::from(&path);
    if !file.exists() {
        return Err("The update installer could not be found.".into());
    }
    let ext = file
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_lowercase();
    if ext != "exe" && ext != "msi" {
        return Err("Unsupported update file type.".into());
    }
    // The app closes itself right after this command returns. A short hidden
    // delay lets it exit cleanly before the NSIS/MSI installer checks for a
    // running instance.
    let quoted = format!("\"{}\"", file.display());
    let start_cmd = if ext == "msi" {
        format!("start \"\" msiexec.exe /i {quoted}")
    } else {
        format!("start \"\" {quoted}")
    };
    let cmdline = format!("/C ping -n 3 127.0.0.1 >nul & {start_cmd}");
    Command::new("cmd.exe")
        .args(["/C", &cmdline])
        .creation_flags(0x0800_0000)
        .spawn()
        .map_err(|e| format!("Could not start the installer: {e}"))?;
    Ok(())
}
