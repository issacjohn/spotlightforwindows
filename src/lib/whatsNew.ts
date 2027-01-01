export interface ReleaseHighlights {
  version: string;
  title: string;
  summary: string;
  highlights: string[];
}

export const RELEASE_HIGHLIGHTS: Record<string, ReleaseHighlights> = {
  "0.3.0": {
    version: "0.3.0",
    title: "What's new in v0.3.0",
    summary: "Lightshot-style screenshots are built in — press PrintScreen, drag, annotate, then copy or save.",
    highlights: [
      "Press PrintScreen anywhere for a Lightshot-style region screenshot",
      "Drag to select with a pixel loupe and live size readout",
      "Annotate with pencil, line, arrow, rectangle, ellipse, highlighter, text and pixelate tools",
      "Pick from six colors, undo or clear annotations, and adjust anything before exporting",
      "Copy to the clipboard (Ctrl+C) or save a PNG to Pictures\\Screenshots (Ctrl+S)",
      "Also capture the full screen or previous window from the launcher, with a configurable screenshot hotkey",
      "Includes v0.2.1's automatic Start Menu app refresh — no restart needed after installing an app",
    ],
  },
  "0.2.1": {
    version: "0.2.1",
    title: "What's new in v0.2.1",
    summary: "Newly installed apps now appear automatically — no restart or manual reindex needed.",
    highlights: [
      "New Start Menu apps show up within seconds of installing, even while the launcher is open",
      "Removed apps disappear automatically too",
      "App lists refresh in the background with a fast native shell scan — no PowerShell on warm starts",
      "Refreshes when the launcher opens so apps installed while it was closed appear immediately",
      "Faster cold app indexing by reading the Windows shell directly instead of launching PowerShell",
    ],
  },
  "0.2.0": {
    version: "0.2.0",
    title: "What's new in v0.2.0",
    summary: "A faster, richer launcher with real icons everywhere, file previews, clipboard images, reminders and more.",
    highlights: [
      "Real Windows icons for files, folders and the window switcher",
      "Quick file previews with F3 plus Open with, Copy path and Move to Recycle Bin",
      "Search scopes and filters: app:, cmd:, file:, ext:pdf, in:downloads, type:image, modified:7d",
      "Clipboard 2.0: images and file lists, private clipboard filtering, and a global quick-paste shortcut",
      "New `help` / `?` guide, plus a What's New tour after updates",
      "Windows Settings search, media controls, delayed power actions, reminders and timers",
      "`ps` process search and kill, custom commands and scripts, and settings backup",
      "Faster startup and search with cached app/file indexes, polling-free clipboard monitoring and lower memory use",
      "Diagnostics panel, local error logging and multi-monitor placement under your cursor",
    ],
  },
};

export function highlightsFor(version: string): ReleaseHighlights | null {
  return RELEASE_HIGHLIGHTS[version] ?? null;
}
