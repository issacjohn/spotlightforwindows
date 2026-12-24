import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Plus, Search, StickyNote, Trash2 } from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import { formatDateFull, formatRelativeTime } from "../lib/fuzzy";
import { PanelHeader } from "./ui";

export default function NotesView({ spot }: { spot: Spotlight }) {
  const [search, setSearch] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);
  const notes = spot.data.notes;

  const sorted = useMemo(
    () => [...notes].sort((a, b) => b.updatedAt - a.updatedAt),
    [notes],
  );
  const requestedId = spot.view.noteId;
  const currentId = requestedId && notes.some((n) => n.id === requestedId)
    ? requestedId
    : sorted[0]?.id;
  const current = notes.find((n) => n.id === currentId) ?? null;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (note) =>
        note.title.toLowerCase().includes(q) || note.body.toLowerCase().includes(q),
    );
  }, [search, sorted]);

  useEffect(() => {
    if (current && !current.title && !current.body) {
      titleRef.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentId]);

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

  const selectNote = (id: string) => {
    spot.setView({ name: "notes", noteId: id });
  };

  const handleDelete = () => {
    if (!current) return;
    const id = current.id;
    spot.requestConfirm({
      title: "Delete note?",
      message: `"${current.title.trim() || "Untitled note"}" will be permanently deleted from this PC.`,
      confirmLabel: "Delete note",
      danger: true,
      onConfirm: () => {
        spot.deleteNote(id);
      },
    });
  };

  return (
    <div className="panel-view">
      <PanelHeader
        title="Notes"
        subtitle={`${notes.length} note${notes.length === 1 ? "" : "s"} · saved locally on this PC`}
        icon={<StickyNote size={18} />}
        onBack={spot.backToLauncher}
        actions={
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => spot.createNote()}
          >
            <Plus size={14} />
            New note
          </button>
        }
      />

      <div className="notes-body">
        <aside className="notes-sidebar">
          <div className="view-search view-search--sidebar">
            <Search size={14} />
            <input
              className="view-search-input"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search notes…"
              aria-label="Search notes"
              spellCheck={false}
            />
          </div>
          <div className="notes-list" role="listbox" aria-label="Notes">
            {filtered.length === 0 ? (
              <div className="notes-list-empty">
                {notes.length === 0 ? "No notes yet" : "No matching notes"}
              </div>
            ) : (
              filtered.map((note) => {
                const active = note.id === currentId;
                return (
                  <div
                    key={note.id}
                    role="option"
                    aria-selected={active}
                    className={`note-row${active ? " note-row--active" : ""}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => selectNote(note.id)}
                  >
                    <div className="note-row-title">
                      {note.title.trim() || "Untitled note"}
                    </div>
                    <div className="note-row-preview">
                      {note.body.replace(/\s+/g, " ").trim().slice(0, 72) || "Empty note"}
                    </div>
                    <div className="note-row-time">{formatRelativeTime(note.updatedAt)}</div>
                  </div>
                );
              })
            )}
          </div>
          <div className="notes-sidebar-foot">Stored at %APPDATA%\SpotlightForWindows</div>
        </aside>

        <section className="notes-editor-pane">
          {current ? (
            <>
              <div className="notes-editor-toolbar">
                <span className="notes-editor-meta">
                  Edited {formatRelativeTime(current.updatedAt)} · {formatDateFull(current.updatedAt)}
                </span>
                <div className="notes-editor-actions">
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => void spot.copyNote(current)}
                  >
                    <Copy size={14} />
                    Copy note
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-small btn-ghost-danger"
                    onClick={handleDelete}
                  >
                    <Trash2 size={14} />
                    Delete
                  </button>
                </div>
              </div>
              <input
                ref={titleRef}
                className="note-title-input"
                value={current.title}
                onChange={(event) =>
                  spot.saveNote({ ...current, title: event.target.value })
                }
                placeholder="Untitled note"
                aria-label="Note title"
                spellCheck={false}
              />
              <textarea
                className="note-body-input"
                value={current.body}
                onChange={(event) =>
                  spot.saveNote({ ...current, body: event.target.value })
                }
                placeholder="Start writing… Every change is saved automatically on this PC."
                aria-label="Note body"
                spellCheck={false}
              />
            </>
          ) : (
            <div className="notes-empty">
              <div className="notes-empty-icon">
                <StickyNote size={34} />
              </div>
              <div className="notes-empty-title">A quiet place for quick thoughts</div>
              <div className="notes-empty-sub">
                Notes stay on this PC and are saved automatically as you type.
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => spot.createNote()}
              >
                <Plus size={16} />
                Create your first note
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
