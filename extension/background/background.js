import { MessageType, Target } from '../shared/messages.js';
import {
  STORAGE_KEYS,
  DEFAULT_SETTINGS,
  ENGINE_START_TIMEOUT_MS,
  OFFSCREEN_DOC_PATH,
} from '../shared/constants.js';
import { isSupportedOrigin } from '../shared/validation.js';
import {
  addSession,
  removeSession,
  removeTab,
  getActiveTabs,
} from './tab-sessions.js';

let offscreenPort = null;
let isProcessing = false; // true only once the engine has reported OFFSCREEN_READY
let currentDeviceId = null;
let monitorEnabled = false;
let startPromise = null; // in-flight start, shared by concurrent START messages
let pendingStart = null; // { resolve, reject } settled by the offscreen engine

// --- Offscreen document (standalone engine) ---

async function closeOffscreenDocument() {
  offscreenPort = null;
  try {
    await chrome.offscreen.closeDocument();
  } catch {
    // No document open
  }
}

// Open the engine page and resolve once it reports the microphone is running.
async function startEngine(deviceId) {
  // A leftover document has no usable port, so always start from a fresh one
  await closeOffscreenDocument();

  let timeoutId;
  const ready = new Promise((resolve, reject) => {
    pendingStart = { resolve, reject };
    timeoutId = setTimeout(
      () => reject(new Error('The audio engine did not respond. Please try again.')),
      ENGINE_START_TIMEOUT_MS
    );
  });
  ready.catch(() => {}); // may reject before it is awaited below

  currentDeviceId = deviceId || null;
  try {
    // The document connects back on load; onConnect then sends OFFSCREEN_START
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_DOC_PATH,
      reasons: ['USER_MEDIA'],
      justification: 'Keddy runs the RNNoise audio engine locally for microphone noise suppression.',
    });
    await ready;
  } finally {
    clearTimeout(timeoutId);
    pendingStart = null;
  }
}

function resetEngineState() {
  isProcessing = false;
  currentDeviceId = null;
  monitorEnabled = false;
}

// --- Notifications ---

function notifyPopup(message) {
  chrome.runtime.sendMessage(message).catch(() => {}); // popup may be closed
}

function notifyState(extra = {}) {
  notifyPopup({
    type: MessageType.STATE_UPDATE,
    running: isProcessing,
    integrationActive: isProcessing && getActiveTabs().length > 0,
    monitorEnabled,
    ...extra,
  });
}

// Tell every supported tab whether to process microphones
async function broadcastToTabs(type) {
  const tabs = await chrome.tabs.query({});
  for (const tab of tabs) {
    if (!tab.id || !tab.url || !isSupportedOrigin(new URL(tab.url).origin)) continue;
    // Fails for tabs opened before the extension was installed; they need a refresh
    chrome.tabs.sendMessage(tab.id, { type, target: Target.CONTENT }).catch(() => {});
  }
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored[STORAGE_KEYS.SETTINGS] };
}

// --- Message handlers ---

function handleStart({ deviceId }) {
  if (isProcessing) return { status: 'started' };
  startPromise ??= (async () => {
    try {
      await startEngine(deviceId);
      isProcessing = true;
      if ((await loadSettings()).monitorByDefault) handleToggleMonitor({ enabled: true });
      await broadcastToTabs(MessageType.TAB_ACTIVATED);
      notifyState();
      return { status: 'started' };
    } catch (error) {
      resetEngineState();
      await closeOffscreenDocument();
      return { status: 'error', error: error.message };
    } finally {
      startPromise = null;
    }
  })();
  return startPromise;
}

async function handleStop() {
  if (startPromise) {
    pendingStart?.reject(new Error('Start was cancelled.'));
    await startPromise;
  }
  resetEngineState();
  // Closing the document releases the microphone
  await closeOffscreenDocument();
  await broadcastToTabs(MessageType.TAB_DEACTIVATED);
  notifyState();
  return { status: 'stopped' };
}

function handleToggleMonitor({ enabled }) {
  if (!isProcessing || !offscreenPort) return { status: 'not_running' };
  offscreenPort.postMessage({ type: MessageType.OFFSCREEN_TOGGLE_MONITOR, enabled });
  monitorEnabled = enabled;
  return { status: 'ok' };
}

function handleGetState() {
  return {
    status: isProcessing ? 'running' : 'stopped',
    deviceId: currentDeviceId,
    monitorEnabled,
    integrationTabs: isProcessing ? getActiveTabs() : [],
  };
}

function handleIntegrationStart({ sessionId }, sender) {
  if (!sender.tab || !isSupportedOrigin(sender.origin)) {
    return { status: 'error', error: 'Origin not supported for integration' };
  }
  addSession(sender.tab.id, sessionId);
  notifyState();
  return { status: 'ok' };
}

function handleIntegrationStop({ sessionId }, sender) {
  if (sender.tab) removeSession(sender.tab.id, sessionId);
  notifyState();
  return { status: 'ok' };
}

function handleIntegrationError({ payload }) {
  notifyPopup({
    type: MessageType.INTEGRATION_ERROR,
    message: `Could not process this site's microphone: ${payload?.error || 'unknown error'}`,
  });
  return { status: 'ok' };
}

const handlers = {
  [MessageType.START]: handleStart,
  [MessageType.STOP]: handleStop,
  [MessageType.TOGGLE_MONITOR]: handleToggleMonitor,
  [MessageType.GET_STATE]: handleGetState,
  [MessageType.INTEGRATION_START]: handleIntegrationStart,
  [MessageType.INTEGRATION_STOP]: handleIntegrationStop,
  [MessageType.INTEGRATION_ERROR]: handleIntegrationError,
  // Content scripts ask on page load whether Keddy is already running
  [MessageType.INTEGRATION_STATE]: () => ({ status: 'ok', active: isProcessing }),
};

// Not an async listener: Chrome only keeps sendResponse open for a literal `true`.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const handler = handlers[message?.type];
  if (!handler) return false;
  Promise.resolve()
    .then(() => handler(message, sender))
    .catch((error) => ({ status: 'error', error: error.message }))
    .then(sendResponse);
  return true;
});

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'offscreen-audio') return;
  offscreenPort = port;

  port.onMessage.addListener((msg) => {
    if (port !== offscreenPort) return; // from a document we already closed
    switch (msg.type) {
      case MessageType.OFFSCREEN_READY:
        pendingStart?.resolve();
        break;
      case MessageType.METER_UPDATE:
        if (isProcessing) {
          notifyState({ raw: msg.raw, clean: msg.clean, virtualMic: msg.virtualMic });
        };
        break;
      case MessageType.ERROR:
        if (pendingStart) {
          pendingStart.reject(new Error(msg.message));
        } else {
          notifyPopup({ type: MessageType.ERROR, message: msg.message });
        }
        break;
    }
  });

  port.onDisconnect.addListener(() => {
    if (port !== offscreenPort) return;
    offscreenPort = null;
    if (pendingStart) {
      pendingStart.reject(new Error('The audio engine closed unexpectedly.'));
    } else if (isProcessing) {
      handleStop();
    }
  });

  port.postMessage({
    type: MessageType.OFFSCREEN_START,
    deviceId: currentDeviceId || undefined,
  });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  removeTab(tabId);
  if (isProcessing) notifyState();
});

// Runs on install and on every update/reload, so keep the user's saved settings
chrome.runtime.onInstalled.addListener(async () => {
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: await loadSettings() });
});

chrome.runtime.onStartup.addListener(async () => {
  const settings = await loadSettings();
  if (!settings.startOnBrowserStart) return;
  const result = await handleStart({ deviceId: settings.defaultDeviceId });
  if (result.status !== 'started') console.warn('[Keddy] Automatic start failed:', result.error);
});
