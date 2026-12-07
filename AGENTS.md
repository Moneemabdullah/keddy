# Keddy — AGENTS.md

## Project

- **Name:** Keddy — Your voice. Without the noise.
- **Phase 1:** RNNoise audio engine (web test bench) — root package, UNCHANGED
- **Phase 2:** Chrome Extension (Manifest V3) — `extension/` directory
- **Phase 3:** Google Meet & Zoom Web integration — `feature/meet-zoom-integration` branch

## Repo Layout

```
extension/                  (Phase 2 Chrome Extension)
  manifest.json             # MV3: offscreen, storage, notifications, scripting perms
  vite.config.js            # Multi-entry Vite build (6 entry points)
  package.json              # Extension deps (vite)
  build-ext.js              # Build script: Vite + static asset copy
  background/
    service-worker.js       # Entry: imports background.js
    background.js           # Message router, offscreen + tab coordination
  offscreen/
    offscreen.html          # Hosts standalone audio engine
    audio-engine.js         # Web Audio + RNNoise engine (standalone mode)
  popup/
    popup.html              # Keddy-branded popup UI
    popup.js                # Popup controllers + integration status
    popup.css               # Keddy purple theme
  options/
    options.html            # Settings page
    options.js              # chrome.storage.local settings
    options.css             # Settings styles
  content/
    isolated-content.js     # ISOLATED-world content script (bridge to background)
  integration/
    main-world-script.js    # MAIN-world script (getUserMedia interception + RNNoise)
  shared/
    constants.js            # SAMPLE_RATE=48000, integration constants
    messages.js             # Message type constants (+ integration types)
  assets/
    rnnoise.wasm            # RNNoise WASM binary
    rnnoise_simd.wasm       # SIMD variant
    rnnoiseWorklet.js       # AudioWorklet processor
    keddy-logo.svg          # Keddy bear mascot
  dist/                     # Extension build output
  tests/
    test-message-validation.js   # Automated message validation tests
    test-session-management.js   # Automated session management tests
src/                        (Phase 1 — UNCHANGED reference)
  main.js                   # Phase 1 wiring
  audio.js                  # Phase 1 engine
  ui.js                     # Phase 1 UI
  style.css                 # Phase 1 styles
docs/                       # Documentation
  ARCHITECTURE.md, DEVELOPMENT.md, TESTING.md, PRIVACY.md, ROADMAP.md
README.md                   # Root README with links to all docs
AGENTS.md                   # This file
```

No nested duplicate directory. Single source of truth at root.

## Commands

### Root (pnpm workspace)

- `pnpm install` — install all workspace dependencies (Node 20.19+ or 22.12+)
- `pnpm dev` — Vite dev server for Phase 1 web app (`http://localhost:5173`)
- `pnpm build` — Build Phase 1 production app

### Extension (Phase 2 + Phase 3)

- `cd extension && pnpm build:ext` — Build Chrome extension → `extension/dist/`
- `node extension/tests/test-message-validation.js` — Run message validation tests
- `node extension/tests/test-session-management.js` — Run session management tests
- Load `extension/dist/` via `chrome://extensions/` → Developer mode → Load unpacked

## Key Dependencies

- `@sapphi-red/web-noise-suppressor@0.4.2` — RNNoise WebAssembly / AudioWorklet integration
- `vite@^6.4.1` — Build tool

Verify the `@sapphi-red` API against official docs before changing imports; do not invent exports.

## Audio Behavior

### Standalone Mode (extension/offscreen/audio-engine.js)

- `AudioContext` at 48000 Hz — RNNoise required rate; throws if context sample rate ≠ 48000
- `getUserMedia` requests `echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: 48000`
- `RnnoiseWorkletNode` with `wasmBinary` and `maxChannels: 1`
- Raw and processed signals separate via `AnalyserNode` metering
- Output through `MediaStreamAudioDestinationNode` for monitoring
- `stopEngine()` releases tracks, disconnects/destroys nodes, closes `AudioContext`
- Offscreen document closed via `chrome.offscreen.closeDocument()` after Stop

### Integration Mode (extension/integration/main-world-script.js)

- Intercepts `navigator.mediaDevices.getUserMedia` on supported origins (meet.google.com, zoom.us, *.zoom.us)
- Creates own AudioContext @ 48kHz + RNNoise AudioWorklet for processing
- Returns processed MediaStreamTrack + original video tracks to website
- Avoids recursive interception (tracks Keddy-internal calls)
- MediaStream CANNOT be transferred from offscreen to content script — integration mode uses its own context

## Manifest Permissions (extension/manifest.json)

| Permission | Justification |
|------------|---------------|
| `"offscreen"` | Required for `chrome.offscreen.createDocument()` / `closeDocument()` |
| `"storage"` | Persistent settings via `chrome.storage.local` |
| `"notifications"` | Optional: surface errors when popup closed |
| `"scripting"` | Required for injecting integration scripts (Phase 3) |

**`"microphone"` is NOT included** — not a valid MV3 manifest permission. Mic access via `getUserMedia()` + browser dialog only.

**Host permissions:** `*://meet.google.com/*`, `*://zoom.us/*`, `*://*.zoom.us/*` only. No broad Google access.

**Content scripts:** `content/isolated-content.js` declared in manifest with `world: "ISOLATED"`, `run_at: "document_start"`, `all_frames: true`.

**MAIN-world script:** Injected via `chrome.scripting.executeScript` with `world: "MAIN"` (programmatic, from background).

## Message Communication

### Popup ↔ Background (chrome.runtime.sendMessage)

```
START { deviceId } | STOP | TOGGLE_MONITOR { enabled } | GET_DEVICES | GET_STATE
STATE_UPDATE { running, raw?, clean? } | ERROR { message }
```

### Background ↔ Offscreen (runtime.connect port)

```
OFFSCREEN_START { deviceId } | OFFSCREEN_STOP | OFFSCREEN_TOGGLE_MONITOR { enabled }
OFFSCREEN_READY | OFFSCREEN_STOPPED | METER_UPDATE { raw, clean } | STATUS_CHANGE | ERROR
```

### Background ↔ Content Script (chrome.runtime.sendMessage)

```
INTEGRATION_START | INTEGRATION_STOP | INTEGRATION_STATE | TAB_ACTIVATED | TAB_DEACTIVATED | INTEGRATION_ERROR
```

### MAIN-world ↔ ISOLATED Content Script (window.postMessage)

```
Validated messages only: type, sessionId, origin, payload
All messages validated for type, origin, session ID before forwarding
```

## Scope Constraints

- Phase 2 is a Chrome Extension foundation — does **not** inject processed audio into Meet/Zoom/Web calls
- Phase 3 (this branch) introduces website-specific microphone integration for Google Meet Web
- Zoom Web host permissions declared but not yet tested
- Never claim browser-wide mic integration works unless tested
- Audio processed locally; never recorded, uploaded, or persisted
- Headphones required for monitoring (speakers near mic cause feedback)
- MediaStream cannot cross from offscreen to content script — integration mode uses separate AudioContext

## Workflow

- Inspect existing files before editing; explain plan first; implement in small phases
- Run `pnpm build:ext` after extension changes; fix errors before next phase
- Run `pnpm build` after Phase 1 changes
- Run automated tests: `node extension/tests/test-*.js`
- Report what was actually tested and what remains unverified
- Phase 1 files (`src/`, `index.html`, root `package.json`) remain UNCHANGED
- Keep all Phase 3 work on `feature/meet-zoom-integration` branch; do not merge to main until CI passes
