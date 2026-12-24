function isWordBoundary(text: string, index: number): boolean {
  if (index === 0) return true;
  const prev = text[index - 1];
  return !/[a-z0-9]/i.test(prev);
}

function fuzzySubsequence(needle: string, haystack: string): number {
  let ni = 0;
  let score = 0;
  let streak = 0;
  for (let hi = 0; hi < haystack.length && ni < needle.length; hi++) {
    if (haystack[hi] === needle[ni]) {
      ni++;
      streak++;
      score += 6 + streak * 2;
      if (isWordBoundary(haystack, hi)) score += 4;
    } else {
      streak = 0;
    }
  }
  return ni === needle.length ? score : 0;
}

/**
 * Token-aware fuzzy score. Returns 0 when the text does not match.
 * Higher is better. Exact and prefix matches rank above loose subsequences.
 */
export function fuzzyScore(query: string, text: string): number {
  const q = query.trim().toLowerCase();
  const haystackRaw = text.toLowerCase();
  if (!q) return 1;
  if (!haystackRaw) return 0;

  const tokens = q.split(/\s+/).filter(Boolean);
  let total = 0;
  for (const token of tokens) {
    let tokenScore = 0;
    if (haystackRaw === token) {
      tokenScore = 220;
    } else if (haystackRaw.startsWith(token)) {
      tokenScore = 160;
    } else {
      const boundaryIndex = findWordStart(haystackRaw, token);
      if (boundaryIndex >= 0) {
        tokenScore =
          boundaryIndex === 0 ? 150 : 120 - Math.min(boundaryIndex, 40);
      } else {
        const idx = haystackRaw.indexOf(token);
        if (idx >= 0) {
          tokenScore = 80 - Math.min(idx, 40);
        } else {
          const sub = fuzzySubsequence(token, haystackRaw);
          if (sub === 0) return 0;
          tokenScore = Math.min(sub, 55);
        }
      }
    }
    total += Math.max(tokenScore, 1);
  }

  // Prefer concise titles over long ones.
  total -= Math.min(haystackRaw.length, 80) * 0.12;

  // Reward exact full-query matches.
  if (haystackRaw === q) total += 80;
  return Math.max(total, 1);
}

function findWordStart(text: string, token: string): number {
  let pos = 0;
  while (true) {
    const idx = text.indexOf(token, pos);
    if (idx < 0) return -1;
    if (isWordBoundary(text, idx)) return idx;
    pos = idx + 1;
  }
}

export function scoreBest(query: string, ...fields: Array<string | undefined>): number {
  let best = 0;
  for (const field of fields) {
    if (!field) continue;
    const score = fuzzyScore(query, field);
    if (score > best) best = score;
  }
  return best;
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diff = Math.max(0, now - timestamp);
  const sec = Math.floor(diff / 1000);
  if (sec < 45) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  const month = Math.floor(day / 30);
  if (month < 12) return `${month}mo ago`;
  return `${Math.floor(day / 365)}y ago`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i++;
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[i]}`;
}

export function formatNumber(value: number, maxDecimals = 6): string {
  if (!Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  if (abs !== 0 && (abs >= 1e15 || abs < 1e-9)) {
    return value.toExponential(4).replace(/\.?0+e/, "e");
  }
  const rounded = Number.parseFloat(value.toPrecision(12));
  const opts: Intl.NumberFormatOptions = {
    maximumFractionDigits: maxDecimals,
  };
  return new Intl.NumberFormat("en-US", opts).format(rounded);
}

export function fileIconKind(name: string, isDir: boolean): string {
  if (isDir) return "folder";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico", "avif"].includes(ext)) return "image";
  if (["mp4", "mkv", "mov", "avi", "webm", "wmv"].includes(ext)) return "video";
  if (["mp3", "wav", "flac", "ogg", "m4a", "aac", "opus"].includes(ext)) return "audio";
  if (["pdf"].includes(ext)) return "pdf";
  if (["doc", "docx", "odt", "rtf"].includes(ext)) return "doc";
  if (["xls", "xlsx", "csv", "ods"].includes(ext)) return "sheet";
  if (["ppt", "pptx", "odp"].includes(ext)) return "slides";
  if (["zip", "rar", "7z", "tar", "gz", "iso"].includes(ext)) return "archive";
  if (["js", "ts", "tsx", "jsx", "rs", "py", "java", "c", "cpp", "h", "css", "html", "json", "xml", "yml", "yaml", "md", "sh", "ps1", "sql", "go", "rb", "php", "vue", "svelte"].includes(ext)) return "code";
  if (["exe", "msi", "bat", "cmd", "lnk"].includes(ext)) return "app";
  if (["txt", "log"].includes(ext)) return "text";
  return "file";
}

export function iconLetter(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "?";
  return trimmed[0].toUpperCase();
}

const APP_COLORS = [
  ["#F5B544", "#3A2500"],
  ["#7C9CFF", "#0E1B4D"],
  ["#58C6A9", "#063126"],
  ["#E782B5", "#3E0E27"],
  ["#FF8A5B", "#431507"],
  ["#9C8CFF", "#1D1552"],
  ["#59B9F2", "#052A44"],
  ["#D5C66A", "#2F2A05"],
];

export function appColor(seed: string): [string, string] {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return APP_COLORS[hash % APP_COLORS.length] as [string, string];
}

export function uid(prefix = "id"): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function timeAgoClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateFull(timestamp: number): string {
  return new Date(timestamp).toLocaleString([], {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
