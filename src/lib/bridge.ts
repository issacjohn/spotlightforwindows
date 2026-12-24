import { invoke as tauriInvoke } from "@tauri-apps/api/core";
import { listen as tauriListen } from "@tauri-apps/api/event";
import type {
  AppEntry,
  AppInfo,
  ClipEntry,
  FileHit,
  FileIndexStatus,
  WindowInfo,
} from "./types";
import { normalizeHotkey } from "./hotkey";

export const isTauri =
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function invoke<T>(
  cmd: string,
  args?: Record<string, unknown>,
): Promise<T> {
  if (isTauri) {
    try {
      return await tauriInvoke<T>(cmd, args);
    } catch (error) {
      if (typeof error === "string") throw new Error(error);
      if (error instanceof Error) throw error;
      throw new Error(JSON.stringify(error));
    }
  }
  return mockInvoke<T>(cmd, args);
}

const mockListeners = new Map<string, Set<(payload: unknown) => void>>();

export function emitMockEvent(name: string, payload: unknown): void {
  const listeners = mockListeners.get(name);
  if (!listeners) return;
  listeners.forEach((handler) => handler(payload));
}

export async function onEvent<T>(
  name: string,
  handler: (payload: T) => void,
): Promise<() => void> {
  if (isTauri) {
    const unlisten = await tauriListen<T>(name, (event) => handler(event.payload));
    return unlisten;
  }
  const set = mockListeners.get(name) ?? new Set();
  const wrapped = (payload: unknown) => handler(payload as T);
  set.add(wrapped);
  mockListeners.set(name, set);
  return () => {
    set.delete(wrapped);
  };
}

/* ------------------------------------------------------------------ */
/*  Browser preview mock (also used by Playwright UI smoke tests)      */
/* ------------------------------------------------------------------ */

const MOCK_APPS: AppEntry[] = [
  ["Spotify", "Spotify.exe"],
  ["Visual Studio Code", "Code.exe"],
  ["Firefox", "firefox.exe"],
  ["File Explorer", "explorer.exe"],
  ["Windows Terminal", "wt.exe"],
  ["Settings", "windows.immersivecontrolpanel_cw5n1h2txyewy!microsoft.windows.immersivecontrolpanel"],
  ["Calculator", "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App"],
  ["Notepad", "Microsoft.WindowsNotepad_8wekyb3d8bbwe!App"],
  ["Paint", "Microsoft.Paint_8wekyb3d8bbwe!App"],
  ["Steam", "Steam.exe"],
  ["Discord", "Discord.exe"],
  ["OBS Studio", "obs64.exe"],
  ["Docker Desktop", "Docker Desktop.exe"],
  ["Task Manager", "Taskmgr.exe"],
  ["NVIDIA App", "nvidia app.exe"],
  ["Photos", "Microsoft.Windows.Photos_8wekyb3d8bbwe!App"],
  ["Snipping Tool", "Microsoft.ScreenSketch_8wekyb3d8bbwe!App"],
  ["Microsoft Word", "WINWORD.EXE"],
  ["Microsoft Excel", "EXCEL.EXE"],
  ["Microsoft Store", "Microsoft.WindowsStore_8wekyb3d8bbwe!App"],
  ["PowerShell 7", "pwsh.exe"],
  ["7-Zip File Manager", "7zFM.exe"],
  ["VLC media player", "vlc.exe"],
  ["Obsidian", "Obsidian.exe"],
].map(([name, appId]) => ({ id: `app-${appId}`, name, appId }));

const MOCK_FILES: FileHit[] = [
  { path: "C:\\Users\\issac\\Documents\\Resume\\Issac_John_Resume_v2.pdf", name: "Issac_John_Resume_v2.pdf", isDir: false, size: 284230, modified: Date.now() - 86400000 * 3, score: 0 },
  { path: "C:\\Users\\issac\\Documents\\Notes\\project-ideas.md", name: "project-ideas.md", isDir: false, size: 6420, modified: Date.now() - 86400000, score: 0 },
  { path: "C:\\Users\\issac\\Downloads\\SpotlightForWindows-Setup.exe", name: "SpotlightForWindows-Setup.exe", isDir: false, size: 12984000, modified: Date.now() - 3600000, score: 0 },
  { path: "C:\\Users\\issac\\Desktop\\SpotlightForWindows\\README.md", name: "README.md", isDir: false, size: 9110, modified: Date.now() - 120000, score: 0 },
  { path: "C:\\Users\\issac\\Desktop\\SpotlightForWindows\\assets\\logo.svg", name: "logo.svg", isDir: false, size: 4820, modified: Date.now() - 600000, score: 0 },
  { path: "C:\\Users\\issac\\Desktop\\tsterm", name: "tsterm", isDir: true, size: 0, modified: Date.now() - 86400000 * 5, score: 0 },
  { path: "C:\\Users\\issac\\Pictures\\Screenshots\\dashboard.png", name: "dashboard.png", isDir: false, size: 482100, modified: Date.now() - 172800000, score: 0 },
  { path: "C:\\Users\\issac\\Music\\playlist.m3u", name: "playlist.m3u", isDir: false, size: 1240, modified: Date.now() - 604800000, score: 0 },
];

const MOCK_WINDOWS: WindowInfo[] = [
  { hwnd: 1001, title: "SpotlightForWindows — Visual Studio Code", process: "Code.exe" },
  { hwnd: 1002, title: "Spotify Free", process: "Spotify.exe" },
  { hwnd: 1003, title: "Mozilla Firefox", process: "firefox.exe" },
  { hwnd: 1004, title: "Windows Terminal", process: "WindowsTerminal.exe" },
  { hwnd: 1005, title: "README.md - Notepad", process: "notepad.exe" },
];

const CLIP_KEY = "sfw:mock:clipboard";
const STORE_KEY = "sfw:mock:store";

function loadMockClipboard(): ClipEntry[] {
  try {
    const raw = localStorage.getItem(CLIP_KEY);
    if (raw) return JSON.parse(raw) as ClipEntry[];
  } catch {
    /* ignore */
  }
  const seeded: ClipEntry[] = [
    { id: "clip-seed-1", text: "https://github.com/issacjohn/spotlightforwindows", createdAt: Date.now() - 120000, pinned: true },
    { id: "clip-seed-2", text: "npm run tauri build", createdAt: Date.now() - 360000, pinned: false },
    { id: "clip-seed-3", text: "The best way to predict the future is to invent it.", createdAt: Date.now() - 3600000, pinned: false },
  ];
  saveMockClipboard(seeded);
  return seeded;
}

function saveMockClipboard(entries: ClipEntry[]): void {
  try {
    localStorage.setItem(CLIP_KEY, JSON.stringify(entries));
  } catch {
    /* ignore */
  }
}

async function mockCopy(text: string): Promise<void> {
  try {
    await navigator.clipboard?.writeText(text);
  } catch {
    /* clipboard API can be denied in headless previews */
  }
}

async function mockInvoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const a = args ?? {};
  const result = await (async (): Promise<unknown> => {
    switch (cmd) {
      case "get_app_info":
        return {
          version: "0.1.0-preview",
          name: "SpotlightForWindows",
          platform: "browser-preview",
          dataDir: "C:\\Users\\issac\\AppData\\Roaming\\SpotlightForWindows",
        } satisfies AppInfo;
      case "load_store":
        try {
          const raw = localStorage.getItem(STORE_KEY);
          return raw ? JSON.parse(raw) : null;
        } catch {
          return null;
        }
      case "save_store":
        try {
          localStorage.setItem(STORE_KEY, JSON.stringify(a.data));
        } catch {
          /* ignore */
        }
        return null;
      case "hide_window":
      case "resize_window":
      case "set_hide_on_blur":
      case "focus_window":
      case "window_action":
        return null;
      case "set_hotkey": {
        const normalized = normalizeHotkey(String(a.accelerator ?? ""));
        if (!normalized) throw new Error("That shortcut is not valid. Include a modifier (Ctrl, Alt, Shift or Win) and a key.");
        return normalized;
      }
      case "set_startup":
      case "get_startup":
        return Boolean(a.enabled);
      case "index_apps":
        return MOCK_APPS;
      case "get_app_icon":
        return null;
      case "launch_app":
      case "open_path":
      case "reveal_path":
      case "open_url":
        return null;
      case "start_file_index":
        setTimeout(() => {
          emitMockEvent("file-index://progress", { indexing: false, done: true, count: MOCK_FILES.length, roots: ["Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos"] });
        }, 150);
        return null;
      case "get_file_index_status":
        return { indexing: false, done: true, count: MOCK_FILES.length, roots: ["Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos"] } satisfies FileIndexStatus;
      case "search_files": {
        const query = String(a.query ?? "").toLowerCase().trim();
        const limit = Number(a.limit ?? 30);
        if (!query) return [];
        const tokens = query.split(/\s+/).filter(Boolean);
        return MOCK_FILES.filter((file) => {
          const hay = `${file.name} ${file.path}`.toLowerCase();
          return tokens.every((t) => hay.includes(t));
        })
          .slice(0, limit)
          .map((file) => ({ ...file, score: 100 }));
      }
      case "get_clipboard_history":
        return loadMockClipboard();
      case "copy_text":
        await mockCopy(String(a.text ?? ""));
        return null;
      case "paste_text": {
        const text = String(a.text ?? "");
        await mockCopy(text);
        const entries = loadMockClipboard().filter((e) => e.text !== text);
        entries.unshift({ id: `clip-${Date.now()}`, text, createdAt: Date.now(), pinned: false });
        saveMockClipboard(entries.slice(0, 80));
        return null;
      }
      case "delete_clip_entry": {
        const next = loadMockClipboard().filter((e) => e.id !== a.id);
        saveMockClipboard(next);
        return next;
      }
      case "toggle_pin_clip_entry": {
        const next = loadMockClipboard().map((e) => (e.id === a.id ? { ...e, pinned: !e.pinned } : e));
        saveMockClipboard(next);
        return next;
      }
      case "clear_clip_history": {
        const keep = Boolean(a.keepPinned);
        const next = keep ? loadMockClipboard().filter((e) => e.pinned) : [];
        saveMockClipboard(next);
        return next;
      }
      case "set_clipboard_monitor":
        return null;
      case "list_windows":
        return MOCK_WINDOWS;
      case "system_action":
        return "Preview mode — action simulated";
      case "check_for_updates":
        throw new Error("Update checks are only available in the desktop app.");
      case "download_update":
      case "run_update_installer":
      case "quit_app":
        return null;
      default:
        throw new Error(`Unknown command: ${cmd}`);
    }
  })();
  return result as T;
}
