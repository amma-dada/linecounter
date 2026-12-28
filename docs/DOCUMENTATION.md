# LineCounter — Settings & Documentation Guide

Complete reference for **LineCounter 1.0.0** — reorganized to match the in-app **Settings & Guide** hub (open the gear button in the top-right header).

---

## Table of Contents

1. [Settings & Counting Rules](#1-settings--counting-rules)
2. [Single File Inspector](#2-single-file-inspector)
3. [Visual Preview & Binary / Media Inspector](#3-visual-preview--binary--media-inspector)
4. [Batch Scanner & Live Paste](#4-batch-scanner--live-paste)
5. [Keyboard Shortcuts & Terminal CLI](#5-keyboard-shortcuts--terminal-cli)
6. [Project Architecture](#6-project-architecture)

---

## 1. Settings & Counting Rules

Every setting in the in-app **Settings** panel syncs live with the main toolbar and persists locally in `localStorage`.

### Counting Rules

| Setting | Default | Description | CLI Equivalent |
| :--- | :---: | :--- | :--- |
| **Whitespace as Empty** | **ON** | Lines containing only spaces or tabs count as empty lines (tracked separately from pure `\n` empty lines). Turn **OFF** to count them as content lines. | `--strict-empty` (turns OFF) |
| **Editor Trailing Newline** | **OFF** | Includes a trailing empty line when a file ends with a newline (`\n` / `\r\n`), matching editors such as VS Code. | `--editor-mode` |
| **Recursive Subdirectories** | **ON** | Scans all nested subdirectories during Batch Scanner runs. Turn **OFF** for top-level files only. | `--no-recursive` |

### Appearance & Typography

| Theme | Icon | Highlight | Description |
| :--- | :--- | :--- | :--- |
| **Obsidian** | Crystal outline | Indigo | Signature deep navy-indigo dark theme (default). |
| **Light** | Sun outline | Clean light | Crisp cool-white palette with neutral gray surfaces and blue accents. |
| **Dark** | Crescent moon outline | Graphite dark | Deep neutral charcoal-graphite palette with crisp blue accents. |
| **System** | Computer monitor outline | Follows OS | Syncs live with OS `prefers-color-scheme` (uses Dark or Light tokens and highlights). |

All UI icons follow a single unified monochrome outline style (`currentColor`, `1.8px` stroke) so they adapt cleanly to every theme.

- **Code Font Size**: Adjustable from `11px` to `22px` (default `13.6px` / `100%`) using `A-`, `A+`, `Reset`, or `Ctrl+-` / `Ctrl+=` / `Ctrl+0`.
- **Soft Line Wrap**: Toggles wrapping for long lines in both the viewer and editor (`Ctrl+W`).

### Batch Scanner Defaults
- **Hide Binary Files** *(default: OFF)* — Excludes binary/media files from batch tables, totals, and exports.
- **Custom Ignore Patterns** — Comma-separated globs or folder/file names skipped during scans (e.g., `*.min.js, vendor`).

### Local Storage & Reset
All settings remain on your device (zero telemetry or network calls):
- `linecounter_prefs_v1` — Counting rules, theme, wrap, zoom, hide binary, custom ignores.
- `linecounter_recent_files_v1` — Recently opened files.
- `linecounter_recent_folders_v1` — Recently scanned folders.

Use **Clear Recent History** or **Reset All Settings** inside **Settings → Storage & Reset** at any time.

---

## 2. Single File Inspector

### Opening Files & Metrics
- **Open**: Click **Browse Files** (`Ctrl+O`), enter a path and press `Enter`, drag & drop anywhere on the window, click a **Recent Files** chip, or pass paths on launch.
- **4 Metric Cards**:
  - **Total Lines** — All lines per active Counting Rules.
  - **Empty Lines** — Total + % + `Pure • Whitespace` breakdown (click to jump to next empty line).
  - **Content Lines** — Total + % + `Code • Comments` breakdown.
  - **File Stats** — Language, line ending (`LF`, `CRLF`, `CR`, `Mixed`, or `Binary`), size, words, chars, **Max** (click to jump to longest line), and **Avg** length.
- **Composition Bar**: Color-coded bar showing percentages for Code, Comments, Pure Empty, and Whitespace-Only lines.

### Filtering & Navigation
- Filter pills: `All Lines`, `Empty Only`, `Content Only`, and live `Filter lines…` search box.
- Navigation: `Go to` (`Ctrl+G`), `Prev Empty` (`Alt+Shift+E`), `Next Empty` (`Alt+E`), and click any line number to copy `file:line`.

### Find, Replace & In-App Editor
- **Find & Replace** (`Ctrl+F` / `Ctrl+H`): `Aa` (Match Case), `.*` (Regex), `Prev/Next` (`Shift+Enter` / `Enter`), Replace One, Replace All.
- **In-App Editor** (`Ctrl+E`): Synchronized line-number gutter, `Save` (`Ctrl+S`), `Revert`, and unsaved-changes confirmation guard.

### Viewer Controls, Transforms & Exports
- **Watch**: Auto-reloads when the file changes on disk.
- **Wrap** (`Ctrl+W`), **Reload** (`Ctrl+R`), and **Zoom** (`A-` / `A+`).
- **Tools Menu (`Tools ▾`)**: Strip Empty Lines, Collapse Blank Lines, Trim Trailing Spaces, Remove Duplicate Lines, Convert Endings to `LF` (`\n`), Convert Endings to `CRLF` (`\r\n`).
- **Exports**: `Cleaned` (copies without empty lines), `Copy Summary`, and `Markdown`.

---

## 3. Visual Preview & Binary / Media Inspector

### Visual Preview (`Preview`)
Enabled automatically for:
- **Markdown** (`.md`, `.markdown`)
- **SVG** (`.svg`)
- **Mermaid** (`.mmd`, `.mermaid`)
- **Excalidraw** (`.excalidraw`)
- **Draw.io** (`.drawio`)

### Binary & Media Inspector
For images, audio, video, PDFs, archives, and raw binaries:
- Inline offline preview for supported media and PDFs (up to `25 MB`).
- **SHA-256 Digest**, **Magic Bytes** (hex header), MIME type, and **Shannon Entropy** (`0.00–8.00` bits/byte).
- Format-specific parsed metadata (dimensions, duration, codecs, PDF encryption flag, etc.).
- **Hex Dump** (first `4 KB` / 4,096 bytes) and **Printable Strings** (up to `250` strings of length ≥ 4 scanned from the first `2 MB`).

---

## 4. Batch Scanner & Live Paste

### Batch & Directory Scanner
- **Inputs**: `Choose Files…`, `Choose Folder` (`Ctrl+Shift+O`), path box + `Scan Path`, `Refresh` (`Ctrl+R`), recent folder chips.
- **Filtering**: Live search (`Ctrl+F`), extension quick-pills, language breakdown chips, **Hide Binary**, and **Custom Ignore Patterns**.
- **Built-in Ignored Directories (18)**:
  ```text
  .git          .svn          .hg           node_modules   target         build
  dist          .next         .nuxt         .venv          venv           __pycache__
  .mypy_cache   .pytest_cache .idea         .vscode        .tox           .cache
  ```
  > The root directory you explicitly select is **never** skipped, even if named `build` or `dist`.
- **Sorting, Inspection & Exports**: Click column headers to sort; click any row to inspect (`Esc` returns); export filtered/sorted results with `Copy Markdown`, `Download CSV`, or `Export JSON`.

### Live Paste Counter
- Real-time counts for Total, Empty (`Pure • Whitespace`), Content, Words/Chars, and detected line ending.
- Actions: `Paste Clipboard`, `Copy Cleaned`, `Copy Summary`, `Clear`, and `Tools ▾` (Strip Empty, Collapse Blank, Trim Trailing Spaces, Remove Duplicate Lines, `Sort Lines A → Z`).

---

## 5. Keyboard Shortcuts & Terminal CLI

### Shortcuts

| Category | Shortcut | Action |
| :--- | :--- | :--- |
| Navigation | `Ctrl + 1 / 2 / 3` | Switch tabs (Single File, Batch, Live Paste) |
| Navigation | `Ctrl + O` / `Ctrl + Shift + O` | Browse Files / Folder |
| Navigation | `Ctrl + G` | Focus Go to Line |
| Navigation | `Alt + E` / `Alt + Shift + E` | Next / Previous Empty Line |
| Navigation | `Click Line #` | Copy `file:line` reference |
| Editing | `Ctrl + E` / `Ctrl + S` | Toggle Editor / Save File |
| Search | `Ctrl + F` / `Ctrl + H` | Find (Filter Batch / Hub Search) / Find & Replace |
| Viewer | `Ctrl + R` / `Ctrl + W` | Reload (or Refresh Batch) / Toggle Wrap |
| Viewer | `Ctrl + =` / `-` / `0` | Zoom In / Out / Reset |
| Dialogs | `Ctrl + ,` / `F1` | Open Settings / Open Guide |
| General | `Enter` / `Esc` | Inspect Path or Go / Close Dialog or Return to Batch |

### CLI Reference

```bash
linecounter <file-or-dir|-> [OPTIONS]
```

| Flag | Description |
| :--- | :--- |
| `--no-recursive` | Scan only top-level files of a directory |
| `--editor-mode` | Count trailing empty line after final newline |
| `--strict-empty` | Treat whitespace-only lines as content lines |
| `--json` | Emit structured JSON output |
| `-h`, `--help` | Show usage help |
| `-V`, `--version` | Show version information |

---

## 6. Project Architecture

```text
linecounter/
├── Cargo.toml                  # Root CLI & library crate manifest
├── src/
│   ├── lib.rs                  # Exposes `pub mod counter`
│   ├── main.rs                 # Terminal CLI entrypoint
│   └── counter/
│       ├── mod.rs              # Module exports & unit tests
│       ├── types.rs            # Shared data structures & size formatting
│       ├── languages.rs        # Language detection, binary checks & comment tracker
│       ├── engine.rs           # Core line counting engine
│       ├── scanner.rs          # Parallel directory scanner & DEFAULT_IGNORED_DIRS
│       └── binary.rs           # SHA-256, entropy, metadata, hex dump & strings
├── src-tauri/
│   ├── Cargo.toml              # Tauri desktop manifest
│   ├── tauri.conf.json         # Window, bundle & CSP configuration
│   └── src/
│       ├── main.rs             # Tauri app bootstrap & drag-drop events
│       ├── env.rs              # Linux WebKitGTK/GTK portal & icon setup
│       └── commands.rs         # All 15 IPC command handlers
├── ui/
│   ├── index.html              # Semantic layout & native dialogs (no inline JS)
│   ├── css/
│   │   ├── themes.css          # Tokens, 4 themes, theme icons, reset & scrollbars
│   │   ├── layout.css          # Header, tabs, popovers, rules strip & dropzones
│   │   ├── single-file.css     # Single file inspector, viewer, find bar & editor
│   │   ├── inspectors.css      # Binary/media inspector & diagram preview styles
│   │   ├── batch-paste.css     # Live paste & batch scanner table styles
│   │   └── dialogs.css         # Native dialogs, Settings & Guide hub, Connect cards
│   └── js/
│       ├── state.js            # Shared constants, state & DOM utilities
│       ├── preferences.js      # Themes, zoom, localStorage persistence & recents
│       ├── bridge.js           # Tauri IPC, pickers, DnD & client-side fallback
│       ├── ui-chrome.js        # Tabs, popovers, dialogs & interactive Settings & Guide
│       ├── single-file.js      # Single file inspector, viewer, editor, find & tools
│       ├── inspectors.js       # Binary/media & visual diagram/Markdown renderers
│       ├── batch-paste.js      # Live paste, batch scanner, sorting & exports
│       └── main.js             # Event binding, Tauri listeners & bootstrap
├── docs/
│   └── DOCUMENTATION.md        # This guide
├── flatpak/                    # Flatpak manifest & offline local build script
└── .github/workflows/build.yml # Multi-platform CI (Linux & Windows)
```
