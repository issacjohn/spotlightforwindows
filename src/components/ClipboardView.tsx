import { useEffect, useMemo, useRef, useState } from "react";
import {
  ClipboardList,
  ClipboardPaste,
  Copy,
  Pin,
  PinOff,
  Search,
  Trash2,
} from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import { formatDateFull, formatRelativeTime } from "../lib/fuzzy";
import { Kbd, PanelHeader } from "./ui";

export default function ClipboardView({ spot }: { spot: Spotlight }) {
  const [search, setSearch] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return spot.clipboard;
    const tokens = q.split(/\s+/).filter(Boolean);
    return spot.clipboard.filter((entry) => {
      const hay = entry.text.toLowerCase();
      return tokens.every((token) => hay.includes(token));
    });
  }, [spot.clipboard, search]);

  const clamped = Math.min(selectedIndex, Math.max(filtered.length - 1, 0));
  const selected = filtered[clamped] ?? null;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setSelectedIndex((i) => Math.max(0, Math.min(i, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    const row = document.getElementById(`clip-row-${clamped}`);
    row?.scrollIntoView({ block: "nearest" });
  }, [clamped]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (document.querySelector("[data-modal-open]")) return;
      const len = filtered.length;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (len) setSelectedIndex((clamped + 1) % len);
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (len) setSelectedIndex((clamped - 1 + len) % len);
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (!selected) return;
        if (event.ctrlKey || event.metaKey) {
          void spot.outputText(selected.text, {
            copyOnly: true,
            successMessage: "Copied to clipboard",
          });
        } else {
          void spot.outputText(selected.text);
        }
      } else if (event.key === "Escape") {
        event.preventDefault();
        if (search.trim()) {
          setSearch("");
          inputRef.current?.focus();
        } else {
          spot.backToLauncher();
        }
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "p") {
        event.preventDefault();
        if (selected) void spot.togglePinClip(selected.id);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  const pinnedCount = spot.clipboard.filter((e) => e.pinned).length;

  return (
    <div className="panel-view">
      <PanelHeader
        title="Clipboard History"
        subtitle={`${spot.clipboard.length} items${pinnedCount ? ` · ${pinnedCount} pinned` : ""}`}
        icon={<ClipboardList size={18} />}
        onBack={spot.backToLauncher}
        actions={
          <button
            type="button"
            className="btn btn-ghost btn-small"
            onClick={spot.clearUnpinnedClips}
            disabled={spot.clipboard.every((e) => e.pinned)}
          >
            <Trash2 size={14} />
            Clear unpinned
          </button>
        }
      />

      <div className="view-search">
        <Search size={15} />
        <input
          ref={inputRef}
          className="view-search-input"
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setSelectedIndex(0);
          }}
          placeholder="Filter clipboard history…"
          aria-label="Filter clipboard history"
          spellCheck={false}
        />
        {search && (
          <span className="view-search-count">
            {filtered.length} of {spot.clipboard.length}
          </span>
        )}
      </div>

      <div className="panel-body">
        <div className="list-pane" role="listbox" aria-label="Clipboard entries">
          {filtered.length === 0 ? (
            <div className="results-empty">
              <div className="results-empty-icon">
                <ClipboardList size={26} />
              </div>
              <div className="results-empty-title">
                {spot.clipboard.length === 0 ? "No clipboard items yet" : "No matches"}
              </div>
              <div className="results-empty-sub">
                {spot.clipboard.length === 0
                  ? "Copy some text and it will show up here automatically."
                  : "Try a different filter."}
              </div>
            </div>
          ) : (
            filtered.map((entry, index) => {
              const isSelected = index === clamped;
              const preview = entry.text.replace(/\s+/g, " ").trim();
              return (
                <div
                  key={entry.id}
                  id={`clip-row-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  className={`result-row${isSelected ? " result-row--selected" : ""}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => {
                    if (index !== clamped) setSelectedIndex(index);
                  }}
                  onClick={() => void spot.outputText(entry.text)}
                >
                  <span className="glyph clipboard-glyph">
                    <ClipboardList size={17} />
                  </span>
                  <div className="result-text">
                    <div className="result-title result-title--clip">{preview || "(empty)"}</div>
                    <div className="result-subtitle">
                      {formatRelativeTime(entry.createdAt)} · {entry.text.length.toLocaleString()} chars
                    </div>
                  </div>
                  {entry.pinned && (
                    <span className="result-pin" title="Pinned">
                      <Pin size={13} fill="currentColor" />
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>

        <aside className="preview-pane" aria-label="Clipboard entry">
          {selected ? (
            <div className="preview-card">
              <div className="preview-head">
                <span className="preview-head-text">
                  <span className="preview-kind">Clipboard entry</span>
                  <span className="preview-title preview-title--small">
                    {formatRelativeTime(selected.createdAt)}
                  </span>
                </span>
              </div>
              <pre className="preview-pre preview-pre--tall">{selected.text}</pre>
              <div className="preview-details">
                <div className="detail-row">
                  <span className="detail-label">Captured</span>
                  <span className="detail-value">{formatDateFull(selected.createdAt)}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Length</span>
                  <span className="detail-value">{selected.text.length.toLocaleString()} characters</span>
                </div>
              </div>
              <div className="preview-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void spot.outputText(selected.text)}
                >
                  <ClipboardPaste size={14} />
                  {spot.data.settings.pasteOnAction ? "Paste" : "Copy"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    void spot.outputText(selected.text, {
                      copyOnly: true,
                      successMessage: "Copied to clipboard",
                    })
                  }
                >
                  <Copy size={14} />
                  Copy
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void spot.togglePinClip(selected.id)}
                >
                  {selected.pinned ? <PinOff size={14} /> : <Pin size={14} />}
                  {selected.pinned ? "Unpin" : "Pin"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-small btn-ghost-danger"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void spot.deleteClip(selected.id)}
                >
                  <Trash2 size={14} />
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <div className="preview-empty">
              <div className="preview-empty-icon">
                <ClipboardList size={30} />
              </div>
              <div className="preview-empty-title">Clipboard history</div>
              <div className="preview-empty-sub">
                Everything you copy stays on this PC. Press <Kbd>Enter</Kbd> to paste an entry,{" "}
                <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd> to copy it only.
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
