use std::os::windows::process::CommandExt;
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;

/// Run a user-defined command from Settings -> Commands. `.ps1` scripts and
/// `ps:` snippets run through PowerShell; everything else runs through cmd.exe.
#[tauri::command]
pub fn run_custom_command(command: String) -> Result<(), String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return Err("This custom command has no command line.".into());
    }
    if trimmed.len() > 4000 {
        return Err("That custom command is too long.".into());
    }
    let lower = trimmed.to_lowercase();
    let mut cmd = if let Some(script) = trimmed.strip_prefix("ps:") {
        let mut c = Command::new("powershell.exe");
        c.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            script,
        ]);
        c
    } else {
        let unquoted = trimmed.trim_matches('"');
        if lower.ends_with(".ps1") || unquoted.to_lowercase().ends_with(".ps1") {
            let mut c = Command::new("powershell.exe");
            c.args([
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                unquoted,
            ]);
            c
        } else {
            let mut c = Command::new("cmd.exe");
            c.args(["/C", trimmed]);
            c
        }
    };
    cmd.creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map(|_| ())
        .map_err(|e| format!("Could not run the command: {e}"))
}
