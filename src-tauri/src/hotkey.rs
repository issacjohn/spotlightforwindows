use std::mem::zeroed;
use std::ptr;
use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::{mpsc, Mutex, OnceLock};
use std::thread;
use std::time::Duration;
use tauri::AppHandle;
use windows_sys::Win32::Foundation::{LPARAM, LRESULT, WPARAM};
use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
use windows_sys::Win32::System::Threading::GetCurrentThreadId;
use windows_sys::Win32::UI::Input::KeyboardAndMouse::{
    RegisterHotKey, UnregisterHotKey, MOD_ALT as W_MOD_ALT, MOD_CONTROL as W_MOD_CONTROL,
    MOD_NOREPEAT, MOD_SHIFT as W_MOD_SHIFT, MOD_WIN as W_MOD_WIN, VK_BACK, VK_DELETE, VK_DOWN,
    VK_END, VK_ESCAPE, VK_F1, VK_F24, VK_HOME, VK_INSERT, VK_LEFT, VK_NEXT, VK_PRIOR, VK_RETURN,
    VK_RIGHT, VK_SNAPSHOT, VK_SPACE, VK_TAB, VK_UP,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    CallNextHookEx, GetMessageW, PeekMessageW, PostThreadMessageW, SetWindowsHookExW,
    KBDLLHOOKSTRUCT, MSG, PM_NOREMOVE, WH_KEYBOARD_LL, WM_APP, WM_HOTKEY, WM_KEYDOWN, WM_KEYUP,
    WM_SYSKEYDOWN, WM_SYSKEYUP,
};

const MOD_CTRL: u8 = 1;
const MOD_ALT: u8 = 2;
const MOD_SHIFT: u8 = 4;
const MOD_WIN: u8 = 8;
const HOTKEY_ID: i32 = 0x5346;
const CLIP_HOTKEY_ID: i32 = 0x5347;
const SCREENSHOT_HOTKEY_ID: i32 = 0x5348;
const WM_REGISTER_HOTKEY: u32 = WM_APP + 1;
const WM_REGISTER_CLIP_HOTKEY: u32 = WM_APP + 2;
const WM_REGISTER_SCREENSHOT_HOTKEY: u32 = WM_APP + 3;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct HotkeyCombo {
    pub mods: u8,
    pub vk: u32,
}

impl HotkeyCombo {
    fn canonical(&self) -> String {
        let mut parts: Vec<String> = Vec::new();
        if self.mods & MOD_CTRL != 0 {
            parts.push("Ctrl".into());
        }
        if self.mods & MOD_ALT != 0 {
            parts.push("Alt".into());
        }
        if self.mods & MOD_SHIFT != 0 {
            parts.push("Shift".into());
        }
        if self.mods & MOD_WIN != 0 {
            parts.push("Win".into());
        }
        parts.push(key_display(self.vk));
        parts.join("+")
    }
}

fn key_display(vk: u32) -> String {
    if (0x41..=0x5A).contains(&vk) {
        return char::from_u32(vk)
            .map(|c| c.to_string())
            .unwrap_or_default();
    }
    if (0x30..=0x39).contains(&vk) {
        return char::from_u32(vk)
            .map(|c| c.to_string())
            .unwrap_or_default();
    }
    if (VK_F1 as u32..=VK_F24 as u32).contains(&vk) {
        return format!("F{}", vk - VK_F1 as u32 + 1);
    }
    match vk {
        v if v == VK_SNAPSHOT as u32 => "PrintScreen".into(),
        v if v == VK_SPACE as u32 => "Space".into(),
        v if v == VK_RETURN as u32 => "Enter".into(),
        v if v == VK_ESCAPE as u32 => "Escape".into(),
        v if v == VK_TAB as u32 => "Tab".into(),
        v if v == VK_BACK as u32 => "Backspace".into(),
        v if v == VK_DELETE as u32 => "Delete".into(),
        v if v == VK_INSERT as u32 => "Insert".into(),
        v if v == VK_HOME as u32 => "Home".into(),
        v if v == VK_END as u32 => "End".into(),
        v if v == VK_PRIOR as u32 => "PageUp".into(),
        v if v == VK_NEXT as u32 => "PageDown".into(),
        v if v == VK_UP as u32 => "Up".into(),
        v if v == VK_DOWN as u32 => "Down".into(),
        v if v == VK_LEFT as u32 => "Left".into(),
        v if v == VK_RIGHT as u32 => "Right".into(),
        0xBD => "Minus".into(),
        0xBB => "Equal".into(),
        0xBF => "Slash".into(),
        0xBC => "Comma".into(),
        0xBE => "Period".into(),
        0xBA => "Semicolon".into(),
        0xDE => "Quote".into(),
        0xDB => "BracketLeft".into(),
        0xDD => "BracketRight".into(),
        0xC0 => "Backquote".into(),
        0x6B => "Plus".into(),
        _ => format!("VK{vk:02X}"),
    }
}

fn parse_key(part: &str) -> Option<u32> {
    let lower = part.to_lowercase();
    if lower.len() == 1 {
        let ch = lower.chars().next()?;
        if ch.is_ascii_alphabetic() {
            return Some(ch.to_ascii_uppercase() as u32);
        }
        if ch.is_ascii_digit() {
            return Some(ch as u32);
        }
        return match ch {
            '-' => Some(0xBD),
            '=' => Some(0xBB),
            '/' => Some(0xBF),
            ',' => Some(0xBC),
            '.' => Some(0xBE),
            ';' => Some(0xBA),
            '\'' => Some(0xDE),
            '[' => Some(0xDB),
            ']' => Some(0xDD),
            '`' => Some(0xC0),
            _ => None,
        };
    }
    if lower.starts_with('f') {
        if let Ok(n) = lower[1..].parse::<u32>() {
            if (1..=24).contains(&n) {
                return Some(VK_F1 as u32 + n - 1);
            }
        }
    }
    let vk = match lower.as_str() {
        "printscreen" | "prtsc" | "prtscr" | "print" => VK_SNAPSHOT as u32,
        "space" | "spacebar" => VK_SPACE as u32,
        "enter" | "return" => VK_RETURN as u32,
        "esc" | "escape" => VK_ESCAPE as u32,
        "tab" => VK_TAB as u32,
        "backspace" => VK_BACK as u32,
        "delete" | "del" => VK_DELETE as u32,
        "insert" | "ins" => VK_INSERT as u32,
        "home" => VK_HOME as u32,
        "end" => VK_END as u32,
        "pageup" | "pgup" => VK_PRIOR as u32,
        "pagedown" | "pgdn" => VK_NEXT as u32,
        "up" | "arrowup" => VK_UP as u32,
        "down" | "arrowdown" => VK_DOWN as u32,
        "left" | "arrowleft" => VK_LEFT as u32,
        "right" | "arrowright" => VK_RIGHT as u32,
        "minus" => 0xBD,
        "equal" => 0xBB,
        "plus" => 0x6B,
        "slash" => 0xBF,
        "comma" => 0xBC,
        "period" => 0xBE,
        "semicolon" => 0xBA,
        "quote" => 0xDE,
        "bracketleft" => 0xDB,
        "bracketright" => 0xDD,
        "backquote" => 0xC0,
        _ => return None,
    };
    Some(vk)
}

pub fn parse_hotkey(input: &str) -> Option<HotkeyCombo> {
    let parts: Vec<&str> = input
        .split('+')
        .map(|p| p.trim())
        .filter(|p| !p.is_empty())
        .collect();
    if parts.is_empty() {
        return None;
    }
    let mut mods: u8 = 0;
    let mut vk: Option<u32> = None;
    for part in parts {
        let lower = part.to_lowercase();
        match lower.as_str() {
            "ctrl" | "control" => {
                mods |= MOD_CTRL;
                continue;
            }
            "alt" | "option" => {
                mods |= MOD_ALT;
                continue;
            }
            "shift" => {
                mods |= MOD_SHIFT;
                continue;
            }
            "win" | "windows" | "meta" | "super" | "cmd" | "command" => {
                mods |= MOD_WIN;
                continue;
            }
            _ => {}
        }
        if vk.is_some() {
            return None;
        }
        vk = parse_key(part);
        if vk.is_none() {
            return None;
        }
    }
    let Some(vk) = vk else {
        return None;
    };
    // Bare keys are only allowed for PrintScreen (the default screenshot
    // shortcut). Everything else needs at least one modifier.
    if mods == 0 && vk != VK_SNAPSHOT as u32 {
        return None;
    }
    Some(HotkeyCombo { mods, vk })
}

static APP_STORE: OnceLock<AppHandle> = OnceLock::new();
static HOOK_COMBO: Mutex<Option<HotkeyCombo>> = Mutex::new(None);
static SCREENSHOT_HOOK_COMBO: Mutex<Option<HotkeyCombo>> = Mutex::new(None);
static SCREENSHOT_SWALLOW_UP: AtomicBool = AtomicBool::new(false);
static MOD_STATE: AtomicU8 = AtomicU8::new(0);
static HOOK_TRIGGERED: AtomicBool = AtomicBool::new(false);
static SWALLOW_KEY_UP: AtomicBool = AtomicBool::new(false);
static MOD_UP_MASK: AtomicU8 = AtomicU8::new(0);
static REGISTER_THREAD_ID: OnceLock<u32> = OnceLock::new();
static HOOK_INSTALLED: AtomicBool = AtomicBool::new(false);

struct PendingRegister {
    slot: u8,
    combo: Option<HotkeyCombo>,
    resp: mpsc::Sender<Result<(), String>>,
}

static PENDING_REGISTER: Mutex<Option<PendingRegister>> = Mutex::new(None);

fn modifier_bit(vk: u32) -> u8 {
    match vk {
        0x11 | 0xA2 | 0xA3 => MOD_CTRL,
        0x12 | 0xA4 | 0xA5 => MOD_ALT,
        0x10 | 0xA0 | 0xA1 => MOD_SHIFT,
        0x5B | 0x5C => MOD_WIN,
        _ => 0,
    }
}

unsafe extern "system" fn keyboard_hook_proc(
    code: i32,
    wparam: WPARAM,
    lparam: LPARAM,
) -> LRESULT {
    if code >= 0 {
        let kb = &*(lparam as *const KBDLLHOOKSTRUCT);
        let msg = wparam as u32;
        let vk = kb.vkCode;
        let is_down = msg == WM_KEYDOWN || msg == WM_SYSKEYDOWN;
        let is_up = msg == WM_KEYUP || msg == WM_SYSKEYUP;

        // Track modifier state ourselves; GetAsyncKeyState is not reliable for
        // Windows-key chords inside low-level hooks.
        let mod_bit = modifier_bit(vk);
        if mod_bit != 0 {
            if is_down {
                MOD_STATE.fetch_or(mod_bit, Ordering::SeqCst);
            }
            if is_up {
                MOD_STATE.fetch_and(!mod_bit, Ordering::SeqCst);
                let mask = MOD_UP_MASK.load(Ordering::SeqCst);
                if mask & mod_bit != 0 {
                    MOD_UP_MASK.store(mask & !mod_bit, Ordering::SeqCst);
                    return 1;
                }
            }
        }

        let combo = HOOK_COMBO.lock().ok().and_then(|g| *g);
        if let Some(combo) = combo {
            // Windows-key chords use the low-level hook because RegisterHotKey
            // cannot claim reserved chords such as Win+Space. The chord is
            // swallowed so Windows does not also switch keyboard layouts or
            // open the Start menu.
            if combo.mods & MOD_WIN != 0 {
                if is_down && vk == combo.vk {
                    if HOOK_TRIGGERED.load(Ordering::SeqCst) {
                        return 1;
                    }
                    if MOD_STATE.load(Ordering::SeqCst) == combo.mods {
                        HOOK_TRIGGERED.store(true, Ordering::SeqCst);
                        SWALLOW_KEY_UP.store(true, Ordering::SeqCst);
                        MOD_UP_MASK.store(combo.mods, Ordering::SeqCst);
                        // Consume the modifier state right away so a later
                        // plain Space can never inherit a stale Win bit.
                        MOD_STATE.store(0, Ordering::SeqCst);
                        if let Some(app) = APP_STORE.get() {
                            let app = app.clone();
                            std::thread::spawn(move || {
                                crate::toggle_launcher(&app);
                            });
                        }
                        return 1;
                    }
                }
                if is_up && vk == combo.vk {
                    HOOK_TRIGGERED.store(false, Ordering::SeqCst);
                    if SWALLOW_KEY_UP.swap(false, Ordering::SeqCst) {
                        return 1;
                    }
                }
            }
        }

        // Screenshot hotkey (PrintScreen by default). This must be swallowed
        // in the low-level hook because Windows' own Snipping Tool intercepts
        // PrintScreen before RegisterHotKey ever sees it.
        let shot = SCREENSHOT_HOOK_COMBO.lock().ok().and_then(|g| *g);
        if let Some(combo) = shot {
            if vk == combo.vk && is_down {
                let already = SCREENSHOT_SWALLOW_UP.load(Ordering::SeqCst);
                if already {
                    return 1;
                }
                if MOD_STATE.load(Ordering::SeqCst) == combo.mods {
                    SCREENSHOT_SWALLOW_UP.store(true, Ordering::SeqCst);
                    if combo.mods != 0 {
                        MOD_STATE.fetch_and(!combo.mods, Ordering::SeqCst);
                    }
                    if let Some(app) = APP_STORE.get() {
                        let app = app.clone();
                        std::thread::spawn(move || {
                            if let Err(err) =
                                crate::screenshots::start_capture(app, "region")
                            {
                                crate::store::append_log("screenshots", &err);
                            }
                        });
                    }
                    return 1;
                }
            } else if vk == combo.vk && is_up {
                if SCREENSHOT_SWALLOW_UP.swap(false, Ordering::SeqCst) {
                    return 1;
                }
            }
        }
    }
    CallNextHookEx(ptr::null_mut(), code, wparam, lparam)
}

fn ensure_keyboard_hook() {
    if HOOK_INSTALLED.swap(true, Ordering::SeqCst) {
        return;
    }
    spawn_keyboard_hook();
}

fn spawn_keyboard_hook() {
    thread::spawn(move || unsafe {
        let module = GetModuleHandleW(ptr::null());
        let hook = SetWindowsHookExW(WH_KEYBOARD_LL, Some(keyboard_hook_proc), module, 0);
        if hook.is_null() {
            return;
        }
        let mut msg: MSG = zeroed();
        while GetMessageW(&mut msg, ptr::null_mut(), 0, 0) > 0 {}
    });
}

fn spawn_register_thread() {
    let (tx, rx) = mpsc::channel::<u32>();
    thread::spawn(move || unsafe {
        // Force creation of the thread message queue before exposing the id.
        let mut msg: MSG = zeroed();
        PeekMessageW(&mut msg, ptr::null_mut(), WM_APP, WM_APP, PM_NOREMOVE);
        let tid = GetCurrentThreadId();
        let _ = tx.send(tid);
        loop {
            let ret = GetMessageW(&mut msg, ptr::null_mut(), 0, 0);
            if ret <= 0 {
                break;
            }
            if matches!(
                msg.message,
                WM_REGISTER_HOTKEY | WM_REGISTER_CLIP_HOTKEY | WM_REGISTER_SCREENSHOT_HOTKEY
            ) {
                let pending = PENDING_REGISTER.lock().ok().and_then(|mut g| g.take());
                if let Some(pending) = pending {
                    let id = match pending.slot {
                        1 => CLIP_HOTKEY_ID,
                        2 => SCREENSHOT_HOTKEY_ID,
                        _ => HOTKEY_ID,
                    };
                    let result = match pending.combo {
                        None => {
                            UnregisterHotKey(ptr::null_mut(), id);
                            Ok(())
                        }
                        Some(combo) => {
                            UnregisterHotKey(ptr::null_mut(), id);
                            let flags = to_register_modifiers(combo.mods) | MOD_NOREPEAT;
                            if RegisterHotKey(ptr::null_mut(), id, flags, combo.vk) != 0 {
                                Ok(())
                            } else {
                                Err("Windows refused that shortcut — it may already be in use by another app.".to_string())
                            }
                        }
                    };
                    let _ = pending.resp.send(result);
                }
            } else if msg.message == WM_HOTKEY {
                if let Some(app) = APP_STORE.get() {
                    if msg.wParam as i32 == HOTKEY_ID {
                        crate::toggle_launcher(app);
                    } else if msg.wParam as i32 == CLIP_HOTKEY_ID {
                        crate::show_launcher_window(app, Some("clipboard"), None);
                    } else if msg.wParam as i32 == SCREENSHOT_HOTKEY_ID {
                        if let Err(err) =
                            crate::screenshots::start_capture(app.clone(), "region")
                        {
                            crate::store::append_log("screenshots", &err);
                        }
                    }
                }
            }
        }
    });
    if let Ok(tid) = rx.recv_timeout(Duration::from_secs(2)) {
        let _ = REGISTER_THREAD_ID.set(tid);
    }
}

fn to_register_modifiers(mods: u8) -> u32 {
    let mut out = 0u32;
    if mods & MOD_CTRL != 0 {
        out |= W_MOD_CONTROL;
    }
    if mods & MOD_ALT != 0 {
        out |= W_MOD_ALT;
    }
    if mods & MOD_SHIFT != 0 {
        out |= W_MOD_SHIFT;
    }
    if mods & MOD_WIN != 0 {
        out |= W_MOD_WIN;
    }
    out
}

fn send_register_command(combo: Option<HotkeyCombo>, slot: u8) -> Result<(), String> {
    let Some(tid) = REGISTER_THREAD_ID.get().copied() else {
        return Err("Hotkey service is not ready yet.".into());
    };
    let (tx, rx) = mpsc::channel();
    if let Ok(mut pending) = PENDING_REGISTER.lock() {
        *pending = Some(PendingRegister {
            slot,
            combo,
            resp: tx,
        });
    }
    unsafe {
        let message = match slot {
            1 => WM_REGISTER_CLIP_HOTKEY,
            2 => WM_REGISTER_SCREENSHOT_HOTKEY,
            _ => WM_REGISTER_HOTKEY,
        };
        if PostThreadMessageW(tid, message, 0, 0) == 0 {
            return Err("Could not reach the hotkey service.".into());
        }
    }
    rx.recv_timeout(Duration::from_secs(2))
        .map_err(|_| "Hotkey registration timed out.".to_string())?
}

fn external_handler_owns(canonical: &str) -> bool {
    let path = crate::store::data_dir().join("external-hotkey.txt");
    match std::fs::read_to_string(path) {
        Ok(content) => content
            .lines()
            .any(|line| line.trim().eq_ignore_ascii_case(canonical)),
        Err(_) => false,
    }
}

pub fn apply_hotkey(accelerator: &str) -> Result<String, String> {
    let combo = parse_hotkey(accelerator).ok_or_else(|| {
        "That shortcut is not valid. Use a modifier (Ctrl, Alt, Shift or Win) plus a key, e.g. Win+Space or Alt+Space.".to_string()
    })?;
    let canonical = combo.canonical();
    HOOK_TRIGGERED.store(false, Ordering::SeqCst);
    SWALLOW_KEY_UP.store(false, Ordering::SeqCst);
    MOD_UP_MASK.store(0, Ordering::SeqCst);
    MOD_STATE.store(0, Ordering::SeqCst);

    // If a system-level helper (for example a Win->Ctrl AutoHotkey remap)
    // advertises that it already owns this exact shortcut, let it handle the
    // chord and toggle this app via `--toggle`. This avoids two hooks fighting
    // over Win+Space and keeps the other helper's modifier state in sync.
    if combo.mods & MOD_WIN != 0 && external_handler_owns(&canonical) {
        if let Ok(mut guard) = HOOK_COMBO.lock() {
            *guard = None;
        }
        let _ = send_register_command(None, 0);
        return Ok(canonical);
    }

    if combo.mods & MOD_WIN != 0 {
        // Use the low-level hook for Windows-key combos; RegisterHotKey cannot
        // claim reserved chords such as Win+Space. Install the hook lazily so
        // an external helper that owns this chord never has another hook in
        // front of it.
        ensure_keyboard_hook();
        if let Ok(mut guard) = HOOK_COMBO.lock() {
            *guard = Some(combo);
        }
        let _ = send_register_command(None, 0);
    } else {
        // Non-Windows combos go through the native RegisterHotKey API.
        if let Ok(mut guard) = HOOK_COMBO.lock() {
            *guard = None;
        }
        send_register_command(Some(combo), 0)?;
    }
    Ok(canonical)
}

/// Register the shortcut that opens clipboard history directly. Windows-key
/// chords are reserved for the main launcher toggle, so clipboard shortcuts
/// use the native RegisterHotKey path.
pub fn apply_clipboard_hotkey(accelerator: &str) -> Result<String, String> {
    let trimmed = accelerator.trim();
    if trimmed.is_empty() {
        let _ = send_register_command(None, 1);
        return Ok(String::new());
    }
    let combo = parse_hotkey(trimmed).ok_or_else(|| {
        "That clipboard shortcut is not valid. Use a modifier (Ctrl, Alt or Shift) plus a key, e.g. Alt+Shift+V.".to_string()
    })?;
    if combo.mods & MOD_WIN != 0 {
        return Err("Clipboard shortcuts cannot use the Windows key; pick a combination like Alt+Shift+V.".into());
    }
    if combo.mods == 0 {
        return Err("Clipboard shortcuts need a modifier; pick a combination like Alt+Shift+V.".into());
    }
    send_register_command(Some(combo), 1)?;
    Ok(combo.canonical())
}

/// Register the global screenshot shortcut (PrintScreen by default). Bare
/// PrintScreen is allowed; other bare keys are rejected.
pub fn apply_screenshot_hotkey(accelerator: &str) -> Result<String, String> {
    let trimmed = accelerator.trim();
    SCREENSHOT_SWALLOW_UP.store(false, Ordering::SeqCst);
    if trimmed.is_empty() {
        if let Ok(mut guard) = SCREENSHOT_HOOK_COMBO.lock() {
            *guard = None;
        }
        let _ = send_register_command(None, 2);
        return Ok(String::new());
    }
    let combo = parse_hotkey(trimmed).ok_or_else(|| {
        "That screenshot shortcut is not valid. Use PrintScreen or a modifier plus a key.".to_string()
    })?;
    if combo.mods == 0 && combo.vk != VK_SNAPSHOT as u32 {
        return Err("Without a modifier, only PrintScreen can be used for screenshots.".into());
    }
    // Use the low-level hook so PrintScreen is captured before Windows opens
    // the Snipping Tool overlay, and so modifier combos need no extra hotkey id.
    ensure_keyboard_hook();
    if let Ok(mut guard) = SCREENSHOT_HOOK_COMBO.lock() {
        *guard = Some(combo);
    }
    let _ = send_register_command(None, 2);
    Ok(combo.canonical())
}

/// Installs the global hotkey system and applies the saved shortcuts.
pub fn install(
    app: AppHandle,
    initial_hotkey: &str,
    initial_clipboard_hotkey: &str,
    initial_screenshot_hotkey: &str,
) {
    let _ = APP_STORE.set(app);
    spawn_register_thread();
    for _ in 0..20 {
        if REGISTER_THREAD_ID.get().is_some() {
            break;
        }
        thread::sleep(Duration::from_millis(25));
    }
    let _ = apply_hotkey(initial_hotkey);
    let _ = apply_clipboard_hotkey(initial_clipboard_hotkey);
    let _ = apply_screenshot_hotkey(initial_screenshot_hotkey);
}

#[tauri::command]
pub fn set_hotkey(accelerator: String) -> Result<String, String> {
    apply_hotkey(&accelerator)
}

#[tauri::command]
pub fn set_clipboard_hotkey(accelerator: String) -> Result<String, String> {
    apply_clipboard_hotkey(&accelerator)
}

#[tauri::command]
pub fn set_screenshot_hotkey(accelerator: String) -> Result<String, String> {
    apply_screenshot_hotkey(&accelerator)
}
