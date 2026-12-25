import type { LucideIcon } from "lucide-react";
import type {
  AppEntry,
  ClipEntry,
  FileHit,
  FilePreview,
  ItemKind,
  Note,
  Quicklink,
  Snippet,
  ToolId,
  WindowInfo,
} from "./types";
import type { EmojiEntry } from "./emoji";
import type { TimestampInfo } from "./tools";

export interface ItemAction {
  id: string;
  label: string;
  icon?: LucideIcon;
  run: () => void | Promise<void>;
  danger?: boolean;
}

export interface LauncherItem {
  id: string;
  kind: ItemKind;
  section: string;
  title: string;
  subtitle?: string;
  badge?: string;
  icon?: LucideIcon;
  iconTone?: string;
  keywords?: string;

  app?: AppEntry;
  file?: FileHit;
  window?: WindowInfo;
  snippet?: Snippet;
  note?: Note;
  quicklink?: Quicklink;
  emoji?: EmojiEntry;
  clip?: ClipEntry;

  url?: string;
  colorHex?: string;
  timestamp?: TimestampInfo & { raw: string };
  calcRaw?: string;

  primaryAction: ItemAction;
  secondaryAction?: ItemAction;
  extraActions?: ItemAction[];
  score?: number;
  tool?: ToolId;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}

export interface FilePreviewState {
  file: FileHit;
  loading: boolean;
  data: FilePreview | null;
  error: string | null;
}

export interface WelcomeState {
  open: boolean;
  firstRun: boolean;
}

export interface UpdateState {
  latest: import("./types").UpdateRelease | null;
  available: boolean;
  error: string | null;
  checking: boolean;
  checkedAt: number | null;
  downloadedPath: string | null;
  downloading: boolean;
  installing: boolean;
}
