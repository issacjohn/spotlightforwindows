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

export interface CustomCommand {
  id: string;
  name: string;
  keyword: string;
  command: string;
  updatedAt: number;
}

export interface Settings {
  hotkey: string;
  clipboardHotkey: string;
  screenshotHotkey: string;
  theme: ThemeMode;
  accent: AccentId;
  hideOnBlur: boolean;
  startAtLogin: boolean;
  pasteOnAction: boolean;
  clipboardEnabled: boolean;
  fileIndexEnabled: boolean;
  fileIndexRoots: string[];
  updateRepo: string;
  autoCheckUpdates: boolean;
  onboardingDone: boolean;
  lastSeenVersion: string;
}

export interface AppData {
  settings: Settings;
  snippets: Snippet[];
  notes: Note[];
  quicklinks: Quicklink[];
  customCommands: CustomCommand[];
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
  fromCache?: boolean;
}

export interface FilePreview {
  kind: "text" | "image" | "pdf" | "unsupported" | string;
  name: string;
  path: string;
  size: number;
  modified: number;
  text?: string | null;
  dataUrl?: string | null;
  truncated?: boolean;
  note?: string | null;
}

export interface WindowInfo {
  hwnd: number;
  title: string;
  process: string;
  exePath?: string;
}

export type ClipKind = "text" | "image" | "files";

export interface ClipEntry {
  id: string;
  kind: ClipKind;
  text: string;
  files: string[];
  imageFile?: string;
  width?: number;
  height?: number;
  createdAt: number;
  pinned: boolean;
}

export interface ProcessInfo {
  pid: number;
  name: string;
  exePath?: string;
  memoryMb: number;
}

export interface Reminder {
  id: string;
  title: string;
  body: string;
  fireAt: number;
  kind: "reminder" | "timer" | string;
}

export interface Diagnostics {
  version: string;
  dataDir: string;
  cacheDir: string;
  logPath: string;
  externalHotkey: string;
  appsCount: number;
  fileIndexCount: number;
  fileIndexRoots: string[];
  fileIndexIndexing: boolean;
  fileIndexFromCache: boolean;
  clipboardCount: number;
  reminderCount: number;
  memoryMb: number;
  logTail: string[];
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
  | "windows"
  | "help";

export type SettingsSection =
  | "general"
  | "appearance"
  | "commands"
  | "snippets"
  | "quicklinks"
  | "updates"
  | "diagnostics"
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
