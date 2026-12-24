export type ThemeMode = "dark" | "light" | "system";
export type AccentId = "amber" | "violet" | "mint" | "sky" | "rose";

export interface Snippet {
  id: string;
  name: string;
  keyword: string;
  content: string;
  updatedAt: number;
}

export interface Note {
  id: string;
  title: string;
  body: string;
  createdAt: number;
  updatedAt: number;
}

export interface Quicklink {
  id: string;
  name: string;
  keyword: string;
  url: string;
  updatedAt: number;
}

export interface Settings {
  hotkey: string;
  theme: ThemeMode;
  accent: AccentId;
  hideOnBlur: boolean;
  startAtLogin: boolean;
  pasteOnAction: boolean;
  clipboardEnabled: boolean;
  fileIndexEnabled: boolean;
  updateRepo: string;
  autoCheckUpdates: boolean;
}

export interface AppData {
  settings: Settings;
  snippets: Snippet[];
  notes: Note[];
  quicklinks: Quicklink[];
  recents: string[];
  recentEmojis: string[];
  usage: Record<string, number>;
}

export interface AppInfo {
  version: string;
  name: string;
  platform: string;
  dataDir: string;
}

export interface AppEntry {
  id: string;
  name: string;
  appId: string;
}

export interface FileHit {
  path: string;
  name: string;
  isDir: boolean;
  size: number;
  modified: number;
  score: number;
}

export interface FileIndexStatus {
  indexing: boolean;
  done: boolean;
  count: number;
  roots: string[];
}

export interface WindowInfo {
  hwnd: number;
  title: string;
  process: string;
}

export interface ClipEntry {
  id: string;
  text: string;
  createdAt: number;
  pinned: boolean;
}

export interface UpdateAsset {
  name: string;
  url: string;
  size: number;
}

export interface UpdateRelease {
  tag: string;
  name: string;
  notes: string;
  publishedAt: string;
  htmlUrl: string;
  assets: UpdateAsset[];
}

export type ViewName =
  | "launcher"
  | "settings"
  | "clipboard"
  | "emoji"
  | "toolbox"
  | "notes"
  | "windows";

export type SettingsSection =
  | "general"
  | "appearance"
  | "snippets"
  | "quicklinks"
  | "updates"
  | "about";

export type ToolId =
  | "uuid"
  | "base64"
  | "hash"
  | "json"
  | "timestamp"
  | "color"
  | "password"
  | "jwt"
  | "case"
  | "stats";

export interface ViewState {
  name: ViewName;
  settingsSection?: SettingsSection;
  tool?: ToolId;
  noteId?: string;
}

export type ItemKind =
  | "app"
  | "file"
  | "window"
  | "command"
  | "calc"
  | "conversion"
  | "snippet"
  | "note"
  | "quicklink"
  | "emoji"
  | "web"
  | "color"
  | "timestamp"
  | "update";
