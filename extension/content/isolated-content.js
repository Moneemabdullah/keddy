/**
 * Keddy ISOLATED-world content script.
 *
 * Bridges the MAIN-world integration script (window.postMessage) and the
 * background service worker (chrome.runtime). Validates every page message for
 * source, type, origin and session ID before forwarding.
 */

import { MessageType, Target, BridgeSource } from '../shared/messages.js';
import {
  RNNOISE_WASM_PATH,
  RNNOISE_SIMD_WASM_PATH,
  RNNOISE_WORKLET_PATH,
} from '../shared/constants.js';
import { isSupportedOrigin, isValidBridgeMessage } from '../shared/validation.js';

// Message types the page may send on to the background
const FORWARDED_TYPES = [
  MessageType.INTEGRATION_START,
  MessageType.INTEGRATION_STOP,
  MessageType.INTEGRATION_ERROR,
];

const activeSessions = new Set();

function postToMain(type, payload = {}) {
  window.postMessage(
    {
      source: BridgeSource.ISOLATED,
      type,
      sessionId: 'system',
      origin: window.location.origin,
      payload,
    },
    window.location.origin
  );
}

async function sendToBackground(message) {
  try {
    return await chrome.runtime.sendMessage(message);
  } catch {
    return undefined; // extension was reloaded; this page needs a refresh
  }
}

async function sendConfig() {
  const state = await sendToBackground({ type: MessageType.INTEGRATION_STATE });
  if (!state) return;
  postToMain(MessageType.BRIDGE_CONFIG, {
    active: state.active === true,
    wasmUrl: chrome.runtime.getURL(RNNOISE_WASM_PATH),
    simdWasmUrl: chrome.runtime.getURL(RNNOISE_SIMD_WASM_PATH),
    workletUrl: chrome.runtime.getURL(RNNOISE_WORKLET_PATH),
  });
}

if (isSupportedOrigin(window.location.origin)) {
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (!isValidBridgeMessage(event.data, BridgeSource.MAIN)) return;

    const { type, sessionId, payload } = event.data;
    if (type === MessageType.BRIDGE_HELLO) {
      sendConfig();
      return;
    }
    if (!FORWARDED_TYPES.includes(type)) return;
    if (type === MessageType.INTEGRATION_START) activeSessions.add(sessionId);
    if (type === MessageType.INTEGRATION_STOP) activeSessions.delete(sessionId);
    sendToBackground({ type, sessionId, payload });
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (message.target !== Target.CONTENT) return;
    postToMain(message.type);
  });

  window.addEventListener('pagehide', () => {
    for (const sessionId of activeSessions) {
      sendToBackground({ type: MessageType.INTEGRATION_STOP, sessionId });
    }
    activeSessions.clear();
  });

  // The two worlds may load in either order: send now, and again on BRIDGE_HELLO
  sendConfig();
}
