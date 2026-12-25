export type ScopeName = "app" | "cmd" | "file" | "clip" | "note" | "snip" | "link" | "process";

export interface FileFilters {
  ext?: string;
  folder?: string;
  type?: string;
  modifiedDays?: number;
}

export interface ParsedSearch {
  raw: string;
  text: string;
  scopes: Set<ScopeName>;
  file: FileFilters;
}

const SCOPE_ALIASES: Record<string, ScopeName> = {
  app: "app",
  apps: "app",
  application: "app",
  cmd: "cmd",
  cmds: "cmd",
  command: "cmd",
  commands: "cmd",
  file: "file",
  files: "file",
  f: "file",
  clip: "clip",
  clips: "clip",
  clipboard: "clip",
  note: "note",
  notes: "note",
  snip: "snip",
  snips: "snip",
  snippet: "snip",
  snippets: "snip",
  link: "link",
  links: "link",
  quicklink: "link",
  quicklinks: "link",
};

const VALID_FILE_TYPES = new Set([
  "image",
  "video",
  "audio",
  "doc",
  "document",
  "code",
  "archive",
  "folder",
  "dir",
  "app",
  "text",
]);

function parseModified(value: string): number | undefined {
  const v = value.trim().toLowerCase();
  if (!v) return undefined;
  if (v === "today") return 1;
  if (v === "week" || v === "thisweek") return 7;
  if (v === "month") return 30;
  if (v === "year") return 365;
  const match = /^(\d+)\s*d?(ays?)?$/.exec(v);
  if (!match) return undefined;
  const days = Number.parseInt(match[1], 10);
  return days > 0 && days <= 3650 ? days : undefined;
}

/**
 * Parse launcher query prefixes and file filters.
 *
 * Examples:
 *   `app:chrome`       -> scopes: app, text: "chrome"
 *   `ext:pdf report`   -> scopes: file, file.ext: pdf, text: "report"
 *   `in:downloads type:image` -> scopes: file, folder/type filters
 *   `ps chrome`        -> scopes: process, text: "chrome"
 */
export function parseSearchScopes(raw: string): ParsedSearch {
  const trimmed = raw.trim();
  const scopes = new Set<ScopeName>();
  const file: FileFilters = {};
  const textTokens: string[] = [];

  const processMatch = /^(ps|proc|process|processes)(?::|\s+|$)([\s\S]*)$/i.exec(trimmed);
  if (processMatch) {
    return {
      raw,
      text: processMatch[2].trim(),
      scopes: new Set<ScopeName>(["process"]),
      file,
    };
  }

  for (const token of trimmed.split(/\s+/).filter(Boolean)) {
    const colon = token.indexOf(":");
    if (colon > 0) {
      const key = token.slice(0, colon).toLowerCase();
      const value = token.slice(colon + 1);
      const scope = SCOPE_ALIASES[key];
      if (scope) {
        scopes.add(scope);
        if (value) textTokens.push(value);
        continue;
      }
      if (key === "ext" || key === "extension") {
        const ext = value.trim().replace(/^\./, "").toLowerCase();
        if (ext) {
          file.ext = ext;
          if (scopes.size === 0) scopes.add("file");
          continue;
        }
      }
      if (key === "in" || key === "folder") {
        const folder = value.trim().toLowerCase();
        if (folder) {
          file.folder = folder;
          if (scopes.size === 0) scopes.add("file");
          continue;
        }
      }
      if (key === "type" || key === "kind") {
        const type = value.trim().toLowerCase();
        if (VALID_FILE_TYPES.has(type)) {
          file.type = type === "dir" ? "folder" : type === "document" ? "doc" : type;
          if (scopes.size === 0) scopes.add("file");
          continue;
        }
      }
      if (key === "modified" || key === "age") {
        const days = parseModified(value);
        if (days) {
          file.modifiedDays = days;
          if (scopes.size === 0) scopes.add("file");
          continue;
        }
      }
      if (key === "ps" || key === "proc" || key === "process") {
        scopes.add("process");
        if (value) textTokens.push(value);
        continue;
      }
    }
    textTokens.push(token);
  }

  return { raw, text: textTokens.join(" ").trim(), scopes, file };
}

export function allowsScope(parsed: ParsedSearch, scope: ScopeName): boolean {
  return parsed.scopes.size === 0 || parsed.scopes.has(scope);
}

export function hasFileFilters(file: FileFilters): boolean {
  return Boolean(file.ext || file.folder || file.type || file.modifiedDays);
}
