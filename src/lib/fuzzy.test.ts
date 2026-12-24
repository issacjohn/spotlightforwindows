import { describe, expect, it } from "vitest";
import {
  appColor,
  fileIconKind,
  formatBytes,
  formatNumber,
  formatRelativeTime,
  fuzzyScore,
  iconLetter,
  scoreBest,
} from "./fuzzy";
import { mergeAppData, DEFAULT_SETTINGS } from "./defaults";

describe("fuzzy scoring", () => {
  it("ranks exact above prefix above substring above subsequence", () => {
    const exact = fuzzyScore("spotify", "spotify");
    const prefix = fuzzyScore("spot", "spotify");
    const substring = fuzzyScore("tify", "spotify");
    const subseq = fuzzyScore("spfy", "spotify");
    expect(exact).toBeGreaterThan(prefix);
    expect(prefix).toBeGreaterThan(substring);
    expect(substring).toBeGreaterThan(subseq);
    expect(subseq).toBeGreaterThan(0);
  });

  it("requires all query tokens to match", () => {
    expect(fuzzyScore("visual code", "Visual Studio Code")).toBeGreaterThan(0);
    expect(fuzzyScore("visual firefox", "Visual Studio Code")).toBe(0);
    expect(fuzzyScore("", "anything")).toBe(1);
    expect(fuzzyScore("x", "")).toBe(0);
  });

  it("picks the best matching field", () => {
    expect(
      scoreBest("color", "Open settings", "Convert colors", "hex rgb hsl"),
    ).toBeGreaterThan(0);
    expect(scoreBest("zzzz", "Open settings", "Convert colors")).toBe(0);
  });
});

describe("formatting helpers", () => {
  it("formats bytes and numbers", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1024)).toBe("1.0 KB");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(1024 * 1024 * 100)).toBe("100 MB");
    expect(formatNumber(1234.5678, 2)).toBe("1,234.57");
    expect(formatNumber(1 / 3, 6)).toBe("0.333333");
  });

  it("formats relative time", () => {
    const now = 1_800_000_000_000;
    expect(formatRelativeTime(now - 10_000, now)).toBe("just now");
    expect(formatRelativeTime(now - 5 * 60_000, now)).toBe("5m ago");
    expect(formatRelativeTime(now - 3 * 3_600_000, now)).toBe("3h ago");
    expect(formatRelativeTime(now - 2 * 86_400_000, now)).toBe("2d ago");
  });

  it("classifies file kinds", () => {
    expect(fileIconKind("Photos", true)).toBe("folder");
    expect(fileIconKind("photo.PNG", false)).toBe("image");
    expect(fileIconKind("song.mp3", false)).toBe("audio");
    expect(fileIconKind("main.rs", false)).toBe("code");
    expect(fileIconKind("setup.exe", false)).toBe("app");
    expect(fileIconKind("archive.zip", false)).toBe("archive");
    expect(fileIconKind("something.unknown", false)).toBe("file");
  });

  it("derives app glyph data deterministically", () => {
    expect(iconLetter("spotify")).toBe("S");
    expect(iconLetter("")).toBe("?");
    expect(appColor("spotify")).toEqual(appColor("spotify"));
    expect(appColor("spotify")[0]).toMatch(/^#/);
  });
});

describe("defaults merging", () => {
  it("merges partial data with defaults", () => {
    const merged = mergeAppData({ settings: { accent: "violet" } });
    expect(merged.settings.accent).toBe("violet");
    expect(merged.settings.hotkey).toBe(DEFAULT_SETTINGS.hotkey);
    expect(merged.quicklinks.length).toBeGreaterThan(0);
    expect(merged.notes).toEqual([]);
  });

  it("handles null and garbage safely", () => {
    const merged = mergeAppData(null);
    expect(merged.settings.hotkey).toBe(DEFAULT_SETTINGS.hotkey);
    expect(merged.snippets).toEqual([]);
    expect(mergeAppData({ snippets: "bad" }).snippets).toEqual([]);
  });
});
