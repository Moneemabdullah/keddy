# Keddy

**Your voice. Without the noise.**

A lightweight, privacy-focused Chrome extension for real-time microphone noise suppression using RNNoise compiled to WebAssembly. Keddy processes audio locally on your device — nothing is recorded, uploaded, or shared.

![Keddy placeholder](docs/assets/placeholder.svg)

---

## Table of Contents

- [Features](#features)
- [Technology Stack](#technology-stack)
- [Architecture Overview](#architecture-overview)
- [Installation](#installation)
- [Development Setup](#development-setup)
- [Build Instructions](#build-instructions)
- [How to Load the Unpacked Chrome Extension](#how-to-load-the-unpacked-chrome-extension)
- [How to Use Keddy](#how-to-use-keddy)
- [Current Limitations](#current-limitations)
- [Roadmap](#roadmap)
- [Documentation](#documentation)

---

## Features

- **Real-time noise cancellation** powered by RNNoise AI
- **Hear myself** — hear the processed output in real time
- **100% local & private** — your audio stays on your device
- **Lightweight & fast** — low CPU usage, high performance
- **Microphone device selection** — choose your input device
- **Start/Stop control** — enable noise cancellation when you need it
- **Input/output level meters** — see raw vs processed audio levels
- **Persistent settings** — preferences saved across sessions
- **Website integration (Phase 3)** — route processed microphone audio to Google Meet and Zoom in the browser
- **Desktop apps on Linux** — use the optional "Keddy Microphone" in Zoom and other apps
- **Self-healing** — reconnects if the microphone stops during a call
- **Content script bridge** — ISOLATED + MAIN world architecture for getUserMedia interception

---

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Language | JavaScript (ES modules) |
| Build Tool | Vite |
| Noise Suppression | RNNoise (via `@sapphi-red/web-noise-suppressor@0.4.2`) |
| Audio Processing | Web Audio API, AudioWorklet |
| Audio Format | WebAssembly (WASM) |
| Extension | Chrome Manifest V3 |
| Styles | CSS (no CSS framework) |
| Package Manager | pnpm |

---

## Architecture Overview

Keddy uses a three-part architecture to work within Chrome Extension Manifest V3 constraints:

1. **Background Service Worker** — Extension lifecycle, message coordination, offscreen document management. Lightweight and recoverable — does not host audio processing.

2. **Offscreen Document** — Hosts the Web Audio API, AudioWorklet, and RNNoise WASM engine. Owns all audio-processing state including `AudioContext`, microphone stream, analysers, and monitor playback (standalone mode).

3. **Popup UI** — User-facing controls: Start/Stop, microphone selection, input/output meters, monitoring toggle. Communicates with the offscreen document via the background service worker.

4. **Content Scripts (Phase 3 Integration)** — Two-part bridge for website integration:
   - **ISOLATED-world content script** — Validates messages, bridges to background via `chrome.runtime`
   - **MAIN-world integration script** — Monkey-patches `getUserMedia` on supported meeting sites, routes audio through RNNoise processing

Communication flow:
```
Popup → Background Service Worker → Offscreen Document (Audio Engine)
Popup ← Background Service Worker ← Offscreen Document (Meter updates, status)
Website → MAIN-world script → ISOLATED content script → Background → Offscreen
Website ← MAIN-world script ← ISOLATED content script ← Background
```

See `docs/ARCHITECTURE.md` for complete architecture details.

---

## Installation

### Prerequisites

- Node.js 20.19+ or 22.12+
- pnpm (recommended) or npm
- Chrome/Chromium browser (Manifest V3 support)
- Microphone (for testing audio processing)

### Install Dependencies

```bash
# From the project root
pnpm install
```

This installs dependencies for both the root package and the extension workspace.

---

## Development Setup

```bash
# Clone or open the project
cd /path/to/keddy

# Install dependencies
pnpm install

# Root package (Phase 1 web app)
pnpm dev          # Start Vite dev server (http://localhost:5173)
pnpm build        # Build Phase 1 production app
pnpm preview      # Preview Phase 1 production build

# Extension package (Phase 2 Chrome extension)
cd extension
pnpm build:ext    # Build the Chrome extension (outputs to extension/dist/)
```

See `docs/DEVELOPMENT.md` for detailed development instructions.

---

## Build Instructions

### Phase 1 (Web App)

```bash
pnpm build        # Root package.json script
```

Output: `dist/`

### Phase 2 (Chrome Extension)

```bash
cd extension
pnpm build:ext    # extension/package.json script
```

Output: `extension/dist/`

The extension build:
1. Bundles JavaScript with Vite (multi-entry: background, offscreen, popup, options)
2. Copies static assets (manifest, HTML, CSS, WASM, worklet, logo)
3. Outputs to `extension/dist/`

---

## How to Load the Unpacked Chrome Extension

1. Build the extension: `cd extension && pnpm build:ext`
2. Open Chrome and navigate to `chrome://extensions/`
3. Enable **Developer mode** (toggle in top-right)
4. Click **Load unpacked**
5. Select the `extension/dist/` directory
6. The Keddy extension icon will appear in your Chrome toolbar

### Verify Installation

- The Keddy icon should appear in the Chrome toolbar
- Click the icon to open the popup
- The popup should show "Stopped" status with a Start button

---

## How to Use Keddy

1. **Open the popup** — Click the Keddy icon in your Chrome toolbar
2. **Select microphone** — Choose your input device from the dropdown (optional)
3. **Start processing** — Click the **Start** button and grant microphone permission when prompted
4. **Monitor audio** — Turn on **Hear myself** to hear processed audio (headphones recommended)
5. **Watch meters** — Compare the levels before and after noise cancellation
6. **Stop** — Click **Stop** to release the microphone and audio resources

### Zoom Desktop and Other Desktop Apps (Linux)

A Chrome extension cannot reach desktop apps directly, so Keddy can feed a virtual microphone instead. This needs PipeWire.

1. Run `scripts/keddy-virtual-mic.sh install` once. It stays installed after a reboot.
2. Click **Start** in Keddy and keep Chrome open during the call.
3. In the app's audio settings, choose **Keddy Microphone**. In Zoom, leave the speaker on your headphones, not "Keddy Output".

To remove it, run `scripts/keddy-virtual-mic.sh uninstall`.

### Privacy Notice

Keddy never stores, uploads, or shares your audio. All processing happens locally on your device.

---

## Current Limitations

| Limitation | Details |
|------------|---------|
| **Start Keddy before joining** | A meeting that already has your microphone must be refreshed after you click Start. |
| **Desktop apps: Linux only** | Needs PipeWire and the virtual microphone script. |
| **Real meetings not fully tested** | Meet and Zoom integration has been tested in a browser with simulated microphones and stand-in pages. |
| **Headphones required for monitoring** | Monitoring through speakers near the microphone may cause acoustic feedback/howling. |
| **48 kHz sample rate required** | RNNoise requires 48 kHz. Some browser/device combinations may not honor this. |

---

## Roadmap

| Phase | Focus |
|-------|-------|
| **Phase 1** | RNNoise audio engine (web test bench) — Complete |
| **Phase 2** | Chrome Extension foundation (current) — Complete |
| **Phase 3** | Google Meet and Zoom integration (in progress) via content scripts + getUserMedia interception |
| **Phase 4** | Compatibility and performance optimization |
| **Phase 5** | Release and distribution |

See `docs/ROADMAP.md` for detailed roadmap.

---

## Documentation

| Document | Description |
|----------|-------------|
| `docs/ARCHITECTURE.md` | Complete system architecture, component responsibilities, message flow |
| `docs/DEVELOPMENT.md` | Prerequisites, commands, build process, debugging |
| `docs/TESTING.md` | Build verification, extension installation, microphone testing, lifecycle testing |
| `docs/PRIVACY.md` | Local processing, microphone permission, data handling, security |
| `docs/ROADMAP.md` | Phase-by-phase development plan |

---

## License

MIT License — see `LICENSE` file for details. Bundled third-party code is listed in `extension/assets/THIRD_PARTY_LICENSES.txt`.
