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
  { hwnd: 1001, title: "SpotlightForWindows — Visual Studio Code", process: "Code.exe", exePath: "C:\\Program Files\\Microsoft VS Code\\Code.exe" },
  { hwnd: 1002, title: "Spotify Free", process: "Spotify.exe", exePath: "" },
  { hwnd: 1003, title: "Mozilla Firefox", process: "firefox.exe", exePath: "" },
  { hwnd: 1004, title: "Windows Terminal", process: "WindowsTerminal.exe", exePath: "" },
  { hwnd: 1005, title: "README.md - Notepad", process: "notepad.exe", exePath: "C:\\Windows\\System32\\notepad.exe" },
];

const MOCK_PROCESSES = [
  { pid: 4242, name: "firefox.exe", exePath: "C:\\Program Files\\Mozilla Firefox\\firefox.exe", memoryMb: 812.4 },
  { pid: 5100, name: "Code.exe", exePath: "C:\\Program Files\\Microsoft VS Code\\Code.exe", memoryMb: 430.2 },
  { pid: 7712, name: "Spotify.exe", exePath: "C:\\Users\\issac\\AppData\\Roaming\\Spotify\\Spotify.exe", memoryMb: 210.8 },
  { pid: 1888, name: "notepad.exe", exePath: "C:\\Windows\\System32\\notepad.exe", memoryMb: 24.5 },
];

const MOCK_PREVIEW_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=";

const MOCK_SCREENSHOT_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#101827"/><stop offset="0.55" stop-color="#1d2a44"/><stop offset="1" stop-color="#0b1220"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#bg)"/>
  <circle cx="1080" cy="120" r="190" fill="#ffb62e" opacity="0.14"/>
  <circle cx="170" cy="640" r="230" fill="#6cb6ff" opacity="0.12"/>
  <rect x="120" y="110" width="680" height="430" rx="16" fill="#151a26" stroke="#303a52"/>
  <rect x="120" y="110" width="680" height="44" rx="16" fill="#1e2536"/>
  <circle cx="150" cy="132" r="6" fill="#ff5f57"/><circle cx="170" cy="132" r="6" fill="#febc2e"/><circle cx="190" cy="132" r="6" fill="#28c840"/>
  <rect x="160" y="190" width="310" height="18" rx="9" fill="#e7eaf3" opacity="0.9"/>
  <rect x="160" y="226" width="460" height="12" rx="6" fill="#8f98ae" opacity="0.7"/>
  <rect x="160" y="252" width="400" height="12" rx="6" fill="#8f98ae" opacity="0.5"/>
  <rect x="160" y="310" width="260" height="150" rx="12" fill="#24314a"/>
  <rect x="440" y="310" width="320" height="70" rx="12" fill="#2b3a57"/>
  <rect x="440" y="392" width="320" height="68" rx="12" fill="#22304a"/>
  <rect x="850" y="200" width="300" height="360" rx="18" fill="#161c2a" stroke="#303a52"/>
  <rect x="880" y="232" width="180" height="14" rx="7" fill="#e7eaf3" opacity="0.85"/>
  <rect x="880" y="266" width="230" height="10" rx="5" fill="#8f98ae" opacity="0.6"/>
  <rect x="880" y="292" width="200" height="10" rx="5" fill="#8f98ae" opacity="0.45"/>
  <rect x="880" y="344" width="240" height="84" rx="12" fill="#ffb62e" opacity="0.16" stroke="#ffb62e" stroke-opacity="0.55"/>
  <rect x="880" y="452" width="240" height="42" rx="10" fill="#24314a"/>
  <text x="880" y="500" font-family="Segoe UI, sans-serif" font-size="14" fill="#c9d1e3">Preview desktop · 1280 × 720</text>
</svg>`;
const MOCK_SCREENSHOT_DATA_URL = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(MOCK_SCREENSHOT_SVG)}`;

const CLIP_KEY = "sfw:mock:clipboard";
const STORE_KEY = "sfw:mock:store";

function normalizeMockClip(entries: Array<Partial<ClipEntry> & { id: string; createdAt: number; pinned: boolean }>): ClipEntry[] {
  return entries.map((entry) => ({
    id: entry.id,
    kind: entry.kind ?? "text",
    text: entry.text ?? "",
    files: entry.files ?? [],
    imageFile: entry.imageFile,
    width: entry.width,
    height: entry.height,
    createdAt: entry.createdAt,
    pinned: entry.pinned,
  }));
}

function loadMockClipboard(): ClipEntry[] {
  try {
    const raw = localStorage.getItem(CLIP_KEY);
    if (raw) return normalizeMockClip(JSON.parse(raw) as ClipEntry[]);
  } catch {
    /* ignore */
  }
  const seeded: ClipEntry[] = [
    { id: "clip-seed-1", kind: "text", text: "https://github.com/issacjohn/spotlightforwindows", files: [], createdAt: Date.now() - 120000, pinned: true },
    { id: "clip-seed-2", kind: "text", text: "npm run tauri build", files: [], createdAt: Date.now() - 360000, pinned: false },
    { id: "clip-seed-3", kind: "text", text: "The best way to predict the future is to invent it.", files: [], createdAt: Date.now() - 3600000, pinned: false },
    { id: "clip-seed-4", kind: "image", text: "", files: [], imageFile: "mock-image", width: 1200, height: 800, createdAt: Date.now() - 7200000, pinned: false },
    { id: "clip-seed-5", kind: "files", text: "", files: ["C:\\Users\\issac\\Documents\\Report.pdf", "C:\\Users\\issac\\Documents\\Budget.xlsx"], createdAt: Date.now() - 10800000, pinned: false },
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
          version: "0.3.0",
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
      case "log_client_error":
      case "test_notification":
        return null;
      case "set_hotkey": {
        const normalized = normalizeHotkey(String(a.accelerator ?? ""));
        if (!normalized) throw new Error("That shortcut is not valid. Include a modifier (Ctrl, Alt, Shift or Win) and a key.");
        return normalized;
      }
      case "set_clipboard_hotkey": {
        const raw = String(a.accelerator ?? "").trim();
        if (!raw) return "";
        const normalized = normalizeHotkey(raw);
        if (!normalized) throw new Error("That clipboard shortcut is not valid.");
        if (/(^|\+)win\+/i.test(normalized)) throw new Error("Clipboard shortcuts cannot use the Windows key.");
        if (!normalized.includes("+")) throw new Error("Clipboard shortcuts need a modifier.");
        return normalized;
      }
      case "set_screenshot_hotkey": {
        const raw = String(a.accelerator ?? "").trim();
        if (!raw) return "";
        const normalized = normalizeHotkey(raw) ?? (/^print\s*screen$|^prtsc(r)?$/i.test(raw) ? "PrintScreen" : null);
        if (!normalized) throw new Error("That screenshot shortcut is not valid.");
        if (!normalized.includes("+") && normalized !== "PrintScreen") {
          throw new Error("Without a modifier, only PrintScreen can be used for screenshots.");
        }
        return normalized;
      }
      case "capture_screenshot":
      case "cancel_screenshot":
        return null;
      case "get_pending_capture":
        return { dataUrl: MOCK_SCREENSHOT_DATA_URL, width: 1280, height: 720 };
      case "finish_screenshot":
        return "C:\\Users\\issac\\Pictures\\Screenshots\\Screenshot preview.png";
      case "set_startup":
      case "get_startup":
        return Boolean(a.enabled);
      case "index_apps":
        return MOCK_APPS;
      case "get_app_icon":
      case "get_path_icon":
        return null;
      case "launch_app":
      case "open_path":
      case "reveal_path":
      case "open_url":
      case "open_with_path":
      case "open_settings_page":
      case "run_custom_command":
      case "trash_path":
        return null;
      case "start_file_index": {
        const roots = Array.isArray(a.roots) && a.roots.length > 0
          ? (a.roots as string[]).map((p) => p.split(/[\\/]/).filter(Boolean).pop() ?? p)
          : ["Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos"];
        setTimeout(() => {
          emitMockEvent("file-index://progress", { indexing: false, done: true, count: MOCK_FILES.length, roots, fromCache: false });
        }, 150);
        return null;
      }
      case "get_file_index_status":
        return { indexing: false, done: true, count: MOCK_FILES.length, roots: ["Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos"], fromCache: false } satisfies FileIndexStatus;
      case "read_file_preview": {
        const path = String(a.path ?? "");
        const file = MOCK_FILES.find((f) => f.path === path);
        const ext = path.split(".").pop()?.toLowerCase() ?? "";
        if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg"].includes(ext)) {
          return { kind: "image", name: file?.name ?? path, path, size: file?.size ?? 0, modified: file?.modified ?? 0, dataUrl: MOCK_PREVIEW_PNG, truncated: false };
        }
        if (ext === "pdf") {
          return { kind: "pdf", name: file?.name ?? path, path, size: file?.size ?? 0, modified: file?.modified ?? 0, dataUrl: "data:application/pdf;base64,JVBERi0xLjQ=", truncated: false, note: "PDF preview uses the built-in viewer." };
        }
        const text = file
          ? `# ${file.name}\n\nThis is a preview of ${file.name} from the browser preview mock.\nUse F3 on real files to see their actual contents.`
          : "Preview unavailable for this mock file.";
        return { kind: "text", name: file?.name ?? path, path, size: file?.size ?? 0, modified: file?.modified ?? 0, text, truncated: false };
      }
      case "search_files": {
        const query = String(a.query ?? "").toLowerCase().trim();
        const limit = Number(a.limit ?? 30);
        const ext = String(a.ext ?? "").toLowerCase().replace(/^\./, "");
        const folder = String(a.folder ?? "").toLowerCase();
        const kind = String(a.kind ?? "").toLowerCase();
        const modifiedDays = Number(a.modifiedDays ?? 0);
        if (!query && !ext && !folder && !kind && !modifiedDays) return [];
        const tokens = query.split(/\s+/).filter(Boolean);
        const kindFor = (name: string, isDir: boolean) => {
          if (isDir) return "folder";
          const e = name.split(".").pop()?.toLowerCase() ?? "";
          if (["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp"].includes(e)) return "image";
          if (["pdf", "doc", "docx", "txt", "md", "xls", "xlsx", "ppt", "pptx"].includes(e)) return "doc";
          if (["js", "ts", "tsx", "jsx", "json", "html", "css", "rs", "py"].includes(e)) return "code";
          if (["exe", "msi", "lnk"].includes(e)) return "app";
          if (["zip", "rar", "7z"].includes(e)) return "archive";
          return "file";
        };
        const now = Date.now();
        return MOCK_FILES.filter((file) => {
          const hay = `${file.name} ${file.path}`.toLowerCase();
          if (!tokens.every((t) => hay.includes(t))) return false;
          if (ext && !file.name.toLowerCase().endsWith(`.${ext}`)) return false;
          if (folder && !file.path.toLowerCase().includes(`\\${folder}\\`)) return false;
          if (kind && kindFor(file.name, file.isDir) !== kind && !(kind === "document" && kindFor(file.name, file.isDir) === "doc")) return false;
          if (modifiedDays && now - file.modified > modifiedDays * 86_400_000) return false;
          return true;
        })
          .slice(0, limit)
          .map((file) => ({ ...file, score: 100 }));
      }
      case "list_top_processes":
        return MOCK_PROCESSES;
      case "kill_process":
        return `Ended process ${a.pid}`;
      case "schedule_power":
        return `Scheduled ${a.action} in ${a.seconds}s (preview)`;
      case "cancel_power_timer":
        return "Cancelled any scheduled power action (preview)";
      case "add_reminder": {
        const seconds = Number(a.seconds ?? 60);
        return {
          id: `rem-${Date.now()}`,
          title: String(a.title ?? "Reminder"),
          body: String(a.body ?? ""),
          fireAt: Date.now() + seconds * 1000,
          kind: String(a.kind ?? "reminder"),
        };
      }
      case "list_reminders":
      case "cancel_reminder":
        return [];
      case "get_clipboard_history":
        return loadMockClipboard();
      case "get_clip_entry_image":
        return MOCK_PREVIEW_PNG;
      case "read_clipboard_text":
        return loadMockClipboard().find((e) => e.kind === "text")?.text ?? "";
      case "copy_text":
        await mockCopy(String(a.text ?? ""));
        return null;
      case "paste_text": {
        const text = String(a.text ?? "");
        await mockCopy(text);
        const entries = loadMockClipboard().filter((e) => !(e.kind === "text" && e.text === text));
        entries.unshift({ id: `clip-${Date.now()}`, kind: "text", text, files: [], createdAt: Date.now(), pinned: false });
        saveMockClipboard(entries.slice(0, 80));
        return null;
      }
      case "copy_clip_entry":
      case "paste_clip_entry": {
        const entry = loadMockClipboard().find((e) => e.id === a.id);
        if (entry?.kind === "text") await mockCopy(entry.text);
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
      case "get_diagnostics":
        return {
          version: "0.3.0",
          dataDir: "C:\\Users\\issac\\AppData\\Roaming\\SpotlightForWindows",
          cacheDir: "C:\\Users\\issac\\AppData\\Local\\SpotlightForWindows\\cache",
          logPath: "C:\\Users\\issac\\AppData\\Roaming\\SpotlightForWindows\\logs\\app.log",
          externalHotkey: "Win+Space",
          appsCount: MOCK_APPS.length,
          fileIndexCount: MOCK_FILES.length,
          fileIndexRoots: ["Desktop", "Documents", "Downloads", "Pictures", "Music", "Videos"],
          fileIndexIndexing: false,
          fileIndexFromCache: true,
          clipboardCount: loadMockClipboard().length,
          reminderCount: 0,
          memoryMb: 42.5,
          logTail: ["[preview] app: browser preview mode"],
        };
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
