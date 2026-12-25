use serde::Serialize;
use std::mem::size_of;
use windows_sys::Win32::Foundation::{CloseHandle, HANDLE};
use windows_sys::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W,
    TH32CS_SNAPPROCESS,
};
use windows_sys::Win32::System::ProcessStatus::{GetProcessMemoryInfo, PROCESS_MEMORY_COUNTERS};
use windows_sys::Win32::System::Threading::{
    OpenProcess, QueryFullProcessImageNameW, TerminateProcess, PROCESS_QUERY_LIMITED_INFORMATION,
    PROCESS_TERMINATE, PROCESS_VM_READ,
};

const CRITICAL: &[&str] = &[
    "system",
    "system idle process",
    "registry",
    "memory compression",
    "smss.exe",
    "csrss.exe",
    "wininit.exe",
    "services.exe",
    "lsass.exe",
    "winlogon.exe",
    "fontdrvhost.exe",
    "dwm.exe",
];

#[derive(Clone, Debug, Serialize)]
pub struct ProcessInfo {
    pub pid: u32,
    pub name: String,
    #[serde(rename = "exePath")]
    pub exe_path: String,
    #[serde(rename = "memoryMb")]
    pub memory_mb: f64,
}

fn wide_to_string(buf: &[u16]) -> String {
    let len = buf.iter().position(|&c| c == 0).unwrap_or(buf.len());
    String::from_utf16_lossy(&buf[..len])
}

unsafe fn process_path_and_name(pid: u32) -> Option<(String, String)> {
    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
    if handle.is_null() {
        return None;
    }
    let mut buf = vec![0u16; 1024];
    let mut size = buf.len() as u32;
    let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut size);
    CloseHandle(handle);
    if ok == 0 || size == 0 {
        return None;
    }
    let full = String::from_utf16_lossy(&buf[..size as usize]);
    let name = full
        .rsplit(['\\', '/'])
        .next()
        .unwrap_or(&full)
        .to_string();
    Some((name, full))
}

unsafe fn memory_bytes(pid: u32) -> u64 {
    let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, 0, pid);
    if handle.is_null() {
        return 0;
    }
    let mut counters: PROCESS_MEMORY_COUNTERS = std::mem::zeroed();
    counters.cb = size_of::<PROCESS_MEMORY_COUNTERS>() as u32;
    let ok = GetProcessMemoryInfo(handle, &mut counters, counters.cb);
    CloseHandle(handle);
    if ok == 0 {
        0
    } else {
        counters.WorkingSetSize as u64
    }
}

pub fn working_set_mb() -> f64 {
    let bytes = unsafe { memory_bytes(std::process::id()) };
    (bytes as f64 / (1024.0 * 1024.0) * 10.0).round() / 10.0
}

pub fn list_processes(limit: usize) -> Vec<ProcessInfo> {
    let mut items: Vec<ProcessInfo> = Vec::new();
    unsafe {
        let snapshot: HANDLE = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snapshot.is_null() || snapshot == (-1isize as HANDLE) {
            return items;
        }
        let mut entry: PROCESSENTRY32W = std::mem::zeroed();
        entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
        if Process32FirstW(snapshot, &mut entry) != 0 {
            loop {
                let pid = entry.th32ProcessID;
                if pid > 4 {
                    let fallback_name = wide_to_string(&entry.szExeFile);
                    let (name, exe_path) = process_path_and_name(pid)
                        .unwrap_or_else(|| (fallback_name.clone(), String::new()));
                    if !name.is_empty() {
                        let memory = memory_bytes(pid);
                        items.push(ProcessInfo {
                            pid,
                            name,
                            exe_path,
                            memory_mb: ((memory as f64 / (1024.0 * 1024.0)) * 10.0).round() / 10.0,
                        });
                    }
                }
                entry.dwSize = size_of::<PROCESSENTRY32W>() as u32;
                if Process32NextW(snapshot, &mut entry) == 0 {
                    break;
                }
            }
        }
        CloseHandle(snapshot);
    }
    items.sort_by(|a, b| {
        b.memory_mb
            .partial_cmp(&a.memory_mb)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });
    items.truncate(limit.clamp(1, 200));
    items
}

#[tauri::command]
pub fn list_top_processes(limit: Option<usize>) -> Vec<ProcessInfo> {
    list_processes(limit.unwrap_or(80))
}

#[tauri::command]
pub fn kill_process(pid: u32) -> Result<String, String> {
    if pid <= 4 {
        return Err("That is a protected system process.".into());
    }
    if pid == std::process::id() {
        return Err("SpotlightForWindows cannot end its own process.".into());
    }
    let (name, _) = unsafe { process_path_and_name(pid) }
        .ok_or_else(|| "That process is no longer running or cannot be accessed.".to_string())?;
    if CRITICAL.contains(&name.to_lowercase().as_str()) {
        return Err(format!("{name} is a critical Windows process and cannot be ended here."));
    }
    unsafe {
        let handle = OpenProcess(PROCESS_TERMINATE, 0, pid);
        if handle.is_null() {
            return Err(format!(
                "Access denied while ending {name}. It may be running as administrator."
            ));
        }
        let ok = TerminateProcess(handle, 1);
        CloseHandle(handle);
        if ok == 0 {
            return Err(format!("Windows could not end {name}."));
        }
    }
    Ok(format!("Ended {name} (PID {pid})"))
}
