import { useEffect, useMemo, useRef, useState } from "react";
import { AppWindow, RefreshCw, Search } from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import { scoreBest } from "../lib/fuzzy";
import { AppGlyph, IconButton, Kbd, PanelHeader } from "./ui";

export default function WindowsView({ spot }: { spot: Spotlight }) {
  const [search, setSearch] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const windows = spot.windows;

  useEffect(() => {
    inputRef.current?.focus();
    void spot.refreshWindows();
    const timer = window.setInterval(() => {
      void spot.refreshWindows();
    }, 3500);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim();
    if (!q) return windows;
    return windows
      .map((win) => ({
        win,
        score: scoreBest(q, win.title, win.process.replace(/\.exe$/i, "")),
      }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((x) => x.win);
  }, [windows, search]);

  const clamped = Math.min(selectedIndex, Math.max(filtered.length - 1, 0));
  const selected = filtered[clamped] ?? null;

  useEffect(() => {
    setSelectedIndex((i) => Math.max(0, Math.min(i, filtered.length - 1)));
  }, [filtered.length]);

  useEffect(() => {
    const row = document.getElementById(`window-row-${clamped}`);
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
        if (selected) void spot.focusWindow(selected);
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
        title="Switch Window"
        subtitle={`${windows.length} open window${windows.length === 1 ? "" : "s"}`}
        icon={<AppWindow size={18} />}
        onBack={spot.backToLauncher}
        actions={
          <IconButton label="Refresh windows" onClick={() => void spot.refreshWindows()}>
            <RefreshCw size={15} />
          </IconButton>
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
          placeholder="Filter open windows…"
          aria-label="Filter open windows"
          spellCheck={false}
        />
        {search && (
          <span className="view-search-count">
            {filtered.length} of {windows.length}
          </span>
        )}
      </div>

      <div className="panel-body">
        <div className="list-pane" role="listbox" aria-label="Open windows">
          {filtered.length === 0 ? (
            <div className="results-empty">
              <div className="results-empty-icon">
                <AppWindow size={26} />
              </div>
              <div className="results-empty-title">
                {windows.length === 0 ? "No open windows found" : "No matches"}
              </div>
              <div className="results-empty-sub">
                {windows.length === 0
                  ? "Open an app and reopen this window switcher."
                  : "Try a different window title or process name."}
              </div>
            </div>
          ) : (
            filtered.map((win, index) => {
              const isSelected = index === clamped;
              const cleanProcess = win.process.replace(/\.exe$/i, "") || "App";
              return (
                <div
                  key={win.hwnd}
                  id={`window-row-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  className={`result-row${isSelected ? " result-row--selected" : ""}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseMove={() => {
                    if (index !== clamped) setSelectedIndex(index);
                  }}
                  onClick={() => void spot.focusWindow(win)}
                >
                  <AppGlyph
                    name={cleanProcess}
                    seed={cleanProcess}
                    size={34}
                    filePath={
                      cleanProcess.toLowerCase() === "applicationframehost"
                        ? undefined
                        : win.exePath
                    }
                  />
                  <div className="result-text">
                    <div className="result-title">{win.title}</div>
                    <div className="result-subtitle">{cleanProcess}</div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <aside className="preview-pane" aria-label="Window details">
          {selected ? (
            <div className="preview-card">
              <div className="preview-head">
                <AppGlyph
                  name={selected.process.replace(/\.exe$/i, "") || "App"}
                  seed={selected.process}
                  size={42}
                  filePath={
                    selected.process.toLowerCase() === "applicationframehost.exe"
                      ? undefined
                      : selected.exePath
                  }
                />
                <div className="preview-head-text">
                  <div className="preview-title preview-title--small">{selected.title}</div>
                  <div className="preview-kind">Open window</div>
                </div>
              </div>
              <div className="preview-details">
                <div className="detail-row">
                  <span className="detail-label">Process</span>
                  <span className="detail-value detail-value--mono">{selected.process}</span>
                </div>
              </div>
              <div className="preview-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-small"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => void spot.focusWindow(selected)}
                >
                  <AppWindow size={14} />
                  Switch to Window
                </button>
              </div>
              <p className="preview-note">
                Press <Kbd>Enter</Kbd> to bring this window to the front.
              </p>
            </div>
          ) : (
            <div className="preview-empty">
              <div className="preview-empty-icon">
                <AppWindow size={30} />
              </div>
              <div className="preview-empty-title">Window switcher</div>
              <div className="preview-empty-sub">
                Search your open windows by title or app, then press Enter to focus one.
              </div>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
