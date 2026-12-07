import {
  RnnoiseWorkletNode,
  loadRnnoise,
} from '@sapphi-red/web-noise-suppressor';
import {
  SAMPLE_RATE,
  PERMISSION_TIMEOUT_MS,
  RNNOISE_WASM_PATH,
  RNNOISE_SIMD_WASM_PATH,
  RNNOISE_WORKLET_PATH,
} from '../shared/constants.js';
import {
  MessageType,
} from '../shared/messages.js';

function getAssetUrl(path) {
  return chrome.runtime.getURL(path);
}

let audioContext = null;
let stream = null;
let source = null;
let rnnoiseNode = null;
let outputDestination = null;
let monitorElement = null;
let rawAnalyser = null;
let cleanAnalyser = null;
let meterInterval = null;
let isRunning = false;
let workletReady = false;
let wasmBinary = null;
let port = null;

const rmsBuffer = new Uint8Array(1024);

function getRms(analyser) {
  if (!analyser) return 0;
  analyser.getByteTimeDomainData(rmsBuffer);
  let sum = 0;
  for (const value of rmsBuffer) {
    const sample = (value - 128) / 128;
    sum += sample * sample;
  }
  return Math.min(100, Math.round(Math.sqrt(sum / rmsBuffer.length) * 180));
}

function sendStatus(running, raw, clean) {
  if (!port) return;
  port.postMessage({
    type: MessageType.STATUS_CHANGE,
    running,
    ...(raw !== undefined && clean !== undefined ? { raw, clean } : {}),
  });
}

function sendError(message) {
  if (!port) return;
  port.postMessage({ type: MessageType.ERROR, message });
}

async function withTimeout(promise, ms, errorMessage) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(errorMessage)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

async function startEngine({ deviceId }) {
  if (isRunning) return;

  try {
    const audioConstraints = {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      sampleRate: SAMPLE_RATE,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    };

    stream = await withTimeout(
      navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false }),
      PERMISSION_TIMEOUT_MS,
      'Microphone permission request timed out. Please try again.'
    );

    audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
    if (audioContext.sampleRate !== SAMPLE_RATE) {
      throw new Error(`This browser created an ${audioContext.sampleRate} Hz context; RNNoise requires ${SAMPLE_RATE} Hz.`);
    }
    await audioContext.resume();

    if (!workletReady) {
      wasmBinary = await loadRnnoise({ url: getAssetUrl(RNNOISE_WASM_PATH) });
      await audioContext.audioWorklet.addModule(getAssetUrl(RNNOISE_WORKLET_PATH));
      workletReady = true;
    }

    source = audioContext.createMediaStreamSource(stream);
    rnnoiseNode = new RnnoiseWorkletNode(audioContext, {
      wasmBinary,
      maxChannels: 1,
    });

    rawAnalyser = audioContext.createAnalyser();
    cleanAnalyser = audioContext.createAnalyser();
    rawAnalyser.fftSize = 1024;
    cleanAnalyser.fftSize = 1024;

    outputDestination = audioContext.createMediaStreamDestination();

    source.connect(rawAnalyser);
    source.connect(rnnoiseNode);
    rnnoiseNode.connect(cleanAnalyser);
    rnnoiseNode.connect(outputDestination);

    monitorElement = new Audio();
    monitorElement.srcObject = outputDestination.stream;
    monitorElement.autoplay = false;
    monitorElement.volume = 1;

    isRunning = true;

    meterInterval = setInterval(() => {
      const raw = getRms(rawAnalyser);
      const clean = getRms(cleanAnalyser);
      sendStatus(true, raw, clean);
    }, 100);

    port.postMessage({ type: MessageType.OFFSCREEN_READY });
  } catch (error) {
    console.error(error);
    await stopEngine({ notify: false });

    let errorMessage = error.message || 'Could not start microphone processing.';
    if (error.name === 'NotAllowedError') {
      errorMessage = 'Microphone permission denied. Please grant microphone access to Keddy in Chrome settings and try again.';
    } else if (error.name === 'NotFoundError') {
      errorMessage = 'No microphone found. Please connect a microphone and try again.';
    } else if (error.name === 'NotSupportedError') {
      errorMessage = '48 kHz sample rate not supported by this microphone. Try a different device.';
    } else if (error.name === 'TimeoutError' || error.message.includes('timed out')) {
      errorMessage = 'Microphone permission request timed out. Please try again.';
    }

    sendError(errorMessage);
  }
}

async function stopEngine({ notify = true } = {}) {
  isRunning = false;

  if (meterInterval) {
    clearInterval(meterInterval);
    meterInterval = null;
  }

  if (monitorElement) {
    monitorElement.pause();
    monitorElement.srcObject = null;
    monitorElement = null;
  }

  if (source) {
    try { source.disconnect(); } catch {}
    source = null;
  }
  if (rnnoiseNode) {
    try { rnnoiseNode.disconnect(); } catch {}
    try { rnnoiseNode.destroy(); } catch {}
    rnnoiseNode = null;
  }
  if (rawAnalyser) {
    try { rawAnalyser.disconnect(); } catch {}
    rawAnalyser = null;
  }
  if (cleanAnalyser) {
    try { cleanAnalyser.disconnect(); } catch {}
    cleanAnalyser = null;
  }
  if (stream) {
    stream.getTracks().forEach((track) => track.stop());
    stream = null;
  }
  if (audioContext) {
    await audioContext.close();
    audioContext = null;
  }

  outputDestination = null;

  if (notify && port) {
    port.postMessage({ type: MessageType.OFFSCREEN_STOPPED });
  }
}

function enableMonitor() {
  if (!monitorElement) return false;
  monitorElement.play().catch(() => false);
  return true;
}

function disableMonitor() {
  if (!monitorElement) return;
  monitorElement.pause();
}

function connectToBackground() {
  port = chrome.runtime.connect({ name: 'offscreen-audio' });
  port.onMessage.addListener((msg) => {
    const { type } = msg;
    switch (type) {
      case MessageType.OFFSCREEN_START:
        startEngine({ deviceId: msg.deviceId });
        break;
      case MessageType.OFFSCREEN_STOP:
        stopEngine({ notify: true });
        break;
      case MessageType.OFFSCREEN_TOGGLE_MONITOR:
        if (msg.enabled) {
          enableMonitor();
        } else {
          disableMonitor();
        }
        break;
      default:
        break;
    }
  });

  port.onDisconnect.addListener(() => {
    port = null;
    if (isRunning) {
      stopEngine({ notify: false });
    }
  });
}

// Verify AudioWorklet is available before doing anything
if (!window.AudioWorklet) {
  const errorPort = chrome.runtime.connect({ name: 'offscreen-audio' });
  errorPort.postMessage({
    type: MessageType.ERROR,
    message: 'AudioWorklet is not available in this browser. Keddy requires a Chromium-based browser with AudioWorklet support.',
  });
} else {
  connectToBackground();
}

window.addEventListener('beforeunload', async () => {
  stream?.getTracks().forEach((track) => track.stop());
  audioContext?.close();
});
