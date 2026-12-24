/* Offline developer toolbox helpers. Everything here is free and local. */

export function uuidv4(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") {
    return c.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (c) {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/* ----------------------------- Base64 ----------------------------- */

export function encodeBase64(text: string, urlSafe = false): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  let out = btoa(binary);
  if (urlSafe) {
    out = out.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  return out;
}

export function decodeBase64(text: string): string {
  const cleaned = text.trim().replace(/\s+/g, "");
  if (!cleaned) return "";
  const normalized = cleaned.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/* ------------------------------ URL ------------------------------- */

export function encodeUrlComponent(text: string): string {
  return encodeURIComponent(text);
}

export function decodeUrlComponent(text: string): string {
  return decodeURIComponent(text.replace(/\+/g, " "));
}

/* ----------------------------- Hashing ---------------------------- */

export type HashAlgorithm = "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";

export async function hashText(algorithm: HashAlgorithm, text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest(algorithm, data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/* ------------------------------ JSON ------------------------------ */

export function formatJson(text: string): { ok: true; output: string } | { ok: false; error: string } {
  if (!text.trim()) return { ok: true, output: "" };
  try {
    const value = JSON.parse(text);
    return { ok: true, output: JSON.stringify(value, null, 2) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Invalid JSON" };
  }
}

export function minifyJson(text: string): { ok: true; output: string } | { ok: false; error: string } {
  if (!text.trim()) return { ok: true, output: "" };
  try {
    const value = JSON.parse(text);
    return { ok: true, output: JSON.stringify(value) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Invalid JSON" };
  }
}

/* --------------------------- Timestamps --------------------------- */

export interface TimestampInfo {
  valid: boolean;
  error?: string;
  local?: string;
  iso?: string;
  utc?: string;
  relative?: string;
  unixSeconds?: number;
  unixMillis?: number;
}

export function describeTimestamp(raw: string): TimestampInfo {
  const input = raw.trim();
  if (!input) return { valid: false, error: "Enter a Unix timestamp or date string." };
  let date: Date;
  if (/^-?\d+$/.test(input)) {
    const num = Number(input);
    if (!Number.isFinite(num)) return { valid: false, error: "Not a valid number." };
    const abs = Math.abs(num);
    if (abs < 100_000_000_000) {
      date = new Date(num * 1000);
    } else {
      date = new Date(num);
    }
  } else {
    date = new Date(input);
  }
  if (Number.isNaN(date.getTime())) {
    return { valid: false, error: "Could not parse that date or timestamp." };
  }
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const units: Array<[number, string]> = [
    [1000, "second"],
    [60_000, "minute"],
    [3_600_000, "hour"],
    [86_400_000, "day"],
    [2_592_000_000, "month"],
    [31_536_000_000, "year"],
  ];
  let relUnit = units[0];
  for (const unit of units) {
    if (abs >= unit[0]) relUnit = unit;
  }
  const amount = Math.round(abs / relUnit[0]);
  const relText = `${amount} ${relUnit[1]}${amount === 1 ? "" : "s"}`;
  const relative = diff >= 0 ? `in ${relText}` : `${relText} ago`;
  return {
    valid: true,
    local: date.toLocaleString(),
    iso: date.toISOString(),
    utc: date.toUTCString(),
    relative,
    unixSeconds: Math.floor(date.getTime() / 1000),
    unixMillis: date.getTime(),
  };
}

/* ------------------------------ Color ----------------------------- */

export interface ColorInfo {
  hex: string;
  rgb: { r: number; g: number; b: number };
  hsl: { h: number; s: number; l: number };
  rgbString: string;
  hslString: string;
}

export function parseColor(input: string): ColorInfo | null {
  const value = input.trim().toLowerCase();
  let r = 0;
  let g = 0;
  let b = 0;
  const hexMatch = value.replace(/^#/, "").match(/^([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hexMatch) {
    const hex = hexMatch[1];
    const full =
      hex.length === 3
        ? hex
            .split("")
            .map((c) => c + c)
            .join("")
        : hex;
    r = parseInt(full.slice(0, 2), 16);
    g = parseInt(full.slice(2, 4), 16);
    b = parseInt(full.slice(4, 6), 16);
  } else {
    const rgbMatch = value.match(
      /^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/,
    );
    if (!rgbMatch) return null;
    r = Math.min(255, Number(rgbMatch[1]));
    g = Math.min(255, Number(rgbMatch[2]));
    b = Math.min(255, Number(rgbMatch[3]));
  }
  const { h, s, l } = rgbToHsl(r, g, b);
  const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
  return {
    hex,
    rgb: { r, g, b },
    hsl: { h, s, l },
    rgbString: `rgb(${r}, ${g}, ${b})`,
    hslString: `hsl(${h}, ${s}%, ${l}%)`,
  };
}

export function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
        break;
      case gn:
        h = ((bn - rn) / d + 2) * 60;
        break;
      default:
        h = ((rn - gn) / d + 4) * 60;
    }
  }
  return { h: Math.round(h), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/* ---------------------------- Password ---------------------------- */

export interface PasswordOptions {
  length: number;
  lower: boolean;
  upper: boolean;
  digits: boolean;
  symbols: boolean;
}

export function generatePassword(opts: PasswordOptions): string {
  const sets: string[] = [];
  if (opts.lower) sets.push("abcdefghijkmnopqrstuvwxyz");
  if (opts.upper) sets.push("ABCDEFGHJKLMNPQRSTUVWXYZ");
  if (opts.digits) sets.push("23456789");
  if (opts.symbols) sets.push("!@#$%^&*()-_=+[]{};:,.?");
  if (sets.length === 0) return "";
  const length = Math.max(4, Math.min(128, opts.length));
  const all = sets.join("");
  const chars: string[] = [];
  for (const set of sets) {
    chars.push(randomChoice(set));
  }
  while (chars.length < length) {
    chars.push(randomChoice(all));
  }
  // Fisher-Yates shuffle with cryptographic randomness
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

function randomInt(max: number): number {
  const limit = Math.floor(0xffffffff / max) * max;
  const buf = new Uint32Array(1);
  let value = 0;
  do {
    crypto.getRandomValues(buf);
    value = buf[0];
  } while (value >= limit);
  return value % max;
}

function randomChoice(chars: string): string {
  return chars[randomInt(chars.length)];
}

/* ------------------------------ Case ------------------------------ */

export type CaseMode =
  | "upper"
  | "lower"
  | "title"
  | "sentence"
  | "camel"
  | "pascal"
  | "snake"
  | "kebab"
  | "constant";

function splitWords(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[^a-zA-Z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

export function convertCase(mode: CaseMode, text: string): string {
  if (!text) return "";
  const words = splitWords(text);
  switch (mode) {
    case "upper":
      return text.toUpperCase();
    case "lower":
      return text.toLowerCase();
    case "title":
      return words
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(" ");
    case "sentence": {
      const trimmed = text.trim().toLowerCase();
      return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
    }
    case "camel":
      return words
        .map((w, i) =>
          i === 0
            ? w.toLowerCase()
            : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase(),
        )
        .join("");
    case "pascal":
      return words
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join("");
    case "snake":
      return words.map((w) => w.toLowerCase()).join("_");
    case "kebab":
      return words.map((w) => w.toLowerCase()).join("-");
    case "constant":
      return words.map((w) => w.toUpperCase()).join("_");
  }
}

/* ------------------------------ Stats ----------------------------- */

export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  lines: number;
  sentences: number;
  readingSeconds: number;
}

export function textStats(text: string): TextStats {
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const sentences = (text.match(/[^.!?]+[.!?]+/g) ?? []).length || (words ? 1 : 0);
  return {
    characters: text.length,
    charactersNoSpaces: text.replace(/\s/g, "").length,
    words,
    lines: text ? text.split(/\r?\n/).length : 0,
    sentences,
    readingSeconds: Math.max(0, Math.round((words / 220) * 60)),
  };
}

/* ------------------------------- JWT ------------------------------ */

export interface JwtInfo {
  ok: boolean;
  error?: string;
  header?: string;
  payload?: string;
  signature?: string;
  expired?: boolean;
  expiresAt?: string;
}

export function decodeJwt(token: string): JwtInfo {
  const parts = token.trim().split(".");
  if (parts.length !== 3) {
    return { ok: false, error: "A JWT has three dot-separated parts." };
  }
  try {
    const header = JSON.stringify(JSON.parse(decodeBase64(parts[0])), null, 2);
    const payloadValue = JSON.parse(decodeBase64(parts[1])) as Record<string, unknown>;
    const payload = JSON.stringify(payloadValue, null, 2);
    let expired: boolean | undefined;
    let expiresAt: string | undefined;
    if (typeof payloadValue.exp === "number") {
      const date = new Date(payloadValue.exp * 1000);
      expired = date.getTime() < Date.now();
      expiresAt = date.toLocaleString();
    }
    return {
      ok: true,
      header,
      payload,
      signature: parts[2],
      expired,
      expiresAt,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not decode token",
    };
  }
}
