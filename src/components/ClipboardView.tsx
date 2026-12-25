import { useEffect, useMemo, useRef, useState } from "react";
import {
  ClipboardList,
  ClipboardPaste,
  Copy,
  FolderOpen,
  Image as ImageIcon,
  Pin,
  PinOff,
  Search,
  Trash2,
} from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import { formatDateFull, formatRelativeTime } from "../lib/fuzzy";
import { useClipImage } from "../lib/icons";
import type { ClipEntry } from "../lib/types";
import { Kbd, PanelHeader } from "./ui";

function clipTitle(entry: ClipEntry): string {
  if (entry.kind === "image") {
    return `Image · ${entry.width ?? 0} × ${entry.height ?? 0}`;
  }
  if (entry.kind === "files") {
    const names = entry.files.map((f) => f.split(/[\\/]/).pop() || f);
    const shown = names.slice(0, 2).join(", ");
    return names.length > 2 ? `${shown} +${names.length - 2} more` : shown || "Files";
  }
  const preview = entry.text.replace(/\s+/g, " ").trim();
  return preview || "(empty)";
}

function clipKindLabel(entry: ClipEntry): string {
  if (entry.kind === "image") return "Image";
  if (entry.kind === "files") return `${entry.files.length} file${entry.files.length === 1 ? "" : "s"}`;
  return `${entry.text.length.toLocaleString()} chars`;
}

function ClipPreview({ entry, spot }: { entry: ClipEntry; spot: Spotlight }) {
  const imageSrc = useClipImage(entry.kind === "image" ? entry.id : undefined);
  const pasteLabel = spot.data.settings.pasteOnAction ? "Paste" : "Copy";
  const isText = entry.kind === "text";
  return (
    <div className="preview-card">
      <div className="preview-head">
        <span className="preview-head-text">
          <span className="preview-kind">Clipboard entry</span>
          <span className="preview-title preview-title--small">
            {formatRelativeTime(entry.createdAt)}
          </span>
        </span>
      </div>

      {isText && <pre className="preview-pre preview-pre--tall">{entry.text}</pre>}

      {entry.kind === "image" && (
        <div className="clip-image-wrap">
          {imageSrc ? (
            <img className="clip-image-preview" src={imageSrc} alt="Clipboard image preview" />
          ) : (
            <div className="clip-image-loading">Loading image…</div>
          )}
        </div>
      )}

      {entry.kind === "files" && (
        <div className="clip-files-list">
          {entry.files.map((file) => (
            <div className="clip-file-row" key={file} title={file}>
              <FolderOpen size={14} />
              <div className="clip-file-text">
                <span className="clip-file-name">{file.split(/[\\/]/).pop() || file}</span>
                <span className="clip-file-path">{file}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="preview-details">
        <div className="detail-row">
          <span className="detail-label">Captured</span>
          <span className="detail-value">{formatDateFull(entry.createdAt)}</span>
        </div>
        {isText && (
          <div className="detail-row">
            <span className="detail-label">Length</span>
            <span className="detail-value">{entry.text.length.toLocaleString()} characters</span>
          </div>
        )}
        {entry.kind === "image" && (
          <div className="detail-row">
            <span className="detail-label">Dimensions</span>
            <span className="detail-value">
              {entry.width ?? 0} × {entry.height ?? 0} px
            </span>
          </div>
        )}
        {entry.kind === "files" && (
          <div className="detail-row">
            <span className="detail-label">Files</span>
            <span className="detail-value">{entry.files.length}</span>
          </div>
        )}
      </div>
      <div className="preview-actions">
        <button
          type="button"
          className="btn btn-primary btn-small"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void spot.pasteClipEntry(entry)}
        >
          <ClipboardPaste size={14} />
          {pasteLabel}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void spot.pasteClipEntry(entry, true)}
        >
          <Copy size={14} />
          Copy
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-small"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void spot.togglePinClip(entry.id)}
        >
          {entry.pinned ? <PinOff size={14} /> : <Pin size={14} />}
          {entry.pinned ? "Unpin" : "Pin"}
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-small btn-ghost-danger"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void spot.deleteClip(entry.id)}
        >
          <Trash2 size={14} />
          Delete
        </button>
      </div>
    </div>
  );
}

export default function ClipboardView({ spot }: { spot: Spotlight }) {
  const [search, setSearch] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return spot.clipboard;
    const tokens = q.split(/\s+/).filter(Boolean);
    return spot.clipboard.filter((entry) => {
      const hay = [
        entry.text,
        entry.files.join(" "),
        entry.kind,
        entry.kind === "image" ? "image picture screenshot" : "",
      ]
        .join(" ")
        .toLowerCase();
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
          void spot.pasteClipEntry(selected, true);
        } else {
          void spot.pasteClipEntry(selected);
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
                  ? "Copy text, images or files and they will show up here automatically. Sensitive data from password managers is skipped."
                  : "Try a different filter."}
              </div>
            </div>
          ) : (
            filtered.map((entry, index) => {
              const isSelected = index === clamped;
              const GripIcon =
                entry.kind === "image"
                  ? ImageIcon
                  : entry.kind === "files"
                    ? FolderOpen
                    : ClipboardList;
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
                  onClick={() => void spot.pasteClipEntry(entry)}
                >
                  <span className="glyph clipboard-glyph">
                    <GripIcon size={17} />
                  </span>
                  <div className="result-text">
                    <div className="result-title result-title--clip">{clipTitle(entry)}</div>
                    <div className="result-subtitle">
                      {formatRelativeTime(entry.createdAt)} · {clipKindLabel(entry)}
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
            <ClipPreview entry={selected} spot={spot} />
          ) : (
            <div className="preview-empty">
              <div className="preview-empty-icon">
                <ClipboardList size={30} />
              </div>
              <div className="preview-empty-title">Clipboard history</div>
              <div className="preview-empty-sub">
                Everything you copy stays on this PC. Sensitive entries marked by password managers
                are skipped. Press <Kbd>Enter</Kbd> to paste an entry, <Kbd>Ctrl</Kbd>+<Kbd>Enter</Kbd>{" "}
                to copy it only.
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
