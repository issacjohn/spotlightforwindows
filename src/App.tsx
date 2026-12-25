import LauncherView from "./components/LauncherView";
import ClipboardView from "./components/ClipboardView";
import EmojiView from "./components/EmojiView";
import WindowsView from "./components/WindowsView";
import NotesView from "./components/NotesView";
import ToolboxView from "./components/ToolboxView";
import SettingsView from "./components/SettingsView";
import HelpView from "./components/HelpView";
import PreviewDialog from "./components/PreviewDialog";
import WelcomeDialog from "./components/WelcomeDialog";
import {
  ConfirmDialog,
  FooterBar,
  Logo,
  Toast,
  type FooterHint,
} from "./components/ui";
import { useSpotlight } from "./hooks/useSpotlight";

const COFFEE_URL = "https://buymeacoffee.com/issac_john";

export default function App() {
  const spot = useSpotlight();

  if (!spot.ready) {
    return (
      <div className="app-viewport">
        <div className="app-shell app-shell--loading" aria-busy="true">
          <div className="loading-mark">
            <Logo size={52} />
            <span>SpotlightForWindows</span>
          </div>
        </div>
      </div>
    );
  }

  const hints: FooterHint[] = [];
  if (spot.view.name === "launcher") {
    if (spot.actionPanel) {
      hints.push(
        { keys: "↑↓", label: "Select action" },
        { keys: "↵", label: "Run" },
        { keys: "Esc", label: "Back" },
      );
    } else if (spot.selectedItem) {
      hints.push({ keys: "↑↓", label: "Navigate" });
      hints.push({ keys: "↵", label: spot.selectedItem.primaryAction.label });
      if (spot.selectedItem.secondaryAction) {
        hints.push({ keys: "Ctrl+↵", label: spot.selectedItem.secondaryAction.label });
      }
      hints.push({ keys: "Ctrl+K", label: "Actions" });
    } else {
      hints.push(
        { keys: "↑↓", label: "Navigate" },
        { keys: "Esc", label: "Close" },
      );
    }
  } else if (spot.view.name === "clipboard") {
    hints.push(
      { keys: "↑↓", label: "Navigate" },
      { keys: "↵", label: spot.data.settings.pasteOnAction ? "Paste" : "Copy" },
      { keys: "Ctrl+↵", label: "Copy only" },
      { keys: "Esc", label: "Back" },
    );
  } else if (spot.view.name === "emoji") {
    hints.push(
      { keys: "↑↓←→", label: "Move" },
      { keys: "↵", label: spot.data.settings.pasteOnAction ? "Paste" : "Copy" },
      { keys: "Ctrl+↵", label: "Copy only" },
      { keys: "Esc", label: "Back" },
    );
  } else if (spot.view.name === "windows") {
    hints.push(
      { keys: "↑↓", label: "Navigate" },
      { keys: "↵", label: "Switch" },
      { keys: "Esc", label: "Back" },
    );
  } else if (spot.view.name === "notes") {
    hints.push({ keys: "Esc", label: "Back to launcher" });
  } else if (spot.view.name === "toolbox") {
    hints.push({ keys: "Esc", label: "Back to launcher" });
  } else {
    hints.push({ keys: "Esc", label: "Back to launcher" });
  }

  return (
    <div className="app-viewport">
      <div className={`app-shell app-shell--${spot.view.name}`}>
        {spot.view.name === "launcher" && <LauncherView spot={spot} />}
        {spot.view.name === "clipboard" && <ClipboardView spot={spot} />}
        {spot.view.name === "emoji" && <EmojiView spot={spot} />}
        {spot.view.name === "windows" && <WindowsView spot={spot} />}
        {spot.view.name === "notes" && <NotesView spot={spot} />}
        {spot.view.name === "toolbox" && <ToolboxView spot={spot} />}
        {spot.view.name === "settings" && <SettingsView spot={spot} />}
        {spot.view.name === "help" && <HelpView spot={spot} />}

        <FooterBar
          hotkey={spot.data.settings.hotkey}
          hints={hints}
          onCoffee={() => void spot.openUrl(COFFEE_URL)}
        />
        <Toast toast={spot.toast} />
        {spot.confirmState && (
          <ConfirmDialog
            request={spot.confirmState}
            onConfirm={() => void spot.handleConfirm()}
            onCancel={spot.cancelConfirm}
          />
        )}
        <PreviewDialog spot={spot} />
        <WelcomeDialog spot={spot} />
      </div>
    </div>
  );
}
