# JustPinIt

Lightweight, open-source desktop sticky notes built with **Rust + Tauri v2 + Vanilla TypeScript**. Pin **text, code snippets, images, local videos, or web/YouTube embeds** anywhere on your screen — always on top of your apps.

## Features

- **Pin Anything**: Text, Code (with Tab support + 1-click Copy), Image (drag & drop or `Ctrl+V` paste from clipboard), Local Video (loop & mute controls), and Embed URLs (YouTube auto-embed & mini web views).
- **Always on Top**: Keep any note floating over full-screen or active apps.
- **Exact Window Size**: Set exact `Width × Height` in pixels, lock aspect ratio, or click quick presets (`320×240`, `480×270`, `640×360`, `400×400`).
- **Opacity & Ghost Mode (Click-Through)**: Make notes translucent and let mouse clicks pass straight through to the app underneath.
- **Minimalist Fullscreen Pin (`⛶`)**: Hide the note toolbar completely for an edge-to-edge floating pin; hover the top-right corner and click `⋯` anytime to reopen the toolbar.
- **Start on Startup**: Launch quietly to the System Tray on OS login and restore all active pins without white-flash windows.
- **Roll-Up / Collapse**: Double-click any note header (or click `▾`) to fold it into a compact bar.
- **Notes Hub**: Search, filter by type, show/hide, un-ghost, and manage all your pinned notes in one place.
- **System Tray & Global Shortcuts**:
  - `Ctrl+Shift+N` — Create a new sticky note
  - `Ctrl+Shift+H` — Show / hide all pinned notes
  - `Ctrl+Shift+G` — Toggle Ghost (click-through) mode on/off
- **Offline-First & Local Persistence**: Bundled local font (`Plus Jakarta Sans`), zero telemetry, and all notes, positions, sizes, and pasted images are saved locally in your OS app data folder.

## Development

### Prerequisites

- [Rust](https://rustup.rs/) (stable)
- [Node.js](https://nodejs.org/) (v18+)
- On Windows: WebView2 (pre-installed on Windows 10/11)

### Run locally

```bash
npm install
npm run tauri dev
```

### Build release binary

```bash
npm run tauri build
```

## License

[MIT](./LICENSE)
