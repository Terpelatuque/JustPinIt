<p align="center">
  <img src="docs/assets/banner.png" alt="JustPinIt — Pin anything on your screen" width="100%" />
</p>

<h1 align="center">JustPinIt</h1>

<p align="center">
  Lightweight, offline-first desktop sticky notes built with <b>Rust + Tauri v2 + Vanilla TypeScript</b>.<br/>
  Pin <b>text, code snippets, images, local videos, or web/YouTube embeds</b> always on top of your screen.
</p>

---

## Screenshots

### Main Pinboard Hub
Search, filter by pin type, toggle **Start on Startup**, manage Ghost mode, or launch new pins from the floating glass dock.

<p align="center">
  <img src="docs/assets/hub.png" alt="JustPinIt Main Pinboard Hub" width="380" />
</p>

### Floating Sticky Notes
Each note is a frameless, always-on-top window with exact pixel sizing (`W × H`), opacity & click-through Ghost mode, and a minimalist chromeless fullscreen toggle (`⛶` / `⋯`).

<p align="center">
  <img src="docs/assets/notes.png" alt="JustPinIt Floating Sticky Notes" width="100%" />
</p>

---

## Features

- **Pin Anything**: Text, Code (Tab indent + 1-click Copy), Image (drag & drop or `Ctrl+V` clipboard paste), Local Video (loop & mute controls), and Embed URLs (YouTube auto-embed & mini web views).
- **Always on Top**: Keep any note floating cleanly over active apps.
- **Minimalist Fullscreen Pin (`⛶`)**: Hide the note toolbar completely for an edge-to-edge floating pin; hover the top-right corner and click `⋯` anytime to reopen it.
- **Exact Window Size (`📐`)**: Set exact `Width × Height` in pixels, lock aspect ratio, or click quick presets (`320×240`, `480×270`, `640×360`, `400×400`).
- **Opacity & Ghost Mode (`🎨`)**: Make notes translucent and let mouse clicks pass straight through to apps underneath.
- **Roll-Up / Collapse**: Double-click any note header (or click `▾`) to fold it into a compact bar.
- **Start on Startup**: Launch quietly into the System Tray on OS login and restore active pins with zero white-flash startup.
- **System Tray & Global Shortcuts**:
  - `Ctrl+Shift+N` — Create a new sticky note
  - `Ctrl+Shift+H` — Show / hide all pinned notes
  - `Ctrl+Shift+G` — Toggle Ghost (click-through) mode on/off
- **100% Offline-First**: Bundled local font (`Plus Jakarta Sans`), zero telemetry, and local JSON + media storage in your OS app data directory.

---

## Portable Usage (Windows — No Installer Needed)

Download the latest portable ZIP from **Releases**, extract anywhere, and run:
- `JustPinIt.exe` — launches immediately with no installation.
- `Add to Start Menu.cmd` — optional 1-click helper to add (or remove) **JustPinIt** in your Windows Start Menu.

---

## Development

### Prerequisites

- [Rust](https://rustup.rs/) (stable)
- [Node.js](https://nodejs.org/) (v18+)
- Windows 10/11 (WebView2 pre-installed)

### Run locally

```bash
npm install
npm run tauri dev
```

### Build standalone portable app

```bash
npm run build:portable
```

Output is generated in `portable/` (`JustPinIt.exe` + `Add to Start Menu.cmd`).

### Build MSI / NSIS installers

```bash
npm run tauri build
```

---

## License

[MIT](./LICENSE)
