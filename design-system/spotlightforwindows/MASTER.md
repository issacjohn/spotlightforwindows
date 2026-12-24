# Design System — SpotlightForWindows (Master)

## Direction
Premium dark command bar: obsidian glass, warm spotlight amber, Swiss typography, restrained motion.
Tagline: "Everything on your PC, one keystroke away."

## Pattern
- Keyboard-first launcher: 860×600 frameless rounded shell (12px transparent margin, 20px radius).
- Top search bar (60px) → two-pane body (results `1fr` / preview `264px`) → 36px footer.
- Sub-views: shared header, list + 252px preview; Settings 1000×660 with 182px nav; Notes 920×620; Toolbox 920×620 with 212px tool rail.

## Colors (CSS variables in src/styles.css)
- Dark: bg `#171925 → #0c0d13`, text `#f4f4f7`, secondary `#b4b5c4`, muted `#7f8194`, border `rgba(255,255,255,.08)`, preview `rgba(0,0,0,.17)`.
- Light: bg `#fffdf8 → #f3ece0`, text `#1e1a13`, secondary `#5b5345`, muted `#8b8170`, border `rgba(40,30,10,.10)`.
- Accent: amber `#ffb62e` (default), violet `#a78bfa`, mint `#5eead4`, sky `#6cb6ff`, rose `#fb7da3`.
- Every accent defines `--accent`, `--accent-strong`, `--accent-soft`, `--accent-border`, `--accent-ink`.
- Danger `#ff6b6b` / `#c0392b`; success `#5ee0a0` / `#138a5b`.

## Typography
- UI: Geist Variable (bundled). Code/paths/hashes: Geist Mono Variable.
- Search 19px/450, titles 13px/520, subtitles 11px muted, section labels 10px uppercase 0.085em, result numbers 24–26px/650.

## Components
- Result rows: ≥46px tall, 12px radius; selected = accent-tinted gradient + accent border + 2px inset accent bar.
- Icon tiles: 34px rounded 10px, Lucide SVG strokes; app results use colored monogram tiles.
- Buttons: 34px (small 28px), 10px radius; primary = accent fill with `--accent-ink`; ghost = border-only; danger = red fill/ghost.
- Toggles 38×22px with `role="switch"`; modals use `alertdialog`, focus Cancel, backdrop blur.
- Cards: 14px radius, `--card-bg`, 10–16px padding, `--border` 1px.

## Motion
- Shell entrance 220ms scale/rise; hovers 120–160ms; modals/toasts 150–200ms.
- Honor `prefers-reduced-motion: reduce`.

## Logo
- `assets/logo.svg`: obsidian rounded tile, golden spotlight cone, cream command bar with `>_` prompt and amber dot plus two glints. No text inside mark; verified at 1024, 256, 64, 32px.

## Avoid
- Emoji as structural icons, excessive glass/3D, complex shadows, more than one accent glow, layout-shifting hover states, untranslated error text.

See `docs/DESIGN.md` for the full checklist and self-critique log.
