import { useEffect, useMemo } from "react";
import {
  CircleHelp,
  Clipboard,
  Clock,
  Command,
  FileSearch,
  FolderOpen,
  Keyboard,
  Search,
  Settings2,
  Sparkles,
} from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import { WINDOWS_SETTINGS_PAGES } from "../lib/settingsPages";
import { HotkeyPills, Kbd, PanelHeader } from "./ui";

interface ShortcutRow {
  keys: string[];
  label: string;
}

const SHORTCUTS: Array<{ title: string; icon: typeof Search; rows: ShortcutRow[] }> = [
  {
    title: "Launcher",
    icon: Search,
    rows: [
      { keys: ["↑", "↓"], label: "Move between results" },
      { keys: ["Enter"], label: "Run the primary action" },
      { keys: ["Ctrl", "Enter"], label: "Run the secondary action" },
      { keys: ["Ctrl", "K"], label: "Open the actions panel" },
      { keys: ["F3"], label: "Preview the selected file" },
      { keys: ["Esc"], label: "Clear the query, close a dialog or go back" },
    ],
  },
  {
    title: "Clipboard history",
    icon: Clipboard,
    rows: [
      { keys: ["Enter"], label: "Paste the selected entry" },
      { keys: ["Ctrl", "Enter"], label: "Copy the selected entry without pasting" },
      { keys: ["Ctrl", "P"], label: "Pin or unpin the selected entry" },
      { keys: ["Esc"], label: "Clear the filter, then go back" },
    ],
  },
  {
    title: "Notes & Toolbox",
    icon: Settings2,
    rows: [
      { keys: ["Esc"], label: "Return to the launcher" },
      { keys: ["Ctrl", "S"], label: "Save in some tools, or edits auto-save in Notes" },
    ],
  },
];

const PREFIXES: Array<{ prefix: string; label: string; example: string }> = [
  { prefix: "app:", label: "Search applications only", example: "app:chrome" },
  { prefix: "cmd:", label: "Search commands, tools and system actions", example: "cmd:sleep" },
  { prefix: "file:", label: "Search files only", example: "file:report" },
  { prefix: "clip:", label: "Search clipboard history", example: "clip:invoice" },
  { prefix: "snip:", label: "Search snippets", example: "snip:email" },
  { prefix: "note:", label: "Search notes", example: "note:meeting" },
  { prefix: "link:", label: "Search quicklinks", example: "link:maps" },
  { prefix: "ps", label: "Search running processes and end tasks", example: "ps chrome" },
];

const FILE_FILTERS: Array<{ prefix: string; label: string; example: string }> = [
  { prefix: "ext:", label: "Filter by file extension", example: "ext:pdf" },
  { prefix: "in:", label: "Limit to a folder (Desktop, Documents, Downloads…)", example: "in:downloads" },
  { prefix: "type:", label: "Filter by type: image, video, audio, doc, code, archive, folder, app", example: "type:image" },
  { prefix: "modified:", label: "Only files changed recently (7d, week, month, today)", example: "modified:7d" },
];

const NATURAL: Array<{ example: string; label: string }> = [
  { example: "screenshot", label: "Select a region, annotate with arrows, shapes, text, highlighter or pixelate, then copy or save" },
  { example: "PrintScreen", label: "Default screenshot shortcut — opens the region editor (changeable in Settings → General)" },
  { example: "timer 5m", label: "Start a 5-minute timer with a Windows notification" },
  { example: "remind me in 20 minutes to stretch", label: "Set a reminder" },
  { example: "shutdown in 30 minutes", label: "Schedule a shutdown, restart, sleep, sign-out or lock" },
  { example: "cancel shutdown", label: "Abort any scheduled power action" },
  { example: "2+2*3 or 10 km to mi", label: "Calculator and unit conversions" },
  { example: "#FFB62E or 1766580000", label: "Inline color and Unix timestamp tools" },
  { example: ":rocket", label: "Emoji lookup" },
];

function Keys({ keys }: { keys: string[] }) {
  return (
    <span className="help-keys">
      {keys.map((key, index) => (
        <span key={`${key}-${index}`} className="help-key-part">
          {index > 0 && <span className="help-key-plus">+</span>}
          <Kbd>{key}</Kbd>
        </span>
      ))}
    </span>
  );
}

export default function HelpView({ spot }: { spot: Spotlight }) {
  const settingsCount = useMemo(() => WINDOWS_SETTINGS_PAGES.length, []);
  const hotkey = spot.data.settings.hotkey;
  const clipboardHotkey = spot.data.settings.clipboardHotkey;

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (document.querySelector("[data-modal-open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        spot.backToLauncher();
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [spot.backToLauncher]);

  return (
    <div className="panel-view help-view">
      <PanelHeader
        title="Help & Shortcuts"
        subtitle="Everything SpotlightForWindows can do from the keyboard"
        icon={<CircleHelp size={18} />}
        onBack={spot.backToLauncher}
      />

      <div className="help-scroll">
        <div className="help-hero">
          <div className="help-hero-text">
            <div className="help-eyebrow">
              <Sparkles size={13} />
              Getting started
            </div>
            <h1 className="help-title">One keystroke away from everything.</h1>
            <p className="help-lede">
              Press <HotkeyPills hotkey={hotkey} small /> anywhere in Windows to open the launcher,
              then start typing. Prefixes narrow results instantly; natural phrases create timers,
              reminders and scheduled power actions.
            </p>
          </div>
          <div className="help-hero-tips">
            <div className="help-tip">
              <Kbd>{clipboardHotkey ? clipboardHotkey.replaceAll("+", " + ") : "No shortcut"}</Kbd>
              <span>Opens clipboard history directly</span>
            </div>
            <div className="help-tip">
              <Kbd>?</Kbd>
              <span>Typing a question mark or help opens this guide</span>
            </div>
            <div className="help-tip">
              <Kbd>Settings</Kbd>
              <span>Change both hotkeys, themes and folders in Settings → General</span>
            </div>
          </div>
        </div>

        <div className="help-grid">
          {SHORTCUTS.map(({ title, icon: Icon, rows }) => (
            <section className="help-card" key={title}>
              <div className="help-card-head">
                <span className="help-card-icon">
                  <Icon size={16} />
                </span>
                <h2>{title}</h2>
              </div>
              <div className="help-rows">
                {rows.map((row) => (
                  <div className="help-shortcut-row" key={row.label}>
                    <Keys keys={row.keys} />
                    <span>{row.label}</span>
                  </div>
                ))}
              </div>
            </section>
          ))}

          <section className="help-card">
            <div className="help-card-head">
              <span className="help-card-icon">
                <Command size={16} />
              </span>
              <h2>Search prefixes</h2>
            </div>
            <div className="help-rows">
              {PREFIXES.map((item) => (
                <div className="help-prefix-row" key={item.prefix}>
                  <code className="help-code">{item.prefix}</code>
                  <span className="help-prefix-label">{item.label}</span>
                  <code className="help-example">{item.example}</code>
                </div>
              ))}
            </div>
          </section>

          <section className="help-card">
            <div className="help-card-head">
              <span className="help-card-icon">
                <FolderOpen size={16} />
              </span>
              <h2>File filters</h2>
            </div>
            <div className="help-rows">
              {FILE_FILTERS.map((item) => (
                <div className="help-prefix-row" key={item.prefix}>
                  <code className="help-code">{item.prefix}</code>
                  <span className="help-prefix-label">{item.label}</span>
                  <code className="help-example">{item.example}</code>
                </div>
              ))}
            </div>
            <p className="help-footnote">
              Combine filters with plain words: <code className="help-example">ext:pdf in:downloads report</code>
            </p>
          </section>

          <section className="help-card">
            <div className="help-card-head">
              <span className="help-card-icon">
                <Clock size={16} />
              </span>
              <h2>Natural phrases</h2>
            </div>
            <div className="help-rows">
              {NATURAL.map((item) => (
                <div className="help-natural-row" key={item.example}>
                  <code className="help-example">{item.example}</code>
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="help-card">
            <div className="help-card-head">
              <span className="help-card-icon">
                <FileSearch size={16} />
              </span>
              <h2>More to explore</h2>
            </div>
            <div className="help-rows">
              <div className="help-natural-row">
                <span className="help-bullet">•</span>
                <span>
                  <strong>{settingsCount} Windows Settings pages</strong> are searchable — try “wifi”,
                  “bluetooth”, “display” or “default apps”.
                </span>
              </div>
              <div className="help-natural-row">
                <span className="help-bullet">•</span>
                <span>
                  <strong>Custom commands</strong> — add scripts in Settings → Commands and run them
                  by name or keyword.
                </span>
              </div>
              <div className="help-natural-row">
                <span className="help-bullet">•</span>
                <span>
                  <strong>Backup</strong> — export settings, snippets, quicklinks, notes and commands
                  to the clipboard from Settings → About.
                </span>
              </div>
              <div className="help-natural-row">
                <span className="help-bullet">•</span>
                <span>
                  <strong>Diagnostics</strong> — check hotkeys, index status, memory and logs in
                  Settings → Diagnostics.
                </span>
              </div>
            </div>
          </section>
        </div>

        <div className="help-footer-note">
          <Keyboard size={14} />
          <span>
            Tip: press <Kbd>Ctrl</Kbd> + <Kbd>K</Kbd> on any result to see every action available for
            it.
          </span>
        </div>
      </div>
    </div>
  );
}
