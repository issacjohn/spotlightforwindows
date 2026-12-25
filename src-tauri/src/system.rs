use std::os::windows::process::CommandExt;
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    keybd_event, KEYEVENTF_KEYUP, VK_MEDIA_NEXT_TRACK, VK_MEDIA_PLAY_PAUSE, VK_MEDIA_PREV_TRACK,
    VK_MEDIA_STOP, VK_VOLUME_DOWN, VK_VOLUME_MUTE, VK_VOLUME_UP,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_SETTINGCHANGE,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
static POWER_TIMER_GEN: AtomicU64 = AtomicU64::new(0);

fn tap_media_key(vk: u16) {
    unsafe {
        keybd_event(vk as u8, 0, 0, 0);
        keybd_event(vk as u8, 0, KEYEVENTF_KEYUP, 0);
    }
}

fn format_duration(seconds: u64) -> String {
    if seconds % 3600 == 0 {
        format!("{} hour{}", seconds / 3600, if seconds == 3600 { "" } else { "s" })
    } else if seconds % 60 == 0 {
        format!("{} minute{}", seconds / 60, if seconds == 60 { "" } else { "s" })
    } else {
        format!("{seconds} seconds")
    }
}

fn run(program: &str, args: &[&str]) -> Result<(), String> {
    Command::new(program)
        .args(args)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Could not start {program}: {e}"))
}

fn reg_query_dword(key: &str, value: &str) -> Option<u32> {
    let output = Command::new("reg.exe")
        .args(["query", key, "/v", value])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    for line in text.lines() {
        if line.contains(value) {
            let tokens: Vec<&str> = line.split_whitespace().collect();
            if let Some(last) = tokens.last() {
                let hex = last.trim();
                if let Some(rest) = hex.strip_prefix("0x").or_else(|| hex.strip_prefix("0X")) {
                    return u32::from_str_radix(rest, 16).ok();
                }
                if let Ok(n) = hex.parse::<u32>() {
                    return Some(n);
                }
            }
        }
    }
    None
}

fn reg_add_dword(key: &str, value: &str, data: u32) -> Result<(), String> {
    let status = Command::new("reg.exe")
        .args([
            "add",
            key,
            "/v",
            value,
            "/t",
            "REG_DWORD",
            "/d",
            &data.to_string(),
            "/f",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Could not update the registry: {e}"))?;
    if !status.success() {
        return Err("Could not update the Windows theme setting.".into());
    }
    Ok(())
}

fn toggle_dark_mode() -> Result<String, String> {
    let key = "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize";
    let current_light = reg_query_dword(key, "AppsUseLightTheme").unwrap_or(1) != 0;
    let next_light = if current_light { 0 } else { 1 };
    reg_add_dword(key, "AppsUseLightTheme", next_light)?;
    reg_add_dword(key, "SystemUsesLightTheme", next_light)?;
    // Notify shell and apps that the personalization setting changed.
    unsafe {
        let mut result: usize = 0;
        let lparam: Vec<u16> = "ImmersiveColorSet\0".encode_utf16().collect();
        SendMessageTimeoutW(
            HWND_BROADCAST,
            WM_SETTINGCHANGE,
            0,
            lparam.as_ptr() as isize,
            SMTO_ABORTIFHUNG,
            1000,
            &mut result,
        );
    }
    Ok(if next_light == 0 {
        "Switched Windows to dark mode".into()
    } else {
        "Switched Windows to light mode".into()
    })
}

pub fn execute_system_action(action: &str) -> Result<String, String> {
    match action {
        "lock" => {
            run("rundll32.exe", &["user32.dll,LockWorkStation"])?;
            Ok("Locked the PC".into())
        }
        "sleep" => {
            run("rundll32.exe", &["powrprof.dll,SetSuspendState", "0,1,0"])?;
            Ok("Putting the PC to sleep".into())
        }
        "shutdown" => {
            run("shutdown.exe", &["/s", "/t", "0"])?;
            Ok("Shutting down".into())
        }
        "restart" => {
            run("shutdown.exe", &["/r", "/t", "0"])?;
            Ok("Restarting".into())
        }
        "signout" => {
            run("shutdown.exe", &["/l"])?;
            Ok("Signing out".into())
        }
        "cancel-shutdown" => {
            run("shutdown.exe", &["/a"])?;
            Ok("Cancelled the pending shutdown".into())
        }
        "empty-recycle-bin" => {
            run(
                "powershell.exe",
                &[
                    "-NoProfile",
                    "-NonInteractive",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    "Clear-RecycleBin -Force -ErrorAction SilentlyContinue",
                ],
            )?;
            Ok("Emptied the Recycle Bin".into())
        }
        "toggle-dark-mode" => toggle_dark_mode(),
        "task-manager" => {
            run("taskmgr.exe", &[])?;
            Ok("Opened Task Manager".into())
        }
        "settings" => {
            run("cmd.exe", &["/C", "start", "", "ms-settings:"])?;
            Ok("Opened Windows Settings".into())
        }
        "control-panel" => {
            run("control.exe", &[])?;
            Ok("Opened Control Panel".into())
        }
        "terminal" => {
            if run("wt.exe", &[]).is_err() {
                run("cmd.exe", &[])?;
            }
            Ok("Opened Terminal".into())
        }
        "recycle-bin" => {
            run("explorer.exe", &["shell:RecycleBinFolder"])?;
            Ok("Opened the Recycle Bin".into())
        }
        "startup-folder" => {
            run("explorer.exe", &["shell:startup"])?;
            Ok("Opened the Startup folder".into())
        }
        "show-desktop" => {
            run(
                "powershell.exe",
                &[
                    "-NoProfile",
                    "-NonInteractive",
                    "-WindowStyle",
                    "Hidden",
                    "-Command",
                    "(New-Object -ComObject Shell.Application).ToggleDesktop()",
                ],
            )?;
            Ok("Toggled the desktop".into())
        }
        "flush-dns" => {
            run("ipconfig.exe", &["/flushdns"])?;
            Ok("Flushed the DNS cache".into())
        }
        "snipping-tool" => {
            run("explorer.exe", &["ms-screenclip:"])?;
            Ok("Opened the snipping overlay".into())
        }
        "media-play-pause" => {
            tap_media_key(VK_MEDIA_PLAY_PAUSE);
            Ok("Toggled media playback".into())
        }
        "media-next" => {
            tap_media_key(VK_MEDIA_NEXT_TRACK);
            Ok("Skipped to the next track".into())
        }
        "media-prev" => {
            tap_media_key(VK_MEDIA_PREV_TRACK);
            Ok("Went to the previous track".into())
        }
        "media-stop" => {
            tap_media_key(VK_MEDIA_STOP);
            Ok("Stopped media playback".into())
        }
        "volume-mute" => {
            tap_media_key(VK_VOLUME_MUTE);
            Ok("Toggled mute".into())
        }
        "volume-up" => {
            tap_media_key(VK_VOLUME_UP);
            Ok("Volume up".into())
        }
        "volume-down" => {
            tap_media_key(VK_VOLUME_DOWN);
            Ok("Volume down".into())
        }
        other => Err(format!("Unknown system action: {other}")),
    }
}

#[tauri::command]
pub fn system_action(action: String) -> Result<String, String> {
    execute_system_action(&action)
}

/// Schedule a delayed power action. Shutdown/restart use Windows' native
/// `shutdown /t` timer; sleep, sign-out and lock run on a lightweight in-process
/// timer that can be cancelled before it fires.
#[tauri::command]
pub fn schedule_power(action: String, seconds: u64) -> Result<String, String> {
    if !(1..=604_800).contains(&seconds) {
        return Err("Choose a delay between 1 second and 7 days.".into());
    }
    let generation = POWER_TIMER_GEN.fetch_add(1, Ordering::SeqCst) + 1;
    let label = format_duration(seconds);
    match action.as_str() {
        "shutdown" | "restart" => {
            let flag = if action == "shutdown" { "/s" } else { "/r" };
            let status = Command::new("shutdown.exe")
                .args([flag, "/t", &seconds.to_string()])
                .creation_flags(CREATE_NO_WINDOW)
                .status()
                .map_err(|e| format!("Could not schedule the power action: {e}"))?;
            if !status.success() {
                return Err("Windows could not schedule that power action. Cancel any pending shutdown first.".into());
            }
            let verb = if action == "shutdown" { "Shut down" } else { "Restart" };
            Ok(format!("{verb} scheduled in {label}. Run “cancel shutdown” to abort."))
        }
        "sleep" | "signout" | "lock" => {
            let action_owned = action.clone();
            std::thread::spawn(move || {
                let mut remaining = seconds;
                while remaining > 0 {
                    if POWER_TIMER_GEN.load(Ordering::SeqCst) != generation {
                        return;
                    }
                    let step = remaining.min(1);
                    std::thread::sleep(Duration::from_secs(step));
                    remaining -= step;
                }
                if POWER_TIMER_GEN.load(Ordering::SeqCst) != generation {
                    return;
                }
                let _ = execute_system_action(&action_owned);
            });
            let verb = match action.as_str() {
                "sleep" => "Sleep",
                "signout" => "Sign out",
                _ => "Lock",
            };
            Ok(format!("{verb} scheduled in {label}. Run “cancel shutdown” to abort."))
        }
        other => Err(format!("Unknown scheduled action: {other}")),
    }
}

#[tauri::command]
pub fn cancel_power_timer() -> Result<String, String> {
    POWER_TIMER_GEN.fetch_add(1, Ordering::SeqCst);
    // /a aborts a pending shutdown or restart. It fails harmlessly when none is
    // scheduled, so the result is intentionally ignored.
    let _ = Command::new("shutdown.exe")
        .args(["/a"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();
    Ok("Cancelled any scheduled shutdown, restart, sleep or sign-out".into())
}

/// Open a Windows Settings page such as `ms-settings:display`.
#[tauri::command]
pub fn open_settings_page(uri: String) -> Result<(), String> {
    let uri = uri.trim();
    if !uri.starts_with("ms-settings:") || uri.len() > 200 {
        return Err("Unsupported settings page.".into());
    }
    if !uri
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, ':' | '.' | '_' | '-' | '/' | '?' | '=' | '&' | '%' | '#'))
    {
        return Err("Unsupported settings page.".into());
    }
    run("cmd.exe", &["/C", "start", "", uri]).map_err(|e| format!("Could not open Settings: {e}"))
}
