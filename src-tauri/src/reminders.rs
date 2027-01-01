use serde::{Deserialize, Serialize};
use std::fs;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter, Manager, State};
use windows::core::HSTRING;
use windows::Data::Xml::Dom::XmlDocument;
use windows::UI::Notifications::{ToastNotification, ToastNotificationManager};

use crate::AppState;

static REMINDER_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Reminder {
    pub id: String,
    pub title: String,
    pub body: String,
    #[serde(rename = "fireAt")]
    pub fire_at: u64,
    #[serde(default = "reminder_kind")]
    pub kind: String,
}

fn reminder_kind() -> String {
    "reminder".into()
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn reminders_path() -> std::path::PathBuf {
    crate::store::data_dir().join("reminders.json")
}

pub fn load_reminders() -> Vec<Reminder> {
    let raw = match fs::read_to_string(reminders_path()) {
        Ok(raw) => raw,
        Err(_) => return Vec::new(),
    };
    serde_json::from_str::<Vec<Reminder>>(&raw).unwrap_or_default()
}

fn save_reminders(reminders: &[Reminder]) {
    if let Ok(bytes) = serde_json::to_vec(reminders) {
        let path = reminders_path();
        let tmp = path.with_extension("json.tmp");
        if fs::write(&tmp, bytes).is_ok() && fs::rename(&tmp, &path).is_err() {
            let _ = fs::remove_file(&path);
            let _ = fs::rename(&tmp, &path);
        }
    }
}

fn escape_xml(value: &str) -> String {
    value
        .chars()
        .map(|c| match c {
            '&' => "&amp;".to_string(),
            '<' => "&lt;".to_string(),
            '>' => "&gt;".to_string(),
            '"' => "&quot;".to_string(),
            '\'' => "&apos;".to_string(),
            _ => c.to_string(),
        })
        .collect()
}

pub fn show_toast(title: &str, body: &str) -> Result<(), String> {
    let xml = format!(
        "<toast><visual><binding template=\"ToastGeneric\"><text>{}</text><text>{}</text></binding></visual></toast>",
        escape_xml(title),
        escape_xml(body)
    );
    let doc = XmlDocument::new().map_err(|e| e.to_string())?;
    doc.LoadXml(&HSTRING::from(xml)).map_err(|e| e.to_string())?;
    let toast = ToastNotification::CreateToastNotification(&doc).map_err(|e| e.to_string())?;
    let notifier = ToastNotificationManager::CreateToastNotifierWithId(&HSTRING::from(
        "com.issacjohn.spotlightforwindows",
    ))
    .map_err(|e| e.to_string())?;
    notifier.Show(&toast).map_err(|e| e.to_string())
}

fn scheduler_loop(app: AppHandle) {
    // WinRT requires COM to be initialized on this worker thread.
    unsafe {
        let _ = windows::Win32::System::Com::CoInitializeEx(
            None,
            windows::Win32::System::Com::COINIT_MULTITHREADED,
        );
    }
    let mut toast_warned = false;
    loop {
        std::thread::sleep(Duration::from_millis(500));
        let state = app.state::<AppState>();
        let due: Vec<Reminder> = {
            let Ok(mut guard) = state.reminders.lock() else {
                continue;
            };
            let now = now_ms();
            let mut due = Vec::new();
            let mut index = 0;
            while index < guard.len() {
                if guard[index].fire_at <= now {
                    due.push(guard.remove(index));
                } else {
                    index += 1;
                }
            }
            if !due.is_empty() {
                save_reminders(&guard);
            }
            due
        };
        for reminder in due {
            let event = serde_json::json!({
                "id": reminder.id,
                "title": reminder.title,
                "body": reminder.body,
                "kind": reminder.kind,
            });
            let _ = app.emit("reminder://fired", &event);
            if let Err(err) = show_toast(&reminder.title, &reminder.body) {
                if !toast_warned {
                    toast_warned = true;
                    crate::store::append_log("reminders", &format!("Windows toast failed: {err}"));
                }
            }
        }
    }
}

pub fn start_scheduler(app: AppHandle) {
    std::thread::spawn(move || scheduler_loop(app));
}

#[tauri::command]
pub fn add_reminder(
    state: State<'_, AppState>,
    title: String,
    body: String,
    seconds: u64,
    kind: Option<String>,
) -> Result<Reminder, String> {
    if !(1..=2_592_000).contains(&seconds) {
        return Err("Choose a delay between 1 second and 30 days.".into());
    }
    let title = title.trim().to_string();
    let body = body.trim().to_string();
    if title.is_empty() {
        return Err("A reminder needs a title.".into());
    }
    let reminder = Reminder {
        id: format!("rem-{}-{}", now_ms(), REMINDER_COUNTER.fetch_add(1, Ordering::Relaxed)),
        title: title.chars().take(120).collect(),
        body: body.chars().take(500).collect(),
        fire_at: now_ms() + seconds * 1000,
        kind: kind
            .filter(|k| k == "timer" || k == "reminder")
            .unwrap_or_else(|| "reminder".into()),
    };
    let mut guard = state
        .reminders
        .lock()
        .map_err(|_| "Reminders are unavailable.".to_string())?;
    guard.push(reminder.clone());
    save_reminders(&guard);
    Ok(reminder)
}

#[tauri::command]
pub fn list_reminders(state: State<'_, AppState>) -> Vec<Reminder> {
    state
        .reminders
        .lock()
        .map(|g| g.clone())
        .unwrap_or_default()
}

#[tauri::command]
pub fn cancel_reminder(state: State<'_, AppState>, id: String) -> Result<Vec<Reminder>, String> {
    let mut guard = state
        .reminders
        .lock()
        .map_err(|_| "Reminders are unavailable.".to_string())?;
    guard.retain(|r| r.id != id);
    save_reminders(&guard);
    Ok(guard.clone())
}

/// One-shot test hook used by the Diagnostics panel.
#[tauri::command]
pub fn test_notification() -> Result<(), String> {
    show_toast(
        "SpotlightForWindows",
        "Notifications are working. Reminders and timers will appear like this.",
    )
}
