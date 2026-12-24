<p align="center">
  <img src="assets/logo.png" width="112" alt="SpotlightForWindows logo" />
</p>

<h1 align="center">SpotlightForWindows</h1>

<p align="center"><strong>Everything on your PC, one keystroke away.</strong><br/>
A blazing-fast, completely free Spotlight / Raycast-style command bar for Windows.</p>

<p align="center">100% free · Open source (MIT) · Local-first · No account · No telemetry</p>

---

SpotlightForWindows brings a modern keyboard-first launcher to Windows 10 and 11. Press one hotkey and launch apps, find files, calculate, convert units, manage windows, paste clipboard history and snippets, use developer tools, pick emojis, write quick notes, or trigger system actions — without paying for a subscription.

![SpotlightForWindows home screen](docs/screenshots/home.png)

## Features

| Area | What you get |
|---|---|
| **App launcher** | Every Start Menu app (Win32 and UWP) with its real Windows icon, recents and usage-aware ranking. |
| **File search** | Fast local index of Desktop, Documents, Downloads, Pictures, Music and Videos. Open files/folders, reveal in Explorer, or copy the path. |
| **Calculator & conversions** | Full expression calculator (`2^3^2`, `sqrt(16)`, percentages), length/mass/temperature/data/speed/time/area/volume/energy/pressure/power/angle/frequency units, and live currency conversion with a 12-hour local cache. |
| **Inline smarts** | Typing `#FFB62E` shows a live color breakdown; 10-digit Unix timestamps convert instantly. |
| **Clipboard history** | Automatic local text clipboard history with search, pin, delete, clear unpinned, paste or copy-only. |
| **Snippets** | Reusable text blocks with optional keywords and `{date}`, `{time}`, `{datetime}`, `{clipboard}` placeholders. |
| **Quicklinks** | Custom search shortcuts with keywords and `{query}` templates (Google, YouTube, GitHub, Wikipedia, Maps and Translate are included by default). |
| **Window management** | Snap left/right/top/bottom, four quarters, maximize, minimize, center and restore the previous window. Includes a searchable open-window switcher. |
| **System actions** | Lock, sleep, restart, shut down, sign out, empty Recycle Bin, toggle dark mode, Task Manager, Terminal, Windows Settings, Control Panel, Startup folder, Show Desktop, Flush DNS and screenshot overlay. |
| **Developer Toolbox** | UUID v4 generator, Base64 encode/decode, SHA-1/SHA-256/SHA-384/SHA-512 hashes, JSON format/minify, timestamp converter, color converter, password generator, JWT decoder, case converter and text statistics. |
| **Emoji picker** | 300 curated emojis with category chips, precise name/keyword search, recents and `:query` inline lookup. |
| **Notes** | Local auto-saving notes that are searchable straight from the launcher. |
| **Free updates** | Built-in GitHub Releases update check (daily in the background or manual), release notes and one-click download + installer launch. |
| **Personalization** | Dark, light or system theme; five accent colors; configurable global hotkey; start with Windows; hide-on-blur; paste or copy-only behavior. |

### Screenshots

| Search | Calculator & conversions |
|---|---|
| ![Search](docs/screenshots/search.png) | ![Calculator](docs/screenshots/calculator.png) |

| Clipboard history | Developer Toolbox |
|---|---|
| ![Clipboard](docs/screenshots/clipboard.png) | ![Toolbox](docs/screenshots/toolbox.png) |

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

`Win + Space` opens and hides the launcher. Windows normally uses this shortcut for switching keyboard layouts; SpotlightForWindows captures it while running. If you need layout switching, change the hotkey in **Settings → General** — either record a new combination or type one such as `Alt+Space` and apply it.

## Keyboard model

| Keys | Action |
|---|---|
| `Win + Space` | Open or hide SpotlightForWindows |
| `↑` / `↓` | Move through results (or `←` `↑` `↓` `→` in the emoji grid) |
| `Enter` | Run the selected result |
| `Ctrl + Enter` | Run the secondary action (e.g. copy only, reveal in Explorer) |
| `Ctrl + K` | Open the actions panel for the selected result |
| `:` prefix | Inline emoji search, e.g. `:rocket` |
| `=` prefix | Force calculator mode for a plain number, e.g. `=42` |
| `Esc` | Clear the search or go back / close the launcher |

## Privacy & data

Everything is stored locally in `%APPDATA%\SpotlightForWindows` (settings, snippets, quicklinks, notes and clipboard history). There is no account, no analytics and no telemetry.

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

## Known limitations (V1)

- No AI assistant in this build — intentionally skipped for now.
- No plugin marketplace or third-party extension SDK yet.
- Clipboard history stores text only (not images or files).
- File indexing covers the standard user folders and caps at ~90,000 entries.
- Currency conversion requires an internet connection the first time (then cached).
- Code signing is not configured yet, so the installer is unsigned.

## License

MIT © 2026 Issac John. See [LICENSE](LICENSE).

<p align="center"><sub>If this saves you time, you can <a href="https://buymeacoffee.com/issac_john">buy me a coffee</a>.</sub></p>
