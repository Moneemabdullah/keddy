# Keddy Architecture

Complete system architecture for the Keddy Chrome Extension (Manifest V3).

---

## System Overview

Keddy is a Chrome Extension that provides real-time microphone noise suppression using RNNoise compiled to WebAssembly. All audio processing happens locally in an offscreen document — no audio is recorded, uploaded, or shared.

The architecture consists of three execution contexts:

1. **Background Service Worker** — Extension lifecycle, message coordination, offscreen document management
2. **Offscreen Document** — Web Audio API, AudioWorklet, RNNoise WASM engine, microphone stream
3. **Popup UI** — User-facing controls and status display

---

## Component Diagram

```mermaid
graph TB
    subgraph Popup["Popup UI (popup/popup.html)"]
        PB[Start/Stop Button]
        PD[Device Select]
        PM[Monitor Toggle]
        PR[Raw/Clean Meters]
        PM2[Status/Message]
    end

    subgraph BG["Background Service Worker (background/service-worker.js)"]
        BR[Message Router]
        BO[Offscreen Doc Manager]
        BS[Settings Storage]
    end

    subgraph OS["Offscreen Document (offscreen/offscreen.html)"]
        OA[AudioContext 48kHz]
        OG[getUserMedia]
        ORN[RNNoise WorkletNode]
        OAW[Analyser Nodes]
        OM[Monitor Playback]
        OMI[Meter Interval 10Hz]
    end

    PB <-->|chrome.runtime.sendMessage| BR
    PD <-->|chrome.runtime.sendMessage| BR
    PM <-->|chrome.runtime.sendMessage| BR
    BR <-->|runtime.connect(port)| BO
    BO -->|OFFSCREEN_START/STOP| OA
    BO -->|OFFSCREEN_START/STOP| OG
    BO -->|OFFSCREEN_START/STOP| ORN
    OA --> OAW
    OG --> OA
    ORN --> OAW
    OAW --> OMI
    OMI -->|METER_UPDATE| BR
    BR -->|STATE_UPDATE| PR
    BR -->|STATE_UPDATE| PM2
    BS <-->|chrome.storage.local| BR
```

---

## Component Responsibilities

### Background Service Worker (`background/service-worker.js` + `background.js`)

| Responsibility | Details |
|---------------|---------|
| Extension lifecycle | `onInstalled` initializes default settings; `onSuspend` resets in-memory state |
| Offscreen document management | Creates (`USER_MEDIA` reason) and closes offscreen document on Start/Stop |
| Message router | Routes `START`, `STOP`, `TOGGLE_MONITOR`, `GET_DEVICES`, `GET_STATE` from popup to offscreen |
| Port connection | Accepts `runtime.connect` from offscreen document (`name: 'offscreen-audio'`) |
| Settings persistence | Reads/writes via `chrome.storage.local` |
| State tracking | Tracks `isProcessing`, `currentDeviceId`, `offscreenPort` in memory |

**Does NOT:** Host AudioContext, AudioWorklet, `getUserMedia`, or WASM. Remains lightweight and recoverable.

### Offscreen Document (`offscreen/offscreen.html` + `offscreen/audio-engine.js`)

| Responsibility | Details |
|---------------|---------|
| AudioContext | Creates at 48,000 Hz (RNNoise required rate); throws if mismatched |
| Microphone capture | `getUserMedia` with echo cancellation, noise suppression, AGC disabled; mono, 48 kHz |
| RNNoise engine | `RnnoiseWorkletNode` with WASM binary, maxChannels: 1 |
| Analyser nodes | Separate raw and processed analysers for metering |
| Monitor playback | `<audio>` element playing `MediaStreamAudioDestinationNode` stream |
| Metering | 10 Hz `setInterval` computing RMS from both analysers |
| Resource cleanup | `stopEngine()` releases tracks, disconnects/destroys nodes, closes context |

**Owns:** All audio-processing state. The service worker does not retain audio state.

### Popup UI (`popup/popup.html` + `popup.js` + `popup.css`)

| Responsibility | Details |
|---------------|---------|
| Start/Stop control | Sends `START`/`STOP` messages to background |
| Microphone selection | Calls `GET_DEVICES`, displays dropdown, sends selected `deviceId` with `START` |
| Monitoring toggle | Sends `TOGGLE_MONITOR { enabled }` to background |
| Meters | Displays raw/clean percentage bars updated via `STATE_UPDATE` messages |
| Status | Shows Active/Stopped state, success/error messages |

**Does NOT:** Host any audio processing.

### Options Page (`options/options.html` + `options.js` + `options.css`)

| Responsibility | Details |
|---------------|---------|
| Persistent settings | Default mic, monitor-by-default, theme, start-on-browser-start |
| Device selection | Enumerates microphones for default selection |
| Theme | Light/Dark/Auto toggle |

---

## Background Service Worker Lifecycle

```mermaid
stateDiagram-v2
    [*] --> Installed
    Installed --> Idle: onInstalled completes
    Idle --> Starting: Popup sends START
    Starting --> Running: Offscreen OFFSCREEN_READY received
    Running --> Stopping: Popup sends STOP
    Stopping --> Idle: Offscreen OFFSCREEN_STOPPED received
    Running --> Idle: Offscreen port disconnect (unexpected loss)
    Idle --> [*]: Extension unloaded
    Idle --> Suspended: onSuspend
    Suspended --> Idle: onSuspend ends (state reset)
```

### Key Lifecycle Rules

1. **Service worker is not continuously alive** — Chrome suspends it when idle. Audio state is NOT stored in the service worker.
2. **Offscreen document owns audio state** — If the service worker restarts, the offscreen document may still be running. The service worker checks `chrome.offscreen.hasDocument()` on Start.
3. **No reliance on `onSuspend` for cleanup** — The offscreen document is closed explicitly on `STOP`, not in `onSuspend`. `onSuspend` only resets in-memory flags.
4. **Unexpected offscreen loss** — If the offscreen document crashes or is terminated by Chrome, the `port.onDisconnect` handler resets state and notifies the popup. The next `START` creates a fresh offscreen document.

---

## Offscreen Document Lifecycle

```mermaid
stateDiagram-v2
    [*] --> NotCreated
    NotCreated --> Created: Background calls chrome.offscreen.createDocument
    Created --> Connected: Offscreen calls chrome.runtime.connect
    Connected --> Ready: Offscreen sends OFFSCREEN_READY
    Ready --> Processing: Offscreen receives OFFSCREEN_START
    Processing --> Stopped: Offscreen receives OFFSCREEN_STOP
    Stopped --> NotCreated: Background calls chrome.offscreen.closeDocument
    Processing --> NotCreated: Unexpected termination
    Created --> NotCreated: Connection timeout
```

### Lifecycle Rules

1. **Created lazily** — Only on first `START`, not at extension install
2. **One at a time** — Chrome allows only one offscreen document per extension
3. **Closed after Stop** — Background calls `closeDocument()` after receiving `OFFSCREEN_STOPPED`
4. **Reason: USER_MEDIA** — Required for `getUserMedia()` in offscreen documents

---

## Audio-Processing Pipeline

```mermaid
flowchart LR
    Mic[Microphone Stream<br/>getUserMedia 48kHz mono]
    --> MSS[MediaStreamSource]
    MSS --> RA[Raw Analyser<br/>fftSize 1024]
    MSS --> RN[RNNoise WorkletNode<br/>maxChannels: 1]
    RN --> CA[Clean Analyser<br/>fftSize 1024]
    RN --> MD[MediaStreamDestination<br/>output stream]
    MD --> Mon[Monitor Audio Element<br/>headphones]
    RA --> RMS1[RMS Meter<br/>10 Hz interval]
    CA --> RMS2[RMS Meter<br/>10 Hz interval]
    RMS1 --> Popup[Popup: Raw Input Meter]
    RMS2 --> Popup[Popup: Processed Output Meter]
```

### Pipeline Steps

1. **Capture** — `getUserMedia({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1, sampleRate: 48000 })`
2. **Source** — `audioContext.createMediaStreamSource(stream)`
3. **Split** — Source connects to both raw analyser and RNNoise node
4. **Process** — `RnnoiseWorkletNode` suppresses noise using WASM-compiled RNNoise
5. **Analyse** — Separate analysers measure raw and processed RMS levels
6. **Output** — Processed audio sent to `MediaStreamAudioDestinationNode` for monitoring
7. **Meter** — 10 Hz interval computes and sends RMS percentages to popup

---

## RNNoise WASM Integration

| Aspect | Detail |
|--------|--------|
| Package | `@sapphi-red/web-noise-suppressor@0.4.2` |
| WASM file | `assets/rnnoise.wasm` (152 KB) |
| SIMD WASM | `assets/rnnoise_simd.wasm` (157 KB) |
| Worklet | `assets/rnnoiseWorklet.js` (64 KB) |
| Node class | `RnnoiseWorkletNode` extends `AudioWorkletNode` |
| Constructor options | `{ wasmBinary, maxChannels: 1 }` |
| Sample rate | 48,000 Hz (required) |
| Channels | Mono (1) |
| Destroy | `rnnoiseNode.destroy()` posts `"destroy"` to worklet port |

### Loading Strategy

1. WASM binary loaded once via `loadRnnoise({ url })` — cached in `wasmBinary` variable
2. AudioWorklet module registered once via `audioContext.audioWorklet.addModule()` — guarded by `workletReady` flag
3. Repeated Start/Stop cycles reuse the cached WASM and registered worklet

---

## Message Communication Flow

### Message Types

| Type | Direction | Description |
|------|-----------|-------------|
| `START` | Popup → Background | Request to start processing with optional `deviceId` |
| `STOP` | Popup → Background | Request to stop processing and release resources |
| `TOGGLE_MONITOR` | Popup → Background | Enable/disable monitor playback |
| `GET_DEVICES` | Popup → Background | Enumerate available microphones |
| `GET_STATE` | Popup → Background | Query current processing state |
| `OFFSCREEN_START` | Background → Offscreen | Start audio engine with device ID |
| `OFFSCREEN_STOP` | Background → Offscreen | Stop audio engine |
| `OFFSCREEN_TOGGLE_MONITOR` | Background → Offscreen | Toggle monitor playback |
| `OFFSCREEN_READY` | Offscreen → Background | Audio engine initialized successfully |
| `OFFSCREEN_STOPPED` | Offscreen → Background | Audio engine stopped and resources released |
| `METER_UPDATE` | Offscreen → Background | 10 Hz RMS level updates `{ raw, clean }` |
| `STATUS_CHANGE` | Background → Popup | Processing state change `{ running, raw?, clean? }` |
| `ERROR` | Offscreen/Background → Popup | Error message |

### Communication Channels

| Channel | Used By | Purpose |
|---------|---------|---------|
| `chrome.runtime.sendMessage` | Popup ↔ Background | Request-response communication |
| `chrome.runtime.connect` (port) | Offscreen ↔ Background | Persistent bidirectional channel |
| `port.postMessage` | Offscreen ↔ Background | Streaming messages (meter updates, status) |
| `chrome.storage.local` | Background ↔ Options | Persistent settings |

---

## Resource Cleanup Strategy

### On `STOP` (User-initiated)

```mermaid
sequenceDiagram
    participant P as Popup
    participant B as Background
    participant O as Offscreen
    participant M as Mic Stream
    participant AC as AudioContext

    P->>B: STOP message
    B->>O: OFFSCREEN_STOP
    O->>O: Clear meter interval
    O->>M: Stop all tracks
    O->>AC: Disconnect source, rnnoiseNode, analysers
    O->>ORN: rnnoiseNode.destroy()
    O->>AC: audioContext.close()
    O->>Mon: pause(), srcObject = null
    O->>B: OFFSCREEN_STOPPED
    B->>O: chrome.offscreen.closeDocument()
    B->>P: STATUS_CHANGE { running: false }
```

### Cleanup Checklist

- [x] Microphone tracks stopped (`stream.getTracks().forEach(track.stop())`)
- [x] MediaStreamSource disconnected
- [x] RNNoise node disconnected and destroyed
- [x] Analyser nodes disconnected
- [x] Monitor `<audio>` paused and `srcObject` nulled
- [x] `AudioContext` closed
- [x] `MediaStreamAudioDestinationNode` released
- [x] Meter interval cleared
- [x] Offscreen document closed via `chrome.offscreen.closeDocument()`

### On Extension Shutdown

The service worker's `onSuspend` handler resets in-memory state (`isProcessing`, `currentDeviceId`, `offscreenPort`) but does NOT close the offscreen document. Offscreen cleanup is explicit on `STOP`.

---

## Phase 3: Website Integration Architecture

Keddy Phase 3 adds website-specific microphone integration for Google Meet Web (Zoom Web coming soon). The integration uses a two-world architecture to work within Chrome Extension Manifest V3 constraints.

### Integration Component Diagram

```mermaid
graph TB
    subgraph Website["Website (Meet / Zoom Web)"]
        WGU[getUserMedia call]
        WM[Main World Script]
        WV[Video tracks preserved]
    end

    subgraph CS["ISOLATED Content Script (content/isolated-content.js)"]
        CB[Message validation]
        CBR[chrome.runtime bridge]
    end

    subgraph BG["Background Service Worker"]
        BR[Message router]
        BT[Tab coordination]
        BO[Offscreen doc manager]
    end

    subgraph OS["Offscreen Document (standalone mode)"]
        OA[AudioContext 48kHz]
        ORN[RNNoise WorkletNode]
    end

    subgraph IC["Integration Mode (MAIN world)"]
        IAC[AudioContext 48kHz]
        IRN[RNNoise AudioWorklet]
        IMD[MediaStreamDestination]
    end

    WGU --> WM
    WM -->|window.postMessage| CB
    CB -->|chrome.runtime.sendMessage| BR
    BR --> BT
    BT --> BO
    WM -->|intercept| WV
    WM -->|process| IAC
    IAC --> IRN
    IRN --> IMD
    IMD -->|processed track| WGU
```

### Component Responsibilities (Integration)

#### MAIN-world Integration Script (`integration/main-world-script.js`)

| Responsibility | Details |
|---------------|---------|
| `getUserMedia` interception | Monkey-patches `navigator.mediaDevices.getUserMedia` on supported origins |
| Audio processing | Creates AudioContext + RNNoise AudioWorklet for processed audio |
| Stream construction | Combines processed audio track + original video tracks |
| Recursion prevention | Tracks Keddy-internal getUserMedia calls to avoid loops |
| Session management | Tracks active processing sessions per tab/frame |

**Does NOT:** Use `chrome.runtime` APIs directly (communicates via `window.postMessage` to ISOLATED content script)

#### ISOLATED-world Content Script (`content/isolated-content.js`)

| Responsibility | Details |
|---------------|---------|
| Message validation | Validates window.postMessage payloads for type, origin, session ID |
| Origin filtering | Only accepts messages from `meet.google.com`, `zoom.us`, `*.zoom.us` |
| Background bridge | Forwards validated messages to background via `chrome.runtime.sendMessage` |
| Session tracking | Tracks active sessions to prevent cross-tab leakage |

**Does NOT:** Access page's `getUserMedia` directly (isolated world restriction)

#### Background Service Worker (Integration Extensions)

| Responsibility | Details |
|---------------|---------|
| Tab coordination | Tracks which tabs have Keddy integration active |
| Session management | Maps session IDs to tab IDs and origins |
| Content script notification | Sends `TAB_ACTIVATED`/`TAB_DEACTIVATED` to content scripts |
| Offscreen management | Creates/closes offscreen document for standalone mode |

---

### Integration Mode Audio Pipeline

```
Original getUserMedia request (website)
        │
        ▼
MAIN-world script intercepts
        │
        ▼
Original getUserMedia (captures microphone)
        │
        ▼
AudioContext @ 48kHz
        │
        ▼
MediaStreamSource
        │
        ▼
RNNoise AudioWorkletNode
        │
        ▼
MediaStreamAudioDestinationNode
        │
        ▼
Processed MediaStreamTrack
        │
        ▼
Combined with original video tracks
        │
        ▼
Returned to website as MediaStream
```

### Pipeline Rules

1. **Original video tracks preserved** — Video tracks from the original stream are passed through unchanged
2. **No recursive interception** — Keddy-internal getUserMedia calls bypass the interceptor
3. **Multiple getUserMedia calls** — Each call gets its own processing session
4. **Multiple tabs/frames** — Each tab/frame gets independent processing
5. **Cleanup on stop** — All AudioContext nodes, tracks, and streams are released

### Message Communication (Integration)

| Type | Direction | Description |
|------|-----------|-------------|
| `INTEGRATION_START` | Content → Background | Website wants Keddy processing |
| `INTEGRATION_STOP` | Content → Background | Website no longer needs processing |
| `INTEGRATION_STATE` | Background → Content | Keddy processing available/not available |
| `TAB_ACTIVATED` | Background → Content | Notify content script Keddy is active in this tab |
| `TAB_DEACTIVATED` | Background → Content | Notify content script Keddy is inactive |
| `INTEGRATION_ERROR` | Content → Background | Integration error |

### Security and Privacy (Integration)

- **Minimum host permissions** — Only `meet.google.com`, `zoom.us`, `*.zoom.us`
- **No broad Google host access** — Limited to meeting domains only
- **No allFrames without proof** — Frames injected only on supported origins
- **No audio recording/upload** — Processing is local, no audio leaves the device
- **User consent preserved** — Website's own `getUserMedia` permission dialog still appears
- **Content Security Policy** — `script-src 'self'; object-src 'self'; wasm-unsafe-eval`

