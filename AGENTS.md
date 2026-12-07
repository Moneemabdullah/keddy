# Keddy — AGENTS.md

## Project

- **Name:** Keddy — Your voice. Without the noise.
- **Phase 1:** RNNoise audio engine (web test bench) — root package, UNCHANGED
- **Phase 2:** Chrome Extension (Manifest V3) — `extension/` directory

## Repo Layout

```
extension/                  (Phase 2 Chrome Extension)
  manifest.json             # MV3: offscreen, storage, notifications (NO "microphone" perm)
  vite.config.js            # Multi-entry Vite build
  package.json              # Extension deps (vite)
  build-ext.js              # Build script: Vite + static asset copy
  background/
    service-worker.js       # Entry: imports background.js
    background.js           # Message router, offscreen doc manager
  offscreen/
    offscreen.html          # Hosts audio engine
    audio-engine.js         # Web Audio + RNNoise engine (owns all audio state)
  popup/
    popup.html              # Keddy-branded popup UI
    popup.js                # Popup controllers
    popup.css               # Keddy purple theme (#987CF6, #6D5EF6, #FFB6D5, #7EE7C2)
  options/
    options.html            # Settings page
    options.js              # chrome.storage.local settings
    options.css             # Settings styles
  shared/
    constants.js            # SAMPLE_RATE=48000, asset paths, defaults
    messages.js             # Message type constants
  assets/
    rnnoise.wasm            # RNNoise WASM binary (152 KB)
    rnnoise_simd.wasm       # SIMD variant
    rnnoiseWorklet.js       # AudioWorklet processor (64 KB)
    keddy-logo.svg          # Keddy bear mascot
  dist/                     # Extension build output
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

### Extension (Phase 2)

- `cd extension && pnpm build:ext` — Build Chrome extension → `extension/dist/`
- Load `extension/dist/` via `chrome://extensions/` → Developer mode → Load unpacked

No test/lint/typecheck scripts exist.

## Key Dependencies

- `@sapphi-red/web-noise-suppressor@0.4.2` — RNNoise WebAssembly / AudioWorklet integration
- `vite@^6.4.1` — Build tool

Verify the `@sapphi-red` API against official docs before changing imports; do not invent exports.

## Audio Behavior (extension/offscreen/audio-engine.js)

- `AudioContext` at 48000 Hz — RNNoise required rate; throws if context sample rate ≠ 48000
- `getUserMedia` requests `echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: 48000`
- `RnnoiseWorkletNode` with `wasmBinary` and `maxChannels: 1`
- Raw and processed signals separate via `AnalyserNode` metering
- Output through `MediaStreamAudioDestinationNode` for monitoring
- `stopEngine()` releases tracks, disconnects/destroys nodes, closes `AudioContext`
- Offscreen document closed via `chrome.offscreen.closeDocument()` after Stop
- Worklet + WASM loaded once (`workletReady` guard); cached across Start/Stop cycles
- Permission request has 10s timeout (`withTimeout`)
- RMS buffer reused across frames (no per-frame allocation)
- `AudioWorklet` availability checked — clear error if unavailable (no ScriptProcessorNode fallback)

## Manifest Permissions (extension/manifest.json)

| Permission | Justification |
|------------|---------------|
| `"offscreen"` | Required for `chrome.offscreen.createDocument()` / `closeDocument()` |
| `"storage"` | Persistent settings via `chrome.storage.local` |
| `"notifications"` | Optional: surface errors when popup closed |

**`"microphone"` is NOT included** — not a valid MV3 manifest permission. Mic access via `getUserMedia()` + browser dialog only.

**No `host_permissions`. No content scripts. No `tabCapture`/`stream`/`desktopCapture`.**

## Message Communication (extension/shared/messages.js)

```
Popup → Background (chrome.runtime.sendMessage)
  START { deviceId } | STOP | TOGGLE_MONITOR { enabled } | GET_DEVICES | GET_STATE

Background → Offscreen (runtime.connect port)
  OFFSCREEN_START { deviceId } | OFFSCREEN_STOP | OFFSCREEN_TOGGLE_MONITOR { enabled }

Offscreen → Background (port.postMessage)
  OFFSCREEN_READY | OFFSCREEN_STOPPED | METER_UPDATE { raw, clean } | STATUS_CHANGE | ERROR

Background → Popup (chrome.runtime.sendMessage)
  STATE_UPDATE { running, raw?, clean? } | ERROR { message }
```

## Scope Constraints

- Phase 2 is a Chrome Extension foundation — does **not** inject processed audio into Meet/Zoom/Web calls
- Phase 3 will introduce website-specific microphone integration (content scripts + getUserMedia interception)
- Never claim browser-wide mic integration works unless tested
- Audio processed locally; never recorded, uploaded, or persisted
- Headphones required for monitoring (speakers near mic cause feedback)

## Workflow

- Inspect existing files before editing; explain plan first; implement in small phases
- Run `pnpm build:ext` after extension changes; fix errors before next phase
- Run `pnpm build` after Phase 1 changes
- Report what was actually tested and what remains unverified
- Phase 1 files (`src/`, `index.html`, root `package.json`) remain UNCHANGED
