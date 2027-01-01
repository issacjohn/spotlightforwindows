import { useCallback, useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  AppWindow,
  Bell,
  Calculator,
  CircleHelp,
  ClipboardList,
  ClipboardPaste,
  Clock,
  Code2,
  Copy,
  CornerDownLeft,
  ExternalLink,
  Eye,
  File,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  Globe,
  Image,
  Link2,
  Music,
  Palette,
  Power,
  Presentation,
  Scissors,
  Search,
  Settings as SettingsIcon,
  Settings2,
  SquareTerminal,
  Timer,
  Trash2,
  Video,
} from "lucide-react";
import { invoke, onEvent } from "../lib/bridge";
import {
  DEFAULT_APP_DATA,
  mergeAppData,
} from "../lib/defaults";
import {
  fileIconKind,
  formatNumber,
  fuzzyScore,
  scoreBest,
  uid,
} from "../lib/fuzzy";
import { buildCommands, COMMAND_SECTION, type CommandSpec } from "../lib/commands";
import { emojiScore, UNIQUE_EMOJIS, type EmojiEntry } from "../lib/emoji";
import type {
  ConfirmRequest,
  FilePreviewState,
  ItemAction,
  LauncherItem,
  UpdateState,
  WelcomeState,
} from "../lib/items";
import {
  convertCurrencyWithRates,
  detectConversion,
  fetchCurrencyRates,
  looksLikeColor,
  looksLikeUnixTimestamp,
  tryCalculate,
} from "../lib/math";
import { describeTimestamp, parseColor } from "../lib/tools";
import {
  allowsScope,
  hasFileFilters,
  parseSearchScopes,
} from "../lib/searchScopes";
import { parseNlpIntent, type ReminderIntent } from "../lib/nlp";
import { WINDOWS_SETTINGS_PAGES, type SettingsPage } from "../lib/settingsPages";
import { highlightsFor } from "../lib/whatsNew";
import type {
  AppData,
  AppEntry,
  AppInfo,
  ClipEntry,
  CustomCommand,
  FileHit,
  FileIndexStatus,
  FilePreview,
  Note,
  ProcessInfo,
  Quicklink,
  Reminder,
  Settings,
  SettingsSection,
  Snippet,
  ToolId,
  UpdateRelease,
  ViewName,
  ViewState,
  WindowInfo,
} from "../lib/types";

const VIEW_SIZES: Record<ViewName, [number, number]> = {
  launcher: [860, 600],
  clipboard: [860, 600],
  emoji: [860, 600],
  windows: [860, 600],
  toolbox: [920, 620],
  notes: [920, 620],
  settings: [1000, 660],
  help: [920, 660],
};

const FILE_ICONS: Record<string, LucideIcon> = {
  folder: Folder,
  image: Image,
  video: Video,
  audio: Music,
  pdf: FileText,
  doc: FileText,
  sheet: FileSpreadsheet,
  slides: Presentation,
  archive: FileArchive,
  code: FileCode2,
  app: AppWindow,
  text: FileText,
  file: File,
};

export interface ToastState {
  id: number;
  message: string;
}

export interface ActionPanelState {
  item: LauncherItem;
  index: number;
}

function startOfFirstLine(text: string, max = 64): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (!line) return "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

function parentDirectory(path: string): string {
  const idx = Math.max(path.lastIndexOf("\\"), path.lastIndexOf("/"));
  return idx > 0 ? path.slice(0, idx) : path;
}

function homeShorten(path: string): string {
  const home = "C:\\Users\\issac_test";
  if (path.toLowerCase().startsWith(home.toLowerCase())) {
    return `~${path.slice(home.length)}`;
  }
  return path;
}

function hostnameOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function buildQuicklinkUrl(template: string, arg: string): string {
  const trimmed = template.trim();
  if (trimmed.includes("{query}")) {
    return trimmed.replaceAll("{query}", encodeURIComponent(arg));
  }
  if (!arg) return trimmed;
  return `${trimmed.replace(/\/+$/, "")}/${encodeURIComponent(arg)}`;
}

function compareVersions(a: string, b: string): number {
  const clean = (v: string) => v.trim().replace(/^v/i, "").split("-")[0];
  const pa = clean(a).split(".").map((n) => Number.parseInt(n, 10) || 0);
  const pb = clean(b).split(".").map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

function numericCopy(value: number): string {
  return String(Number.parseFloat(value.toPrecision(12)));
}

function pickUpdateAsset(release: UpdateRelease): UpdateRelease["assets"][number] | null {
  const assets = release.assets.filter((a) => /\.(exe|msi)$/i.test(a.name));
  if (assets.length === 0) return release.assets[0] ?? null;
  return (
    assets.find((a) => /setup/i.test(a.name) && /\.exe$/i.test(a.name)) ??
    assets.find((a) => /\.exe$/i.test(a.name)) ??
    assets.find((a) => /\.msi$/i.test(a.name)) ??
    assets[0]
  );
}

export function useSpotlight() {
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<AppData>(DEFAULT_APP_DATA);
  const [appInfo, setAppInfo] = useState<AppInfo>({
    version: "0.3.0",
    name: "SpotlightForWindows",
    platform: "windows",
    dataDir: "",
  });
  const [apps, setApps] = useState<AppEntry[]>([]);
  const [clipboard, setClipboard] = useState<ClipEntry[]>([]);
  const [windows, setWindows] = useState<WindowInfo[]>([]);
  const [fileStatus, setFileStatus] = useState<FileIndexStatus>({
    indexing: false,
    done: false,
    count: 0,
    roots: [],
  });
  const [fileHits, setFileHits] = useState<FileHit[]>([]);
  const [view, setView] = useState<ViewState>({ name: "launcher" });
  const [query, setQueryState] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [actionPanel, setActionPanel] = useState<ActionPanelState | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmRequest | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [focusTick, setFocusTick] = useState(0);
  const [currencyRates, setCurrencyRates] = useState<Record<string, number> | null>(null);
  const [currencyLoading, setCurrencyLoading] = useState(false);
  const [currencyError, setCurrencyError] = useState<string | null>(null);
  const [preview, setPreview] = useState<FilePreviewState | null>(null);
  const [welcome, setWelcome] = useState<WelcomeState>({ open: false, firstRun: false });
  const [processes, setProcesses] = useState<ProcessInfo[]>([]);
  const [updateState, setUpdateState] = useState<UpdateState>({
    latest: null,
    available: false,
    error: null,
    checking: false,
    checkedAt: null,
    downloadedPath: null,
    downloading: false,
    installing: false,
  });
  const toastIdRef = useRef(0);
  const autoCheckedRef = useRef(false);
  const processesAtRef = useRef(0);

  const notify = useCallback((message: string) => {
    toastIdRef.current += 1;
    setToast({ id: toastIdRef.current, message });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2300);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshClipboard = useCallback(async () => {
    try {
      const entries = await invoke<ClipEntry[]>("get_clipboard_history");
      setClipboard(
        (entries ?? []).map((entry) => ({
          ...entry,
          kind: entry.kind ?? "text",
          text: entry.text ?? "",
          files: entry.files ?? [],
        })),
      );
    } catch {
      /* ignore */
    }
  }, []);

  const refreshWindows = useCallback(async () => {
    try {
      const list = await invoke<WindowInfo[]>("list_windows");
      setWindows(list);
    } catch {
      /* ignore */
    }
  }, []);

  const refreshFileStatus = useCallback(async () => {
    try {
      const status = await invoke<FileIndexStatus>("get_file_index_status");
      setFileStatus(status);
    } catch {
      /* ignore */
    }
  }, []);

  /* ----------------------------- bootstrap ----------------------------- */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [raw, info, startup] = await Promise.all([
          invoke<unknown>("load_store"),
          invoke<AppInfo>("get_app_info"),
          invoke<boolean>("get_startup"),
        ]);
        if (cancelled) return;
        const merged = mergeAppData(raw);
        merged.settings = { ...merged.settings, startAtLogin: Boolean(startup) };
        setAppInfo(info);
        setData(merged);
        setReady(true);

        const firstRun = !merged.settings.onboardingDone;
        if (firstRun || (merged.settings.lastSeenVersion !== info.version && highlightsFor(info.version))) {
          setWelcome({ open: true, firstRun });
        }

        void invoke<string>("set_hotkey", { accelerator: merged.settings.hotkey })
          .then((normalized) => {
            if (cancelled) return;
            setData((d) => ({
              ...d,
              settings: { ...d.settings, hotkey: normalized },
            }));
          })
          .catch((err: unknown) => {
            if (!cancelled) notify(err instanceof Error ? err.message : "Could not register the hotkey.");
          });
        void invoke<string>("set_clipboard_hotkey", {
          accelerator: merged.settings.clipboardHotkey,
        })
          .then((normalized) => {
            if (cancelled) return;
            setData((d) => ({
              ...d,
              settings: { ...d.settings, clipboardHotkey: normalized },
            }));
          })
          .catch((err: unknown) => {
            if (!cancelled) {
              notify(
                err instanceof Error
                  ? `Clipboard shortcut unavailable: ${err.message}`
                  : "Clipboard shortcut unavailable.",
              );
            }
          });
        void invoke<string>("set_screenshot_hotkey", {
          accelerator: merged.settings.screenshotHotkey,
        })
          .then((normalized) => {
            if (cancelled) return;
            setData((d) => ({
              ...d,
              settings: { ...d.settings, screenshotHotkey: normalized },
            }));
          })
          .catch((err: unknown) => {
            if (!cancelled) {
              notify(
                err instanceof Error
                  ? `Screenshot shortcut unavailable: ${err.message}`
                  : "Screenshot shortcut unavailable.",
              );
            }
          });
        void invoke("set_hide_on_blur", { enabled: merged.settings.hideOnBlur }).catch(() => {});
        void invoke("set_clipboard_monitor", { enabled: merged.settings.clipboardEnabled }).catch(() => {});
        if (merged.settings.fileIndexEnabled) {
          void invoke("start_file_index", { roots: merged.settings.fileIndexRoots }).catch(() => {});
        }
        void refreshClipboard();
        void refreshWindows();
        void refreshFileStatus();
        void invoke<AppEntry[]>("index_apps")
          .then((list) => {
            if (!cancelled) setApps(list);
          })
          .catch(() => {
            /* Start Menu apps are optional; commands still work. */
          });
      } catch (err) {
        if (!cancelled) {
          notify(err instanceof Error ? err.message : "Could not load app data.");
          setReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [notify, refreshClipboard, refreshFileStatus, refreshWindows]);

  /* --------------------------- persistence ---------------------------- */
  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      void invoke("save_store", { data }).catch(() => {});
    }, 260);
    return () => window.clearTimeout(timer);
  }, [data, ready]);

  /* ------------------------------ theme ------------------------------- */
  useEffect(() => {
    const root = document.documentElement;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const resolved =
        data.settings.theme === "system"
          ? media.matches
            ? "dark"
            : "light"
          : data.settings.theme;
      root.dataset.theme = resolved;
      root.dataset.accent = data.settings.accent;
    };
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [data.settings.theme, data.settings.accent]);

  /* --------------------------- window sizing -------------------------- */
  useEffect(() => {
    const [width, height] = VIEW_SIZES[view.name];
    void invoke("resize_window", { width, height }).catch(() => {});
  }, [view.name]);

  /* ---------------------------- app events ---------------------------- */
  useEffect(() => {
    const unlisteners: Array<() => void> = [];
    let closed = false;
    const register = async <T,>(name: string, handler: (payload: T) => void) => {
      const unlisten = await onEvent<T>(name, handler);
      if (closed) {
        unlisten();
      } else {
        unlisteners.push(unlisten);
      }
    };
    (async () => {
      await register<{ view?: string | null; section?: string | null }>(
        "launcher://shown",
        (payload) => {
          setFocusTick((t) => t + 1);
          setQueryState("");
          setSelectedIndex(0);
          setActionPanel(null);
          setConfirmState(null);
          setPreview(null);
          if (payload?.view === "settings") {
            setView({
              name: "settings",
              settingsSection: (payload.section as SettingsSection | null) ?? "general",
            });
          } else if (payload?.view === "clipboard") {
            setView({ name: "clipboard" });
          } else if (payload?.view === "help") {
            setView({ name: "help" });
          } else {
            setView({ name: "launcher" });
          }
          void refreshClipboard();
          void refreshWindows();
          void refreshFileStatus();
        },
      );
      await register<{ count: number }>("clipboard://changed", () => {
        void refreshClipboard();
      });
      await register<FileIndexStatus>("file-index://progress", (progress) => {
        setFileStatus(progress);
      });
      await register<AppEntry[]>("apps://changed", (list) => {
        if (Array.isArray(list)) setApps(list);
      });
      await register<{ title?: string; body?: string; kind?: string }>("reminder://fired", (payload) => {
        const title = payload?.title ?? "Reminder";
        const body = payload?.body ?? "";
        if (payload?.kind === "timer") {
          notify(body || `${title} finished`);
        } else if (body && body !== title) {
          notify(`${title}: ${body}`);
        } else {
          notify(title);
        }
      });
    })().catch(() => {});
    return () => {
      closed = true;
      unlisteners.forEach((fn) => fn());
    };
  }, [notify, refreshClipboard, refreshFileStatus, refreshWindows]);

  /* ------------------------- debounced file search -------------------- */
  useEffect(() => {
    const raw = query.trim();
    const parsed = parseSearchScopes(raw);
    const canSearch =
      ready &&
      data.settings.fileIndexEnabled &&
      view.name === "launcher" &&
      raw.length >= 2 &&
      !raw.startsWith(":") &&
      allowsScope(parsed, "file") &&
      (parsed.text.length > 0 || hasFileFilters(parsed.file));
    if (!canSearch) {
      setFileHits([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void invoke<FileHit[]>("search_files", {
        query: parsed.text,
        limit: parsed.scopes.has("file") ? 18 : 12,
        ext: parsed.file.ext,
        folder: parsed.file.folder,
        kind: parsed.file.type,
        modifiedDays: parsed.file.modifiedDays,
      })
        .then((hits) => {
          if (!cancelled) setFileHits(hits);
        })
        .catch(() => {
          if (!cancelled) setFileHits([]);
        });
    }, 110);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, ready, data.settings.fileIndexEnabled, view.name]);

  /* --------------------------- process search ------------------------- */
  const processQueryActive =
    view.name === "launcher" && parseSearchScopes(query).scopes.has("process");
  useEffect(() => {
    if (!ready || !processQueryActive) return;
    if (Date.now() - processesAtRef.current < 4000 && processes.length > 0) return;
    processesAtRef.current = Date.now();
    let cancelled = false;
    void invoke<ProcessInfo[]>("list_top_processes", { limit: 80 })
      .then((list) => {
        if (!cancelled) setProcesses(list ?? []);
      })
      .catch(() => {
        if (!cancelled) setProcesses([]);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, processQueryActive, query]);

  /* ------------------------- currency detection ----------------------- */
  const conversionOutcome = detectConversion(query);
  useEffect(() => {
    setCurrencyError(null);
  }, [query]);
  useEffect(() => {
    if (
      conversionOutcome?.kind === "currency" &&
      !currencyRates &&
      !currencyLoading &&
      !currencyError
    ) {
      setCurrencyLoading(true);
      fetchCurrencyRates()
        .then((rates) => setCurrencyRates(rates))
        .catch((err: unknown) =>
          setCurrencyError(err instanceof Error ? err.message : "Currency service unavailable"),
        )
        .finally(() => setCurrencyLoading(false));
    }
  }, [conversionOutcome, currencyRates, currencyLoading, currencyError]);

  /* --------------------------- update logic --------------------------- */
  const checkUpdates = useCallback(
    async (manual: boolean) => {
      const repo = data.settings.updateRepo.trim();
      if (!repo) {
        if (manual) notify("Set a GitHub repository first (owner/repo).");
        return;
      }
      setUpdateState((s) => ({ ...s, checking: true, error: null }));
      try {
        const release = await invoke<UpdateRelease>("check_for_updates", { repo });
        const available = compareVersions(release.tag, appInfo.version) > 0;
        setUpdateState((s) => ({
          ...s,
          checking: false,
          latest: release,
          available,
          error: null,
          checkedAt: Date.now(),
        }));
        try {
          localStorage.setItem("sfw:lastUpdateCheck", String(Date.now()));
        } catch {
          /* ignore */
        }
        if (available) {
          notify(
            manual
              ? `Update ${release.tag} is available`
              : `Update ${release.tag} is available in Settings › Updates`,
          );
        } else if (manual) {
          notify(`You're on the latest version (${appInfo.version})`);
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not check for updates.";
        setUpdateState((s) => ({ ...s, checking: false, error: message }));
        try {
          localStorage.setItem("sfw:lastUpdateCheck", String(Date.now()));
        } catch {
          /* ignore */
        }
        if (manual) notify(message);
      }
    },
    [appInfo.version, data.settings.updateRepo, notify],
  );

  useEffect(() => {
    if (!ready || autoCheckedRef.current) return;
    if (!data.settings.autoCheckUpdates) return;
    let last = 0;
    try {
      last = Number(localStorage.getItem("sfw:lastUpdateCheck") ?? "0");
    } catch {
      last = 0;
    }
    if (Date.now() - last < 24 * 60 * 60 * 1000) return;
    autoCheckedRef.current = true;
    void checkUpdates(false);
  }, [ready, data.settings.autoCheckUpdates, checkUpdates]);

  const downloadAndInstallUpdate = useCallback(async () => {
    const release = updateState.latest;
    if (!release) return;
    const asset = pickUpdateAsset(release);
    if (!asset) {
      setUpdateState((s) => ({
        ...s,
        error: "This release has no installer asset attached.",
      }));
      return;
    }
    setUpdateState((s) => ({ ...s, downloading: true, error: null, downloadedPath: null }));
    try {
      const path = await invoke<string>("download_update", {
        url: asset.url,
        fileName: asset.name,
      });
      await invoke("run_update_installer", { path });
      setUpdateState((s) => ({
        ...s,
        downloading: false,
        installing: true,
        downloadedPath: path,
      }));
      notify("Closing to install the update?");
      window.setTimeout(() => {
        void invoke("quit_app").catch(() => {});
      }, 550);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Update download failed.";
      setUpdateState((s) => ({ ...s, downloading: false, error: message }));
      notify(message);
    }
  }, [notify, updateState.latest]);

  /* ----------------------------- helpers ------------------------------ */
  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
  }, []);

  const requestConfirm = useCallback((req: ConfirmRequest) => {
    setConfirmState(req);
  }, []);

  const handleConfirm = useCallback(async () => {
    const req = confirmState;
    if (!req) return;
    setConfirmState(null);
    try {
      await req.onConfirm();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Action failed.");
    }
  }, [confirmState, notify]);

  const outputText = useCallback(
    async (
      text: string,
      opts: { copyOnly?: boolean; successMessage?: string } = {},
    ) => {
      try {
        if (opts.copyOnly) {
          await invoke("copy_text", { text });
          notify(opts.successMessage ?? "Copied to clipboard");
          return;
        }
        if (data.settings.pasteOnAction) {
          await invoke("paste_text", { text });
        } else {
          await invoke("copy_text", { text });
          await invoke("hide_window");
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : "Clipboard action failed.");
      }
    },
    [data.settings.pasteOnAction, notify],
  );

  const copyPlain = useCallback(
    async (text: string) => {
      try {
        await invoke("copy_text", { text });
        notify("Copied to clipboard");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not copy.");
      }
    },
    [notify],
  );

  const openUrl = useCallback(
    async (url: string) => {
      try {
        await invoke("open_url", { url });
        await invoke("hide_window");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not open the link.");
      }
    },
    [notify],
  );

  const launchApp = useCallback(
    async (app: AppEntry) => {
      setData((d) => ({
        ...d,
        recents: [app.id, ...d.recents.filter((id) => id !== app.id)].slice(0, 8),
        usage: { ...d.usage, [app.id]: (d.usage[app.id] ?? 0) + 1 },
      }));
      try {
        await invoke("launch_app", { appId: app.appId });
        await invoke("hide_window");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not launch app.");
      }
    },
    [notify],
  );

  const openFile = useCallback(
    async (hit: FileHit) => {
      try {
        await invoke("open_path", { path: hit.path });
        await invoke("hide_window");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not open file.");
      }
    },
    [notify],
  );

  const revealFile = useCallback(
    async (hit: FileHit) => {
      try {
        await invoke("reveal_path", { path: hit.path });
        await invoke("hide_window");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not open Explorer.");
      }
    },
    [notify],
  );

  const openWithFile = useCallback(
    async (hit: FileHit) => {
      try {
        await invoke("open_with_path", { path: hit.path });
        await invoke("hide_window");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not open the Open With dialog.");
      }
    },
    [notify],
  );

  const trashFile = useCallback(
    (hit: FileHit) => {
      requestConfirm({
        title: `Move “${hit.name}” to the Recycle Bin?`,
        message: `${hit.path}\n\nYou can restore it later from the Recycle Bin.`,
        confirmLabel: "Move to Recycle Bin",
        danger: true,
        onConfirm: async () => {
          await invoke("trash_path", { path: hit.path });
          notify(`Moved “${hit.name}” to the Recycle Bin`);
        },
      });
    },
    [notify, requestConfirm],
  );

  const openPreview = useCallback(
    async (hit: FileHit) => {
      if (hit.isDir) {
        await openFile(hit);
        return;
      }
      setPreview({ file: hit, loading: true, data: null, error: null });
      try {
        const data = await invoke<FilePreview>("read_file_preview", { path: hit.path });
        setPreview((current) =>
          current && current.file.path === hit.path
            ? { file: hit, loading: false, data, error: null }
            : current,
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "Could not read a preview.";
        setPreview((current) =>
          current && current.file.path === hit.path
            ? { file: hit, loading: false, data: null, error: message }
            : current,
        );
      }
    },
    [openFile],
  );

  const closePreview = useCallback(() => setPreview(null), []);

  const dismissWelcome = useCallback(() => {
    setWelcome({ open: false, firstRun: false });
    updateSettings({ onboardingDone: true, lastSeenVersion: appInfo.version });
    setFocusTick((t) => t + 1);
  }, [appInfo.version, updateSettings]);

  const focusWindow = useCallback(
    async (win: WindowInfo) => {
      try {
        await invoke("focus_window", { hwnd: win.hwnd });
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not focus the window.");
      }
    },
    [notify],
  );

  const runSystemAction = useCallback(
    async (action: string) => {
      try {
        await invoke<string>("system_action", { action });
        await invoke("hide_window");
      } catch (err) {
        notify(err instanceof Error ? err.message : "System action failed.");
      }
    },
    [notify],
  );

  const runWindowAction = useCallback(
    async (action: string) => {
      try {
        await invoke("window_action", { action });
      } catch (err) {
        notify(err instanceof Error ? err.message : "Window action failed.");
      }
    },
    [notify],
  );

  const schedulePower = useCallback(
    async (action: string, seconds: number) => {
      try {
        const message = await invoke<string>("schedule_power", { action, seconds });
        notify(message);
        setQueryState("");
        setSelectedIndex(0);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not schedule the power action.");
      }
    },
    [notify],
  );

  const cancelPower = useCallback(async () => {
    try {
      const message = await invoke<string>("cancel_power_timer");
      notify(message);
      setQueryState("");
      setSelectedIndex(0);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not cancel the scheduled action.");
    }
  }, [notify]);

  const createReminder = useCallback(
    async (intent: ReminderIntent) => {
      try {
        const reminder = await invoke<Reminder>("add_reminder", {
          title: intent.title,
          body: intent.body,
          seconds: intent.seconds,
          kind: intent.kind,
        });
        const at = new Date(reminder.fireAt).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        notify(`${intent.kind === "timer" ? "Timer" : "Reminder"} set for ${at}`);
        setQueryState("");
        setSelectedIndex(0);
        setActionPanel(null);
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not set the reminder.");
      }
    },
    [notify],
  );

  const openSettingsPage = useCallback(
    async (page: SettingsPage) => {
      try {
        await invoke("open_settings_page", { uri: page.uri });
        await invoke("hide_window");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not open that Settings page.");
      }
    },
    [notify],
  );

  const killProcess = useCallback(
    (proc: ProcessInfo) => {
      requestConfirm({
        title: `End ${proc.name}?`,
        message: `End process ${proc.name} (PID ${proc.pid}, ${proc.memoryMb.toFixed(1)} MB)? Unsaved work in that app will be lost.`,
        confirmLabel: "End process",
        danger: true,
        onConfirm: async () => {
          const message = await invoke<string>("kill_process", { pid: proc.pid });
          notify(message);
          try {
            const list = await invoke<ProcessInfo[]>("list_top_processes", { limit: 80 });
            setProcesses(list ?? []);
            processesAtRef.current = Date.now();
          } catch {
            /* ignore refresh errors */
          }
        },
      });
    },
    [notify, requestConfirm],
  );

  const testNotification = useCallback(async () => {
    try {
      await invoke("test_notification");
      notify("Test notification sent");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not send a test notification.");
    }
  }, [notify]);

  const exportBackup = useCallback(async () => {
    try {
      const payload = {
        kind: "sfw-backup",
        version: 1,
        exportedAt: Date.now(),
        appVersion: appInfo.version,
        data: {
          settings: data.settings,
          snippets: data.snippets,
          notes: data.notes,
          quicklinks: data.quicklinks,
          customCommands: data.customCommands,
        },
      };
      await invoke("copy_text", { text: JSON.stringify(payload) });
      notify("Backup copied to clipboard");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not export settings.");
    }
  }, [appInfo.version, data, notify]);

  const importBackup = useCallback(() => {
    requestConfirm({
      title: "Import backup from clipboard?",
      message:
        "This replaces your current settings, snippets, quicklinks, notes and custom commands with the JSON backup currently on the clipboard.",
      confirmLabel: "Import backup",
      danger: true,
      onConfirm: async () => {
        const raw = await invoke<string>("read_clipboard_text");
        let parsed: unknown;
        try {
          parsed = JSON.parse(raw);
        } catch {
          throw new Error("The clipboard does not contain valid JSON.");
        }
        const obj = parsed as { kind?: string; data?: unknown } | null;
        if (!obj || obj.kind !== "sfw-backup" || !obj.data || typeof obj.data !== "object") {
          throw new Error("That JSON is not a SpotlightForWindows backup.");
        }
        const merged = mergeAppData(obj.data);
        merged.settings.startAtLogin = data.settings.startAtLogin;
        merged.settings.onboardingDone = true;
        merged.settings.lastSeenVersion = appInfo.version;
        setData(merged);
        await invoke("set_hotkey", { accelerator: merged.settings.hotkey }).catch(() => {});
        await invoke("set_clipboard_hotkey", {
          accelerator: merged.settings.clipboardHotkey,
        }).catch(() => {});
        await invoke("set_hide_on_blur", { enabled: merged.settings.hideOnBlur }).catch(() => {});
        await invoke("set_clipboard_monitor", {
          enabled: merged.settings.clipboardEnabled,
        }).catch(() => {});
        if (merged.settings.fileIndexEnabled) {
          await invoke("start_file_index", { roots: merged.settings.fileIndexRoots }).catch(() => {});
        }
        notify("Backup imported");
      },
    });
  }, [appInfo.version, data.settings.startAtLogin, notify, requestConfirm]);

  const changeHotkey = useCallback(
    async (accelerator: string): Promise<string> => {
      const normalized = await invoke<string>("set_hotkey", { accelerator });
      updateSettings({ hotkey: normalized });
      notify(`Hotkey set to ${normalized.split("+").join(" + ")}`);
      return normalized;
    },
    [notify, updateSettings],
  );

  const changeClipboardHotkey = useCallback(
    async (accelerator: string): Promise<string> => {
      const normalized = await invoke<string>("set_clipboard_hotkey", { accelerator });
      updateSettings({ clipboardHotkey: normalized });
      notify(
        normalized
          ? `Clipboard shortcut set to ${normalized.split("+").join(" + ")}`
          : "Clipboard shortcut disabled",
      );
      return normalized;
    },
    [notify, updateSettings],
  );

  const changeScreenshotHotkey = useCallback(
    async (accelerator: string): Promise<string> => {
      const normalized = await invoke<string>("set_screenshot_hotkey", { accelerator });
      updateSettings({ screenshotHotkey: normalized });
      notify(
        normalized
          ? `Screenshot shortcut set to ${normalized.split("+").join(" + ")}`
          : "Screenshot shortcut disabled",
      );
      return normalized;
    },
    [notify, updateSettings],
  );

  const captureScreenshot = useCallback(
    async (mode: "region" | "screen" | "window") => {
      try {
        await invoke("capture_screenshot", { mode });
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not start the screenshot.");
      }
    },
    [notify],
  );

  const applyHideOnBlur = useCallback(
    async (enabled: boolean) => {
      updateSettings({ hideOnBlur: enabled });
      await invoke("set_hide_on_blur", { enabled }).catch(() => {});
    },
    [updateSettings],
  );

  const applyClipboardEnabled = useCallback(
    async (enabled: boolean) => {
      updateSettings({ clipboardEnabled: enabled });
      await invoke("set_clipboard_monitor", { enabled }).catch(() => {});
      if (enabled) void refreshClipboard();
    },
    [refreshClipboard, updateSettings],
  );

  const applyStartAtLogin = useCallback(
    async (enabled: boolean) => {
      try {
        const actual = await invoke<boolean>("set_startup", { enabled });
        updateSettings({ startAtLogin: actual });
        notify(actual ? "SpotlightForWindows will start with Windows" : "Removed from Windows startup");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not update startup setting.");
      }
    },
    [notify, updateSettings],
  );

  const applyFileIndexEnabled = useCallback(
    async (enabled: boolean) => {
      updateSettings({ fileIndexEnabled: enabled });
      if (enabled) {
        await invoke("start_file_index", {
          roots: data.settings.fileIndexRoots,
        }).catch(() => {});
        await refreshFileStatus();
      }
    },
    [data.settings.fileIndexRoots, refreshFileStatus, updateSettings],
  );

  const applyFileIndexRoots = useCallback(
    async (nextRoots: string[]) => {
      const cleaned = Array.from(
        new Set(nextRoots.map((p) => p.trim()).filter((p) => p.length > 0)),
      );
      try {
        if (data.settings.fileIndexEnabled) {
          await invoke("start_file_index", { roots: cleaned });
          await refreshFileStatus();
        }
        updateSettings({ fileIndexRoots: cleaned });
        notify(
          cleaned.length > 0
            ? "File search folders updated"
            : "File search reset to default folders",
        );
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not update file search folders.");
      }
    },
    [data.settings.fileIndexEnabled, notify, refreshFileStatus, updateSettings],
  );

  const reindexFiles = useCallback(async () => {
    try {
      await invoke("start_file_index", {
        roots: data.settings.fileIndexRoots,
        force: true,
      });
      await refreshFileStatus();
      notify("Reindexing files…");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not start file indexing.");
    }
  }, [data.settings.fileIndexRoots, notify, refreshFileStatus]);

  /* -------------------------- clipboard logic ------------------------- */
  const deleteClip = useCallback(
    async (id: string) => {
      try {
        const next = await invoke<ClipEntry[]>("delete_clip_entry", { id });
        setClipboard(next);
        notify("Removed from clipboard history");
      } catch (err) {
        notify(err instanceof Error ? err.message : "Could not delete entry.");
      }
    },
    [notify],
  );

  const togglePinClip = useCallback(async (id: string) => {
    try {
      const next = await invoke<ClipEntry[]>("toggle_pin_clip_entry", { id });
      setClipboard(next);
    } catch {
      /* ignore */
    }
  }, []);

  const clearUnpinnedClips = useCallback(() => {
    requestConfirm({
      title: "Clear clipboard history?",
      message: "Remove all unpinned clipboard entries from your history? Pinned items stay.",
      confirmLabel: "Clear unpinned",
      danger: true,
      onConfirm: async () => {
        const next = await invoke<ClipEntry[]>("clear_clip_history", { keepPinned: true });
        setClipboard(next);
        notify("Cleared unpinned clipboard entries");
      },
    });
  }, [notify, requestConfirm]);

  const pasteClipEntry = useCallback(
    async (entry: ClipEntry, copyOnly = false) => {
      try {
        if (copyOnly) {
          await invoke("copy_clip_entry", { id: entry.id });
          notify("Copied to clipboard");
          return;
        }
        if (data.settings.pasteOnAction) {
          await invoke("paste_clip_entry", { id: entry.id });
        } else {
          await invoke("copy_clip_entry", { id: entry.id });
          await invoke("hide_window");
          notify("Copied to clipboard");
        }
      } catch (err) {
        notify(err instanceof Error ? err.message : "Clipboard action failed.");
      }
    },
    [data.settings.pasteOnAction, notify],
  );

  /* --------------------------- snippets etc. -------------------------- */
  const resolveSnippetText = useCallback(
    (content: string) => {
      const now = new Date();
      return content
        .replaceAll("{date}", now.toLocaleDateString())
        .replaceAll("{time}", now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }))
        .replaceAll("{datetime}", now.toLocaleString())
        .replaceAll("{clipboard}", clipboard.find((entry) => entry.kind === "text")?.text ?? "");
    },
    [clipboard],
  );

  const saveCustomCommand = useCallback(
    (command: CustomCommand) => {
      const updated = { ...command, updatedAt: Date.now() };
      setData((d) => {
        const exists = d.customCommands.some((c) => c.id === command.id);
        return {
          ...d,
          customCommands: exists
            ? d.customCommands.map((c) => (c.id === command.id ? updated : c))
            : [...d.customCommands, updated],
        };
      });
      notify("Custom command saved");
    },
    [notify],
  );

  const deleteCustomCommand = useCallback(
    (id: string) => {
      requestConfirm({
        title: "Delete custom command?",
        message: "This command will be removed from the launcher.",
        confirmLabel: "Delete",
        danger: true,
        onConfirm: () => {
          setData((d) => ({
            ...d,
            customCommands: d.customCommands.filter((c) => c.id !== id),
          }));
          notify("Custom command deleted");
        },
      });
    },
    [notify, requestConfirm],
  );

  const saveSnippet = useCallback(
    (snippet: Snippet) => {
      setData((d) => {
        const exists = d.snippets.some((s) => s.id === snippet.id);
        const updated = { ...snippet, updatedAt: Date.now() };
        return {
          ...d,
          snippets: exists
            ? d.snippets.map((s) => (s.id === snippet.id ? updated : s))
            : [updated, ...d.snippets],
        };
      });
      notify("Snippet saved");
    },
    [notify],
  );

  const deleteSnippet = useCallback(
    (id: string) => {
      requestConfirm({
        title: "Delete snippet?",
        message: "This snippet will be permanently removed.",
        confirmLabel: "Delete",
        danger: true,
        onConfirm: () => {
          setData((d) => ({ ...d, snippets: d.snippets.filter((s) => s.id !== id) }));
          notify("Snippet deleted");
        },
      });
    },
    [notify, requestConfirm],
  );

  const saveQuicklink = useCallback(
    (quicklink: Quicklink) => {
      setData((d) => {
        const exists = d.quicklinks.some((q) => q.id === quicklink.id);
        const updated = { ...quicklink, updatedAt: Date.now() };
        return {
          ...d,
          quicklinks: exists
            ? d.quicklinks.map((q) => (q.id === quicklink.id ? updated : q))
            : [...d.quicklinks, updated],
        };
      });
      notify("Quicklink saved");
    },
    [notify],
  );

  const deleteQuicklink = useCallback(
    (id: string) => {
      requestConfirm({
        title: "Delete quicklink?",
        message: "This quicklink will be permanently removed.",
        confirmLabel: "Delete",
        danger: true,
        onConfirm: () => {
          setData((d) => ({ ...d, quicklinks: d.quicklinks.filter((q) => q.id !== id) }));
          notify("Quicklink deleted");
        },
      });
    },
    [notify, requestConfirm],
  );

  /* ------------------------------ notes ------------------------------- */
  const createNote = useCallback(() => {
    const now = Date.now();
    const note: Note = {
      id: uid("note"),
      title: "",
      body: "",
      createdAt: now,
      updatedAt: now,
    };
    setData((d) => ({ ...d, notes: [note, ...d.notes] }));
    setView({ name: "notes", noteId: note.id });
    setQueryState("");
    setSelectedIndex(0);
    setActionPanel(null);
  }, []);

  const saveNote = useCallback((note: Note) => {
    setData((d) => ({
      ...d,
      notes: d.notes.map((n) =>
        n.id === note.id ? { ...note, updatedAt: Date.now() } : n,
      ),
    }));
  }, []);

  const deleteNote = useCallback((id: string) => {
    setData((d) => ({ ...d, notes: d.notes.filter((n) => n.id !== id) }));
    setView((prev) =>
      prev.name === "notes" && prev.noteId === id ? { name: "notes" } : prev,
    );
  }, []);

  const openNote = useCallback((noteId: string) => {
    setView({ name: "notes", noteId });
    setQueryState("");
    setSelectedIndex(0);
    setActionPanel(null);
  }, []);

  const copyNote = useCallback(
    async (note: Note) => {
      const text = `${note.title ? `${note.title}\n\n` : ""}${note.body}`;
      await outputText(text, { copyOnly: true, successMessage: "Copied note" });
    },
    [outputText],
  );

  /* ---------------------------- emoji logic --------------------------- */
  const pickEmoji = useCallback(
    async (entry: EmojiEntry, copyOnly = false) => {
      setData((d) => ({
        ...d,
        recentEmojis: [
          entry.emoji,
          ...d.recentEmojis.filter((e) => e !== entry.emoji),
        ].slice(0, 16),
      }));
      await outputText(entry.emoji, {
        copyOnly,
        successMessage: `Copied ${entry.emoji}`,
      });
    },
    [outputText],
  );

  /* ---------------------------- navigation ---------------------------- */
  const openView = useCallback((name: ViewName) => {
    setView({ name });
    setQueryState("");
    setSelectedIndex(0);
    setActionPanel(null);
  }, []);

  const openSettings = useCallback((section: SettingsSection) => {
    setView({ name: "settings", settingsSection: section });
    setQueryState("");
    setSelectedIndex(0);
    setActionPanel(null);
  }, []);

  const openTool = useCallback((tool?: ToolId) => {
    setView({ name: "toolbox", tool: tool ?? "uuid" });
    setQueryState("");
    setSelectedIndex(0);
    setActionPanel(null);
  }, []);

  const openWindowsView = useCallback(() => {
    void refreshWindows();
    setView({ name: "windows" });
    setQueryState("");
    setSelectedIndex(0);
    setActionPanel(null);
  }, [refreshWindows]);

  const backToLauncher = useCallback(() => {
    setView({ name: "launcher" });
    setQueryState("");
    setSelectedIndex(0);
    setActionPanel(null);
    setConfirmState(null);
    setFocusTick((t) => t + 1);
    void refreshClipboard();
    void refreshWindows();
  }, [refreshClipboard, refreshWindows]);

  const hideLauncher = useCallback(() => {
    void invoke("hide_window").catch(() => {});
  }, []);

  /* --------------------------- command specs -------------------------- */
  const commandCtx = {
    openView,
    openSettings,
    openTool,
    newNote: createNote,
    reindexFiles: () => void reindexFiles(),
    checkUpdates: () => {
      openSettings("updates");
      void checkUpdates(true);
    },
    cancelPower: () => void cancelPower(),
    screenshot: (mode: "region" | "screen" | "window") => void captureScreenshot(mode),
    system: (action: string) => void runSystemAction(action),
    windowAction: (action: string) => void runWindowAction(action),
  };
  const commands: CommandSpec[] = buildCommands(commandCtx);

  /* --------------------------- result builders ------------------------ */
  const handleQueryChange = useCallback((value: string) => {
    setQueryState(value);
    setSelectedIndex(0);
    setActionPanel(null);
  }, []);

  const makeCommandItem = (spec: CommandSpec, sectionOverride?: string): LauncherItem => {
    const run = () => {
      if (spec.confirm) {
        setActionPanel(null);
        requestConfirm({
          title: spec.title,
          message: spec.confirm.message,
          confirmLabel: spec.confirm.confirmLabel,
          danger: spec.confirm.danger,
          onConfirm: spec.run,
        });
      } else {
        void spec.run();
      }
    };
    return {
      id: spec.id,
      kind: "command",
      section: sectionOverride ?? COMMAND_SECTION[spec.group],
      title: spec.title,
      subtitle: spec.subtitle,
      icon: spec.icon,
      keywords: spec.keywords,
      badge: spec.confirm ? "Confirm" : undefined,
      primaryAction: {
        id: "run",
        label: spec.confirm ? "Continue" : "Run",
        icon: spec.confirm ? CornerDownLeft : CornerDownLeft,
        run,
      },
    };
  };

  const makeAppItem = (app: AppEntry, section: string): LauncherItem => ({
    id: app.id,
    kind: "app",
    section,
    title: app.name,
    subtitle: "Application",
    icon: AppWindow,
    app,
    primaryAction: {
      id: "open",
      label: "Open",
      icon: AppWindow,
      run: () => void launchApp(app),
    },
    extraActions: [
      { id: "copy-name", label: "Copy name", icon: Copy, run: () => void copyPlain(app.name) },
    ],
  });

  const makeFileItem = (hit: FileHit): LauncherItem => {
    const icon = FILE_ICONS[fileIconKind(hit.name, hit.isDir)] ?? File;
    const parent = parentDirectory(hit.path);
    return {
      id: `file:${hit.path}`,
      kind: "file",
      section: "Files",
      title: hit.name,
      subtitle: homeShorten(parent),
      icon,
      file: hit,
      primaryAction: {
        id: "open",
        label: "Open",
        icon: ExternalLink,
        run: () => void openFile(hit),
      },
      secondaryAction: {
        id: "reveal",
        label: "Reveal in Explorer",
        icon: FolderOpen,
        run: () => void revealFile(hit),
      },
      extraActions: [
        { id: "preview", label: "Quick preview", icon: Eye, run: () => void openPreview(hit) },
        { id: "open-with", label: "Open with…", icon: AppWindow, run: () => void openWithFile(hit) },
        { id: "copy-path", label: "Copy full path", icon: Copy, run: () => void copyPlain(hit.path) },
        { id: "copy-name", label: "Copy file name", icon: Copy, run: () => void copyPlain(hit.name) },
        { id: "trash", label: "Move to Recycle Bin", icon: Trash2, danger: true, run: () => trashFile(hit) },
      ],
    };
  };

  const makeClipItem = (entry: ClipEntry): LauncherItem => {
    const isImage = entry.kind === "image";
    const isFiles = entry.kind === "files";
    const icon = isImage ? Image : isFiles ? FolderOpen : ClipboardList;
    const title = isImage
      ? `Image ${entry.width ?? 0}×${entry.height ?? 0}`
      : isFiles
        ? entry.files.map((f) => f.split(/[\\/]/).pop() || f).join(", ")
        : startOfFirstLine(entry.text, 80) || "(empty)";
    const kindLabel = isImage
      ? "Image"
      : isFiles
        ? `${entry.files.length} file${entry.files.length === 1 ? "" : "s"}`
        : `${entry.text.length.toLocaleString()} chars`;
    const pasteLabel = data.settings.pasteOnAction ? "Paste" : "Copy";
    return {
      id: `clip:${entry.id}`,
      kind: "command",
      section: "Clipboard",
      title,
      subtitle: `${kindLabel} · ${pasteLabel} · kept locally`,
      icon,
      clip: entry,
      primaryAction: {
        id: "paste",
        label: data.settings.pasteOnAction ? "Paste from clipboard history" : "Copy to clipboard",
        icon: data.settings.pasteOnAction ? ClipboardPaste : Copy,
        run: () => void pasteClipEntry(entry),
      },
      secondaryAction: {
        id: "copy",
        label: "Copy only",
        icon: Copy,
        run: () => void pasteClipEntry(entry, true),
      },
      extraActions: [
        {
          id: "open-clipboard",
          label: "Open clipboard history",
          icon: ClipboardList,
          run: () => openView("clipboard"),
        },
      ],
    };
  };

  const makeSettingsPageItem = (page: SettingsPage): LauncherItem => ({
    id: `settings-page:${page.id}`,
    kind: "command",
    section: "Windows Settings",
    title: page.name,
    subtitle: page.subtitle,
    icon: Settings2,
    primaryAction: {
      id: "open",
      label: "Open Windows Settings",
      icon: Settings2,
      run: () => void openSettingsPage(page),
    },
    secondaryAction: {
      id: "copy-uri",
      label: "Copy settings link",
      icon: Copy,
      run: () => void copyPlain(page.uri),
    },
  });

  const makeCustomCommandItem = (cmd: CustomCommand): LauncherItem => ({
    id: `custom:${cmd.id}`,
    kind: "command",
    section: "Custom Commands",
    title: cmd.name,
    subtitle: `${cmd.keyword ? `${cmd.keyword} · ` : ""}${cmd.command}`,
    icon: SquareTerminal,
    keywords: `${cmd.keyword} ${cmd.command}`,
    primaryAction: {
      id: "run",
      label: "Run command",
      icon: SquareTerminal,
      run: () => {
        void invoke("run_custom_command", { command: cmd.command })
          .then(() => invoke("hide_window"))
          .catch((err: unknown) =>
            notify(err instanceof Error ? err.message : "Could not run the custom command."),
          );
      },
    },
    secondaryAction: {
      id: "copy",
      label: "Copy command",
      icon: Copy,
      run: () => void copyPlain(cmd.command),
    },
    extraActions: [
      { id: "edit", label: "Edit custom commands", icon: SettingsIcon, run: () => openSettings("commands") },
    ],
  });

  const makeProcessItem = (proc: ProcessInfo): LauncherItem => ({
    id: `process:${proc.pid}`,
    kind: "command",
    section: "Processes",
    title: proc.name,
    subtitle: `PID ${proc.pid} · ${proc.memoryMb.toFixed(1)} MB`,
    icon: Activity,
    badge: "Confirm",
    keywords: `process ${proc.pid} ${proc.exePath ?? ""}`,
    primaryAction: {
      id: "end",
      label: "End process",
      icon: Trash2,
      danger: true,
      run: () => killProcess(proc),
    },
    extraActions: [
      { id: "copy-pid", label: "Copy PID", icon: Copy, run: () => void copyPlain(String(proc.pid)) },
      {
        id: "copy-name",
        label: "Copy process name",
        icon: Copy,
        run: () => void copyPlain(proc.name),
      },
    ],
  });

  const makeWindowItem = (win: WindowInfo): LauncherItem => ({
    id: `window:${win.hwnd}`,
    kind: "window",
    section: "Windows",
    title: win.title,
    subtitle: win.process.replace(/\.exe$/i, ""),
    icon: AppWindow,
    window: win,
    primaryAction: {
      id: "focus",
      label: "Switch to Window",
      icon: AppWindow,
      run: () => void focusWindow(win),
    },
    extraActions: [
      { id: "copy-title", label: "Copy window title", icon: Copy, run: () => void copyPlain(win.title) },
    ],
  });

  const makeSnippetItem = (snippet: Snippet): LauncherItem => {
    const resolved = resolveSnippetText(snippet.content);
    return {
      id: `snippet:${snippet.id}`,
      kind: "snippet",
      section: "Snippets",
      title: snippet.name,
      subtitle: snippet.keyword
        ? `${snippet.keyword} · ${startOfFirstLine(resolved) || "Empty snippet"}`
        : startOfFirstLine(resolved) || "Empty snippet",
      icon: Scissors,
      snippet,
      primaryAction: {
        id: "primary",
        label: data.settings.pasteOnAction ? "Paste snippet" : "Copy snippet",
        icon: data.settings.pasteOnAction ? ClipboardPaste : Copy,
        run: () => void outputText(resolved),
      },
      secondaryAction: {
        id: "copy",
        label: "Copy only",
        icon: Copy,
        run: () => void outputText(resolved, { copyOnly: true, successMessage: "Copied snippet" }),
      },
      extraActions: [
        { id: "edit", label: "Edit snippets", icon: SettingsIcon, run: () => openSettings("snippets") },
      ],
    };
  };

  const makeNoteItem = (note: Note): LauncherItem => ({
    id: `note:${note.id}`,
    kind: "note",
    section: "Notes",
    title: note.title.trim() || "Untitled note",
    subtitle: startOfFirstLine(note.body) || "Empty note",
    icon: FileText,
    note,
    primaryAction: {
      id: "open",
      label: "Open note",
      icon: FileText,
      run: () => openNote(note.id),
    },
    secondaryAction: {
      id: "copy",
      label: "Copy note",
      icon: Copy,
      run: () => void copyNote(note),
    },
  });

  const makeQuicklinkItem = (
    quicklink: Quicklink,
    title: string,
    url: string,
  ): LauncherItem => ({
    id: `quicklink:${quicklink.id}:${url}`,
    kind: "quicklink",
    section: "Quicklinks",
    title,
    subtitle: hostnameOf(url),
    icon: Link2,
    quicklink,
    url,
    primaryAction: {
      id: "open",
      label: "Open in Browser",
      icon: Globe,
      run: () => void openUrl(url),
    },
    secondaryAction: {
      id: "copy",
      label: "Copy URL",
      icon: Copy,
      run: () => void copyPlain(url),
    },
  });

  const makeWebItem = (title: string, url: string, icon: LucideIcon): LauncherItem => ({
    id: `web:${url}`,
    kind: "web",
    section: "Search the web",
    title,
    subtitle: hostnameOf(url),
    icon,
    url,
    primaryAction: {
      id: "open",
      label: "Search in Browser",
      icon: Globe,
      run: () => void openUrl(url),
    },
    secondaryAction: {
      id: "copy",
      label: "Copy URL",
      icon: Copy,
      run: () => void copyPlain(url),
    },
  });

  const buildResults = (): LauncherItem[] => {
    const rawQuery = query.trim();
    const parsed = parseSearchScopes(rawQuery);
    const q = parsed.text;
    const qLower = q.toLowerCase();
    const restrict = parsed.scopes.size > 0;

    /* Empty query — show a calm home with quick actions and apps */
    if (!rawQuery) {
      const quick = commands
        .filter((c) => c.quickAction)
        .map((c) => makeCommandItem(c, "Quick Actions"));
      const recentApps = data.recents
        .map((id) => apps.find((a) => a.id === id))
        .filter((a): a is AppEntry => Boolean(a))
        .slice(0, 5)
        .map((a) => makeAppItem(a, "Recent"));
      const recentIds = new Set(recentApps.map((i) => i.id));
      const topApps = [...apps]
        .filter((a) => !recentIds.has(a.id))
        .sort(
          (a, b) =>
            (data.usage[b.id] ?? 0) - (data.usage[a.id] ?? 0) ||
            a.name.localeCompare(b.name),
        )
        .slice(0, 6)
        .map((a) => makeAppItem(a, "Applications"));
      return [...quick, ...recentApps, ...topApps];
    }

    /* Emoji mode */
    if (rawQuery.startsWith(":")) {
      const emojiQuery = rawQuery.slice(1).trim();
      const scored = UNIQUE_EMOJIS.map((entry) => {
        let score = emojiScore(emojiQuery, entry);
        if (score > 0) {
          const recentIdx = data.recentEmojis.indexOf(entry.emoji);
          if (recentIdx >= 0) score += 50 - recentIdx;
        }
        return { entry, score };
      })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score);
      const items: LauncherItem[] = [];
      for (const { entry } of scored.slice(0, 120)) {
        items.push({
          id: `emoji:${entry.emoji}`,
          kind: "emoji",
          section: "Emojis",
          title: entry.name.charAt(0).toUpperCase() + entry.name.slice(1),
          subtitle: entry.category,
          emoji: entry,
          primaryAction: {
            id: "primary",
            label: data.settings.pasteOnAction ? "Paste emoji" : "Copy emoji",
            icon: data.settings.pasteOnAction ? ClipboardPaste : Copy,
            run: () => void pickEmoji(entry),
          },
          secondaryAction: {
            id: "copy",
            label: "Copy only",
            icon: Copy,
            run: () => void pickEmoji(entry, true),
          },
        });
      }
      return items;
    }

    /* Process mode: `ps chrome` or `process:` */
    if (parsed.scopes.has("process")) {
      return processes
        .filter((proc) => {
          if (!qLower) return true;
          return (
            proc.name.toLowerCase().includes(qLower) ||
            String(proc.pid).includes(qLower) ||
            (proc.exePath ?? "").toLowerCase().includes(qLower)
          );
        })
        .slice(0, 10)
        .map(makeProcessItem);
    }

    const inlineItems: LauncherItem[] = [];

    if (!restrict) {
      // Help shortcut
      if (rawQuery === "?" || rawQuery.toLowerCase() === "?help") {
        inlineItems.push({
          id: "help-shortcut",
          kind: "command",
          section: "Quick Look",
          title: "Help & Shortcuts",
          subtitle: "Search prefixes, file filters, keyboard shortcuts and tips",
          icon: CircleHelp,
          primaryAction: {
            id: "open",
            label: "Open help",
            icon: CircleHelp,
            run: () => openView("help"),
          },
        });
      }

      // URL detection
      if (/^(https?:\/\/|www\.)\S+$/i.test(q)) {
        const url = q.startsWith("http") ? q : `https://${q}`;
        inlineItems.push({
          id: `url:${url}`,
          kind: "web",
          section: "Quick Look",
          title: `Open ${q}`,
          subtitle: hostnameOf(url),
          icon: Globe,
          url,
          primaryAction: {
            id: "open",
            label: "Open in Browser",
            icon: Globe,
            run: () => void openUrl(url),
          },
          secondaryAction: {
            id: "copy",
            label: "Copy URL",
            icon: Copy,
            run: () => void copyPlain(url),
          },
        });
      }

      // Natural language: timers, reminders and scheduled power actions
      const intent = parseNlpIntent(q);
      if (intent?.kind === "power") {
        inlineItems.push({
          id: `power:${intent.action}:${intent.seconds}`,
          kind: "command",
          section: "Quick Actions",
          title: intent.label,
          subtitle: "Schedules a Windows power action. Use “cancel shutdown” to abort.",
          icon: Power,
          badge: "Timer",
          primaryAction: {
            id: "schedule",
            label: "Schedule action",
            icon: Power,
            run: () => void schedulePower(intent.action, intent.seconds),
          },
        });
      } else if (intent?.kind === "reminder" || intent?.kind === "timer") {
        const at = new Date(Date.now() + intent.seconds * 1000).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
        });
        inlineItems.push({
          id: `${intent.kind}:${intent.seconds}:${intent.body}`,
          kind: "command",
          section: intent.kind === "timer" ? "Timer" : "Reminders",
          title: intent.label,
          subtitle: `Windows notification at ${at}`,
          icon: intent.kind === "timer" ? Timer : Bell,
          primaryAction: {
            id: "create",
            label: intent.kind === "timer" ? "Start timer" : "Set reminder",
            icon: intent.kind === "timer" ? Timer : Bell,
            run: () => void createReminder(intent),
          },
        });
      }

      // Calculator
      const calc = tryCalculate(q);
      if (calc) {
        const copyValue = numericCopy(calc.value);
        inlineItems.push({
          id: `calc:${calc.input}`,
          kind: "calc",
          section: "Calculator",
          title: calc.display,
          subtitle: calc.input,
          icon: Calculator,
          calcRaw: copyValue,
          primaryAction: {
            id: "primary",
            label: data.settings.pasteOnAction ? "Paste result" : "Copy result",
            icon: data.settings.pasteOnAction ? ClipboardPaste : Copy,
            run: () => void outputText(copyValue, { successMessage: "Copied result" }),
          },
          secondaryAction: {
            id: "copy",
            label: "Copy only",
            icon: Copy,
            run: () => void outputText(copyValue, { copyOnly: true, successMessage: "Copied result" }),
          },
          extraActions: [
            { id: "copy-expr", label: "Copy expression", icon: Copy, run: () => void copyPlain(calc.input) },
          ],
        });
      }

      // Unit / currency conversions
      const conv = detectConversion(q);
      if (conv?.kind === "conversion") {
        const copyValue = `${formatNumber(conv.value, 6)} ${conv.toLabel}`;
        inlineItems.push({
          id: `conv:${conv.input}`,
          kind: "conversion",
          section: "Calculator",
          title: `${formatNumber(conv.value, 6)} ${conv.toLabel}`,
          subtitle: `${formatNumber(conv.amount, 6)} ${conv.fromLabel} · ${conv.category}`,
          icon: Calculator,
          calcRaw: copyValue,
          primaryAction: {
            id: "primary",
            label: data.settings.pasteOnAction ? "Paste result" : "Copy result",
            icon: data.settings.pasteOnAction ? ClipboardPaste : Copy,
            run: () => void outputText(copyValue, { successMessage: "Copied result" }),
          },
          secondaryAction: {
            id: "copy",
            label: "Copy only",
            icon: Copy,
            run: () => void outputText(copyValue, { copyOnly: true, successMessage: "Copied result" }),
          },
          extraActions: [
            { id: "copy-full", label: "Copy full equation", icon: Copy, run: () => void copyPlain(conv.display) },
          ],
        });
      } else if (conv?.kind === "currency") {
        if (currencyRates) {
          const converted = convertCurrencyWithRates(conv, currencyRates);
          if (converted) {
            const copyValue = `${formatNumber(converted.value, 2)} ${converted.toLabel}`;
            inlineItems.push({
              id: `currency:${converted.input}`,
              kind: "conversion",
              section: "Calculator",
              title: `${formatNumber(converted.value, 2)} ${converted.toLabel}`,
              subtitle: `${formatNumber(converted.amount, 2)} ${converted.fromLabel} · Currency`,
              icon: Calculator,
              calcRaw: copyValue,
              primaryAction: {
                id: "primary",
                label: data.settings.pasteOnAction ? "Paste result" : "Copy result",
                icon: data.settings.pasteOnAction ? ClipboardPaste : Copy,
                run: () => void outputText(copyValue, { successMessage: "Copied result" }),
              },
              secondaryAction: {
                id: "copy",
                label: "Copy only",
                icon: Copy,
                run: () => void outputText(copyValue, { copyOnly: true, successMessage: "Copied result" }),
              },
              extraActions: [
                { id: "copy-full", label: "Copy full equation", icon: Copy, run: () => void copyPlain(converted.display) },
              ],
            });
          }
        } else {
          inlineItems.push({
            id: "currency-pending",
            kind: "conversion",
            section: "Calculator",
            title: currencyError ? "Exchange rates unavailable" : "Converting currency…",
            subtitle: currencyError ?? "Fetching live rates from open.er-api.com",
            icon: Calculator,
            primaryAction: {
              id: "retry",
              label: currencyError ? "Retry" : "Please wait",
              icon: Calculator,
              run: () => {
                if (currencyError) setCurrencyError(null);
              },
            },
          });
        }
      }

      // Inline hex color
      const hex = looksLikeColor(q);
      if (hex) {
        const info = parseColor(hex);
        inlineItems.push({
          id: `color:${hex}`,
          kind: "color",
          section: "Quick Look",
          title: hex,
          subtitle: "Color — Enter to copy hex",
          icon: Palette,
          colorHex: hex,
          primaryAction: {
            id: "copy-hex",
            label: "Copy hex",
            icon: Copy,
            run: () => void outputText(hex, { copyOnly: true, successMessage: "Copied hex color" }),
          },
          secondaryAction: info
            ? {
                id: "copy-rgb",
                label: "Copy RGB",
                icon: Copy,
                run: () => void copyPlain(info.rgbString),
              }
            : undefined,
          extraActions: [
            { id: "open-color", label: "Open Color Converter", icon: Palette, run: () => openTool("color") },
          ],
        });
      }

      // Inline Unix timestamp
      const unixMs = looksLikeUnixTimestamp(q);
      if (unixMs !== null) {
        const info = describeTimestamp(q);
        if (info.valid) {
          inlineItems.push({
            id: `ts:${q}`,
            kind: "timestamp",
            section: "Quick Look",
            title: info.local ?? q,
            subtitle: `Unix timestamp ${q}`,
            icon: Clock,
            timestamp: { ...info, raw: q },
            primaryAction: {
              id: "copy-iso",
              label: "Copy ISO date",
              icon: Copy,
              run: () => void copyPlain(info.iso ?? q),
            },
            secondaryAction: {
              id: "copy-seconds",
              label: "Copy Unix seconds",
              icon: Copy,
              run: () => void copyPlain(String(info.unixSeconds ?? q)),
            },
            extraActions: [
              { id: "open-ts", label: "Open Timestamp Converter", icon: Clock, run: () => openTool("timestamp") },
            ],
          });
        }
      }
    }

    /* Apps */
    let appItems: LauncherItem[] = [];
    if (allowsScope(parsed, "app")) {
      if (!q) {
        appItems = [...apps]
          .sort(
            (a, b) =>
              Number(data.recents.includes(b.id)) - Number(data.recents.includes(a.id)) ||
              (data.usage[b.id] ?? 0) - (data.usage[a.id] ?? 0) ||
              a.name.localeCompare(b.name),
          )
          .slice(0, 12)
          .map((app) => makeAppItem(app, "Applications"));
      } else {
        const appLimit = parsed.scopes.has("app") ? 10 : 6;
        const minScore = parsed.scopes.has("app") && parsed.scopes.size === 1 ? 40 : 60;
        const appScored = apps
          .map((app) => {
            const base = fuzzyScore(q, app.name);
            // Pure scattered-subsequence matches are too noisy for apps; require
            // at least a real substring/prefix match in the name.
            if (base <= minScore) return { app, score: 0 };
            let score = base;
            if (data.recents.includes(app.id)) score += 12;
            score += Math.min((data.usage[app.id] ?? 0) * 2, 24);
            return { app, score };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, appLimit);
        appItems = appScored.map(({ app }) => makeAppItem(app, "Applications"));
      }
    }

    /* Commands by group */
    let commandItems: LauncherItem[] = [];
    if (allowsScope(parsed, "cmd")) {
      if (!q) {
        commandItems = commands.slice(0, 14).map((spec) => makeCommandItem(spec));
      } else {
        const cmdOnly = parsed.scopes.has("cmd") && parsed.scopes.size === 1;
        const minScore = cmdOnly ? 50 : 75;
        const scoredCommands = commands
          .map((spec) => ({
            spec,
            score: scoreBest(q, spec.title, spec.subtitle, spec.keywords),
          }))
          .filter((x) => x.score > minScore)
          .sort((a, b) => b.score - a.score);
        const order = ["general", "tool", "window", "system"] as const;
        const groupLimits: Record<(typeof order)[number], number> = {
          general: cmdOnly ? 10 : 6,
          tool: cmdOnly ? 10 : 8,
          window: cmdOnly ? 12 : 8,
          system: cmdOnly ? 14 : 8,
        };
        const groupTopScore = (group: (typeof order)[number]) =>
          scoredCommands
            .filter((x) => x.spec.group === group)
            .reduce((best, x) => Math.max(best, x.score), 0);
        const orderedGroups = [...order].sort((a, b) => groupTopScore(b) - groupTopScore(a));
        for (const group of orderedGroups) {
          scoredCommands
            .filter((x) => x.spec.group === group)
            .slice(0, groupLimits[group])
            .forEach(({ spec }) => commandItems.push(makeCommandItem(spec)));
        }
      }
    }

    /* Custom commands */
    let customCommandItems: LauncherItem[] = [];
    if (allowsScope(parsed, "cmd") || !restrict) {
      const scoredCustom = data.customCommands
        .map((cmd) => {
          const kw = cmd.keyword.trim().toLowerCase();
          let score = q ? scoreBest(q, cmd.name, cmd.keyword, cmd.command.slice(0, 160)) : 1;
          if (q && kw && (qLower === kw || qLower.startsWith(`${kw} `))) score = Math.max(score, 320);
          return { cmd, score };
        })
        .filter((x) => (q ? x.score > 55 : true))
        .sort((a, b) => b.score - a.score)
        .slice(0, q ? 4 : 8);
      customCommandItems = scoredCustom.map(({ cmd }) => makeCustomCommandItem(cmd));
    }

    /* Windows Settings pages */
    let settingsPageItems: LauncherItem[] = [];
    if (q && (allowsScope(parsed, "cmd") || !restrict)) {
      const minScore = parsed.scopes.has("cmd") ? 55 : 72;
      settingsPageItems = WINDOWS_SETTINGS_PAGES.map((page) => ({
        page,
        score: scoreBest(q, page.name, page.subtitle, page.keywords),
      }))
        .filter((x) => x.score > minScore)
        .sort((a, b) => b.score - a.score)
        .slice(0, 3)
        .map(({ page }) => makeSettingsPageItem(page));
    }

    /* Files */
    const fileItems: LauncherItem[] = allowsScope(parsed, "file")
      ? fileHits.slice(0, parsed.scopes.has("file") ? 10 : 6).map(makeFileItem)
      : [];

    /* Clipboard history */
    let clipItems: LauncherItem[] = [];
    if (allowsScope(parsed, "clip")) {
      const clipLimit = parsed.scopes.has("clip") ? 10 : 4;
      if (!q && parsed.scopes.has("clip")) {
        clipItems = clipboard.slice(0, clipLimit).map(makeClipItem);
      } else if (q) {
        const tokens = qLower.split(/\s+/).filter(Boolean);
        clipItems = clipboard
          .map((entry, index) => {
            const hay = [
              entry.text,
              entry.files.join(" "),
              entry.kind,
              entry.kind === "image" ? "image picture screenshot" : "",
            ]
              .join(" ")
              .toLowerCase();
            const matched = tokens.every((token) => hay.includes(token));
            return { entry, score: matched ? 100 - index : 0 };
          })
          .filter((x) => x.score > 0)
          .sort((a, b) => b.score - a.score)
          .slice(0, clipLimit)
          .map(({ entry }) => makeClipItem(entry));
      }
    }

    /* Snippets */
    let snippetItems: LauncherItem[] = [];
    if (allowsScope(parsed, "snip")) {
      if (!q) {
        if (parsed.scopes.has("snip")) snippetItems = data.snippets.slice(0, 10).map(makeSnippetItem);
      } else {
        snippetItems = data.snippets
          .map((s) => ({
            s,
            score: scoreBest(q, s.name, s.keyword, startOfFirstLine(s.content, 200)),
          }))
          .filter((x) => x.score > 65)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map(({ s }) => makeSnippetItem(s));
      }
    }

    /* Notes */
    let noteItems: LauncherItem[] = [];
    if (allowsScope(parsed, "note")) {
      if (!q) {
        if (parsed.scopes.has("note")) noteItems = data.notes.slice(0, 10).map(makeNoteItem);
      } else {
        noteItems = data.notes
          .map((n) => ({
            n,
            score: scoreBest(q, n.title, startOfFirstLine(n.body, 200)),
          }))
          .filter((x) => x.score > 65)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map(({ n }) => makeNoteItem(n));
      }
    }

    /* Quicklinks: keyword expansion plus normal matching */
    const dynamicQuicklinks: LauncherItem[] = [];
    const dynamicIds = new Set<string>();
    if (qLower && allowsScope(parsed, "link")) {
      for (const ql of data.quicklinks) {
        const kw = ql.keyword.trim().toLowerCase();
        if (!kw) continue;
        if (qLower === kw || qLower.startsWith(`${kw} `)) {
          const arg = q.slice(kw.length).trim();
          const url = buildQuicklinkUrl(ql.url, arg);
          const title = arg ? `Search ${ql.name} for “${arg}”` : `Open ${ql.name}`;
          dynamicQuicklinks.push(makeQuicklinkItem(ql, title, url));
          dynamicIds.add(ql.id);
        }
      }
    }
    let quicklinkItems: LauncherItem[] = [];
    if (allowsScope(parsed, "link")) {
      if (!q) {
        if (parsed.scopes.has("link")) {
          quicklinkItems = data.quicklinks.slice(0, 12).map((ql) =>
            makeQuicklinkItem(ql, ql.name, buildQuicklinkUrl(ql.url, "")),
          );
        }
      } else {
        quicklinkItems = data.quicklinks
          .filter((ql) => !dynamicIds.has(ql.id))
          .map((ql) => ({
            ql,
            score: scoreBest(q, ql.name, ql.keyword, hostnameOf(ql.url)),
          }))
          .filter((x) => x.score > 65)
          .sort((a, b) => b.score - a.score)
          .slice(0, 4)
          .map(({ ql }) => makeQuicklinkItem(ql, ql.name, buildQuicklinkUrl(ql.url, "")));
      }
    }

    /* Open windows */
    const windowItems = restrict
      ? []
      : windows
          .map((w) => ({ w, score: scoreBest(q, w.title, w.process.replace(/\.exe$/i, "")) }))
          .filter((x) => x.score > 65)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3)
          .map(({ w }) => makeWindowItem(w));

    /* Web fallback */
    const webItems: LauncherItem[] = [];
    if (!restrict && q.length >= 2) {
      const encoded = encodeURIComponent(q);
      webItems.push(
        makeWebItem(`Search Google for “${q}”`, `https://www.google.com/search?q=${encoded}`, Search),
        makeWebItem(`Search YouTube for “${q}”`, `https://www.youtube.com/results?search_query=${encoded}`, Video),
        makeWebItem(`Search GitHub for “${q}”`, `https://github.com/search?q=${encoded}&type=repositories`, Code2),
      );
    }

    return [
      ...inlineItems,
      ...appItems,
      ...commandItems,
      ...customCommandItems,
      ...settingsPageItems,
      ...fileItems,
      ...clipItems,
      ...snippetItems,
      ...dynamicQuicklinks,
      ...quicklinkItems,
      ...noteItems,
      ...windowItems,
      ...webItems,
    ];
  };


  const results = buildResults();
  const clampedIndex = Math.min(selectedIndex, Math.max(results.length - 1, 0));
  const selectedItem = results[clampedIndex] ?? null;

  useEffect(() => {
    setSelectedIndex((i) => Math.max(0, Math.min(i, results.length - 1)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [results.length]);

  const actionsForItem = (item: LauncherItem): ItemAction[] => {
    const list: ItemAction[] = [item.primaryAction];
    if (item.secondaryAction) list.push(item.secondaryAction);
    if (item.extraActions) list.push(...item.extraActions);
    return list;
  };

  const openActionPanel = useCallback(() => {
    if (!selectedItem) return;
    setActionPanel({ item: selectedItem, index: 0 });
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
  }, [selectedItem]);

  const closeActionPanel = useCallback(() => {
    setActionPanel(null);
    setFocusTick((t) => t + 1);
  }, []);

  const runPanelAction = useCallback(
    (index: number) => {
      if (!actionPanel) return;
      const actions = actionsForItem(actionPanel.item);
      const action = actions[index];
      if (!action) return;
      setActionPanel(null);
      setFocusTick((t) => t + 1);
      void Promise.resolve(action.run()).catch((err: unknown) => {
        notify(err instanceof Error ? err.message : "Action failed.");
      });
    },
    [actionPanel, notify],
  );

  const selectPanelAction = useCallback((index: number) => {
    setActionPanel((panel) => (panel ? { ...panel, index } : panel));
  }, []);

  return {
    ready,
    data,
    appInfo,
    apps,
    clipboard,
    windows,
    fileStatus,
    fileHits,
    view,
    setView,
    query,
    handleQueryChange,
    setQuery: setQueryState,
    results,
    selectedIndex: clampedIndex,
    setSelectedIndex,
    selectedItem,
    actionPanel,
    actionsForItem,
    openActionPanel,
    closeActionPanel,
    runPanelAction,
    selectPanelAction,
    confirmState,
    requestConfirm,
    handleConfirm,
    cancelConfirm: () => setConfirmState(null),
    toast,
    notify,
    focusTick,
    preview,
    openPreview,
    closePreview,
    welcome,
    dismissWelcome,
    processes,
    updateState,
    checkUpdates,
    downloadAndInstallUpdate,
    currencyError,
    // settings actions
    updateSettings,
    changeHotkey,
    changeClipboardHotkey,
    changeScreenshotHotkey,
    captureScreenshot,
    applyHideOnBlur,
    applyClipboardEnabled,
    applyStartAtLogin,
    applyFileIndexEnabled,
    applyFileIndexRoots,
    reindexFiles,
    // content actions
    outputText,
    copyPlain,
    openUrl,
    openFile,
    revealFile,
    openWithFile,
    trashFile,
    focusWindow,
    runSystemAction,
    runWindowAction,
    schedulePower,
    cancelPower,
    createReminder,
    openSettingsPage,
    killProcess,
    testNotification,
    exportBackup,
    importBackup,
    saveCustomCommand,
    deleteCustomCommand,
    deleteClip,
    togglePinClip,
    clearUnpinnedClips,
    pasteClipEntry,
    saveSnippet,
    deleteSnippet,
    saveQuicklink,
    deleteQuicklink,
    createNote,
    saveNote,
    deleteNote,
    openNote,
    copyNote,
    pickEmoji,
    // navigation
    openView,
    openSettings,
    openTool,
    openWindowsView,
    backToLauncher,
    hideLauncher,
    refreshWindows,
    refreshClipboard,
    refreshFileStatus,
  };
}

export type Spotlight = ReturnType<typeof useSpotlight>;
