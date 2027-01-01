import { describe, expect, it } from "vitest";
import {
  formatHotkeyParts,
  keyboardEventToHotkey,
  normalizeHotkey,
} from "./hotkey";

describe("hotkey normalization", () => {
  it("normalizes modifiers into canonical order", () => {
    expect(normalizeHotkey("Win+Space")).toBe("Win+Space");
    expect(normalizeHotkey("alt + space")).toBe("Alt+Space");
    expect(normalizeHotkey("shift+ctrl+alt+k")).toBe("Ctrl+Alt+Shift+K");
    expect(normalizeHotkey("control+shift+space")).toBe("Ctrl+Shift+Space");
    expect(normalizeHotkey("Meta+ArrowUp")).toBe("Win+Up");
    expect(normalizeHotkey("Windows+F1")).toBe("Win+F1");
  });

  it("rejects shortcuts without a modifier or with two keys", () => {
    expect(normalizeHotkey("Space")).toBeNull();
    expect(normalizeHotkey("Win+Space+Tab")).toBeNull();
    expect(normalizeHotkey("Ctrl+NotAKey")).toBeNull();
    expect(normalizeHotkey("")).toBeNull();
  });

  it("supports bare PrintScreen for the screenshot feature", () => {
    expect(normalizeHotkey("PrintScreen")).toBe("PrintScreen");
    expect(normalizeHotkey("prtsc")).toBe("PrintScreen");
    expect(normalizeHotkey("Ctrl+Shift+PrintScreen")).toBe("Ctrl+Shift+PrintScreen");
    expect(normalizeHotkey("Ctrl+Shift+S")).toBe("Ctrl+Shift+S");
    const event = {
      key: "PrintScreen",
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
    } as unknown as KeyboardEvent;
    expect(keyboardEventToHotkey(event)).toBe("PrintScreen");
  });
});

describe("hotkey display and capture", () => {
  it("formats keys for pills", () => {
    expect(formatHotkeyParts("Ctrl+Alt+Delete")).toEqual([
      "Ctrl",
      "Alt",
      "Delete",
    ]);
    expect(formatHotkeyParts("Win+Up")).toEqual(["Win", "↑"]);
  });

  it("converts keyboard events into accelerators", () => {
    const event = {
      key: "k",
      ctrlKey: true,
      altKey: false,
      shiftKey: true,
      metaKey: false,
    } as unknown as KeyboardEvent;
    expect(keyboardEventToHotkey(event)).toBe("Ctrl+Shift+K");

    const winSpace = {
      key: " ",
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: true,
    } as unknown as KeyboardEvent;
    expect(keyboardEventToHotkey(winSpace)).toBe("Win+Space");

    const modifierOnly = {
      key: "Control",
      ctrlKey: true,
      altKey: false,
      shiftKey: false,
      metaKey: false,
    } as unknown as KeyboardEvent;
    expect(keyboardEventToHotkey(modifierOnly)).toBeNull();

    const noModifier = {
      key: "k",
      ctrlKey: false,
      altKey: false,
      shiftKey: false,
      metaKey: false,
    } as unknown as KeyboardEvent;
    expect(keyboardEventToHotkey(noModifier)).toBeNull();
  });
});
