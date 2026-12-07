import {
  RnnoiseWorkletNode,
  loadRnnoise,
} from '@sapphi-red/web-noise-suppressor';
import rnnoiseWorkletUrl from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import rnnoiseWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';

const SAMPLE_RATE = 48000;
const PERMISSION_TIMEOUT_MS = 10000;

let audioContext = null;
let stream = null;
let source = null;
let rnnoiseNode = null;
let outputDestination = null;
let monitorElement = null;
let rawAnalyser = null;
let cleanAnalyser = null;
let animationFrame = 0;
let isRunning = false;
let workletReady = false;
let wasmBinary = null;

const rmsBuffer = new Uint8Array(1024);

export const state = {
  get isRunning() { return isRunning; },
  get context() { return audioContext; },
  get rawAnalyser() { return rawAnalyser; },
  get cleanAnalyser() { return cleanAnalyser; },
};

export function getRms(analyser) {
  if (!analyser) return 0;
  analyser.getByteTimeDomainData(rmsBuffer);
  let sum = 0;
  for (const value of rmsBuffer) {
    const sample = (value - 128) / 128;
    sum += sample * sample;
  }
  return Math.min(100, Math.round(Math.sqrt(sum / rmsBuffer.length) * 180));
}

async function withTimeout(promise, ms, errorMessage) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(errorMessage)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

export async function start({ deviceId, onError, onStarted }) {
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
      wasmBinary = await loadRnnoise({ url: rnnoiseWasmUrl });
      await audioContext.audioWorklet.addModule(rnnoiseWorkletUrl);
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
    onStarted?.();
  } catch (error) {
    console.error(error);
    await stop();
    onError?.(error.message || 'Could not start microphone processing.');
  }
}

export async function stop() {
  isRunning = false;
  cancelAnimationFrame(animationFrame);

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
}

export function enableMonitor() {
  if (!monitorElement) return false;
  monitorElement.play().catch(() => false);
  return true;
}

export function disableMonitor() {
  if (!monitorElement) return;
  monitorElement.pause();
}

function handleBeforeUnload() {
  stream?.getTracks().forEach((track) => track.stop());
  audioContext?.close();
}

window.addEventListener('beforeunload', handleBeforeUnload);
