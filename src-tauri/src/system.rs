use std::os::windows::process::CommandExt;
use std::process::Command;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    SendMessageTimeoutW, HWND_BROADCAST, SMTO_ABORTIFHUNG, WM_SETTINGCHANGE,
};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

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
        other => Err(format!("Unknown system action: {other}")),
    }
}

#[tauri::command]
pub fn system_action(action: String) -> Result<String, String> {
    execute_system_action(&action)
}
