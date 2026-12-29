# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

AGENTS.md (imported above) holds the repo layout, message lists, permissions and scope rules. This file adds what it lacks. Where AGENTS.md or `docs/` disagree with the code, trust the code.

## Commands

```bash
pnpm install                                      # root + extension workspace
pnpm dev                                          # Phase 1 web test bench, localhost:5173
pnpm build                                        # Phase 1 build → dist/
cd extension && pnpm build:ext                    # extension build → extension/dist/
node extension/tests/test-message-validation.js   # each test file is a standalone script
node extension/tests/test-session-management.js
pnpm --filter keddy-extension check:build         # validate extension/dist after a build
pnpm --filter keddy-extension test:e2e            # muted Chromium test of the built extension
cd extension && node --test --test-name-pattern="reconnects" tests/e2e/browser.test.js   # one browser test
```

- There is no linter, type checker or watch mode. The two `test-*.js` files are plain scripts with no per-case filter.
- Browser tests run against `extension/dist/`, so build first. Once per Playwright version: `cd extension && pnpm exec playwright install chromium`.
- After an extension change, rebuild and then reload the card in `chrome://extensions/`. Meet/Zoom tabs must be refreshed too.
- CI (`.github/workflows/ci.yml`) runs all of the above on pushes and PRs to `main`, and uploads the built extension as the `keddy-extension` artifact.

The `test-*.js` files cover only the pure modules `shared/validation.js` and `background/tab-sessions.js`. The browser tests use simulated microphones and stand-in Meet/Zoom pages; real meetings and the Linux virtual mic still need a manual check.

## Architecture

There are two independent audio pipelines, both mic → RNNoise → `MediaStreamDestination` at 48 kHz:

1. **Standalone**: popup → background → `offscreen/audio-engine.js`. This is for metering and self-monitoring; its output never reaches a website, but it does feed the optional virtual mic for desktop apps.
2. **Integration**: `integration/main-world-script.js` replaces `getUserMedia` inside the Meet/Zoom page and builds its own `AudioContext` there, because a MediaStream cannot leave the offscreen document.

Popup **Start** drives both: `handleStart` in `background/background.js` waits for the engine to report `OFFSCREEN_READY`, then sends `TAB_ACTIVATED` to supported tabs. Only `getUserMedia` calls made while Keddy is on are processed; a stream the site already holds is not swapped. On Stop, existing processed tracks switch to passing the raw mic through, so the user is not muted mid-call.

Things that span files:

- **Microphone permission** cannot be requested from the offscreen document (no prompt) or reliably from the popup (it closes on focus loss). Without permission, popup Start opens `permission/permission.html?start=1`, which prompts and then sends `START` itself.
- **Microphones are listed in pages** (`shared/devices.js`), never in the service worker, which has no `navigator.mediaDevices`. The chosen device affects standalone mode and the virtual mic; Meet/Zoom in the browser use the mic selected in their own settings.
- **The offscreen document opens the port** (`offscreen-audio`); the background replies with `OFFSCREEN_START` on connect.
- **The MAIN-world script has no `chrome.*` APIs.** It talks to `content/isolated-content.js` via `window.postMessage`. On load it sends `BRIDGE_HELLO` and gets `BRIDGE_CONFIG` (asset URLs and whether Keddy is on). `source` marks which world sent a message.
- **Adding a bridge message** means adding it to both `MessageType` and `VALID_MESSAGE_TYPES` in `shared/messages.js`; unlisted types are silently dropped.
- **Supported sites** are defined in `isSupportedOrigin` (`shared/validation.js`) and in the match lists in `manifest.json`.
- **Desktop apps (Linux only)**: `scripts/keddy-virtual-mic.sh install` creates a "Keddy Output" sink whose monitor appears as a "Keddy Microphone" input. While running, the offscreen engine finds the sink by label and plays processed audio into it. The labels in the script and `shared/constants.js` must match, and `shared/devices.js` hides these devices from Keddy's own mic list to avoid a feedback loop.
- **Self-healing**: `createPipeline()` in the offscreen engine builds an independent mic-to-output chain. `checkHealth()` replaces it when a part dies, starting the new chain before closing the old one. New outputs or nodes belong inside the pipeline object, or they are lost on reconnect.
- **`loadRnnoise` needs both `url` and `simdUrl`**; with only `url` it fetches `undefined` on SIMD-capable CPUs.

### Build

`build-ext.js` runs three steps: Vite bundles the extension pages and service worker as ES modules (`vite.config.js`), then each content script is bundled separately as a self-contained IIFE, then the manifest, HTML, CSS and `assets/` are copied. Content scripts must stay in the IIFE step: Chrome loads them as classic scripts, where `import` is a syntax error. The source `integration/main-world-script.js` is built as `integration/main-world.js`, the name the manifest uses.

## Conventions

From CONTRIBUTING.md: plain JavaScript ES modules only (no TypeScript, React or heavy frameworks), no large AI models or GPU processing, conventional commits (`feat:`, `fix:`, `docs:`, `ci:`, `refactor:`), and `feature/`, `fix/` or `docs/` branch prefixes.
