import { useEffect, useMemo, useRef, useState } from "react";
import { ClipboardPaste, Copy, Search, Smile } from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import { EMOJI_CATEGORIES, emojiScore, UNIQUE_EMOJIS, type EmojiEntry } from "../lib/emoji";
import { PanelHeader } from "./ui";

const COLUMNS = 8;

export default function EmojiView({ spot }: { spot: Spotlight }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const recentEmojis = spot.data.recentEmojis;

  const filtered = useMemo<EmojiEntry[]>(() => {
    const q = search.trim().toLowerCase();
    const recentRank = new Map(recentEmojis.map((e, i) => [e, i]));
    const scored = UNIQUE_EMOJIS.map((entry, index) => {
      if (category !== "All" && entry.category !== category) {
        return { entry, score: 0, index };
      }
      let score = emojiScore(q, entry);
      if (score > 0) {
        const r = recentRank.get(entry.emoji);
        if (r !== undefined) score += 40 - r;
      }
      return { entry, score, index };
    }).filter((x) => x.score > 0);
    if (q) {
      scored.sort((a, b) => b.score - a.score || a.index - b.index);
    } else {
      scored.sort((a, b) => {
        const ra = recentRank.get(a.entry.emoji);
        const rb = recentRank.get(b.entry.emoji);
        if (ra !== undefined && rb !== undefined) return ra - rb;
        if (ra !== undefined) return -1;
        if (rb !== undefined) return 1;
        return a.index - b.index;
      });
    }
    return scored.map((x) => x.entry);
  }, [category, recentEmojis, search]);

  const clamped = Math.min(selectedIndex, Math.max(filtered.length - 1, 0));
  const selected = filtered[clamped] ?? null;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    setSelectedIndex((i) => Math.max(0, Math.min(i, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    const el = document.getElementById(`emoji-cell-${clamped}`);
    el?.scrollIntoView({ block: "nearest" });
  }, [clamped]);

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (document.querySelector("[data-modal-open]")) return;
      const len = filtered.length;
      if (event.key === "ArrowRight") {
        event.preventDefault();
        if (len) setSelectedIndex((clamped + 1) % len);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        if (len) setSelectedIndex((clamped - 1 + len) % len);
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        if (len) setSelectedIndex(Math.min(len - 1, clamped + COLUMNS));
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (len) setSelectedIndex(Math.max(0, clamped - COLUMNS));
      } else if (event.key === "Enter") {
        event.preventDefault();
        if (!selected) return;
        void spot.pickEmoji(selected, Boolean(event.ctrlKey || event.metaKey));
      } else if (event.key === "Escape") {
        event.preventDefault();
        if (search.trim()) {
          setSearch("");
          inputRef.current?.focus();
        } else {
          spot.backToLauncher();
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  });

  return (
    <div className="panel-view">
      <PanelHeader
        title="Emoji Picker"
        subtitle={`${UNIQUE_EMOJIS.length} emojis · search by name or keyword`}
        icon={<Smile size={18} />}
        onBack={spot.backToLauncher}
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
          placeholder="Search emojis… try rocket, heart or fire"
          aria-label="Search emojis"
          spellCheck={false}
        />
        {search && (
          <span className="view-search-count">{filtered.length} found</span>
        )}
      </div>

      <div className="chip-row" role="tablist" aria-label="Emoji categories">
        {["All", ...EMOJI_CATEGORIES].map((cat) => (
          <button
            key={cat}
            type="button"
            role="tab"
            aria-selected={category === cat}
            className={`chip${category === cat ? " chip--active" : ""}`}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              setCategory(cat);
              setSelectedIndex(0);
              inputRef.current?.focus();
            }}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="panel-body">
        <div className="list-pane emoji-pane">
          {filtered.length === 0 ? (
            <div className="results-empty">
              <div className="results-empty-icon">
                <Smile size={26} />
              </div>
              <div className="results-empty-title">No matching emojis</div>
              <div className="results-empty-sub">Try a simpler word like “smile”, “heart” or “rocket”.</div>
            </div>
          ) : (
            <div className="emoji-grid" role="listbox" aria-label="Emojis">
              {filtered.map((entry, index) => (
                <div
                  key={entry.emoji}
                  id={`emoji-cell-${index}`}
                  role="option"
                  aria-selected={index === clamped}
                  aria-label={entry.name}
                  title={`${entry.name} — ${entry.keywords}`}
                  className={`emoji-cell${index === clamped ? " emoji-cell--selected" : ""}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => {
                    if (index !== clamped) setSelectedIndex(index);
                  }}
                  onClick={() => void spot.pickEmoji(entry)}
                >
                  <span className="emoji-cell-char">{entry.emoji}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <aside className="preview-pane" aria-label="Emoji details">
          {selected ? (
            <div className="preview-card preview-card--emoji">
              <div className="preview-emoji-big" aria-hidden="true">
                {selected.emoji}
              </div>
              <div className="preview-title preview-title--center">{selected.name.charAt(0).toUpperCase() + selected.name.slice(1)}</div>
              <div className="preview-kind preview-kind--center">{selected.category}</div>
              <div className="preview-keywords">{selected.keywords.split(" ").join(" · ")}</div>
              <div className="preview-actions preview-actions--column">
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void spot.pickEmoji(selected)}
                >
                  <ClipboardPaste size={14} />
                  {spot.data.settings.pasteOnAction ? "Paste emoji" : "Copy emoji"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-small"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void spot.pickEmoji(selected, true)}
                >
                  <Copy size={14} />
                  Copy only
                </button>
              </div>
              <p className="preview-note preview-note--center">
                Use arrow keys to move around the grid.
              </p>
            </div>
          ) : (
            <div className="preview-empty">
              <div className="preview-empty-icon">
                <Smile size={30} />
              </div>
              <div className="preview-empty-title">Pick an emoji</div>
              <div className="preview-empty-sub">Search and select an emoji to copy or paste it.</div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
