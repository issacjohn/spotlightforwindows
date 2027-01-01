<p align="center">
  <img src="assets/logo.png" width="112" alt="SpotlightForWindows logo" />
</p>

<h1 align="center">SpotlightForWindows</h1>

<p align="center"><strong>Everything on your PC, one keystroke away.</strong><br/>
A blazing-fast, completely free Spotlight / Raycast-style command bar for Windows.</p>

<p align="center">100% free · Open source (MIT) · Local-first · No account · No telemetry</p>

<p align="center">
  <a href="https://github.com/issacjohn/spotlightforwindows/releases/latest"><strong>Download the latest release for Windows</strong></a>
  <br/><sub>Latest installer - per-user install - no admin rights required</sub>
</p>

---

SpotlightForWindows brings a modern keyboard-first launcher to Windows 10 and 11. Press one hotkey and launch apps, find files, calculate, convert units, manage windows, paste clipboard history and snippets, use developer tools, pick emojis, write quick notes, or trigger system actions — without paying for a subscription.

![SpotlightForWindows running on Windows 11 with real application icons](docs/screenshots/home-live.png)

## Features

| Area | What you get |
|---|---|
| **App launcher** | Every Start Menu app (Win32 and UWP) with its real Windows icon, recents and usage-aware ranking. Newly installed apps appear automatically. |
| **File search** | Fast cached index of Desktop, Documents, Downloads, Pictures, Music and Videos — or your own folders. Real file/folder icons, quick preview with `F3`, Open with, Copy path and Move to Recycle Bin. |
| **Search scopes & filters** | `app:`, `cmd:`, `file:`, `clip:`, `snip:`, `note:`, `link:` and `ps` process search, plus `ext:pdf`, `in:downloads`, `type:image` and `modified:7d` file filters. |
| **Calculator & conversions** | Full expression calculator (`2^3^2`, `sqrt(16)`, percentages), unit conversions and live currency conversion with a 12-hour local cache. |
| **Inline smarts** | Typing `#FFB62E` shows a live color breakdown; 10-digit Unix timestamps convert instantly. Natural phrases create timers, reminders and scheduled power actions. |
| **Clipboard history** | Local history of text, images and file lists with preview, search, pin, delete, clear unpinned, paste or copy-only. Sensitive entries marked by password managers are skipped. Quick-paste hotkey: `Alt + Shift + V`. |
| **Screenshots (Lightshot-style)** | Press `PrintScreen` anywhere to dim the screen and drag a region. Annotate with pencil, line, arrow, rectangle, ellipse, highlighter, text and pixelate, pick from six colors, undo/clear, then copy (`Ctrl+C`) or save a PNG to `Pictures\Screenshots` (`Ctrl+S`). Full-screen and active-window capture plus a configurable hotkey are included. |
| **Reminders & timers** | `timer 5m`, `remind me in 20 minutes to stretch`, and scheduled power actions (`shutdown in 30 minutes`, restart, sleep, sign-out, lock, plus `cancel shutdown`). Native Windows notifications. |
| **Windows Settings search** | Type “wifi”, “display”, “bluetooth”, “default apps” and more to jump straight to the right Windows Settings page. |
| **Snippets & Quicklinks** | Reusable snippets with keywords and placeholders, plus custom web shortcuts with `{query}` templates. |
| **Custom commands** | Run your own scripts, `.bat` files, PowerShell snippets or command lines from the launcher by name or keyword. |
| **Window management** | Snap left/right/top/bottom, four quarters, maximize, minimize, center and restore the previous window. Includes a searchable open-window switcher with real app icons. |
| **System & media** | Lock, sleep, restart, shut down, sign out, empty Recycle Bin, toggle dark mode, Task Manager, Terminal, Windows Settings, Flush DNS, plus play/pause, next/previous/stop and volume controls. |
| **Processes** | `ps chrome` shows matching running processes with memory use; end a process after confirmation. |
| **Developer Toolbox** | UUID v4 generator, Base64 encode/decode, SHA digests, JSON formatter, timestamp and color converters, password generator, JWT decoder, case converter and text statistics. |
| **Emoji picker** | 300 curated emojis with category chips, precise name/keyword search, recents and `:query` inline lookup. |
| **Notes** | Local auto-saving notes that are searchable straight from the launcher. |
| **Free updates & diagnostics** | Built-in GitHub Releases check, one-click download + installer handoff, diagnostics panel, local error log, and clipboard backup/restore of settings and saved items. |
| **Personalization & performance** | Dark, light or system theme; five accent colors; configurable launcher, clipboard and screenshot hotkeys; start with Windows; hide-on-blur; opens on the monitor under your mouse. Disk-cached app and file indexes plus event-driven clipboard monitoring for fast startup and lower memory use. |


### Screenshots

| Screenshot editor (`PrintScreen`) | What's new in v0.3.0 |
|---|---|
| ![Screenshot editor](docs/screenshots/screenshot-tool.png) | ![Welcome](docs/screenshots/welcome.png) |

| File preview (`F3`) | Help & shortcuts |
|---|---|
| ![File preview](docs/screenshots/file-preview.png) | ![Help](docs/screenshots/help.png) |

| Launcher search | Clipboard history |
|---|---|
| ![Search](docs/screenshots/search.png) | ![Clipboard](docs/screenshots/clipboard.png) |

| Calculator & conversions | Developer Toolbox |
|---|---|
| ![Calculator](docs/screenshots/calculator.png) | ![Toolbox](docs/screenshots/toolbox.png) |

| Emoji picker | Notes |
|---|---|
| ![Emoji picker](docs/screenshots/emoji.png) | ![Notes](docs/screenshots/notes.png) |

| Settings | Light theme |
|---|---|
| ![Settings](docs/screenshots/settings.png) | ![Light theme](docs/screenshots/settings-light.png) |

## Download & install

1. Download the latest `SpotlightForWindows_*_x64-setup.exe` from [Releases](https://github.com/issacjohn/spotlightforwindows/releases).
2. Run the installer (per-user install, no administrator rights needed).
3. Press **Win + Space** anywhere in Windows to open the launcher.

The installer is currently unsigned, so Windows SmartScreen may show a warning the first time.

### Default hotkey

`Win + Space` opens and hides the launcher. Windows normally uses this shortcut for switching keyboard layouts; SpotlightForWindows captures it while running. If you need layout switching, change the hotkey in **Settings → General** — either record a new combination or type one such as `Alt+Space` and apply it. The clipboard history hotkey defaults to `Alt + Shift + V` and the screenshot hotkey defaults to `PrintScreen`; both can be changed or disabled in the same place.

## Keyboard model

| Keys | Action |
|---|---|
| `Win + Space` | Open or hide SpotlightForWindows |
| `↑` / `↓` | Move through results (or `←` `↑` `↓` `→` in the emoji grid) |
| `Enter` | Run the selected result |
| `Ctrl + Enter` | Run the secondary action (e.g. copy only, reveal in Explorer) |
| `Ctrl + K` | Open the actions panel for the selected result |
| `F3` | Preview the selected file (text, images, PDF) |
| `Alt + Shift + V` | Open clipboard history directly |
| `PrintScreen` | Open the screenshot editor: drag a region, annotate, `Ctrl+C` to copy or `Ctrl+S` to save |
| `?` or `help` | Open the Help & Shortcuts guide |
| `:` prefix | Inline emoji search, e.g. `:rocket` |
| `=` prefix | Force calculator mode for a plain number, e.g. `=42` |
| `Esc` | Clear the search or go back / close the launcher |

## Privacy & data

Everything is stored locally in `%APPDATA%\SpotlightForWindows` (settings, snippets, quicklinks, notes, reminders, clipboard history and clipboard images) and the app/file index caches live in `%LOCALAPPDATA%\SpotlightForWindows\cache`. Clipboard entries that password managers mark as private are skipped. Screenshots stay local ? annotated captures are copied to the clipboard or saved to `Pictures\Screenshots`. There is no account, no analytics and no telemetry.

The only network requests the app makes are:

- **GitHub Releases** when you check for updates (or once a day if automatic checks are enabled).
- **open.er-api.com** when you convert currencies; rates are cached locally for 12 hours.

## Tech stack

- **Tauri 2** desktop shell, tray icon, single-instance guard and NSIS installer
- **Rust** backend: Win32 low-level hotkey hook, Start Menu indexing, real app icons via `IShellItemImageFactory`, file indexing/search, clipboard monitor and paste automation, window enumeration/management, system actions, updates and persistent store
- **React 19 + TypeScript + Vite** frontend
- **Geist** and **Geist Mono** variable fonts bundled locally
- **Lucide** SVG icon set

See [docs/DESIGN.md](docs/DESIGN.md) for the visual system and interaction rules.

## Build from source

Prerequisites: Windows 10/11 x64, Node.js 22+, Rust stable, WebView2 Runtime and the Microsoft C++ build tools (or a compatible GNU Rust toolchain).

```powershell
npm install
npm run tauri:dev      # development build
npm run tauri:build    # production NSIS installer
```

Useful checks:

```powershell
npm test               # unit tests (Vitest)
npm run test:ui        # headless browser UI smoke test (Edge)
npm run screenshots    # regenerate docs/screenshots
```

Project layout:

```text
src/                 React UI, hooks, design tokens and pure libs
src-tauri/           Rust backend, Tauri config, icons and capabilities
assets/              Vector logo and rendered PNGs
scripts/             UI smoke, screenshot and icon scripts
docs/                Design system and README screenshots
```

## Releasing an update

1. Bump the version in `package.json`, `src-tauri/tauri.conf.json` and `src-tauri/Cargo.toml`.
2. Run `npm run tauri:build` to produce `src-tauri/target/release/bundle/nsis/SpotlightForWindows_<version>_x64-setup.exe`.
3. Commit and push, then create a GitHub Release tagged `v<version>` and attach the installer plus a SHA-256 checksum.
4. Installed apps discover the release through **Check for Updates** (or the daily background check), download the installer, close themselves, and open the setup window.

## Known limitations (v0.3.0)

- No AI assistant in this build — intentionally skipped for now.
- No plugin marketplace or public extension SDK yet; custom commands cover scripts and `.exe`/`.bat`/`.ps1` workflows.
- Inline file previews cover text, images and PDFs; Office documents open in their default app.
- File indexing covers the default user folders or your custom folder list and caps at ~90,000 entries. Index changes refresh on a cache TTL, after manual reindex, or when folders change.
- Global text expansion (typing a snippet keyword anywhere) and browser history/bookmark search are not included yet.
- Reminders and timers rely on Windows notifications; enable notifications for SpotlightForWindows in Windows Settings.
- Currency conversion requires an internet connection the first time (then cached).
- Screenshot sharing is local-only: there is no one-click upload/share link like Lightshot. Use **Copy** for the clipboard or **Save** for `Pictures\Screenshots`.
- Code signing is not configured yet, so the installer is unsigned.

## License

MIT © 2026 Issac John. See [LICENSE](LICENSE).

<p align="center"><sub>If this saves you time, you can <a href="https://buymeacoffee.com/issac_john">buy me a coffee</a>.</sub></p>
