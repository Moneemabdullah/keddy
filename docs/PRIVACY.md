# Keddy Privacy Policy

Keddy is designed with privacy as its core principle. Your voice. Without the noise. And without your audio ever leaving your device.

---

## Local Audio Processing

All microphone audio processing happens **locally on your device**:

### Standalone Mode (Phase 2)

1. Microphone audio is captured via `getUserMedia()` in the extension's offscreen document
2. Audio is processed by RNNoise (compiled to WebAssembly) running in an `AudioWorklet`
3. Processed audio is played back through a local `<audio>` element for monitoring
4. **No audio data is sent to any server**
5. **No audio data is stored** to disk or `chrome.storage`
6. **No audio data is shared** with any third party

### Integration Mode (Phase 3)

When Keddy is integrated with a meeting website (Google Meet Web, Zoom Web coming soon):

1. Website calls `getUserMedia()` — Keddy intercepts in MAIN world
2. Keddy captures the original microphone stream from the website's request
3. Audio is processed by RNNoise AudioWorklet in the website's context
4. Processed audio track is returned to the website
5. **No audio data is sent to any server**
6. **No audio data is stored** to disk or `chrome.storage`
7. **No audio data is shared** with any third party
8. **Video tracks are preserved** — only audio is processed; video passes through unchanged

In both modes, all processing is local. Nothing is recorded, uploaded, or shared.

---

## Microphone Permission Usage

Keddy requests microphone access **only when you click Start**:

- Permission is requested via the browser's native `getUserMedia()` dialog
- Chrome displays a permission prompt — you must explicitly grant access
- You can revoke permission at any time through Chrome's site settings
- Keddy does not access the microphone when stopped
- Microphone tracks are stopped and released when you click Stop

### No `microphone` Manifest Permission

Manifest V3 does not have a `"microphone"` permission. Keddy does not declare one. Microphone access is handled entirely through the browser's standard `getUserMedia()` permission flow, which requires explicit user consent for each session.

---

## Audio Data Handling

| Data | Handling |
|------|----------|
| Raw microphone audio | Processed in memory only; never written to disk |
| Processed audio | Played through local monitor; never saved |
| Audio levels (RMS) | Computed in memory for meter display; never stored |
| Audio context | Closed on Stop; all nodes destroyed |
| Microphone stream | Tracks stopped on Stop |

### No Recording

Keddy does not record your audio. There is no save, export, or download functionality.

### No Upload

Keddy does not upload audio to any server, cloud service, or third party.

### No Sharing

Keddy does not share audio with any other extension, website, or application.

---

## Data Storage Policy

Keddy uses `chrome.storage.local` **only for user settings**, not audio:

| Setting | Stored? | Purpose |
|---------|---------|---------|
| Default microphone | Yes | Remember your preferred input device |
| Monitor by default | Yes | Remember your monitoring preference |
| Theme | Yes | Remember Light/Dark/Auto preference |
| Start on browser start | Yes | Remember auto-start preference |
| Audio data | **Never** | Not stored in any form |

Settings are stored locally in your browser profile. They are not synced to Google servers unless you have Chrome sync enabled for extensions (which is a Chrome setting, not Keddy).

---

## External Network Communication

Keddy makes **no network requests** of any kind:

- No API calls
- No telemetry
- No analytics
- No crash reporting
- No update checks (beyond Chrome's built-in extension updates)

All assets (WASM, worklet, logo, CSS) are bundled within the extension package and loaded locally.

---

## Content Security Policy

Keddy's manifest declares a restrictive CSP:

```
script-src 'self'; object-src 'self'; wasm-unsafe-eval
```

This means:
- Only scripts from the extension itself can execute
- No external scripts can be loaded
- WebAssembly is allowed (required for RNNoise)
- No `eval()` or `new Function()` from external sources

---

## Security Considerations

| Consideration | Implementation |
|--------------|----------------|
| Offscreen document | Hosts audio engine; cannot be focused; one per extension |
| Service worker | Lightweight coordinator; no audio state; recovers gracefully |
| ISOLATED content script | Message validation bridge; no page DOM access |
| MAIN-world integration script | getUserMedia interception; no chrome.runtime APIs |
| Host permissions | Limited to meet.google.com, zoom.us, *.zoom.us only |
| WASM sandbox | RNNoise WASM runs in the AudioWorklet thread, isolated from main thread |
| Permission timeout | 10-second timeout on `getUserMedia` to prevent hanging |

---

## Data Retention

Keddy retains **zero** audio data. When you close the popup, stop processing, or restart Chrome, all in-memory audio state is cleared.

## Compliance

Keddy is designed to be compatible with:
- GDPR (no personal data collected)
- CCPA (no personal data sold or shared)
- HIPAA-adjacent environments (no audio leaves the device)

**Note:** Keddy is not a certified medical device and should not be used as one.

---

## Contact

For privacy questions or concerns, please open an issue on the Keddy GitHub repository.
