import {
  RnnoiseWorkletNode,
  loadRnnoise,
} from '@sapphi-red/web-noise-suppressor';
import {
  SAMPLE_RATE,
  PERMISSION_TIMEOUT_MS,
  METER_INTERVAL_MS,
  HEALTH_CHECK_MS,
  STALL_CHECKS,
  QUIET_REFRESH_MS,
  QUIET_PEAK,
  RECONNECT_MIN_MS,
  RECONNECT_MAX_MS,
  VIRTUAL_SINK_LABEL,
  RNNOISE_WASM_PATH,
  RNNOISE_SIMD_WASM_PATH,
  RNNOISE_WORKLET_PATH,
} from '../shared/constants.js';
import { MessageType } from '../shared/messages.js';

let port = null;
let wasmBinary = null;
let isRunning = false;
let monitoring = false;
let selectedDeviceId;
let pipeline = null; // everything from microphone to outputs, see createPipeline
let session = 0; // changes on every start/stop, so slow async work can tell it is stale
let meterInterval = null;
let healthInterval = null;

function sendError(message) {
  port?.postMessage({ type: MessageType.ERROR, message });
}

function describeError(error) {
  switch (error.name) {
    case 'NotAllowedError':
      return 'Microphone permission denied. Please grant microphone access to Keddy in Chrome settings and try again.';
    case 'NotFoundError':
      return 'No microphone found. Please connect a microphone and try again.';
    case 'OverconstrainedError':
      return 'The selected microphone is not available. Choose another one and try again.';
    case 'NotSupportedError':
      return '48 kHz sample rate not supported by this microphone. Try a different device.';
    default:
      return error.message || 'Could not start microphone processing.';
  }
}

async function withTimeout(promise, ms, errorMessage) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(errorMessage)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timeoutId));
}

function openMicrophone(deviceId) {
  return withTimeout(
    navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
        sampleRate: SAMPLE_RATE,
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
      },
      video: false,
    }),
    PERMISSION_TIMEOUT_MS,
    'Microphone permission request timed out. Please try again.'
  );
}

// Build a complete chain: microphone → RNNoise → monitor and virtual microphone.
// Chains are independent, so a new one can be running before the old one closes.
async function createPipeline(stream) {
  const audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
  const p = {
    audioContext,
    stream,
    rnnoiseNode: null,
    rawAnalyser: null,
    cleanAnalyser: null,
    monitorElement: null,
    virtualMicElement: null, // plays into the "Keddy Output" sink for desktop apps
    failed: false,
    closed: false,
  };

  try {
    if (audioContext.sampleRate !== SAMPLE_RATE) {
      throw new Error(`This browser created an ${audioContext.sampleRate} Hz context; RNNoise requires ${SAMPLE_RATE} Hz.`);
    }
    await audioContext.resume();

    // loadRnnoise picks simdUrl on SIMD-capable CPUs, so both URLs are required
    wasmBinary ??= await loadRnnoise({
      url: chrome.runtime.getURL(RNNOISE_WASM_PATH),
      simdUrl: chrome.runtime.getURL(RNNOISE_SIMD_WASM_PATH),
    });
    // Worklet modules are registered per AudioContext
    await audioContext.audioWorklet.addModule(chrome.runtime.getURL(RNNOISE_WORKLET_PATH));

    const source = audioContext.createMediaStreamSource(stream);
    p.rnnoiseNode = new RnnoiseWorkletNode(audioContext, { wasmBinary, maxChannels: 1 });
    p.rnnoiseNode.addEventListener('processorerror', () => {
      p.failed = true;
    });
    p.rawAnalyser = audioContext.createAnalyser();
    p.cleanAnalyser = audioContext.createAnalyser();
    p.rawAnalyser.fftSize = 1024;
    p.cleanAnalyser.fftSize = 1024;
    const destination = audioContext.createMediaStreamDestination();

    source.connect(p.rawAnalyser);
    source.connect(p.rnnoiseNode);
    p.rnnoiseNode.connect(p.cleanAnalyser);
    p.rnnoiseNode.connect(destination);

    p.outputStream = destination.stream;
    p.monitorElement = new Audio();
    p.monitorElement.srcObject = p.outputStream;
    await updateVirtualMic(p);
    return p;
  } catch (error) {
    closePipeline(p);
    throw error;
  }
}

function closePipeline(p) {
  if (!p || p.closed) return;
  p.closed = true;
  disconnectVirtualMic(p);
  if (p.monitorElement) {
    p.monitorElement.pause();
    p.monitorElement.srcObject = null;
  }
  p.rnnoiseNode?.disconnect();
  p.rnnoiseNode?.destroy();
  p.stream.getTracks().forEach((track) => track.stop());
  p.audioContext.close().catch(() => {});
}

function applyMonitoring(p) {
  if (monitoring) p.monitorElement.play().catch(console.error);
  else p.monitorElement.pause();
}

// --- Virtual microphone for desktop apps ---

function disconnectVirtualMic(p) {
  if (!p.virtualMicElement) return;
  p.virtualMicElement.pause();
  p.virtualMicElement.srcObject = null;
  p.virtualMicElement = null;
}

// Send processed audio to the virtual microphone if it is installed. Never play
// unless the sink is set: the default output would let users hear themselves.
async function updateVirtualMic(p) {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const sink = devices.find(
    (d) =>
      d.kind === 'audiooutput' &&
      d.deviceId !== 'default' &&
      d.label.includes(VIRTUAL_SINK_LABEL)
  );
  if (!sink || p.closed) {
    disconnectVirtualMic(p);
    return;
  }
  if (p.virtualMicElement?.sinkId === sink.deviceId) return;

  disconnectVirtualMic(p);
  const element = new Audio();
  try {
    await element.setSinkId(sink.deviceId);
    if (p.closed) return;
    element.srcObject = p.outputStream;
    p.virtualMicElement = element;
    await element.play();
  } catch (error) {
    if (p.closed) return;
    console.error('Could not use the Keddy virtual microphone:', error);
    if (p.virtualMicElement === element) disconnectVirtualMic(p);
  }
}

// --- Health checks ---
//
// During long calls the microphone, the processor or an output can stop without
// any error, leaving Keddy "on" but silent. Check each part and reconnect.

const samples = new Float32Array(1024);

function getPeak(analyser) {
  analyser.getFloatTimeDomainData(samples);
  return samples.reduce((max, v) => Math.max(max, Math.abs(v)), 0);
}

const health = {};

function resetHealth() {
  health.stalled = 0;
  health.lastOutputTime = -1;
  health.quietSince = Date.now();
}

// Failures that cannot recover by themselves
function findFailure(p) {
  if (p.failed) return 'the noise processor crashed';
  const [track] = p.stream.getAudioTracks();
  return track.readyState === 'ended' ? 'the microphone was disconnected' : null;
}

// Returns why the pipeline looks dead right now, or null if it looks fine. This
// may pass by itself, so it only counts after STALL_CHECKS in a row.
function findStall(p) {
  if (p.stream.getAudioTracks()[0].muted) return 'the microphone is not sending audio';
  if (p.audioContext.state !== 'running') {
    p.audioContext.resume().catch(() => {});
    return 'audio processing is suspended';
  }
  // A working microphone always has some noise; exact zeros mean no data
  const raw = getPeak(p.rawAnalyser);
  if (raw === 0) return 'the microphone is sending only silence';
  if (raw > 0.05 && getPeak(p.cleanAnalyser) === 0) return 'the noise processor stopped';

  const output = p.virtualMicElement;
  if (output) {
    const stuck = output.paused || output.currentTime === health.lastOutputTime;
    health.lastOutputTime = output.currentTime;
    if (stuck) return 'the virtual microphone stopped playing';
  }
  return null;
}

let reconnecting = false;
let reconnectDelay = RECONNECT_MIN_MS;
let nextReconnectAt = 0;
let healthySince = 0;

async function reconnect(reason) {
  const mySession = session;
  reconnecting = true;
  console.warn(`[Keddy] Reconnecting: ${reason}`);
  try {
    let stream;
    try {
      stream = await openMicrophone(selectedDeviceId);
    } catch (error) {
      // Selected microphone unplugged: the default one beats silence
      if (!selectedDeviceId || !['OverconstrainedError', 'NotFoundError'].includes(error.name)) {
        throw error;
      }
      stream = await openMicrophone();
    }
    if (mySession !== session) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    const next = await createPipeline(stream);
    if (mySession !== session) {
      closePipeline(next);
      return;
    }
    const old = pipeline;
    pipeline = next;
    applyMonitoring(next);
    closePipeline(old);
  } catch (error) {
    console.error('[Keddy] Reconnect failed:', error);
    if (mySession === session) sendError(`Keddy lost the microphone and is retrying. ${describeError(error)}`);
  } finally {
    reconnecting = false;
    if (mySession === session) resetHealth();
  }
}

async function checkHealth() {
  if (!isRunning || reconnecting) return;
  const p = pipeline;
  const now = Date.now();

  await updateVirtualMic(p); // the sink can appear or disappear at any time
  if (!isRunning || reconnecting || p !== pipeline) return;

  const failure = findFailure(p);
  const problem = failure || findStall(p);
  if (problem) {
    healthySince = 0;
    health.stalled += 1;
    if ((failure || health.stalled >= STALL_CHECKS) && now >= nextReconnectAt) {
      // Back off, e.g. when a hardware mute switch makes the microphone silent
      nextReconnectAt = now + reconnectDelay;
      reconnectDelay = Math.min(reconnectDelay * 2, RECONNECT_MAX_MS);
      await reconnect(problem);
    }
    return;
  }

  health.stalled = 0;
  healthySince ||= now;
  if (now - healthySince > RECONNECT_MAX_MS) reconnectDelay = RECONNECT_MIN_MS;

  // A stream dropped by the system is not visible from here, so renew everything
  // while nobody is talking.
  if (getPeak(p.cleanAnalyser) > QUIET_PEAK) health.quietSince = now;
  else if (now - health.quietSince > QUIET_REFRESH_MS) await reconnect('routine refresh while quiet');
}

// --- Start / stop ---

function getLevel(analyser) {
  analyser.getFloatTimeDomainData(samples);
  const sum = samples.reduce((total, v) => total + v * v, 0);
  return Math.min(100, Math.round(Math.sqrt(sum / samples.length) * 180));
}

function sendMeters() {
  port?.postMessage({
    type: MessageType.METER_UPDATE,
    raw: getLevel(pipeline.rawAnalyser),
    clean: getLevel(pipeline.cleanAnalyser),
    virtualMic: pipeline.virtualMicElement !== null,
  });
}

async function startEngine({ deviceId }) {
  if (isRunning) return;
  const mySession = ++session;
  selectedDeviceId = deviceId;
  try {
    const created = await createPipeline(await openMicrophone(deviceId));
    if (mySession !== session) {
      closePipeline(created);
      return;
    }
    pipeline = created;
    isRunning = true;
    resetHealth();
    meterInterval = setInterval(sendMeters, METER_INTERVAL_MS);
    healthInterval = setInterval(() => checkHealth().catch(console.error), HEALTH_CHECK_MS);
    port?.postMessage({ type: MessageType.OFFSCREEN_READY });
  } catch (error) {
    console.error(error);
    sendError(describeError(error));
  }
}

function stopEngine() {
  session += 1;
  isRunning = false;
  monitoring = false;
  clearInterval(meterInterval);
  clearInterval(healthInterval);
  closePipeline(pipeline);
  pipeline = null;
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
        stopEngine();
        port.postMessage({ type: MessageType.OFFSCREEN_STOPPED });
        break;
      case MessageType.OFFSCREEN_TOGGLE_MONITOR:
        monitoring = msg.enabled;
        if (pipeline) applyMonitoring(pipeline);
        break;
      default:
        break;
    }
  });

  port.onDisconnect.addListener(() => {
    port = null;
    stopEngine();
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

window.addEventListener('pagehide', stopEngine);
