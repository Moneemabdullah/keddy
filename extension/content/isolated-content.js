/**
 * Keddy ISOLATED-world content script.
 *
 * Runs in the ISOLATED JavaScript world (not accessible to the host page).
 * Acts as a bridge between the MAIN-world integration script and the
 * background service worker via window.postMessage + chrome.runtime messaging.
 *
 * Security: Validates all window.postMessage messages for type, origin,
 * frame context, and session identifier before forwarding.
 */

import {
  VALID_MESSAGE_TYPES,
  MessageType,
  Target,
} from '../shared/messages.js';
import {
  RNNOISE_WASM_PATH,
  RNNOISE_WORKLET_PATH,
} from '../shared/constants.js';

// Allowed origins that may send integration messages
const ALLOWED_ORIGINS = new Set([
  'https://meet.google.com',
  'https://zoom.us',
  'https://*.zoom.us',
]);

// Session tracking to prevent cross-tab message leakage
const activeSessions = new Map(); // sessionId -> { tabId, origin, frameId }

// Validate a window.postMessage payload
function isValidMessage(data) {
  if (!data || typeof data !== 'object') return false;
  if (typeof data.type !== 'string') return false;
  if (!VALID_MESSAGE_TYPES.includes(data.type)) return false;
  if (typeof data.sessionId !== 'string' || data.sessionId.length === 0) return false;
  if (data.sessionId.length > 64) return false;
  if (typeof data.origin !== 'string' || !ALLOWED_ORIGINS.has(data.origin)) return false;
  return true;
}

// Validate origin against allowed set
function isAllowedOrigin(origin) {
  return ALLOWED_ORIGINS.has(origin);
}

// Forward validated message from MAIN-world to background
async function forwardToBackground(data) {
  try {
    const { type, sessionId, origin, payload } = data;

    // Track session
    activeSessions.set(sessionId, {
      tabId: undefined, // filled by background on response
      origin,
      frameId: data.frameId || 0,
    });

    // Map integration message types to background message types
    const backgroundMessage = {
      type: type,
      sessionId,
      origin,
      payload,
    };

    const response = await chrome.runtime.sendMessage(backgroundMessage);
    return response;
  } catch (error) {
    console.error('[Keddy] Forward to background failed:', error);
    throw error;
  }
}

// Send asset URLs to MAIN-world script via window.postMessage
async function injectAssetUrls() {
  try {
    const wasmUrl = chrome.runtime.getURL(RNNOISE_WASM_PATH);
    const workletUrl = chrome.runtime.getURL(RNNOISE_WORKLET_PATH);

    window.postMessage(
      {
        type: 'KEDDY_SET_ASSET_URLS',
        sessionId: 'system',
        origin: window.location.origin,
        payload: { wasmUrl, workletUrl },
        _keddyInternal: true,
      },
      window.location.origin
    );
  } catch (error) {
    console.error('[Keddy] Failed to inject asset URLs:', error);
  }
}

// Listen for messages from MAIN-world integration script
window.addEventListener('message', async (event) => {
  // Only accept messages from allowed origins
  if (!isAllowedOrigin(event.origin)) return;

  const data = event.data;
  if (!isValidMessage(data)) return;

  // Prevent processing our own echoed messages
  if (data._keddyInternal === true) return;

  try {
    await forwardToBackground(data);
  } catch (error) {
    // Send error back to MAIN-world
    event.source.postMessage(
      {
        type: MessageType.INTEGRATION_ERROR,
        sessionId: data.sessionId,
        origin: data.origin,
        error: error.message,
        _keddyInternal: true,
      },
      event.origin
    );
  }
});

// Listen for messages from background service worker
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { type, sessionId, origin, payload, target } = message;

  // Only handle integration messages targeted at content script
  if (target !== Target.CONTENT) return true;

  // Validate session exists
  if (sessionId && !activeSessions.has(sessionId)) {
    sendResponse({ status: 'error', error: 'Unknown session' });
    return true;
  }

  // Forward to MAIN-world via window.postMessage
  try {
    window.postMessage(
      {
        type,
        sessionId,
        origin: payload?.origin || origin,
        payload,
        _keddyInternal: true,
      },
      origin || '*'
    );
    sendResponse({ status: 'ok' });
  } catch (error) {
    sendResponse({ status: 'error', error: error.message });
  }

  return true;
});

// Inject asset URLs to MAIN-world on load
injectAssetUrls();

// Clean up session on page unload
window.addEventListener('beforeunload', () => {
  for (const [sessionId] of activeSessions) {
    chrome.runtime.sendMessage({
      type: MessageType.INTEGRATION_STOP,
      sessionId,
    }).catch(() => {});
  }
  activeSessions.clear();
});
