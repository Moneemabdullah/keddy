# Keddy Testing Guide

Build verification, extension installation testing, microphone permission testing, audio processing testing, start/stop lifecycle testing, repeated session testing, CPU and memory testing, and known untested scenarios.

---

## Build Verification

### Phase 1 (Web App)

```bash
# From project root
pnpm build
```

**Expected:** Output to `dist/` with no errors.
**Verified:** `npm run build` succeeds — 9 modules transformed, clean output.

### Phase 2 (Chrome Extension)

```bash
# From extension directory
cd extension
pnpm build:ext
```

**Expected:** Output to `extension/dist/` with no errors.
**Verified:** `pnpm run build:ext` succeeds — 8 modules transformed, all static assets copied.

### Verify Build Output

```bash
# Check all files exist
ls -la extension/dist/
ls -la extension/dist/assets/
```

**Expected files:**
- `manifest.json`
- `background/service-worker.js`
- `offscreen/offscreen.html`, `offscreen/audio-engine.js`
- `popup/popup.html`, `popup/popup.js`, `popup/popup.css`
- `options/options.html`, `options/options.js`, `options/options.css`
- `assets/keddy-logo.svg`, `assets/rnnoise.wasm`, `assets/rnnoise_simd.wasm`, `assets/rnnoiseWorklet.js`

**Status:** ✓ All manifest-referenced files verified present in dist/.

---

## Extension Installation Testing

### Load Unpacked Extension

1. Build the extension: `cd extension && pnpm build:ext`
2. Open Chrome → `chrome://extensions/`
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked**
5. Select `extension/dist/`

**Expected:** Keddy appears in the extension list with version 1.0.0.
**Status:** Build output verified; Chrome loading tested via `--load-extension` flag with no extension-related errors.

### Verify Extension is Enabled

- Keddy toggle switch should be ON in `chrome://extensions/`
- Keddy icon should appear in Chrome toolbar (may need to pin it)

---

## Microphone Permission Testing

### Permission Grant Flow

1. Open Keddy popup (click extension icon)
2. Click **Start**
3. Chrome shows microphone permission dialog
4. Click **Allow**

**Expected:** Popup status changes to "Active", Start button changes to Stop, meters become active.
**Status:** Not runtime-tested (no physical microphone in this environment).

### Permission Denied Flow

1. Click **Start**
2. Click **Block** or dismiss the permission dialog

**Expected:** Popup shows error message "Could not start Keddy" or timeout message after 10 seconds.
**Status:** Not runtime-tested.

### Permission Timeout

1. Click **Start**
2. Do not interact with the permission dialog

**Expected:** After 10 seconds, popup shows "Microphone permission request timed out. Please try again." and Start button re-enables.
**Status:** Code-implemented (10s `withTimeout` wrapper); not runtime-tested.

### Device Labels Hidden

**Expected:** Before permission granted, device labels show as "Microphone 1", "Microphone 2", etc. After permission, actual labels appear.
**Status:** Documented behavior; not runtime-tested.

---

## Audio Processing Testing

### RNNoise Processing Verification

**Required:** Physical microphone and Chrome/Chromium with AudioWorklet support.

1. Connect a microphone
2. Open Keddy popup
3. Click **Start** and grant permission
4. Speak into the microphone
5. Observe Raw Input and Processed Output meters

**Expected:** Both meters show activity. Processed output should show reduced noise during silent periods.
**Status:** NOT tested — no physical microphone available in this environment.

### AudioWorklet Availability

1. Open Keddy popup
2. Click **Start**

**Expected:** If AudioWorklet is unavailable, popup shows error: "AudioWorklet is not available in this browser."
**Status:** Code-implemented (check at `audio-engine.js` line 223); not runtime-tested.

### Sample Rate Guard

1. Open Keddy popup
2. Click **Start**

**Expected:** If AudioContext is not 48 kHz, error thrown: "This browser created an X Hz context; RNNoise requires 48000 Hz."
**Status:** Code-implemented (guard at `audio-engine.js` line 85); not runtime-tested.

---

## Start/Stop Lifecycle Testing

### Normal Start/Stop Cycle

1. Click **Start** → grant microphone permission
2. Verify status shows "Active"
3. Verify meters are updating
4. Click **Stop**
5. Verify status shows "Stopped"
6. Verify meters reset to 0%
7. Verify Start button is re-enabled

**Expected:** Clean transition between states with no errors.
**Status:** Not runtime-tested.

### Repeated Start/Stop Cycles

1. Start → Stop → Start → Stop (3-5 cycles)
2. Verify each cycle completes cleanly
3. Verify no console errors accumulate
4. Verify no memory growth

**Expected:** Each cycle releases all resources and starts fresh.
**Status:** Code-implemented (workletReady guard, cached WASM, explicit cleanup); not runtime-tested.

### Stop Releases Resources

After clicking Stop:

**Expected:**
- Microphone permission indicator in Chrome address bar should clear
- No audio context remains active
- Offscreen document is closed
- Meter intervals are cleared
**Status:** Not runtime-tested.

### Device Change While Running

1. Start Keddy with default microphone
2. Select a different microphone from the dropdown
3. Keddy should stop and show "Microphone changed. Click Start to use the new device."
4. Click Start with the new device

**Expected:** Clean stop, restart with new device.
**Status:** Not runtime-tested.

---

## Repeated Session Testing

### Extension Reload

1. Build extension: `pnpm build:ext`
2. In `chrome://extensions/`, click reload on Keddy card
3. Open popup, click Start, verify processing works

**Expected:** Extension reloads with new code, processing works.
**Status:** Not runtime-tested.

### Browser Restart

1. Start Keddy, grant permission
2. Restart Chrome
3. Reopen Keddy popup

**Expected:** Settings persist (chrome.storage.local), but processing is not running (must click Start again).
**Status:** Not runtime-tested.

---

## CPU and Memory Testing

### CPU During Processing

**Expected:** Low CPU usage (RNNoise is lightweight). No sustained high CPU.
**Status:** NOT tested — no measurement tools or physical microphone available.

### Memory During Processing

**Expected:** Stable memory usage. No leaks across Start/Stop cycles.
**Status:** NOT tested — no measurement tools available.

### Memory After Stop

**Expected:** Memory returns to baseline after Stop (all AudioContext nodes, tracks, offscreen document released).
**Status:** Code-implemented (explicit cleanup in `stopEngine()`); not runtime-tested.

---

## Known Untested Scenarios

The following have **not** been tested due to lack of physical microphone and Chrome extension runtime environment:

| Scenario | Why Untested | Mitigation |
|----------|-------------|------------|
| Actual RNNoise noise reduction | No physical microphone | Code verified against library docs; build passes |
| Microphone permission dialog | No user interaction possible | Code implements 10s timeout; error handling |
| AudioWorklet in offscreen doc | Cannot run offscreen doc in headless Chrome | Code follows Chrome docs pattern |
| Offscreen document lifecycle | Cannot simulate Chrome termination | Code handles `port.onDisconnect` |
| CPU/memory under load | No profiling tools | Code uses minimal allocations (reused RMS buffer) |
| Multiple getUserMedia calls | No test harness | Code stops previous stream before starting new |
| Extension reload during processing | No automated test | Code resets state on service worker restart |
| Chrome Web Store submission | Not attempted | Manifest follows MV3 spec |

---

## Phase 3: Integration Testing

### Automated Tests

Run with Node.js:

```bash
# Message validation tests
node extension/tests/test-message-validation.js

# Session management tests
node extension/tests/test-session-management.js
```

**Verified:** 21 message validation tests passed, 12 session management tests passed.

### Manual Testing (Phase 3 Integration)

| Test | Description | Status |
|------|-------------|--------|
| Google Meet microphone test | Open meet.google.com, verify Keddy intercepts getUserMedia | ⬜ Not tested |
| Google Meet actual meeting | Join a real meeting, verify processed audio is received | ⬜ Not tested |
| Zoom Web microphone test | Open zoom.us web client, verify interception | ⬜ Not tested |
| Zoom Web actual meeting | Join a real Zoom meeting, verify processed audio | ⬜ Not tested |
| Start/Stop during meeting | Toggle Keddy mid-meeting, verify no silent track | ⬜ Not tested |
| Multiple tabs | Open two meeting tabs, verify independent processing | ⬜ Not tested |
| Recovery after errors | Simulate offscreen failure, verify graceful recovery | ⬜ Not tested |

**Important:** Real meeting testing has NOT been performed. Do not claim integration works without actual meeting validation.

---

## Testing Checklist

Before releasing any version:

- [ ] `pnpm build` passes (root)
- [ ] `pnpm build:ext` passes (extension)
- [ ] `node extension/tests/test-message-validation.js` passes
- [ ] `node extension/tests/test-session-management.js` passes
- [ ] Extension loads via `chrome://extensions/` → Load unpacked
- [ ] Popup opens without console errors
- [ ] Start button initiates microphone permission flow
- [ ] Stop button releases resources
- [ ] Meters update during processing (requires microphone)
- [ ] Monitor toggle works (requires microphone + headphones)
- [ ] Device selection works (requires multiple microphones)
- [ ] Settings persist across sessions
- [ ] Repeated Start/Stop cycles work without errors
- [ ] Extension reload works after code changes

---

## How to Report Test Results

When testing is performed, document:

1. **Build verification** — Did both builds pass? Any errors?
2. **Extension installation** — Did it load via `chrome://extensions/`?
3. **Microphone tests** — Did permission grant work? Did audio process?
4. **Lifecycle tests** — Did Start/Stop cycles work cleanly?
5. **CPU/memory observations** — Any unusual usage?
6. **Errors encountered** — Console errors, extension errors
7. **Environment** — Chrome version, OS, microphone model

**Important:** Physical microphone testing has NOT been performed in this environment. Audio quality and real-time processing performance remain unverified.
