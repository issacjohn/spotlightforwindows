import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource-variable/geist";
import "@fontsource-variable/geist-mono";
import "./styles.css";
import App from "./App";
import ScreenshotOverlay from "./components/ScreenshotOverlay";
import logoUrl from "../assets/logo.svg";
import { invoke, isTauri } from "./lib/bridge";

const screenshotMode =
  new URLSearchParams(window.location.search).get("screenshot") === "1";

if (!isTauri && !screenshotMode) {
  document.documentElement.classList.add("preview");
}

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null }
> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    const message = `${error.message}\n${error.stack ?? ""}\n${info.componentStack ?? ""}`.slice(
      0,
      3800,
    );
    void invoke("log_client_error", { message }).catch(() => {});
  }

  render() {
    if (this.state.error) {
      return (
        <div className="app-viewport">
          <div className="crash-screen" role="alert">
            <div className="crash-mark">
              <img src={logoUrl} alt="" width={40} height={40} />
            </div>
            <h1>Something went wrong</h1>
            <p>
              SpotlightForWindows hit an unexpected interface error. The error was written to the
              local log so it can be diagnosed.
            </p>
            <pre className="crash-detail">{this.state.error.message}</pre>
            <div className="crash-actions">
              <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
                Reload interface
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      {screenshotMode ? <ScreenshotOverlay /> : <App />}
    </ErrorBoundary>
  </React.StrictMode>,
);
