import { ArrowRight, BookOpen, Sparkles } from "lucide-react";
import type { Spotlight } from "../hooks/useSpotlight";
import { highlightsFor } from "../lib/whatsNew";
import { ModalShell } from "./Modal";
import { HotkeyPills, Kbd, Logo } from "./ui";

export default function WelcomeDialog({ spot }: { spot: Spotlight }) {
  const welcome = spot.welcome;
  if (!welcome.open) return null;
  const release = highlightsFor(spot.appInfo.version);
  const title = welcome.firstRun
    ? "Welcome to SpotlightForWindows"
    : release?.title ?? `What's new in v${spot.appInfo.version}`;
  const summary = welcome.firstRun
    ? "Everything on your PC, one keystroke away. Here is what you can do right away."
    : release?.summary ?? "This update brings new features and fixes.";
  const highlights = release?.highlights ?? [];

  return (
    <ModalShell
      label={title}
      onClose={spot.dismissWelcome}
      className="modal-card--welcome"
      initialFocus="dialog"
    >
      <div className="welcome-scroll">
        <div className="welcome-head">
          <Logo size={48} />
          <div>
            <div className="welcome-eyebrow">
              <Sparkles size={13} />
              {welcome.firstRun ? "Quick tour" : "Release highlights"}
            </div>
            <h2 className="welcome-title">{title}</h2>
            <p className="welcome-summary">{summary}</p>
          </div>
        </div>

        <div className="welcome-hotkey">
          <div>
            <div className="welcome-label">Open or hide the launcher</div>
            <HotkeyPills hotkey={spot.data.settings.hotkey} />
          </div>
          {spot.data.settings.clipboardHotkey && (
            <div>
              <div className="welcome-label">Clipboard history</div>
              <HotkeyPills hotkey={spot.data.settings.clipboardHotkey} />
            </div>
          )}
        </div>

        {highlights.length > 0 && (
          <ul className="welcome-highlights">
            {highlights.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}

        <div className="welcome-tips">
          <div className="welcome-tip">
            <span className="welcome-tip-keys">
              <Kbd>type</Kbd>
            </span>
            <span>Apps, files, commands, calculations and settings pages all appear as you type.</span>
          </div>
          <div className="welcome-tip">
            <span className="welcome-tip-keys">
              <Kbd>Ctrl</Kbd>
              <span className="hint-plus">+</span>
              <Kbd>K</Kbd>
            </span>
            <span>Open every action for a result. Press F3 on a file to preview it.</span>
          </div>
          <div className="welcome-tip">
            <span className="welcome-tip-keys">
              <Kbd>?</Kbd>
            </span>
            <span>Type a question mark or “help” any time to open the shortcut guide.</span>
          </div>
        </div>
      </div>

      <div className="welcome-actions">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => {
            spot.dismissWelcome();
            spot.openView("help");
          }}
        >
          <BookOpen size={15} />
          Explore shortcuts
        </button>
        <button type="button" className="btn btn-primary" onClick={spot.dismissWelcome}>
          Start using it
          <ArrowRight size={15} />
        </button>
      </div>
    </ModalShell>
  );
}
