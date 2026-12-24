import { useEffect, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Check,
  CircleCheck,
  Code2,
  Coffee,
  Download,
  ExternalLink,
  Info,
  Keyboard,
  Link2,
  Monitor,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  Save,
  Scissors,
  SlidersHorizontal,
  Sun,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import type {
  AccentId,
  Quicklink,
  SettingsSection,
  Snippet,
  ThemeMode,
} from "../lib/types";
import { formatNumber } from "../lib/fuzzy";
import { keyboardEventToHotkey, normalizeHotkey } from "../lib/hotkey";
import { uid } from "../lib/fuzzy";
import {
  BackButton,
  HotkeyPills,
  Kbd,
  Logo,
  Toggle,
} from "./ui";

const NAV: Array<{ id: SettingsSection; label: string; icon: LucideIcon }> = [
  { id: "general", label: "General", icon: SlidersHorizontal },
  { id: "appearance", label: "Appearance", icon: Palette },
  { id: "snippets", label: "Snippets", icon: Scissors },
  { id: "quicklinks", label: "Quicklinks", icon: Link2 },
  { id: "updates", label: "Updates", icon: RefreshCw },
  { id: "about", label: "About", icon: Info },
];

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="setting-row">
      <div className="setting-row-text">
        <div className="setting-row-title">{title}</div>
        <div className="setting-row-desc">{description}</div>
      </div>
      <div className="setting-row-control">{children}</div>
    </div>
  );
}

/* ----------------------------- Hotkey ------------------------------ */
function HotkeySetting({ spot }: { spot: Spotlight }) {
  const [recording, setRecording] = useState(false);
  const [draft, setDraft] = useState(spot.data.settings.hotkey);
  const [manual, setManual] = useState(spot.data.settings.hotkey);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setDraft(spot.data.settings.hotkey);
    setManual(spot.data.settings.hotkey);
  }, [spot.data.settings.hotkey]);

  const apply = async (accelerator: string) => {
    setError("");
    if (!normalizeHotkey(accelerator)) {
      setError("That shortcut is not valid. Use a modifier (Ctrl, Alt, Shift or Win) plus a key, like Win+Space.");
      return;
    }
    setBusy(true);
    try {
      const normalized = await spot.changeHotkey(accelerator);
      setDraft(normalized);
      setManual(normalized);
      setRecording(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not set the shortcut.");
      setRecording(false);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!recording) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setRecording(false);
        setError("");
        return;
      }
      if (["Control", "Alt", "Shift", "Meta", "OS"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const combo = keyboardEventToHotkey(event);
      if (!combo) {
        setError("Hold a modifier (Ctrl, Alt, Shift or Win) and press another key.");
        return;
      }
      void apply(combo);
    };
    window.addEventListener("keydown", handler, true);
    return () => window.removeEventListener("keydown", handler, true);
  });

  return (
    <div className="settings-card">
      <div className="settings-card-head">
        <div>
          <h2 className="settings-card-title">Global hotkey</h2>
          <p className="settings-card-desc">
            Press this shortcut anywhere in Windows to open or hide SpotlightForWindows.
          </p>
        </div>
        <div className="hotkey-current">
          <HotkeyPills hotkey={draft} />
        </div>
      </div>

      <div className="hotkey-actions">
        <button
          type="button"
          className={`btn btn-small ${recording ? "btn-recording" : "btn-primary"}`}
          disabled={busy}
          onClick={() => {
            setRecording((r) => !r);
            setError("");
          }}
        >
          <Keyboard size={14} />
          {recording ? "Listening… press keys" : "Record shortcut"}
        </button>
        {recording && (
          <span className="recording-hint">
            Press your new shortcut now · <Kbd>Esc</Kbd> to cancel
          </span>
        )}
      </div>

      <div className="manual-hotkey-row">
        <span className="field-label">Or type a shortcut</span>
        <div className="manual-hotkey-input-row">
          <input
            className="tool-input"
            value={manual}
            onChange={(event) => setManual(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void apply(manual);
              }
            }}
            placeholder="Win+Space or Alt+Space"
            spellCheck={false}
            aria-label="Shortcut text"
          />
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={busy}
            onClick={() => void apply(manual)}
          >
            Apply
          </button>
        </div>
      </div>

      {error && (
        <div className="inline-error">
          <TriangleAlert size={14} />
          {error}
        </div>
      )}
      <p className="setting-note">
        <strong>Win+Space</strong> is normally reserved by Windows for switching keyboard layouts.
        SpotlightForWindows captures it while running; pick another combination if you need that
        Windows shortcut.
      </p>
    </div>
  );
}

/* ---------------------------- General ------------------------------ */
function GeneralSection({ spot }: { spot: Spotlight }) {
  const settings = spot.data.settings;
  const status = spot.fileStatus;
  return (
    <div className="settings-section">
      <HotkeySetting spot={spot} />

      <div className="settings-card">
        <h2 className="settings-card-title">Behavior</h2>
        <SettingRow
          title="Start with Windows"
          description="Launch quietly to the tray when you sign in."
        >
          <Toggle
            checked={settings.startAtLogin}
            onChange={(v) => void spot.applyStartAtLogin(v)}
            label="Start with Windows"
          />
        </SettingRow>
        <SettingRow
          title="Hide when focus is lost"
          description="Automatically hide the launcher when you click or switch to another app."
        >
          <Toggle
            checked={settings.hideOnBlur}
            onChange={(v) => void spot.applyHideOnBlur(v)}
            label="Hide when focus is lost"
          />
        </SettingRow>
        <SettingRow
          title="Paste automatically"
          description="For snippets, emoji and results, paste straight into the previous app with Ctrl+V. Off means copy only."
        >
          <Toggle
            checked={settings.pasteOnAction}
            onChange={(v) => spot.updateSettings({ pasteOnAction: v })}
            label="Paste automatically"
          />
        </SettingRow>
      </div>

      <div className="settings-card">
        <h2 className="settings-card-title">Clipboard history</h2>
        <SettingRow
          title="Track copied text"
          description="Keeps a local history of text you copy. Nothing is uploaded."
        >
          <Toggle
            checked={settings.clipboardEnabled}
            onChange={(v) => void spot.applyClipboardEnabled(v)}
            label="Clipboard history"
          />
        </SettingRow>
        <div className="settings-inline-actions">
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={() => spot.openView("clipboard")}
          >
            Open clipboard history
          </button>
          <span className="setting-note setting-note--inline">
            {spot.clipboard.length} entries saved locally
          </span>
        </div>
      </div>

      <div className="settings-card">
        <div className="settings-card-head">
          <div>
            <h2 className="settings-card-title">File search indexing</h2>
            <p className="settings-card-desc">
              Indexes file and folder names from your Desktop, Documents, Downloads, Pictures,
              Music and Videos so results appear instantly.
            </p>
          </div>
          <Toggle
            checked={settings.fileIndexEnabled}
            onChange={(v) => void spot.applyFileIndexEnabled(v)}
            label="File search indexing"
          />
        </div>
        <div className="index-status-row">
          <div className="index-status-text">
            <span className="index-status-value">
              {status.indexing
                ? `Indexing… ${formatNumber(status.count, 0)} items so far`
                : status.count > 0
                  ? `${formatNumber(status.count, 0)} items indexed`
                  : "Not indexed yet"}
            </span>
            <div className="index-roots">
              {status.roots.map((root) => (
                <span className="index-root-chip" key={root}>
                  {root}
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-small"
            disabled={status.indexing}
            onClick={() => void spot.reindexFiles()}
          >
            <RefreshCw size={14} className={status.indexing ? "spin" : ""} />
            {status.indexing ? "Indexing…" : "Reindex now"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* --------------------------- Appearance ---------------------------- */
const ACCENTS: Array<{ id: AccentId; name: string; color: string }> = [
  { id: "amber", name: "Spotlight Amber", color: "#FFB62E" },
  { id: "violet", name: "Ultra Violet", color: "#A78BFA" },
  { id: "mint", name: "Mint", color: "#5EEAD4" },
  { id: "sky", name: "Sky", color: "#6CB6FF" },
  { id: "rose", name: "Rose", color: "#FB7DA3" },
];

const THEMES: Array<{ id: ThemeMode; label: string; icon: LucideIcon }> = [
  { id: "dark", label: "Dark", icon: Moon },
  { id: "light", label: "Light", icon: Sun },
  { id: "system", label: "System", icon: Monitor },
];

function AppearanceSection({ spot }: { spot: Spotlight }) {
  const { theme, accent } = spot.data.settings;
  return (
    <div className="settings-section">
      <div className="settings-card">
        <h2 className="settings-card-title">Theme</h2>
        <p className="settings-card-desc">Pick how SpotlightForWindows looks.</p>
        <div className="segmented theme-segmented" role="tablist" aria-label="Theme">
          {THEMES.map((option) => {
            const Icon = option.icon;
            const active = theme === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`segmented-item${active ? " segmented-item--active" : ""}`}
                onClick={() => spot.updateSettings({ theme: option.id })}
              >
                <Icon size={15} />
                {option.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="settings-card">
        <h2 className="settings-card-title">Accent color</h2>
        <p className="settings-card-desc">
          Used for highlights, selection states, and the light around the search bar.
        </p>
        <div className="accent-grid" role="radiogroup" aria-label="Accent color">
          {ACCENTS.map((option) => {
            const active = accent === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`accent-tile${active ? " accent-tile--active" : ""}`}
                onClick={() => spot.updateSettings({ accent: option.id })}
              >
                <span
                  className="accent-swatch"
                  style={{ background: option.color }}
                  aria-hidden="true"
                >
                  {active && <Check size={16} strokeWidth={3} />}
                </span>
                <span className="accent-name">{option.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------- Snippets ----------------------------- */
function SnippetsSection({ spot }: { spot: Spotlight }) {
  const snippets = spot.data.snippets;
  const [draft, setDraft] = useState<Snippet | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (draft && !isNew && !snippets.some((s) => s.id === draft.id)) {
      setDraft(null);
    }
  }, [draft, isNew, snippets]);

  const startNew = () => {
    setDraft({
      id: uid("snippet"),
      name: "",
      keyword: "",
      content: "",
      updatedAt: Date.now(),
    });
    setIsNew(true);
    setError("");
  };

  const save = () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      setError("Give this snippet a name.");
      return;
    }
    if (!draft.content.trim()) {
      setError("Add some content for this snippet.");
      return;
    }
    const cleaned = {
      ...draft,
      name: draft.name.trim(),
      keyword: draft.keyword.trim(),
    };
    spot.saveSnippet(cleaned);
    setDraft(cleaned);
    setIsNew(false);
    setError("");
  };

  return (
    <div className="settings-section settings-section--manager">
      <div className="manager-layout">
        <aside className="manager-list">
          <div className="manager-list-head">
            <span className="field-label">Your snippets</span>
            <button type="button" className="btn btn-primary btn-small" onClick={startNew}>
              <Plus size={14} />
              New
            </button>
          </div>
          <div className="manager-list-items">
            {snippets.length === 0 ? (
              <div className="manager-list-empty">No snippets yet.</div>
            ) : (
              snippets.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`manager-list-item${
                    draft && !isNew && draft.id === s.id ? " manager-list-item--active" : ""
                  }`}
                  onClick={() => {
                    setDraft({ ...s });
                    setIsNew(false);
                    setError("");
                  }}
                >
                  <span className="manager-item-name">{s.name}</span>
                  <span className="manager-item-sub">
                    {s.keyword ? `Keyword: ${s.keyword}` : "No keyword"} · {s.content.length} chars
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>
        <div className="manager-editor">
          {draft ? (
            <>
              <div className="manager-editor-head">
                <h2 className="settings-card-title">{isNew ? "New snippet" : draft.name || "Edit snippet"}</h2>
                <div className="manager-editor-actions">
                  <button type="button" className="btn btn-primary btn-small" onClick={save}>
                    <Save size={14} />
                    Save snippet
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small btn-ghost-danger"
                    onClick={() => {
                      if (isNew) {
                        setDraft(null);
                        setIsNew(false);
                      } else {
                        spot.deleteSnippet(draft.id);
                      }
                    }}
                  >
                    <Trash2 size={14} />
                    {isNew ? "Discard" : "Delete"}
                  </button>
                </div>
              </div>
              <label className="field-label" htmlFor="snippet-name">
                Name
              </label>
              <input
                id="snippet-name"
                className="tool-input"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="e.g. My email signature"
                spellCheck={false}
              />
              <label className="field-label" htmlFor="snippet-keyword">
                Keyword <span className="field-optional">optional</span>
              </label>
              <input
                id="snippet-keyword"
                className="tool-input"
                value={draft.keyword}
                onChange={(event) => setDraft({ ...draft, keyword: event.target.value })}
                placeholder="e.g. sig"
                spellCheck={false}
              />
              <label className="field-label" htmlFor="snippet-content">
                Content
              </label>
              <textarea
                id="snippet-content"
                className="tool-textarea"
                value={draft.content}
                onChange={(event) => setDraft({ ...draft, content: event.target.value })}
                placeholder="Type the text you want to paste…"
                spellCheck={false}
              />
              {error && (
                <div className="inline-error">
                  <TriangleAlert size={14} />
                  {error}
                </div>
              )}
              <p className="setting-note">
                Placeholders: <Kbd>{"{date}"}</Kbd> <Kbd>{"{time}"}</Kbd>{" "}
                <Kbd>{"{datetime}"}</Kbd> <Kbd>{"{clipboard}"}</Kbd> — replaced when you use the
                snippet.
              </p>
            </>
          ) : (
            <div className="manager-empty">
              <div className="manager-empty-icon">
                <Scissors size={28} />
              </div>
              <div className="manager-empty-title">Reusable text at your fingertips</div>
              <div className="manager-empty-sub">
                Snippets appear in search by name or keyword and can be pasted in one keystroke.
              </div>
              <button type="button" className="btn btn-primary" onClick={startNew}>
                <Plus size={15} />
                Create your first snippet
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* --------------------------- Quicklinks ---------------------------- */
function hostnameOf(url: string): string {
  try {
    return new URL(url.replace("{query}", "test")).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

function QuicklinksSection({ spot }: { spot: Spotlight }) {
  const quicklinks = spot.data.quicklinks;
  const [draft, setDraft] = useState<Quicklink | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (draft && !isNew && !quicklinks.some((q) => q.id === draft.id)) {
      setDraft(null);
    }
  }, [draft, isNew, quicklinks]);

  const startNew = () => {
    setDraft({
      id: uid("quicklink"),
      name: "",
      keyword: "",
      url: "https://",
      updatedAt: Date.now(),
    });
    setIsNew(true);
    setError("");
  };

  const save = () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      setError("Give this quicklink a name.");
      return;
    }
    const url = draft.url.trim();
    if (!/^https?:\/\//i.test(url)) {
      setError("The URL must start with http:// or https://.");
      return;
    }
    const cleaned = {
      ...draft,
      name: draft.name.trim(),
      keyword: draft.keyword.trim(),
      url,
    };
    spot.saveQuicklink(cleaned);
    setDraft(cleaned);
    setIsNew(false);
    setError("");
  };

  return (
    <div className="settings-section settings-section--manager">
      <div className="manager-layout">
        <aside className="manager-list">
          <div className="manager-list-head">
            <span className="field-label">Your quicklinks</span>
            <button type="button" className="btn btn-primary btn-small" onClick={startNew}>
              <Plus size={14} />
              New
            </button>
          </div>
          <div className="manager-list-items">
            {quicklinks.length === 0 ? (
              <div className="manager-list-empty">No quicklinks yet.</div>
            ) : (
              quicklinks.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  className={`manager-list-item${
                    draft && !isNew && draft.id === q.id ? " manager-list-item--active" : ""
                  }`}
                  onClick={() => {
                    setDraft({ ...q });
                    setIsNew(false);
                    setError("");
                  }}
                >
                  <span className="manager-item-name">{q.name}</span>
                  <span className="manager-item-sub">
                    {q.keyword ? `/ ${q.keyword}` : "No keyword"} · {hostnameOf(q.url)}
                  </span>
                </button>
              ))
            )}
          </div>
        </aside>
        <div className="manager-editor">
          {draft ? (
            <>
              <div className="manager-editor-head">
                <h2 className="settings-card-title">{isNew ? "New quicklink" : draft.name || "Edit quicklink"}</h2>
                <div className="manager-editor-actions">
                  <button type="button" className="btn btn-primary btn-small" onClick={save}>
                    <Save size={14} />
                    Save quicklink
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small btn-ghost-danger"
                    onClick={() => {
                      if (isNew) {
                        setDraft(null);
                        setIsNew(false);
                      } else {
                        spot.deleteQuicklink(draft.id);
                      }
                    }}
                  >
                    <Trash2 size={14} />
                    {isNew ? "Discard" : "Delete"}
                  </button>
                </div>
              </div>
              <label className="field-label" htmlFor="ql-name">
                Name
              </label>
              <input
                id="ql-name"
                className="tool-input"
                value={draft.name}
                onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                placeholder="e.g. GitHub"
                spellCheck={false}
              />
              <label className="field-label" htmlFor="ql-keyword">
                Keyword <span className="field-optional">optional</span>
              </label>
              <input
                id="ql-keyword"
                className="tool-input"
                value={draft.keyword}
                onChange={(event) => setDraft({ ...draft, keyword: event.target.value })}
                placeholder="e.g. gh — then type “gh tauri”"
                spellCheck={false}
              />
              <label className="field-label" htmlFor="ql-url">
                URL template
              </label>
              <input
                id="ql-url"
                className="tool-input"
                value={draft.url}
                onChange={(event) => setDraft({ ...draft, url: event.target.value })}
                placeholder="https://example.com/search?q={query}"
                spellCheck={false}
              />
              {error && (
                <div className="inline-error">
                  <TriangleAlert size={14} />
                  {error}
                </div>
              )}
              <p className="setting-note">
                Use <Kbd>{"{query}"}</Kbd> where the search text should go. Typing the keyword
                followed by text in the launcher runs the search instantly.
              </p>
            </>
          ) : (
            <div className="manager-empty">
              <div className="manager-empty-icon">
                <Link2 size={28} />
              </div>
              <div className="manager-empty-title">Search any site from the launcher</div>
              <div className="manager-empty-sub">
                Quicklinks are custom web shortcuts. Add a keyword and jump straight to the right
                search results.
              </div>
              <button type="button" className="btn btn-primary" onClick={startNew}>
                <Plus size={15} />
                Create your first quicklink
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- Updates ----------------------------- */
function UpdatesSection({ spot }: { spot: Spotlight }) {
  const settings = spot.data.settings;
  const update = spot.updateState;
  const [repoDraft, setRepoDraft] = useState(settings.updateRepo);
  const [repoError, setRepoError] = useState("");

  useEffect(() => {
    setRepoDraft(settings.updateRepo);
  }, [settings.updateRepo]);

  const saveRepo = () => {
    const value = repoDraft.trim();
    if (value && !/^[^/\s]+\/[^/\s]+$/.test(value)) {
      setRepoError("Use the format owner/repo, for example issacjohn/spotlightforwindows.");
      return;
    }
    setRepoError("");
    spot.updateSettings({ updateRepo: value });
    spot.notify("Update repository saved");
  };

  const latest = update.latest;
  const checkedLabel = update.checkedAt
    ? new Date(update.checkedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="settings-section">
      <div className="settings-card">
        <div className="updates-top">
          <div>
            <h2 className="settings-card-title">Software updates</h2>
            <p className="settings-card-desc">
              Check GitHub Releases for a newer installer. Updates are always free.
            </p>
          </div>
          <span className="version-pill">v{spot.appInfo.version}</span>
        </div>
        <div className="updates-repo-row">
          <label className="field-label" htmlFor="update-repo">
            GitHub repository
          </label>
          <div className="manual-hotkey-input-row">
            <input
              id="update-repo"
              className="tool-input"
              value={repoDraft}
              onChange={(event) => setRepoDraft(event.target.value)}
              placeholder="owner/repo"
              spellCheck={false}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  saveRepo();
                }
              }}
            />
            <button type="button" className="btn btn-ghost btn-small" onClick={saveRepo}>
              Save
            </button>
          </div>
          {repoError && (
            <div className="inline-error">
              <TriangleAlert size={14} />
              {repoError}
            </div>
          )}
        </div>
        <SettingRow
          title="Check automatically"
          description="Look for updates once a day in the background and tell you when a new version is ready."
        >
          <Toggle
            checked={settings.autoCheckUpdates}
            onChange={(v) => spot.updateSettings({ autoCheckUpdates: v })}
            label="Automatically check for updates"
          />
        </SettingRow>
        <div className="updates-actions">
          <button
            type="button"
            className="btn btn-primary"
            disabled={update.checking}
            onClick={() => void spot.checkUpdates(true)}
          >
            <RefreshCw size={15} className={update.checking ? "spin" : ""} />
            {update.checking ? "Checking for updates…" : "Check for Updates"}
          </button>
          {checkedLabel && !update.checking && (
            <span className="setting-note setting-note--inline">Last checked at {checkedLabel}</span>
          )}
        </div>
      </div>

      {update.error && (
        <div className="update-banner update-banner--error">
          <TriangleAlert size={16} />
          <div>
            <strong>Update check failed</strong>
            <span>{update.error}</span>
          </div>
        </div>
      )}

      {latest && !update.error && (
        <div className="settings-card">
          <div className="update-result-head">
            <span className={`update-status-dot${update.available ? " update-status-dot--new" : ""}`} />
            <div>
              <h2 className="settings-card-title">
                {update.available ? `Update available · ${latest.tag}` : "You're up to date"}
              </h2>
              <p className="settings-card-desc">
                {update.available
                  ? `${latest.name} was published on GitHub Releases.`
                  : `The latest release is ${latest.tag}, and you have v${spot.appInfo.version}.`}
              </p>
            </div>
            {!update.available && <CircleCheck size={22} className="update-ok-icon" />}
          </div>
          {update.available && (
            <>
              {latest.notes.trim() && (
                <>
                  <span className="field-label">What's new</span>
                  <pre className="update-notes">{latest.notes.trim()}</pre>
                </>
              )}
              <div className="updates-actions">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={update.downloading || update.installing}
                  onClick={() => void spot.downloadAndInstallUpdate()}
                >
                  <Download size={15} />
                  {update.downloading
                    ? "Downloading installer…"
                    : update.installing
                      ? "Installer launched"
                      : "Download & Install Update"}
                </button>
                {latest.htmlUrl && (
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => void spot.copyPlain(latest.htmlUrl)}
                  >
                    Copy release link
                  </button>
                )}
              </div>
              {update.downloadedPath && (
                <p className="setting-note">
                  Downloaded to <code>{update.downloadedPath}</code>
                </p>
              )}
              <p className="setting-note">
                SpotlightForWindows downloads the installer from GitHub, closes itself, then opens
                the setup window so the update can finish cleanly.
              </p>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ About ------------------------------ */
function AboutSection({ spot }: { spot: Spotlight }) {
  const repoUrl = "https://github.com/issacjohn/spotlightforwindows";
  const coffeeUrl = "https://buymeacoffee.com/issac_john";
  return (
    <div className="settings-section">
      <div className="about-hero">
        <Logo size={72} />
        <div>
          <h2 className="about-name">SpotlightForWindows</h2>
          <p className="about-tagline">Everything on your PC, one keystroke away.</p>
        </div>
        <div className="about-chips">
          <span className="about-chip">v{spot.appInfo.version}</span>
          <span className="about-chip">100% free</span>
          <span className="about-chip">Local-first</span>
          <span className="about-chip">No account</span>
          <span className="about-chip">No telemetry</span>
        </div>
      </div>

      <div className="settings-card">
        <h2 className="settings-card-title">Keyboard shortcuts</h2>
        <div className="shortcut-list">
          <div className="shortcut-row">
            <span>Open or hide SpotlightForWindows</span>
            <HotkeyPills hotkey={spot.data.settings.hotkey} small />
          </div>
          <div className="shortcut-row">
            <span>Move between results</span>
            <span className="shortcut-keys"><Kbd>↑</Kbd><Kbd>↓</Kbd></span>
          </div>
          <div className="shortcut-row">
            <span>Open the selected result</span>
            <Kbd>Enter</Kbd>
          </div>
          <div className="shortcut-row">
            <span>Run the secondary action</span>
            <span className="shortcut-keys"><Kbd>Ctrl</Kbd><span>+</span><Kbd>Enter</Kbd></span>
          </div>
          <div className="shortcut-row">
            <span>Open the actions panel</span>
            <span className="shortcut-keys"><Kbd>Ctrl</Kbd><span>+</span><Kbd>K</Kbd></span>
          </div>
          <div className="shortcut-row">
            <span>Search emojis directly</span>
            <span className="shortcut-keys"><Kbd>:</Kbd><span>rocket</span></span>
          </div>
          <div className="shortcut-row">
            <span>Clear search or close</span>
            <Kbd>Esc</Kbd>
          </div>
        </div>
      </div>

      <div className="settings-card">
        <h2 className="settings-card-title">Privacy & data</h2>
        <p className="settings-card-desc">
          Your settings, snippets, quicklinks, notes and clipboard history stay on this PC at{" "}
          <code>{spot.appInfo.dataDir || "%APPDATA%\\SpotlightForWindows"}</code>. There is no
          account and no analytics. The only network requests are update checks against GitHub and
          optional currency-rate lookups when you convert currencies.
        </p>
      </div>

      <div className="settings-card">
        <h2 className="settings-card-title">Project</h2>
        <div className="about-links">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void spot.openUrl(repoUrl)}
          >
            <Code2 size={15} />
            GitHub repository
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void spot.openUrl(coffeeUrl)}
          >
            <Coffee size={15} />
            Buy me a coffee
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => void spot.copyPlain(repoUrl)}
          >
            <ExternalLink size={15} />
            Copy repo link
          </button>
        </div>
        <p className="setting-note">Made with care for Windows by Issac John.</p>
      </div>
    </div>
  );
}

export default function SettingsView({ spot }: { spot: Spotlight }) {
  const section = spot.view.settingsSection ?? "general";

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
  });

  const go = (next: SettingsSection) => {
    spot.setView({ name: "settings", settingsSection: next });
  };

  return (
    <div className="panel-view settings-view">
      <header className="settings-header">
        <BackButton onClick={spot.backToLauncher} />
        <span className="settings-header-icon">
          <SlidersHorizontal size={18} />
        </span>
        <h1 className="panel-title">Settings</h1>
        <span className="version-pill">v{spot.appInfo.version}</span>
      </header>
      <div className="settings-body">
        <nav className="settings-nav" role="tablist" aria-label="Settings sections">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`settings-nav-item${active ? " settings-nav-item--active" : ""}`}
                onClick={() => go(item.id)}
              >
                <Icon size={16} strokeWidth={2} />
                {item.label}
                {item.id === "updates" && spot.updateState.available && (
                  <span className="nav-dot" aria-label="Update available" />
                )}
              </button>
            );
          })}
        </nav>
        <div className="settings-content">
          {section === "general" && <GeneralSection spot={spot} />}
          {section === "appearance" && <AppearanceSection spot={spot} />}
          {section === "snippets" && <SnippetsSection spot={spot} />}
          {section === "quicklinks" && <QuicklinksSection spot={spot} />}
          {section === "updates" && <UpdatesSection spot={spot} />}
          {section === "about" && <AboutSection spot={spot} />}
        </div>
      </div>
    </div>
  );
}
