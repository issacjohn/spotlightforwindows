import { useEffect, useRef } from "react";
import {
  ChevronRight,
  CornerDownLeft,
  Search,
  Smile,
  X,
} from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import type { ItemAction, LauncherItem } from "../lib/items";
import {
  formatBytes,
  formatDateFull,
  formatRelativeTime,
  formatNumber,
} from "../lib/fuzzy";
import { parseColor } from "../lib/tools";
import { usePathIcon } from "../lib/icons";
import { AppGlyph, Glyph, HotkeyPills, Kbd, Logo, SectionTitle } from "./ui";

function ItemGlyph({ item }: { item: LauncherItem }) {
  const pathIcon = usePathIcon(
    item.kind === "file" && item.file && !item.file.isDir ? item.file.path : undefined,
  );
  if (item.kind === "app" && item.app) {
    return (
      <AppGlyph
        name={item.app.name}
        seed={item.app.id}
        appId={item.app.appId}
        size={34}
      />
    );
  }
  if (item.kind === "file" && item.file && pathIcon) {
    return (
      <span className="app-glyph app-glyph--image" style={{ width: 34, height: 34 }} aria-hidden="true">
        <img src={pathIcon} width={34} height={34} alt="" draggable={false} />
      </span>
    );
  }
  if (item.kind === "emoji" && item.emoji) {
    return (
      <span className="emoji-glyph" aria-hidden="true">
        {item.emoji.emoji}
      </span>
    );
  }
  if (item.kind === "color" && item.colorHex) {
    return (
      <span
        className="color-glyph"
        style={{ background: item.colorHex }}
        aria-hidden="true"
      />
    );
  }
  const Icon = item.icon ?? Search;
  return (
    <Glyph size={34} tone={item.iconTone}>
      <Icon size={17} strokeWidth={2} />
    </Glyph>
  );
}

function DetailRow({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="detail-row">
      <span className="detail-label">{label}</span>
      <span className={`detail-value${mono ? " detail-value--mono" : ""}`}>{value}</span>
    </div>
  );
}

function PreviewCard({ spot }: { spot: Spotlight }) {
  const selected = spot.selectedItem;
  const appCount = spot.apps.length;
  const fileCount = spot.fileStatus.count;

  if (!selected) {
    return (
      <div className="preview-brand">
        <Logo size={58} />
        <div className="preview-brand-text">
          <div className="preview-brand-name">SpotlightForWindows</div>
          <div className="preview-brand-tagline">Everything on your PC, one keystroke away.</div>
        </div>
        <div className="preview-hints">
          <div className="preview-hint-row">
            <span>Open the launcher</span>
            <HotkeyPills hotkey={spot.data.settings.hotkey} small />
          </div>
          <div className="preview-hint-row">
            <span>Emoji search</span>
            <span className="preview-hint-symbol">
              <Kbd>:</Kbd>
            </span>
          </div>
          <div className="preview-hint-row">
            <span>Actions for a result</span>
            <span className="preview-hint-symbol">
              <Kbd>Ctrl</Kbd>
              <span className="hint-plus">+</span>
              <Kbd>K</Kbd>
            </span>
          </div>
        </div>
        <div className="preview-stats">
          <div className="preview-stat">
            <span className="preview-stat-value">{appCount || "—"}</span>
            <span className="preview-stat-label">Apps</span>
          </div>
          <div className="preview-stat">
            <span className="preview-stat-value">
              {fileCount ? formatNumber(fileCount, 0) : "—"}
            </span>
            <span className="preview-stat-label">
              {spot.fileStatus.indexing ? "Indexing files…" : "Files indexed"}
            </span>
          </div>
        </div>
      </div>
    );
  }

  const header = (
    <div className="preview-head">
      <ItemGlyph item={selected} />
      <div className="preview-head-text">
        <div className="preview-title">{selected.title}</div>
        <div className="preview-kind">{selected.section}</div>
      </div>
    </div>
  );

  if (selected.kind === "app" && selected.app) {
    return (
      <div className="preview-card">
        {header}
        <div className="preview-details">
          <DetailRow label="Application" value={selected.app.name} />
          <DetailRow label="App ID" value={selected.app.appId} mono />
        </div>
        <p className="preview-note">Launches the app and hides the launcher.</p>
      </div>
    );
  }

  if (selected.kind === "file" && selected.file) {
    const file = selected.file;
    return (
      <div className="preview-card">
        {header}
        <div className="preview-details">
          <DetailRow label="Kind" value={file.isDir ? "Folder" : file.name.split(".").pop()?.toUpperCase() || "File"} />
          {!file.isDir && <DetailRow label="Size" value={formatBytes(file.size)} />}
          {file.modified > 0 && (
            <DetailRow label="Modified" value={`${formatRelativeTime(file.modified)} · ${formatDateFull(file.modified)}`} />
          )}
          <DetailRow label="Location" value={file.path} mono />
        </div>
        <p className="preview-note">Enter opens the item. Ctrl+Enter reveals it in Explorer. Press F3 for a quick preview.</p>
      </div>
    );
  }

  if (selected.kind === "window" && selected.window) {
    return (
      <div className="preview-card">
        {header}
        <div className="preview-details">
          <DetailRow label="Process" value={selected.window.process} />
          <DetailRow label="Window" value={selected.window.title} />
        </div>
        <p className="preview-note">Switches focus to this window.</p>
      </div>
    );
  }

  if (selected.kind === "snippet" && selected.snippet) {
    return (
      <div className="preview-card">
        {header}
        <div className="preview-details">
          {selected.snippet.keyword && (
            <DetailRow label="Keyword" value={selected.snippet.keyword} mono />
          )}
          <DetailRow label="Updated" value={formatRelativeTime(selected.snippet.updatedAt)} />
        </div>
        <pre className="preview-pre">{selected.snippet.content || "Empty snippet"}</pre>
        <p className="preview-note">Placeholders: {"{date}"}, {"{time}"}, {"{clipboard}"}</p>
      </div>
    );
  }

  if (selected.kind === "note" && selected.note) {
    return (
      <div className="preview-card">
        {header}
        <div className="preview-details">
          <DetailRow label="Updated" value={`${formatRelativeTime(selected.note.updatedAt)} · ${formatDateFull(selected.note.updatedAt)}`} />
        </div>
        <div className="preview-note-body">{selected.note.body || "Empty note"}</div>
        <p className="preview-note">Enter opens this note in the editor.</p>
      </div>
    );
  }

  if (selected.kind === "emoji" && selected.emoji) {
    return (
      <div className="preview-card preview-card--emoji">
        {header}
        <div className="preview-emoji-big" aria-hidden="true">
          {selected.emoji.emoji}
        </div>
        <div className="preview-details">
          <DetailRow label="Name" value={selected.emoji.name} />
          <DetailRow label="Category" value={selected.emoji.category} />
          <DetailRow label="Keywords" value={selected.emoji.keywords} />
        </div>
        <p className="preview-note">
          Enter {spot.data.settings.pasteOnAction ? "pastes" : "copies"} the emoji. Ctrl+Enter copies only.
        </p>
      </div>
    );
  }

  if (selected.kind === "quicklink" || selected.kind === "web") {
    return (
      <div className="preview-card">
        {header}
        <div className="preview-url">{selected.url}</div>
        <p className="preview-note">Opens in your default browser.</p>
      </div>
    );
  }

  if (selected.kind === "calc" || selected.kind === "conversion") {
    return (
      <div className="preview-card preview-card--result">
        {header}
        <div className="preview-result">{selected.title}</div>
        {selected.subtitle && <div className="preview-result-sub">{selected.subtitle}</div>}
        <p className="preview-note">
          Enter {spot.data.settings.pasteOnAction ? "pastes" : "copies"} the value. Ctrl+Enter copies only.
        </p>
      </div>
    );
  }

  if (selected.kind === "color" && selected.colorHex) {
    const info = parseColor(selected.colorHex);
    return (
      <div className="preview-card">
        {header}
        <div
          className="preview-swatch"
          style={{ background: selected.colorHex }}
          aria-label={`Color preview ${selected.colorHex}`}
        />
        {info && (
          <div className="preview-details">
            <DetailRow label="HEX" value={info.hex} mono />
            <DetailRow label="RGB" value={info.rgbString} mono />
            <DetailRow label="HSL" value={info.hslString} mono />
          </div>
        )}
        <p className="preview-note">Enter copies the hex value.</p>
      </div>
    );
  }

  if (selected.kind === "timestamp" && selected.timestamp) {
    const ts = selected.timestamp;
    return (
      <div className="preview-card">
        {header}
        <div className="preview-details">
          <DetailRow label="Local" value={ts.local ?? "—"} />
          <DetailRow label="ISO 8601" value={ts.iso ?? "—"} mono />
          <DetailRow label="UTC" value={ts.utc ?? "—"} />
          <DetailRow label="Relative" value={ts.relative ?? "—"} />
          <DetailRow label="Unix seconds" value={String(ts.unixSeconds ?? "—")} mono />
          <DetailRow label="Unix millis" value={String(ts.unixMillis ?? "—")} mono />
        </div>
        <p className="preview-note">Enter copies the ISO date.</p>
      </div>
    );
  }

  // Command
  return (
    <div className="preview-card">
      {header}
      <p className="preview-command-desc">{selected.subtitle}</p>
      {selected.badge === "Confirm" && (
        <div className="preview-warning">
          This action asks for confirmation before it runs.
        </div>
      )}
      <p className="preview-note">Press Enter to run. Ctrl+K opens all actions.</p>
    </div>
  );
}

function ActionPanel({
  spot,
  item,
  actions,
  index,
}: {
  spot: Spotlight;
  item: LauncherItem;
  actions: ItemAction[];
  index: number;
}) {
  return (
    <div className="action-panel" role="listbox" aria-label="Actions">
      <div className="action-panel-head">
        <span className="action-panel-eyebrow">Actions</span>
        <span className="action-panel-title">{item.title}</span>
      </div>
      <div className="action-list">
        {actions.map((action, i) => {
          const Icon = action.icon ?? CornerDownLeft;
          return (
            <div
              key={`${action.id}-${i}`}
              role="option"
              aria-selected={i === index}
              className={`action-row${i === index ? " action-row--selected" : ""}${
                action.danger ? " action-row--danger" : ""
              }`}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => {
                if (spot.actionPanel && spot.actionPanel.index !== i) spot.selectPanelAction(i);
              }}
              onClick={() => spot.runPanelAction(i)}
            >
              <Icon size={16} strokeWidth={2} />
              <span className="action-label">{action.label}</span>
              {i === index && (
                <span className="action-enter">
                  <Kbd>↵</Kbd>
                </span>
              )}
            </div>
          );
        })}
      </div>
      <div className="action-panel-foot">
        <Kbd>↑</Kbd>
        <Kbd>↓</Kbd>
        <span>Select</span>
        <Kbd>Esc</Kbd>
        <span>Back</span>
      </div>
    </div>
  );
}

export default function LauncherView({ spot }: { spot: Spotlight }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { results, selectedIndex, actionPanel, selectedItem, query } = spot;

  useEffect(() => {
    inputRef.current?.focus();
  }, [spot.focusTick]);

  useEffect(() => {
    const row = document.getElementById(`result-row-${selectedIndex}`);
    row?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex, results.length]);

  const runAction = (action: ItemAction | undefined) => {
    if (!action) return;
    void Promise.resolve(action.run()).catch((err: unknown) => {
      spot.notify(err instanceof Error ? err.message : "Action failed.");
    });
  };

  // Keyboard handling for the launcher and action panel.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (document.querySelector("[data-modal-open]")) return;

      if (actionPanel) {
        const actions = spot.actionsForItem(actionPanel.item);
        if (event.key === "ArrowDown") {
          event.preventDefault();
          spot.selectPanelAction((actionPanel.index + 1) % Math.max(actions.length, 1));
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          spot.selectPanelAction(
            (actionPanel.index - 1 + actions.length) % Math.max(actions.length, 1),
          );
        } else if (event.key === "Enter") {
          event.preventDefault();
          spot.runPanelAction(actionPanel.index);
        } else if (event.key === "Escape" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) {
          event.preventDefault();
          event.stopPropagation();
          spot.closeActionPanel();
        }
        return;
      }

      if (event.key === "F3") {
        if (selectedItem?.kind === "file" && selectedItem.file) {
          event.preventDefault();
          void spot.openPreview(selectedItem.file);
        }
        return;
      }

      const len = results.length;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (len > 0) spot.setSelectedIndex((selectedIndex + 1) % len);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (len > 0) spot.setSelectedIndex((selectedIndex - 1 + len) % len);
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (!selectedItem) return;
        if (event.ctrlKey || event.metaKey) {
          runAction(selectedItem.secondaryAction ?? selectedItem.primaryAction);
        } else {
          runAction(selectedItem.primaryAction);
        }
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (selectedItem) spot.openActionPanel();
      } else if (event.key === "Escape") {
        event.preventDefault();
        if (query.trim()) {
          spot.handleQueryChange("");
          inputRef.current?.focus();
        } else {
          spot.hideLauncher();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  const sectionCounts = new Map<string, number>();
  for (const item of results) {
    sectionCounts.set(item.section, (sectionCounts.get(item.section) ?? 0) + 1);
  }

  const isEmojiMode = query.trim().startsWith(":");

  return (
    <div className="launcher-view">
      <div className="search-bar">
        <span className="search-logo">
          <Logo size={27} />
        </span>
        <input
          ref={inputRef}
          className="search-input"
          type="text"
          value={query}
          onChange={(event) => spot.handleQueryChange(event.target.value)}
          placeholder="Search apps, files, commands…"
          aria-label="Search apps, files and commands"
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
        />
        {isEmojiMode && <span className="search-mode">Emoji</span>}
        {query ? (
          <button
            type="button"
            className="search-clear"
            aria-label="Clear search"
            onClick={() => {
              spot.handleQueryChange("");
              inputRef.current?.focus();
            }}
          >
            <X size={15} strokeWidth={2.2} />
          </button>
        ) : (
          <span className="search-esc-hint">
            <Kbd>Esc</Kbd>
          </span>
        )}
      </div>

      <div className="launcher-body">
        <div className="results-pane" role="listbox" aria-label="Results">
          {results.length === 0 ? (
            <div className="results-empty">
              <div className="results-empty-icon">
                {isEmojiMode ? <Smile size={26} /> : <Search size={26} />}
              </div>
              <div className="results-empty-title">
                {isEmojiMode ? "No matching emojis" : "No results"}
              </div>
              <div className="results-empty-sub">
                {isEmojiMode
                  ? "Try a different emoji name, like :rocket or :heart"
                  : "Try a different search, or check the web results."}
              </div>
            </div>
          ) : (
            results.map((item, index) => {
              const previous = index > 0 ? results[index - 1] : null;
              const showSection = !previous || previous.section !== item.section;
              const selected = index === selectedIndex;
              return (
                <div key={`${item.id}-${index}`}>
                  {showSection && (
                    <SectionTitle count={sectionCounts.get(item.section)}>
                      {item.section}
                    </SectionTitle>
                  )}
                  <div
                    id={`result-row-${index}`}
                    role="option"
                    aria-selected={selected}
                    className={`result-row${selected ? " result-row--selected" : ""}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseMove={() => {
                      if (index !== selectedIndex) spot.setSelectedIndex(index);
                    }}
                    onClick={() => runAction(item.primaryAction)}
                  >
                    <ItemGlyph item={item} />
                    <div className="result-text">
                      <div className="result-title">{item.title}</div>
                      {item.subtitle && <div className="result-subtitle">{item.subtitle}</div>}
                    </div>
                    {item.badge && <span className="result-badge">{item.badge}</span>}
                    {selected && (
                      <span className="result-enter">
                        <ChevronRight size={16} strokeWidth={2.2} />
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <aside className="preview-pane" aria-label="Details">
          {actionPanel ? (
            <ActionPanel
              spot={spot}
              item={actionPanel.item}
              actions={spot.actionsForItem(actionPanel.item)}
              index={actionPanel.index}
            />
          ) : (
            <PreviewCard spot={spot} />
          )}
        </aside>
      </div>
    </div>
  );
}
