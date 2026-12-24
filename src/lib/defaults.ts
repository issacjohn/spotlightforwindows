import type { AppData, Quicklink, Settings } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  hotkey: "Win+Space",
  theme: "dark",
  accent: "amber",
  hideOnBlur: true,
  startAtLogin: false,
  pasteOnAction: true,
  clipboardEnabled: true,
  fileIndexEnabled: true,
  updateRepo: "issacjohn/spotlightforwindows",
  autoCheckUpdates: true,
};

const now = Date.now();

export const DEFAULT_QUICKLINKS: Quicklink[] = [
  {
    id: "ql-google",
    name: "Google",
    keyword: "g",
    url: "https://www.google.com/search?q={query}",
    updatedAt: now,
  },
  {
    id: "ql-youtube",
    name: "YouTube",
    keyword: "yt",
    url: "https://www.youtube.com/results?search_query={query}",
    updatedAt: now,
  },
  {
    id: "ql-github",
    name: "GitHub",
    keyword: "gh",
    url: "https://github.com/search?q={query}",
    updatedAt: now,
  },
  {
    id: "ql-wikipedia",
    name: "Wikipedia",
    keyword: "wiki",
    url: "https://en.wikipedia.org/w/index.php?search={query}",
    updatedAt: now,
  },
  {
    id: "ql-maps",
    name: "Google Maps",
    keyword: "maps",
    url: "https://www.google.com/maps/search/{query}",
    updatedAt: now,
  },
  {
    id: "ql-translate",
    name: "Google Translate",
    keyword: "tr",
    url: "https://translate.google.com/?text={query}",
    updatedAt: now,
  },
];

export const DEFAULT_APP_DATA: AppData = {
  settings: DEFAULT_SETTINGS,
  snippets: [],
  notes: [],
  quicklinks: DEFAULT_QUICKLINKS,
  recents: [],
  recentEmojis: [],
  usage: {},
};

export function mergeAppData(raw: unknown): AppData {
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<AppData>;
  return {
    settings: { ...DEFAULT_SETTINGS, ...(input.settings ?? {}) },
    snippets: Array.isArray(input.snippets) ? input.snippets : [],
    notes: Array.isArray(input.notes) ? input.notes : [],
    quicklinks: Array.isArray(input.quicklinks)
      ? input.quicklinks
      : DEFAULT_QUICKLINKS,
    recents: Array.isArray(input.recents) ? input.recents : [],
    recentEmojis: Array.isArray(input.recentEmojis)
      ? input.recentEmojis
      : [],
    usage: input.usage && typeof input.usage === "object" ? input.usage : {},
  };
}
