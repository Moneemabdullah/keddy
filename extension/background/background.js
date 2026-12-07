import {
  MessageType,
} from '../shared/messages.js';
import {
  STORAGE_KEYS,
  DEFAULT_SETTINGS,
} from '../shared/constants.js';

let offscreenPort = null;
let offscreenUrl = null;
let isProcessing = false;
let currentDeviceId = null;
let portReadyPromise = null;
let portReadyResolve = null;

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

async function handleStart(message) {
  if (isProcessing) return { status: 'already_running' };

  try {
    await ensureOffscreenDocument();
    const { deviceId } = message;
    currentDeviceId = deviceId || undefined;

    // Wait for offscreen document to connect its port (it connects on load)
    await waitForPort();

    isProcessing = true;
    await sendToOffscreen({
      type: MessageType.OFFSCREEN_START,
      deviceId: currentDeviceId,
    });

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
  return { status: isProcessing ? 'running' : 'stopped', deviceId: currentDeviceId };
}

function notifyPopup(type, data) {
  chrome.runtime.sendMessage({ type, ...data }).catch(() => {});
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

// Extension lifecycle
chrome.runtime.onInstalled.addListener(async () => {
  try {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: DEFAULT_SETTINGS });
  } catch (e) {
    console.error('Failed to initialize settings:', e);
  }
});

// Service worker suspend - reset in-memory state only; offscreen cleanup is explicit on STOP
chrome.runtime.onSuspend.addListener(() => {
  isProcessing = false;
  currentDeviceId = null;
  offscreenPort = null;
  portReadyPromise = null;
  portReadyResolve = null;
});
