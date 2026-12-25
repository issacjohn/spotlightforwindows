use serde::Serialize;
use std::mem::{size_of, zeroed};
use windows_sys::Win32::Foundation::{CloseHandle, HWND, LPARAM, RECT};
use windows_sys::Win32::Graphics::Gdi::{GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST};
use windows_sys::Win32::System::Threading::{
    AttachThreadInput, GetCurrentThreadId, OpenProcess, QueryFullProcessImageNameW,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows_sys::Win32::UI::Input::KeyboardAndMouse::SetFocus;
use windows_sys::Win32::UI::WindowsAndMessaging::{
    BringWindowToTop, EnumWindows, GetForegroundWindow, GetWindow, GetWindowLongPtrW,
    GetWindowRect, SetForegroundWindow, SW_SHOW,
    GetWindowTextLengthW, GetWindowTextW, GetWindowThreadProcessId, IsIconic, IsWindow,
    IsWindowVisible, SetWindowPos, ShowWindow, GWL_EXSTYLE, GW_OWNER,
    SWP_NOACTIVATE, SWP_NOZORDER, SWP_NOMOVE, SWP_NOSIZE, SW_MAXIMIZE,
    SW_MINIMIZE, SW_RESTORE, WS_EX_TOOLWINDOW,
};

#[derive(Clone, Debug, Serialize)]
pub struct WindowInfo {
    pub hwnd: isize,
    pub title: String,
    pub process: String,
    #[serde(rename = "exePath")]
    pub exe_path: String,
}

fn window_title(hwnd: HWND) -> String {
    unsafe {
        let len = GetWindowTextLengthW(hwnd);
        if len <= 0 {
            return String::new();
        }
        let mut buf = vec![0u16; (len + 1) as usize];
        let copied = GetWindowTextW(hwnd, buf.as_mut_ptr(), buf.len() as i32);
        if copied <= 0 {
            return String::new();
        }
        String::from_utf16_lossy(&buf[..copied as usize])
    }
}

fn process_info(pid: u32) -> (String, String) {
    unsafe {
        let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if handle.is_null() {
            return (String::new(), String::new());
        }
        let mut buf = vec![0u16; 1024];
        let mut size = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(handle, 0, buf.as_mut_ptr(), &mut size);
        CloseHandle(handle);
        if ok == 0 || size == 0 {
            return (String::new(), String::new());
        }
        let full = String::from_utf16_lossy(&buf[..size as usize]);
        let name = full.rsplit(['\\', '/']).next().unwrap_or(&full).to_string();
        (name, full)
    }
}

struct EnumData {
    items: Vec<WindowInfo>,
    self_pid: u32,
}

unsafe extern "system" fn enum_window_proc(hwnd: HWND, lparam: LPARAM) -> i32 {
    let data = &mut *(lparam as *mut EnumData);
    if IsWindowVisible(hwnd) == 0 {
        return 1;
    }
    if !GetWindow(hwnd, GW_OWNER).is_null() {
        return 1;
    }
    let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
    if (ex_style as u32 & WS_EX_TOOLWINDOW) != 0 {
        return 1;
    }
    let mut pid: u32 = 0;
    GetWindowThreadProcessId(hwnd, &mut pid);
    if pid == 0 || pid == data.self_pid {
        return 1;
    }
    let title = window_title(hwnd);
    if title.is_empty() || title == "Program Manager" || title == "Default IME" {
        return 1;
    }
    let (process, exe_path) = process_info(pid);
    // Skip known shell-only surfaces.
    let proc_lower = process.to_lowercase();
    if matches!(
        proc_lower.as_str(),
        "textinputhost.exe" | "searchapp.exe" | "searchhost.exe" | "startmenuexperiencehost.exe"
    ) {
        return 1;
    }
    data.items.push(WindowInfo {
        hwnd: hwnd as isize,
        title,
        process,
        exe_path,
    });
    if data.items.len() >= 250 { 0 } else { 1 }
}

pub fn list_open_windows() -> Vec<WindowInfo> {
    let mut data = EnumData {
        items: Vec::new(),
        self_pid: std::process::id(),
    };
    unsafe {
        EnumWindows(
            Some(enum_window_proc),
            &mut data as *mut EnumData as LPARAM,
        );
    }
    data.items
}

/// Force a window to the foreground using the AttachThreadInput workaround.
/// This makes global-hotkey activation reliable even when another app has
/// recently owned the foreground.
pub fn force_foreground(hwnd: *mut core::ffi::c_void) {
    if hwnd.is_null() {
        return;
    }
    unsafe {
        let fg = GetForegroundWindow();
        let fg_tid = if fg.is_null() {
            0
        } else {
            GetWindowThreadProcessId(fg, std::ptr::null_mut())
        };
        let cur_tid = GetCurrentThreadId();
        let attached =
            fg_tid != 0 && fg_tid != cur_tid && AttachThreadInput(cur_tid, fg_tid, 1) != 0;
        ShowWindow(hwnd, SW_SHOW);
        BringWindowToTop(hwnd);
        let _ = SetForegroundWindow(hwnd);
        SetFocus(hwnd);
        if attached {
            AttachThreadInput(cur_tid, fg_tid, 0);
        }
    }
}

pub fn focus_window(hwnd_value: isize) -> Result<(), String> {
    let hwnd = hwnd_value as HWND;
    unsafe {
        if hwnd.is_null() || IsWindow(hwnd) == 0 {
            return Err("That window is no longer open.".into());
        }
        if IsIconic(hwnd) != 0 {
            ShowWindow(hwnd, SW_RESTORE);
        }
        let _ = SetWindowPos(
            hwnd,
            std::ptr::null_mut(),
            0,
            0,
            0,
            0,
            SWP_NOZORDER | SWP_NOACTIVATE | SWP_NOSIZE | SWP_NOMOVE,
        );
        windows_sys::Win32::UI::WindowsAndMessaging::SetForegroundWindow(hwnd);
    }
    Ok(())
}

fn set_bounds(hwnd: HWND, x: i32, y: i32, w: i32, h: i32) {
    unsafe {
        SetWindowPos(hwnd, std::ptr::null_mut(), x, y, w.max(120), h.max(80), SWP_NOZORDER | SWP_NOACTIVATE);
    }
}

pub fn apply_window_action(hwnd_value: isize, action: &str) -> Result<(), String> {
    let hwnd = hwnd_value as HWND;
    if hwnd.is_null() {
        return Err("No previous window to manage. Open a window first, then try again.".into());
    }
    unsafe {
        if IsWindow(hwnd) == 0 {
            return Err("The previous window is no longer available.".into());
        }
        if action == "minimize" {
            ShowWindow(hwnd, SW_MINIMIZE);
            return Ok(());
        }
        if action == "maximize" {
            ShowWindow(hwnd, SW_MAXIMIZE);
            return Ok(());
        }
        if action == "restore" {
            ShowWindow(hwnd, SW_RESTORE);
            return Ok(());
        }
        if IsIconic(hwnd) != 0 {
            ShowWindow(hwnd, SW_RESTORE);
        }

        let monitor = MonitorFromWindow(hwnd, MONITOR_DEFAULTTONEAREST);
        if monitor.is_null() {
            return Err("Could not determine the window's monitor.".into());
        }
        let mut info: MONITORINFO = zeroed();
        info.cbSize = size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(monitor, &mut info) == 0 {
            return Err("Could not read monitor bounds.".into());
        }
        let work: RECT = info.rcWork;
        let wx = work.left;
        let wy = work.top;
        let ww = work.right - work.left;
        let wh = work.bottom - work.top;
        if ww <= 0 || wh <= 0 {
            return Err("Monitor work area is unavailable.".into());
        }

        match action {
            "left-half" => set_bounds(hwnd, wx, wy, ww / 2, wh),
            "right-half" => set_bounds(hwnd, wx + ww / 2, wy, ww - ww / 2, wh),
            "top-half" => set_bounds(hwnd, wx, wy, ww, wh / 2),
            "bottom-half" => set_bounds(hwnd, wx, wy + wh / 2, ww, wh - wh / 2),
            "top-left" => set_bounds(hwnd, wx, wy, ww / 2, wh / 2),
            "top-right" => set_bounds(hwnd, wx + ww / 2, wy, ww - ww / 2, wh / 2),
            "bottom-left" => set_bounds(hwnd, wx, wy + wh / 2, ww / 2, wh - wh / 2),
            "bottom-right" => set_bounds(hwnd, wx + ww / 2, wy + wh / 2, ww - ww / 2, wh - wh / 2),
            "center" => {
                // Restore first if the window is maximized so we know its real size.
                let mut rect: RECT = zeroed();
                if GetWindowRect(hwnd, &mut rect) == 0 {
                    return Err("Could not read the window bounds.".into());
                }
                let mut width = (rect.right - rect.left).max(320);
                let mut height = (rect.bottom - rect.top).max(220);
                if width > (ww as f64 * 0.92) as i32 || height > (wh as f64 * 0.92) as i32 {
                    // Maximized or oversized: use a comfortable centered size.
                    ShowWindow(hwnd, SW_RESTORE);
                    width = ((ww as f64) * 0.7) as i32;
                    height = ((wh as f64) * 0.8) as i32;
                }
                let x = wx + (ww - width) / 2;
                let y = wy + (wh - height) / 2;
                set_bounds(hwnd, x, y, width, height);
            }
            other => return Err(format!("Unknown window action: {other}")),
        }
    }
    Ok(())
}

pub fn foreground_window() -> isize {
    unsafe { windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow() as isize }
}

pub fn foreground_process_id() -> u32 {
    unsafe {
        let hwnd = windows_sys::Win32::UI::WindowsAndMessaging::GetForegroundWindow();
        if hwnd.is_null() {
            return 0;
        }
        let mut pid: u32 = 0;
        GetWindowThreadProcessId(hwnd, &mut pid);
        pid
    }
}

