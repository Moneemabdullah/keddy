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

### Google Meet Manual Testing Guide (Pop!_OS / Chrome)

#### Prerequisites

- Pop!_OS or Ubuntu with Chrome/Chromium installed
- A working microphone (built-in or USB)
- Headphones (to avoid acoustic feedback when monitoring)
- Keddy extension built and loaded (`pnpm build:ext` then Load unpacked in chrome://extensions/)
- A Google account with access to Google Meet

#### Test 1: Extension Installation and Popup

1. Build the extension: `cd extension && pnpm build:ext`
2. Open Chrome → `chrome://extensions/`
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked** → select `extension/dist/`
5. Keddy appears in the extension list
6. Click the Keddy icon in the Chrome toolbar (pin it if needed)
7. Popup opens showing "Stopped" status

**Expected:** Popup loads without console errors. Status shows "Stopped". Start button is visible.

#### Test 2: Microphone Permission and Standalone Processing

1. Click **Start** in the Keddy popup
2. Chrome shows microphone permission dialog
3. Click **Allow**
4. Popup status changes to "Active", Start button changes to "Stop"
5. Speak into the microphone
6. Raw Input and Processed Output meters show activity
7. Click **Stop**
8. Popup status changes to "Stopped", meters reset to 0%

**Expected:** Permission granted, meters respond to audio, Stop releases resources.

#### Test 3: Google Meet Integration

1. Open Google Meet (meet.google.com) in a new tab
2. Sign in with your Google account
3. Click **New meeting** → **Create an instant meeting**
4. When prompted for microphone permission, click **Allow**
5. Meet should show your microphone as active
6. Open the Keddy popup
7. Verify the integration status indicator shows "Processed microphone active"
8. Speak into the microphone
9. Observe the Raw Input and Processed Output meters in the Keddy popup
10. In Meet, verify other participants can hear you (use a second device or ask someone)

**Expected:** Keddy intercepts Meet's getUserMedia call, processes audio through RNNoise, and returns processed stream to Meet. Meters show activity. Other participants hear noise-reduced audio.

#### Test 4: Monitor Toggle

1. With Keddy running and Meet active
2. Click the **Monitor** toggle in the Keddy popup
3. You should hear your processed audio through headphones
4. Toggle off to mute monitoring

**Expected:** Processed audio is audible through headphones when monitoring is enabled. Use headphones to avoid acoustic feedback.

#### Test 5: Microphone Device Selection

1. With Keddy stopped
2. Open the microphone dropdown in the Keddy popup
3. Select a different microphone device
4. Click **Start**
5. Verify processing works with the selected device

**Expected:** Keddy uses the selected microphone device for processing.

#### Test 6: Start/Stop During Meeting

1. With Keddy running and Meet active
2. Click **Stop** in the Keddy popup
3. Speak into the microphone
4. Meet should receive unprocessed audio (or no audio if the track was released)
5. Click **Start** again
6. Keddy should resume processing

**Expected:** Stop releases microphone resources. Start re-acquires them. No silent or broken audio track.

#### Test 7: Multiple Tabs

1. Open Google Meet in two separate tabs
2. Start Keddy
3. Join a meeting in both tabs (or create two meetings)
4. Verify Keddy processes audio in both tabs independently
5. Stop Keddy
6. Both tabs should stop processing

**Expected:** Keddy handles multiple tabs independently. Each tab has its own processing session.

#### Test 7: Page Refresh During Meeting

1. With Keddy running and Meet active
2. Refresh the Meet tab (F5)
3. Meet reloads and asks for microphone permission again
4. Click **Allow**
5. Keddy should automatically resume processing (if still started)
6. Verify meters show activity

**Expected:** Keddy recovers after page refresh and resumes processing.

#### Test 8: Extension Reload

1. With Keddy running
2. Go to `chrome://extensions/`
3. Click the refresh icon on Keddy's card
4. Reopen the popup
5. Keddy should show "Stopped" (state is not preserved across extension reload)
6. Click **Start** to resume

**Expected:** Extension reloads cleanly. User must click Start again after reload.

---

### Troubleshooting

| Issue | Possible Cause | Solution |
|-------|---------------|----------|
| Keddy popup doesn't open | Extension not loaded correctly | Reload extension in chrome://extensions/ |
| Start button does nothing | Microphone permission denied | Check Chrome site settings for meet.google.com |
| Meters show 0% | Microphone not working | Check system audio settings and microphone |
| Meet doesn't receive processed audio | Keddy not activated in Meet tab | Click Start in Keddy popup while on Meet tab |
| Audio feedback/howling | Monitoring through speakers | Use headphones when monitoring |
| Keddy stops after tab refresh | Extension state not preserved | Click Start again after refresh |

---

### Testing Checklist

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
- [ ] Google Meet integration works (requires real meeting)
- [ ] Multiple tabs work (requires multiple microphones/tabs)

---

### How to Report Test Results

When testing is performed, document:

1. **Build verification** — Did both builds pass? Any errors?
2. **Extension installation** — Did it load via `chrome://extensions/`?
3. **Microphone tests** — Did permission grant work? Did audio process?
4. **Lifecycle tests** — Did Start/Stop cycles work cleanly?
5. **CPU/memory observations** — Any unusual usage?
6. **Errors encountered** — Console errors, extension errors
7. **Environment** — Chrome version, OS, microphone model

**Important:** Physical microphone testing has NOT been performed in this environment. Audio quality and real-time processing performance remain unverified. Do not claim Google Meet integration works until actual processed audio has been verified in a real meeting.

---
