# Keddy Development Guide

Prerequisites, commands, build process, and debugging instructions for Keddy development.

---

## Prerequisites

| Requirement | Version | Notes |
|-------------|---------|-------|
| Node.js | 20.19+ or 22.12+ | Required for Vite and build tooling |
| pnpm | 8+ | Recommended package manager (npm also works) |
| Chrome/Chromium | 109+ | Manifest V3 and Offscreen API support |
| Microphone | Any | Required for testing audio processing |

---

## Node.js and npm Requirements

Keddy uses pnpm as the primary package manager. Node.js 20.19+ or 22.12+ is required.

Check your versions:

```bash
node --version      # Should be v20.19+ or v22.12+
pnpm --version      # Should be v8+
```

If you don't have pnpm:

```bash
corepack enable
corepack prepare pnpm@latest --activate
```

---

## Dependency Installation

```bash
# From the project root
cd /path/to/keddy

# Install all workspace dependencies (root + extension)
pnpm install
```

This creates:
- `pnpm-lock.yaml` at root (committed to version control)
- `node_modules/` at root
- `extension/node_modules/` for extension-specific deps

### Workspace Structure

```
pnpm-workspace.yaml   # Declares root and extension as workspace packages
package.json          # Root package (Phase 1 web app)
extension/package.json # Extension package (Phase 2 Chrome extension)
```

---

## Development Commands

### Root Package (Phase 1 Web App)

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start Vite dev server at `http://localhost:5173` |
| `pnpm build` | Build Phase 1 production app to `dist/` |
| `pnpm preview` | Preview Phase 1 production build |

### Extension Package (Phase 2 Chrome Extension)

| Command | Description |
|---------|-------------|
| `cd extension && pnpm build:ext` | Build the Chrome extension to `extension/dist/` |

### Tests

| Command | Description |
|---------|-------------|
| `node extension/tests/test-message-validation.js` | Test message validation for window.postMessage bridge |
| `node extension/tests/test-session-management.js` | Test session/tab state management logic |

The `build:ext` script runs `node build-ext.js` which:
1. Runs `pnpm exec vite build` to bundle JavaScript
2. Copies static files (manifest, HTML, CSS, WASM, worklet, logo) to `dist/`

---

## Build Process

### Extension Build Steps

1. **Vite bundling** — Bundles the extension pages and service worker as ES modules:
   - `background/service-worker.js` → `dist/background/service-worker.js`
   - `offscreen/audio-engine.js` → `dist/offscreen/audio-engine.js`
   - `popup/popup.js` → `dist/popup/popup.js`
   - `options/options.js` → `dist/options/options.js`
   - `permission/permission.js` → `dist/permission/permission.js`

2. **Content scripts** — Bundled one by one as self-contained IIFE files, because Chrome does not load them as modules:
   - `content/isolated-content.js` → `dist/content/isolated-content.js` (ISOLATED world bridge)
   - `integration/main-world-script.js` → `dist/integration/main-world.js` (MAIN world interception)

3. **Static file copy** — Copies non-JS source files to dist:
   - `manifest.json` → `dist/manifest.json`
   - `popup/popup.html`, `popup/popup.css` → `dist/popup/`
   - `offscreen/offscreen.html` → `dist/offscreen/`
   - `options/options.html`, `options/options.css` → `dist/options/`
   - `permission/*` and `shared/theme.css`
   - `assets/*` → `dist/assets/` (WASM, worklet, icons, licences)

4. **Output** — `extension/dist/` is ready to load as an unpacked extension

### Build Output Structure

```
extension/dist/
  manifest.json
  background/service-worker.js
  offscreen/offscreen.html
  offscreen/audio-engine.js
  popup/popup.html
  popup/popup.js
  popup/popup.css
  options/options.html
  options/options.js
  options/options.css
  permission/permission.html, permission.js, permission.css
  content/isolated-content.js
  integration/main-world.js
  shared/theme.css
  assets/icon-*.png, keddy-logo*.svg
  assets/THIRD_PARTY_LICENSES.txt
  assets/rnnoise.wasm
  assets/rnnoise_simd.wasm
  assets/rnnoiseWorklet.js
  assets/constants.js
  assets/messages.js
```

---

## Project Directory Structure

```
/home/moneem/Desktop/keddy/
├── README.md
├── package.json              # Root: Vite app, deps
├── pnpm-lock.yaml            # Lockfile (committed)
├── pnpm-workspace.yaml       # Workspace definition
├── index.html                # Phase 1 entry
├── src/
│   ├── main.js               # Phase 1 wiring (UNCHANGED)
│   ├── audio.js              # Phase 1 engine (UNCHANGED)
│   ├── ui.js                 # Phase 1 UI (UNCHANGED)
│   └── style.css             # Phase 1 styles (UNCHANGED)
├── dist/                     # Phase 1 build output
├── node_modules/
├── extension/
│   ├── package.json          # Extension: vite, build:ext script
│   ├── manifest.json         # Chrome Extension Manifest V3
│   ├── vite.config.js        # Vite multi-entry build config
│   ├── build-ext.js          # Build script: Vite + static copy
│   ├── background/
│   │   ├── service-worker.js # Entry: imports background.js
│   │   └── background.js     # Message router, offscreen manager
│   ├── offscreen/
│   │   ├── offscreen.html    # Hosts audio engine
│   │   └── audio-engine.js   # Web Audio + RNNoise engine
│   ├── popup/
│   │   ├── popup.html        # Keddy-branded popup UI
│   │   ├── popup.js          # Popup controllers
│   │   └── popup.css         # Keddy purple theme
│   ├── options/
│   │   ├── options.html      # Settings page
│   │   ├── options.js        # Settings logic
│   │   └── options.css       # Settings styles
│   ├── shared/
│   │   ├── constants.js      # SAMPLE_RATE, paths, defaults
│   │   └── messages.js       # Message type constants
│   ├── assets/
│   │   ├── keddy-logo.svg    # Keddy bear mascot
│   │   ├── rnnoise.wasm      # RNNoise WASM binary
│   │   ├── rnnoise_simd.wasm # SIMD variant
│   │   └── rnnoiseWorklet.js # AudioWorklet processor
│   └── dist/                 # Extension build output
└── docs/
    ├── ARCHITECTURE.md
    ├── DEVELOPMENT.md
    ├── TESTING.md
    ├── PRIVACY.md
    └── ROADMAP.md
```

---

## Debugging Instructions

### Check Build Output

```bash
# Verify extension build
cd extension
pnpm build:ext
ls -la dist/
```

### Check Extension Loading

1. Open Chrome → `chrome://extensions/`
2. Enable Developer mode
3. Click **Load unpacked** → select `extension/dist/`
4. Look for Keddy in the extension list
5. Check for errors in the extension card

### Check Console Errors

**Popup console:**
1. Open Keddy popup (click extension icon)
2. Right-click → Inspect
3. Check Console tab for errors

**Offscreen document console:**
Offscreen documents don't have a directly accessible DevTools panel. Check background service worker console:
1. `chrome://extensions/` → Keddy → "Service worker" link → Inspect
2. Check Console tab

**Background service worker:**
1. `chrome://extensions/` → Keddy → "Service worker" link → Inspect
2. Check Console and Network tabs

### Common Development Problems

| Problem | Likely Cause | Solution |
|---------|-------------|----------|
| Build fails | Vite config syntax error | Check `extension/vite.config.js` |
| Extension won't load | Manifest error | Verify `extension/dist/manifest.json` |
| getUserMedia fails | No microphone permission | Click Start and grant permission |
| AudioWorklet error | Browser doesn't support AudioWorklet | Use Chrome/Chromium 109+ |
| Meters don't update | Offscreen port disconnected | Stop and restart Keddy |
| Settings not saved | chrome.storage quota | Check available storage |
| WASM load fails | Asset not copied | Verify `dist/assets/rnnoise.wasm` exists |

---

## Development Workflow

1. Make changes to extension source files
2. Run `cd extension && pnpm build:ext`
3. Reload the extension in `chrome://extensions/` (click the refresh icon on Keddy's card)
4. Test in the popup
5. Repeat

### Reloading the Extension

After each build, reload the extension:
1. Open `chrome://extensions/`
2. Find Keddy in the list
3. Click the refresh/reload icon on the Keddy card

Or disable and re-enable the extension.

---

## Files to Modify for Common Tasks

| Task | Files to Edit |
|------|--------------|
| Add new message type | `extension/shared/messages.js` |
| Change sample rate | `extension/shared/constants.js` |
| Modify popup UI | `extension/popup/popup.html`, `popup.js`, `popup.css` |
| Add popup behavior | `extension/popup/popup.js` |
| Add settings option | `extension/options/options.html`, `options.js` |
| Change audio engine | `extension/offscreen/audio-engine.js` |
| Add background logic | `extension/background/background.js` |
| Change manifest | `extension/manifest.json` |
| Update build config | `extension/vite.config.js` |
