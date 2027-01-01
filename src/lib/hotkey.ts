const MODIFIERS = ["Ctrl", "Alt", "Shift", "Win"] as const;
export type Modifier = (typeof MODIFIERS)[number];

const KEY_ALIASES: Record<string, string> = {
  control: "Ctrl",
  ctrl: "Ctrl",
  alt: "Alt",
  option: "Alt",
  shift: "Shift",
  win: "Win",
  windows: "Win",
  meta: "Win",
  super: "Win",
  cmd: "Win",
  command: "Win",
  space: "Space",
  spacebar: "Space",
  enter: "Enter",
  return: "Enter",
  esc: "Escape",
  escape: "Escape",
  tab: "Tab",
  backspace: "Backspace",
  delete: "Delete",
  del: "Delete",
  insert: "Insert",
  ins: "Insert",
  home: "Home",
  end: "End",
  pageup: "PageUp",
  pagedown: "PageDown",
  pgup: "PageUp",
  pgdn: "PageDown",
  up: "Up",
  down: "Down",
  left: "Left",
  right: "Right",
  arrowup: "Up",
  arrowdown: "Down",
  arrowleft: "Left",
  arrowright: "Right",
  printscreen: "PrintScreen",
  prtsc: "PrintScreen",
  prtscr: "PrintScreen",
  plus: "Plus",
  minus: "Minus",
  comma: "Comma",
  period: "Period",
  slash: "Slash",
};

export function normalizeHotkey(input: string): string | null {
  const parts = input
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 1) return null;

  const mods = new Set<Modifier>();
  let key: string | null = null;

  for (const part of parts) {
    const lower = part.toLowerCase();
    const alias = KEY_ALIASES[lower];
    if (alias && (MODIFIERS as readonly string[]).includes(alias)) {
      mods.add(alias as Modifier);
      continue;
    }
    if (key !== null) return null;
    if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(part)) {
      key = part.toUpperCase();
    } else if (/^[a-z]$/i.test(part)) {
      key = part.toUpperCase();
    } else if (/^[0-9]$/.test(part)) {
      key = part;
    } else if (alias) {
      key = alias;
    } else if (lower === ";" || lower === "semicolon") key = "Semicolon";
    else if (lower === "'" || lower === "quote") key = "Quote";
    else if (lower === "[" || lower === "bracketleft") key = "BracketLeft";
    else if (lower === "]" || lower === "bracketright") key = "BracketRight";
    else if (lower === "`" || lower === "backquote") key = "Backquote";
    else if (lower === "-" || lower === "minus") key = "Minus";
    else if (lower === "=" || lower === "equal") key = "Equal";
    else if (lower === "/" || lower === "slash") key = "Slash";
    else if (lower === "," || lower === "comma") key = "Comma";
    else if (lower === "." || lower === "period") key = "Period";
    else return null;
  }

  // Bare keys are only valid for PrintScreen (the default screenshot shortcut).
  if (!key || (mods.size === 0 && key !== "PrintScreen")) return null;
  const ordered = MODIFIERS.filter((m) => mods.has(m));
  return [...ordered, key].join("+");
}

export function formatHotkeyParts(input: string): string[] {
  return input.split("+").map((part) => {
    if (part === "Win") return "Win";
    if (part === "Ctrl") return "Ctrl";
    if (part === "Alt") return "Alt";
    if (part === "Shift") return "Shift";
    if (part === "Up") return "↑";
    if (part === "Down") return "↓";
    if (part === "Left") return "←";
    if (part === "Right") return "→";
    return part;
  });
}

export function keyboardEventToHotkey(event: KeyboardEvent): string | null {
  const key = event.key;
  if (["Control", "Alt", "Shift", "Meta", "OS"].includes(key)) return null;
  const mods: Modifier[] = [];
  if (event.ctrlKey) mods.push("Ctrl");
  if (event.altKey) mods.push("Alt");
  if (event.shiftKey) mods.push("Shift");
  if (event.metaKey) mods.push("Win");
  if (key === "PrintScreen") {
    return normalizeHotkey([...mods, "PrintScreen"].join("+"));
  }
  if (mods.length === 0) return null;

  let main: string | null = null;
  if (key === " ") main = "Space";
  else if (key.length === 1) main = key.toUpperCase();
  else if (/^F\d{1,2}$/.test(key)) main = key;
  else if (key === "Enter" || key === "Tab" || key === "Escape" || key === "Backspace" || key === "Delete" || key === "Insert" || key === "Home" || key === "End" || key === "PageUp" || key === "PageDown") {
    main = key;
  } else if (key === "ArrowUp") main = "Up";
  else if (key === "ArrowDown") main = "Down";
  else if (key === "ArrowLeft") main = "Left";
  else if (key === "ArrowRight") main = "Right";
  else if ([";", "'", "[", "]", "`", "-", "=", "/", ",", "."].includes(key)) {
    main = key;
  }
  if (!main) return null;
  return normalizeHotkey([...mods, main].join("+"));
}
