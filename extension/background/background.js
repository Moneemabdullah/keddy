import {
  MessageType,
  Target,
} from '../shared/messages.js';
import {
  STORAGE_KEYS,
  DEFAULT_SETTINGS,
  SUPPORTED_ORIGINS,
} from '../shared/constants.js';

let offscreenPort = null;
let offscreenUrl = null;
let isProcessing = false;
let currentDeviceId = null;
let portReadyPromise = null;
let portReadyResolve = null;

// Tab coordination: tabId -> { origin, integrationActive, sessionId }
const tabStates = new Map();

// Set of tabs where Keddy website integration is active
const integrationTabs = new Set();

// Offscreen document management (standalone mode)
async function ensureOffscreenDocument() {
  const existing = await chrome.offscreen.hasDocument();
  if (existing) {
    offscreenUrl = chrome.runtime.getURL('/offscreen/offscreen.html');
    return;
  }

  offscreenUrl = chrome.runtime.getURL('/offscreen/offscreen.html');
  await chrome.offscreen.createDocument({
    url: '/offscreen/offscreen.html',
    reasons: ['USER_MEDIA'],
    justification: 'Keddy runs the RNNoise audio engine locally for microphone noise suppression.',
  });
}

async function closeOffscreenDocument() {
  try {
    await chrome.offscreen.closeDocument();
  } catch (e) {
    // Document may already be closed
  }
  offscreenPort = null;
  offscreenUrl = null;
  portReadyPromise = null;
  portReadyResolve = null;
}

async function waitForPort(timeoutMs = 10000) {
  if (offscreenPort) return offscreenPort;
  if (!portReadyPromise) {
    portReadyPromise = new Promise((resolve) => {
      portReadyResolve = resolve;
    });
  }
  const timeout = new Promise((_, reject) => {
    setTimeout(() => reject(new Error('Offscreen document did not connect')), timeoutMs);
  });
  return Promise.race([portReadyPromise, timeout]);
}

function setOffscreenPort(port) {
  offscreenPort = port;
  if (portReadyResolve) {
    portReadyResolve(port);
    portReadyResolve = null;
    portReadyPromise = null;
  }
}

async function sendToOffscreen(message) {
  if (!offscreenPort) {
    await waitForPort();
  }
  if (!offscreenPort) {
    throw new Error('Offscreen document not connected');
  }
  offscreenPort.postMessage(message);
}

// Integration mode: coordinate between content script and offscreen document
async function handleIntegrationStart(message) {
  const { sessionId, origin, tabId, frameId } = message;

  // Validate origin is supported
  if (!SUPPORTED_ORIGINS.some((o) => origin.startsWith(o) || origin === o)) {
    return { status: 'error', error: 'Origin not supported for integration' };
  }

  // Track tab state
  tabStates.set(tabId, {
    origin,
    integrationActive: true,
    sessionId,
    frameId,
  });
  integrationTabs.add(tabId);

  // Notify content script that integration is active
  notifyContentScript(tabId, {
    type: MessageType.TAB_ACTIVATED,
    sessionId,
    origin,
  });

  // Ensure offscreen document is available for standalone processing if needed
  if (!isProcessing) {
    try {
      await ensureOffscreenDocument();
      await waitForPort();
    } catch (e) {
      // Offscreen may fail; integration mode uses content script's own context
      console.warn('[Keddy] Offscreen unavailable for integration tab:', e.message);
    }
  }

  return { status: 'started', sessionId };
}

async function handleIntegrationStop(message) {
  const { sessionId, tabId } = message;

  // Clear tab state
  tabStates.delete(tabId);
  integrationTabs.delete(tabId);

  // Notify content script
  notifyContentScript(tabId, {
    type: MessageType.TAB_DEACTIVATED,
    sessionId,
  });

  // If no more integration tabs and no standalone processing, clean up offscreen
  if (integrationTabs.size === 0 && !isProcessing) {
    await closeOffscreenDocument();
  }

  return { status: 'stopped' };
}

// Activate Keddy integration in all tabs on supported origins
async function activateIntegrationInAllTabs() {
  try {
    const tabs = await chrome.tabs.query({});
    const sessionId = 'keddy_' + Math.random().toString(36).substr(2, 16);

    for (const tab of tabs) {
      if (!tab.url) continue;
      try {
        const tabUrl = new URL(tab.url);
        const isSupported = SUPPORTED_ORIGINS.some(
          (o) => tabUrl.origin.startsWith(o) || tabUrl.origin === o
        );
        if (isSupported && tab.id) {
          tabStates.set(tab.id, {
            origin: tabUrl.origin,
            integrationActive: true,
            sessionId,
            frameId: 0,
          });
          integrationTabs.add(tab.id);

          notifyContentScript(tab.id, {
            type: MessageType.TAB_ACTIVATED,
            sessionId,
            origin: tabUrl.origin,
          });
        }
      } catch (e) {
        // Invalid URL, skip
      }
    }
  } catch (e) {
    console.error('[Keddy] Failed to activate integration in all tabs:', e);
  }
}

// Deactivate Keddy integration in all tabs
async function deactivateIntegrationInAllTabs() {
  for (const tabId of integrationTabs) {
    notifyContentScript(tabId, {
      type: MessageType.TAB_DEACTIVATED,
      sessionId: 'system',
    });
  }
  tabStates.clear();
  integrationTabs.clear();
}

async function handleIntegrationState(message) {
  const { sessionId, tabId } = message;

  const tabState = tabStates.get(tabId);
  if (!tabState) {
    return { status: 'error', error: 'Unknown tab' };
  }

  return {
    status: 'ok',
    integrationActive: tabState.integrationActive,
    origin: tabState.origin,
    sessionId: tabState.sessionId,
  };
}

async function handleStart(message) {
  if (isProcessing) return { status: 'already_running' };

  try {
    await ensureOffscreenDocument();
    const { deviceId } = message;
    currentDeviceId = deviceId || undefined;

    await waitForPort();

    isProcessing = true;
    await sendToOffscreen({
      type: MessageType.OFFSCREEN_START,
      deviceId: currentDeviceId,
    });

    // Activate integration in all supported tabs
    await activateIntegrationInAllTabs();

    return { status: 'started' };
  } catch (error) {
    isProcessing = false;
    currentDeviceId = null;
    await closeOffscreenDocument();
    return { status: 'error', error: error.message };
  }
}

async function handleStop() {
  if (!isProcessing) return { status: 'not_running' };

  try {
    if (offscreenPort) {
      offscreenPort.postMessage({ type: MessageType.OFFSCREEN_STOP });
    }
  } catch (e) {
    // Offscreen may already be gone
  }

  isProcessing = false;
  currentDeviceId = null;
  await closeOffscreenDocument();

  // Deactivate integration in all tabs
  await deactivateIntegrationInAllTabs();

  return { status: 'stopped' };
}

async function handleToggleMonitor(enabled) {
  if (!isProcessing || !offscreenPort) {
    return { status: 'not_running' };
  }
  try {
    offscreenPort.postMessage({
      type: MessageType.OFFSCREEN_TOGGLE_MONITOR,
      enabled,
    });
    return { status: 'ok' };
  } catch (error) {
    return { status: 'error', error: error.message };
  }
}

async function handleGetDevices() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const microphones = devices
      .filter((d) => d.kind === 'audioinput')
      .map((d) => ({ deviceId: d.deviceId, label: d.label || 'Default microphone' }));
    return { status: 'ok', devices: microphones };
  } catch (error) {
    return { status: 'error', error: error.message };
  }
}

async function handleGetState() {
  return {
    status: isProcessing ? 'running' : 'stopped',
    deviceId: currentDeviceId,
    integrationTabs: Array.from(integrationTabs),
  };
}

function notifyPopup(type, data) {
  chrome.runtime.sendMessage({ type, ...data }).catch(() => {});
}

// Notify a specific content script via runtime.sendMessage
// Content scripts listen via chrome.runtime.onMessage
function notifyContentScript(tabId, message) {
  chrome.tabs.sendMessage(tabId, { ...message, target: Target.CONTENT }).catch(() => {});
}

// Notify all integration tabs
function notifyAllIntegrationTabs(message) {
  for (const tabId of integrationTabs) {
    chrome.tabs.sendMessage(tabId, { ...message, target: Target.CONTENT }).catch(() => {});
  }
}

// Chrome extension message listener (popup <-> background)
chrome.runtime.onMessage.addListener(async (message, sender, sendResponse) => {
  const { type } = message;

  const handlers = {
    [MessageType.START]: () => handleStart(message),
    [MessageType.STOP]: () => handleStop(),
    [MessageType.TOGGLE_MONITOR]: () => handleToggleMonitor(message.enabled),
    [MessageType.GET_DEVICES]: () => handleGetDevices(),
    [MessageType.GET_STATE]: () => handleGetState(),
    [MessageType.INTEGRATION_START]: () => handleIntegrationStart(message),
    [MessageType.INTEGRATION_STOP]: () => handleIntegrationStop(message),
    [MessageType.INTEGRATION_STATE]: () => handleIntegrationState(message),
  };

  const handler = handlers[type];
  if (handler) {
    handler().then((result) => sendResponse(result));
    return true;
  }

  sendResponse({ status: 'unknown_message' });
  return true;
});

// Offscreen document port connection (offscreen initiates this)
chrome.runtime.onConnect.addListener((port) => {
  if (port.name === 'offscreen-audio') {
    setOffscreenPort(port);

    port.onMessage.addListener((msg) => {
      const { type } = msg;
      switch (type) {
        case MessageType.OFFSCREEN_READY:
          isProcessing = true;
          notifyPopup(MessageType.STATUS_CHANGE, { running: true });
          break;
        case MessageType.OFFSCREEN_STOPPED:
          isProcessing = false;
          currentDeviceId = null;
          setOffscreenPort(null);
          notifyPopup(MessageType.STATUS_CHANGE, { running: false });
          break;
        case MessageType.METER_UPDATE:
          notifyPopup(MessageType.STATUS_CHANGE, {
            running: true,
            raw: msg.raw,
            clean: msg.clean,
          });
          break;
        case MessageType.ERROR:
          notifyPopup(MessageType.ERROR, { message: msg.message });
          break;
        default:
          break;
      }
    });

    port.onDisconnect.addListener(() => {
      setOffscreenPort(null);
      if (isProcessing) {
        isProcessing = false;
        currentDeviceId = null;
        notifyPopup(MessageType.STATUS_CHANGE, { running: false });
      }
    });
  }
});

// Tab lifecycle management
chrome.tabs.onRemoved.addListener((tabId) => {
  tabStates.delete(tabId);
  integrationTabs.delete(tabId);

  // If no more integration tabs and no standalone processing, clean up offscreen
  if (integrationTabs.size === 0 && !isProcessing) {
    closeOffscreenDocument().catch(() => {});
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  // If page navigates away from a supported origin, deactivate integration
  if (changeInfo.status === 'complete' && tab) {
    const tabState = tabStates.get(tabId);
    if (tabState) {
      const currentOrigin = new URL(tab.url).origin;
      const isSupported = SUPPORTED_ORIGINS.some(
        (o) => currentOrigin.startsWith(o) || currentOrigin === o
      );
      if (!isSupported) {
        tabStates.delete(tabId);
        integrationTabs.delete(tabId);
        notifyContentScript(tabId, {
          type: MessageType.TAB_DEACTIVATED,
          sessionId: tabState.sessionId,
        });
      }
    }
  }
});

// Extension lifecycle
chrome.runtime.onInstalled.addListener(async () => {
  try {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: DEFAULT_SETTINGS });
  } catch (e) {
    console.error('Failed to initialize settings:', e);
  }
});

// Service worker suspend - reset in-memory state only
chrome.runtime.onSuspend.addListener(() => {
  isProcessing = false;
  currentDeviceId = null;
  offscreenPort = null;
  portReadyPromise = null;
  portReadyResolve = null;
  // Tab states are preserved; content scripts will re-establish on reload
});
