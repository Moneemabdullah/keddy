# Keddy Roadmap

Development plan for Keddy, organized by phase.

---

## Phase 1: RNNoise Audio Engine (Complete)

**Status:** ✅ Complete

A local browser test bench for real-time microphone noise suppression using RNNoise compiled to WebAssembly.

### What Was Built

- Vite-based web application (`index.html` → `src/main.js`)
- RNNoise integration via `@sapphi-red/web-noise-suppressor@0.4.2`
- `AudioContext` at 48,000 Hz with sample-rate guard
- `getUserMedia` with echo cancellation, noise suppression, AGC disabled
- AudioWorklet for real-time processing
- Raw and processed `AnalyserNode` metering
- `MediaStreamAudioDestinationNode` for monitoring
- Start/Stop with full resource cleanup
- Microphone device selection
- 10-second permission timeout
- Reused RMS buffer (no per-frame allocation)

### Scope Limitation

Phase 1 is a local engine test bench. It does **not** inject processed audio into other tabs or replace the microphone in Google Meet, Zoom, or Web calls.

---

## Phase 2: Chrome Extension Foundation (Complete)

**Status:** ✅ Complete

A Chrome Extension (Manifest V3) that packages the RNNoise audio engine as a browser extension.

### What Was Built

- `extension/manifest.json` — Manifest V3 with `offscreen`, `storage`, `notifications` permissions
- `extension/background/service-worker.js` — Extension lifecycle, message coordination
- `extension/background/background.js` — Message router, offscreen document manager
- `extension/offscreen/offscreen.html` + `audio-engine.js` — Web Audio + RNNoise in offscreen document
- `extension/popup/popup.html` + `popup.js` + `popup.css` — Keddy-branded popup UI
- `extension/options/options.html` + `options.js` + `options.css` — Persistent settings
- `extension/shared/constants.js` + `messages.js` — Shared constants and message types
- `extension/assets/` — RNNoise WASM, worklet, Keddy logo
- `extension/vite.config.js` + `build-ext.js` — Multi-entry Vite build

### Architecture

Three execution contexts:
1. **Background Service Worker** — Lifecycle, message routing, offscreen doc management (no audio state)
2. **Offscreen Document** — AudioContext, getUserMedia, RNNoise WASM, metering, monitor playback (owns all audio state)
3. **Popup UI** — Start/Stop, device select, meters, monitor toggle

### Scope Limitation

Phase 2 does **not** inject processed audio into calling websites. Microphone replacement in Google Meet, Zoom, or other websites is **not** implemented and is explicitly out of scope for this phase.

---

## Phase 3: Google Meet and Zoom Web Integration

**Status:** 📋 Planned

Phase 3 will introduce website-specific microphone integration using content scripts and controlled main-world getUserMedia interception.

### Planned Architecture

1. **Content Script** — Isolated communication between extension and webpage
2. **Main-world Injected Script** — Controlled `getUserMedia()` interception
3. **MediaStreamAudioDestinationNode** — Creates processed audio track for websites
4. **Per-tab activation** — Enable/disable Keddy per tab
5. **Website-specific handling** — Start with Google Meet, then investigate Zoom Web

### Key Requirements

- Preserve original video tracks; replace only audio track
- Preserve original microphone permission behavior
- Support microphone device constraints
- Handle multiple `getUserMedia` calls safely
- Avoid recursive interception
- Prevent duplicate audio processing
- Stop and release original microphone tracks when processed track ends
- Handle microphone mute, stop, and device changes
- No ScriptProcessorNode (deprecated)

### Target Platforms

1. Google Meet (first)
2. Zoom Web (investigation)
3. Cross-origin iframe handling
4. Website-specific microphone capture behavior

### Security

- Main-world scripts are exposed to the website environment
- Never expose sensitive extension settings or secrets
- Validate all messages between page and extension
- Request only necessary host permissions
- Prefer user-initiated site access over unrestricted access

---

## Phase 4: Compatibility and Performance Optimization

**Status:** 📋 Planned

### Focus Areas

- Cross-browser testing (Chrome, Edge, Brave, other Chromium-based browsers)
- Performance optimization (CPU, memory, latency)
- AudioWorklet stability across Chrome versions
- Offscreen document lifecycle edge cases
- Error handling for unsupported sample rates
- Accessibility improvements

---

## Phase 5: Release and Distribution

**Status:** 📋 Planned

### Release Process

- Semantic versioning (e.g., `v1.0.0`)
- Git tags for releases
- GitHub Releases with build artifacts
- Chrome Web Store submission
- Extension ZIP artifact for manual installation

---

## Phase Summary

| Phase | Focus | Status |
|-------|-------|--------|
| Phase 1 | RNNoise audio engine (web test bench) | ✅ Complete |
| Phase 2 | Chrome Extension foundation | ✅ Complete |
| Phase 3 | Google Meet and Zoom Web integration | 📋 Planned |
| Phase 4 | Compatibility and performance optimization | 📋 Planned |
| Phase 5 | Release and distribution | 📋 Planned |

---

## Important Notes

- **Phase 2 does NOT provide Meet/Zoom integration** — This is explicitly Phase 3 work
- **No content scripts in Phase 2** — Content scripts are a Phase 3 addition
- **No `getUserMedia` interception in Phase 2** — Main-world injection is Phase 3
- **Platform:** Linux / Pop!_OS first, Windows later
- **No Linux virtual microphone** — Not part of product architecture
