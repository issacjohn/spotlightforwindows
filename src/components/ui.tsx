import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ChevronLeft, Coffee } from "lucide-react";
import logoUrl from "../../assets/logo.svg";
import { appColor, iconLetter } from "../lib/fuzzy";
import { useAppIcon } from "../lib/icons";
import { formatHotkeyParts } from "../lib/hotkey";
import type { ConfirmRequest } from "../lib/items";
import type { ToastState } from "../hooks/useSpotlight";

export function Logo({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <img
      src={logoUrl}
      width={size}
      height={size}
      alt=""
      draggable={false}
      className={`logo-img ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kbd">{children}</kbd>;
}

export function HotkeyPills({ hotkey, small = false }: { hotkey: string; small?: boolean }) {
  const parts = formatHotkeyParts(hotkey);
  return (
    <span className={`hotkey-pills${small ? " hotkey-pills--small" : ""}`}>
      {parts.map((part, i) => (
        <span key={`${part}-${i}`} className="hotkey-part">
          {i > 0 && <span className="hotkey-plus">+</span>}
          <Kbd>{part}</Kbd>
        </span>
      ))}
    </span>
  );
}

export function IconButton({
  label,
  onClick,
  children,
  className = "",
  disabled = false,
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={`icon-btn ${className}`}
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function BackButton({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" className="back-btn" onClick={onClick} aria-label="Back">
      <ChevronLeft size={18} strokeWidth={2.2} />
    </button>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled = false,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      className={`toggle${checked ? " toggle--on" : ""}`}
      onClick={() => onChange(!checked)}
    >
      <span className="toggle-thumb" />
    </button>
  );
}

export function AppGlyph({
  name,
  seed,
  size = 34,
  appId,
}: {
  name: string;
  seed?: string;
  size?: number;
  appId?: string;
}) {
  const iconSrc = useAppIcon(appId);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [iconSrc]);

  if (iconSrc && !failed) {
    return (
      <span
        className="app-glyph app-glyph--image"
        style={{ width: size, height: size }}
        aria-hidden="true"
      >
        <img
          src={iconSrc}
          width={size}
          height={size}
          alt=""
          draggable={false}
          onError={() => setFailed(true)}
        />
      </span>
    );
  }

  const [bg, fg] = appColor(seed ?? name);
  return (
    <span
      className="app-glyph"
      style={{
        width: size,
        height: size,
        background: `linear-gradient(145deg, ${bg} 0%, ${bg}cc 100%)`,
        color: fg,
        fontSize: Math.round(size * 0.44),
      }}
      aria-hidden="true"
    >
      {iconLetter(name)}
    </span>
  );
}

export function Glyph({
  children,
  tone,
  size = 34,
}: {
  children: ReactNode;
  tone?: string;
  size?: number;
}) {
  return (
    <span
      className="glyph"
      style={{
        width: size,
        height: size,
        ...(tone ? { color: tone, background: `${tone}1f`, borderColor: `${tone}33` } : {}),
      }}
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

export interface FooterHint {
  keys: string;
  label: string;
}

export function FooterBar({
  hotkey,
  hints,
  onCoffee,
  status,
}: {
  hotkey: string;
  hints: FooterHint[];
  onCoffee: () => void;
  status?: string | null;
}) {
  return (
    <footer className="app-footer">
      <div className="footer-left">
        <Logo size={16} />
        <span className="footer-brand">SpotlightForWindows</span>
        <HotkeyPills hotkey={hotkey} small />
        {status && <span className="footer-status">{status}</span>}
      </div>
      <div className="footer-right">
        <div className="footer-hints">
          {hints.map((hint) => (
            <span className="footer-hint" key={`${hint.keys}-${hint.label}`}>
              <Kbd>{hint.keys}</Kbd>
              <span>{hint.label}</span>
            </span>
          ))}
        </div>
        <button
          type="button"
          className="coffee-link"
          aria-label="Buy me a coffee"
          title="Support SpotlightForWindows — buymeacoffee.com/issac_john"
          onClick={onCoffee}
        >
          <Coffee size={13} strokeWidth={2.2} />
          <span>Buy me a coffee</span>
        </button>
      </div>
    </footer>
  );
}

export function Toast({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;
  return (
    <div className="toast" role="status" aria-live="polite" key={toast.id}>
      {toast.message}
    </div>
  );
}

export function ConfirmDialog({
  request,
  onConfirm,
  onCancel,
}: {
  request: ConfirmRequest;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [onCancel]);

  return (
    <div className="modal-backdrop" data-modal-open="true" onMouseDown={onCancel}>
      <div
        className="modal-card"
        role="alertdialog"
        aria-modal="true"
        aria-label={request.title}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <h2 className="modal-title">{request.title}</h2>
        <p className="modal-message">{request.message}</p>
        <div className="modal-actions">
          <button ref={cancelRef} type="button" className="btn btn-ghost" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className={`btn ${request.danger ? "btn-danger" : "btn-primary"}`}
            onClick={onConfirm}
          >
            {request.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function SectionTitle({ children, count }: { children: ReactNode; count?: number }) {
  return (
    <div className="section-title">
      <span>{children}</span>
      {typeof count === "number" && <span className="section-count">{count}</span>}
    </div>
  );
}

export function PanelHeader({
  title,
  subtitle,
  onBack,
  icon,
  actions,
}: {
  title: string;
  subtitle?: string;
  onBack: () => void;
  icon?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="panel-header">
      <div className="panel-header-left">
        <BackButton onClick={onBack} />
        {icon && <span className="panel-header-icon">{icon}</span>}
        <div className="panel-header-text">
          <h1 className="panel-title">{title}</h1>
          {subtitle && <span className="panel-subtitle">{subtitle}</span>}
        </div>
      </div>
      {actions && <div className="panel-header-actions">{actions}</div>}
    </header>
  );
}
