# SpotlightForWindows — Design System

## Direction

A premium dark command bar: **obsidian glass, warm spotlight amber, Swiss typography, restrained motion**. The launcher should feel instant and quiet — one strong surface, precise hierarchy, and warm light used only where it guides the eye.

Brand line: **“Everything on your PC, one keystroke away.”**

## Logo

- Files: `assets/logo.svg` (master), `assets/logo.png` (1024 preview), `assets/logo-512.png`, `public/favicon.svg`, generated Windows icons in `src-tauri/icons/`.
- Mark: a rounded obsidian tile with a golden spotlight cone landing on a cream command bar containing a `>` prompt and amber cursor dot. Two small glints keep the direction playful without clutter.
- Checked at 1024 px, 256 px, 64 px and 32 px. The cone starts directly under the lamp; no text in the mark so it stays legible in the taskbar and tray.
- Do not recolor the tile, remove the beam, or place tiny text in the mark.

## Color tokens

Defined in `src/styles.css`; all colors derive from semantic variables so dark/light and accents stay consistent.

| Role | Dark | Light |
|---|---|---|
| Window background | `#171925 → #0c0d13` | `#fffdf8 → #f3ece0` |
| Primary text | `#f4f4f7` | `#1e1a13` |
| Secondary text | `#b4b5c4` | `#5b5345` |
| Muted text | `#7f8194` | `#8b8170` |
| Border | `rgba(255,255,255,.08)` | `rgba(40,30,10,.10)` |
| Card surface | `rgba(255,255,255,.035)` | `rgba(255,253,248,.78)` |
| Preview panel | `rgba(0,0,0,.17)` | `rgba(255,255,255,.5)` |
| Accent (default) | `#ffb62e` | `#e39a00` |

Accent themes: **Spotlight Amber**, **Ultra Violet** (`#a78bfa`), **Mint** (`#5eead4`), **Sky** (`#6cb6ff`), **Rose** (`#fb7da3`). Each has a matching `--accent-soft`, `--accent-border`, `--accent-strong` and `--accent-ink` (dark ink on accent fills) so contrast stays high in both themes.

Semantic status colors: danger `#ff6b6b` / `#c0392b` with a 12% tint, success `#5ee0a0` / `#138a5b`.

## Typography

- **UI & headings:** Geist Variable (bundled via `@fontsource-variable/geist`).
- **Code, hashes, paths, clipboard previews:** Geist Mono Variable.
- Search input 19 px / weight 450 / tight tracking; result titles 13 px / 520; subtitles 11 px / muted; section labels 10 px uppercase with 0.085em tracking; preview result numbers 24–26 px / 650.
- No display fonts, no script fonts, no more than three type sizes in one component.

## Layout

- **Window:** 860 × 600 launcher; 920 × 620 for Toolbox and Notes; 1000 × 660 for Settings. Frameless, transparent outer margin (12 px) for shadow, 20 px shell radius, 1 px inner border.
- **Launcher:** 60 px search bar → grid (`1fr` results / `264px` preview) → 36 px footer.
- **Lists:** result row height ≥ 46 px, 12 px radius; selected row uses accent-tinted gradient, accent border and a 2 px inset accent bar.
- **Sub-views:** shared header (back button + icon + title/subtitle + actions), optional search field, list + preview grid (`252 px` sidebar). Notes uses a 234 px sidebar; Toolbox uses a 212 px tool rail.
- **Spacing:** 4/8/12/16/24 px rhythm. Cards use 14 px radius and 10–16 px padding.

## Iconography & imagery

- All interface icons are Lucide SVG strokes (`lucide-react`), 14–18 px in controls, 34 px inside 10 px glyph tiles.
- App, file, folder and window results show real Windows icons resolved lazily from the shell (`SHCreateItemFromParsingName` → `IShellItemImageFactory`, 64 px PNG) with a bounded in-memory cache. Deterministic monogram/category glyphs appear instantly while an icon loads and stay as the fallback.
- Emoji glyphs appear only as **content** in the Emoji Picker and emoji previews — never as structural UI icons.
- One illustration exists: the logo mark. No stock art, no clip-art, no emoji bullets.

## Motion

- Shell entrance: opacity + 0.985 scale + 7 px rise, 220 ms ease-out.
- Hover/pressed feedback: 120–160 ms transitions on background, border and color; no layout-shifting transforms on rows.
- Action panel, modal and toast use short 150–200 ms fades/rises.
- Everything respects `prefers-reduced-motion: reduce` (all durations reduced to 0.01 ms).
- No infinite ambient animation besides the loading logo pulse and the “recording shortcut” border pulse.

## Interaction & keyboard rules

- The launcher input always owns focus; result rows use `role="option"` and `onMouseDown` prevention so clicking never steals typing focus.
- `↑`/`↓` wrap through results; selected rows scroll into view with `block: "nearest"`.
- `Enter` runs primary, `Ctrl+Enter` secondary, `Ctrl+K` opens the actions panel; `Esc` unwinds one layer at a time (action panel → clear query → hide window; sub-view → launcher).
- Destructive actions always show a modal confirm, defaulting focus to **Cancel**.
- Modals set `data-modal-open`; background keyboard handlers ignore input while a modal is open.
- Disabled buttons never pretend to be clickable; toggles use `role="switch"` + `aria-checked`.

## Accessibility checklist

- [x] Text contrast ≥ 4.5:1 for body and muted text in dark and light themes.
- [x] Visible focus rings on buttons using `--accent`.
- [x] Every icon-only button has an `aria-label` and tooltip.
- [x] Lists and grids use `role="listbox"` / `role="option"` with `aria-selected`.
- [x] Color is never the only signal (selected rows add border/inset bar; errors include text + icon).
- [x] Reduced-motion support.
- [x] Keyboard alternatives for every drag/pointer-only interaction (there are none required for core actions).
- [x] Dialogs use `role="alertdialog"`, trap initial focus on Cancel and close on `Esc`.
- [x] Native inputs are labelled with visible labels or `aria-label`.
- [x] Fixed footer never overlaps focused rows; scrollable panes are separate from the footer.

## Self-critique log

1. First logo draft left a small gap between the lamp and the beam apex — fixed by moving the beam to `y=184`.
2. Emoji preview originally used a rounded radial-glow tile behind the glyph that read as a box at small sizes — replaced with a clean drop shadow.
3. Emoji search originally used generic subsequence matching, so `:rocket` also surfaced *counterclockwise arrows button* — replaced with precise substring/prefix scoring (`emojiScore`) plus recents boost.
4. Window startup could hide itself when focus bounced during launch — added a show guard and focus-flicker window, plus `AttachThreadInput`-based foreground confirmation.
5. Snackbar/toast only lives 2.3 s and sits above the footer, keeping the preview pane clear of transient UI.
6. Search precision: pure scattered-subsequence matches made apps/commands/windows noisy, and loose Rust file subsequences surfaced unrelated downloads above exact commands. App/command/snippet/quicklink/window matches now require a real substring/prefix hit, file tokens are scored by name boundaries and path matches, and command sections are ordered by their best match.
7. Update checks originally let `curl.exe` flash a console which stole focus and hid the launcher. All background helper processes now run with `CREATE_NO_WINDOW`, and update installation hands off after the app exits so the installer never races a running instance.
8. Win+Space reliability: if an external keyboard helper (e.g. an AutoHotkey Win→Ctrl remap) advertises ownership via `%APPDATA%\SpotlightForWindows\external-hotkey.txt`, the app lets that helper toggle it through `--toggle`. This prevents competing hooks, stuck modifier state, accidental plain-Space triggers, and layout switches.
9. App results originally showed monogram letter tiles even for well-known apps, which read as placeholders rather than a native launcher. App icons are now resolved lazily from the Windows shell at 64 px with a per-session cache, keeping the monogram tile as the loading/error fallback. Shell bitmaps turned out to use straight alpha (anti-aliased edges have colour channels brighter than alpha), so conversion swaps BGRA to RGBA without un-premultiplying, which would have blown out icon edges.
10. The footer support link was originally a 24 px icon-only button at 72% opacity, which was too easy to miss. It is now a labeled accent-tinted pill (`Buy me a coffee`) with the coffee icon, and it stays compact enough to fit beside the keyboard hints at 860 px in both themes. The labeled button in Settings -> About remains.
11. v0.2.0 surface pass: modal previews and the welcome tour use a shared `ModalShell` (focus moves inside on open, Tab is trapped, Escape closes, focus returns to the opener) so larger dialogs stay keyboard-safe. Help & Shortcuts, Diagnostics and the What's New tour reuse existing card, chip, kbd and accent tokens instead of introducing a second visual language.
12. Discoverability was the biggest UX gap: powerful features were invisible behind syntax. The `?` query, Help view, welcome/What's New tour and the visible labeled footer support pill now explain hotkeys, prefixes and previews at the moment they are useful.
13. Clipboard privacy: the monitor is event-driven via the clipboard sequence number instead of polling content every 420 ms, skips data marked with Windows exclusion formats or `CanIncludeInClipboardHistory=0`, and only decodes images when the clipboard actually changes.
14. Performance & memory: app and file indexes persist to disk caches (the file index uses a compact binary format with a 6-hour TTL), searches select a top-K heap and clone only final hits, and icon/image caches are bounded. File index entries store interned lowercase names/paths in boxed strings to reduce per-entry allocation overhead.
15. v0.3.0 screenshot overlay (Lightshot-style): full-screen dim with a bright selection, pixel magnifier loupe while choosing, live dimensions badge, and a floating glass toolbar anchored below the selection (flipping above when near the bottom edge). Pencil, line, arrow, rectangle, ellipse, highlighter, text and pixelate tools share six colors, undo and clear. Coordinates stay in image space so export is crisp and DPI-safe.
16. PrintScreen reliability: Windows Snipping Tool intercepts PrintScreen before RegisterHotKey, so the screenshot shortcut uses the low-level keyboard hook and swallows the key. Copy/save go through Rust (`arboard` clipboard + PNG encoder) to avoid browser clipboard permissions and to support large captures.
