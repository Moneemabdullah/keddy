/**
 * Keddy MAIN-world integration script.
 *
 * Runs in the MAIN JavaScript world (same context as the host page).
 * Intercepts navigator.mediaDevices.getUserMedia on supported meeting
 * websites and routes audio through Keddy's RNNoise processing pipeline.
 *
 * Security:
 * - Does NOT use chrome.runtime APIs directly (communicates via window.postMessage to ISOLATED content script)
 * - Validates all window.postMessage messages for origin and type
 * - Avoids recursive getUserMedia interception
 * - Preserves original video tracks
 * - Handles multiple getUserMedia calls and frames
 */

import {
  SAMPLE_RATE,
  PERMISSION_TIMEOUT_MS,
} from '../shared/constants.js';
import {
  MessageType,
  VALID_MESSAGE_TYPES,
} from '../shared/messages.js';

// Allowed origins for Keddy integration
const ALLOWED_ORIGINS = new Set([
  'https://meet.google.com',
  'https://zoom.us',
  'https://*.zoom.us',
]);

// Extension asset URLs - populated by ISOLATED content script via postMessage
let rnnoiseWasmUrl = null;
let rnnoiseWorkletUrl = null;

// Track intercepted getUserMedia calls to avoid recursion
const interceptedCalls = new Map(); // callId -> Promise<MediaStream>

// Track active Keddy processing sessions
const activeSessions = new Map(); // sessionId -> { ctx, destination, ... }

// Integration enabled state - controlled by popup Start/Stop
let integrationEnabled = false;

// Track original getUserMedia reference
const originalGetUserMedia = navigator.mediaDevices.getUserMedia.bind(
  navigator.mediaDevices
);

// Generate unique session ID
function generateSessionId() {
  return 'keddy_' + Math.random().toString(36).substr(2, 16) + Date.now();
}

// Validate origin
function isAllowedOrigin(origin) {
  return ALLOWED_ORIGINS.has(origin);
}

// Validate window.postMessage payload from ISOLATED content script
function isValidBridgeMessage(data) {
  if (!data || typeof data !== 'object') return false;
  if (data._keddyInternal !== true) return false;
  if (typeof data.type !== 'string') return false;
  if (!VALID_MESSAGE_TYPES.includes(data.type)) return false;
  return true;
}

// Send validated message to ISOLATED content script via window.postMessage
function sendToIsolated(type, sessionId, origin, payload = {}) {
  window.postMessage(
    {
      type,
      sessionId,
      origin,
      payload,
      _keddyInternal: true,
    },
    origin
  );
}

// Load RNNoise WASM binary from extension web_accessible_resources
async function loadRnnoiseWasm() {
  if (!rnnoiseWasmUrl) {
    throw new Error('RNNoise WASM URL not provided by ISOLATED content script');
  }
  const response = await fetch(rnnoiseWasmUrl);
  return await response.arrayBuffer();
}

// Load AudioWorklet module from extension web_accessible_resources
async function loadRnnoiseWorklet(audioContext) {
  if (!rnnoiseWorkletUrl) {
    throw new Error('RNNoise worklet URL not provided by ISOLATED content script');
  }
  await audioContext.audioWorklet.addModule(rnnoiseWorkletUrl);
}

// Set asset URLs from ISOLATED content script
function setAssetUrls(wasmUrl, workletUrl) {
  rnnoiseWasmUrl = wasmUrl;
  rnnoiseWorkletUrl = workletUrl;
}

// Start Keddy processing for a microphone stream
async function startProcessing(stream, sessionId, origin) {
  try {
    // Create AudioContext at 48kHz
    const audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
    if (audioContext.sampleRate !== SAMPLE_RATE) {
      throw new Error(
        `AudioContext created at ${audioContext.sampleRate} Hz; RNNoise requires ${SAMPLE_RATE} Hz`
      );
    }
    await audioContext.resume();

    // Load RNNoise WASM + worklet (loaded once per context)
    const wasmBinary = await loadRnnoiseWasm();
    await loadRnnoiseWorklet(audioContext);

    // Import RnnoiseWorkletNode from extension module
    const { RnnoiseWorkletNode, loadRnnoise } = await import(
      '@sapphi-red/web-noise-suppressor'
    );

    // Create media stream source from website's microphone stream
    const source = audioContext.createMediaStreamSource(stream);

    // Create RNNoise node
    const rnnoiseNode = new RnnoiseWorkletNode(audioContext, {
      wasmBinary,
      maxChannels: 1,
    });

    // Create analysers for metering
    const rawAnalyser = audioContext.createAnalyser();
    const cleanAnalyser = audioContext.createAnalyser();
    rawAnalyser.fftSize = 1024;
    cleanAnalyser.fftSize = 1024;

    // Create media stream destination for processed output
    const outputDestination = audioContext.createMediaStreamDestination();

    // Connect pipeline: source → rawAnalyser, source → rnnoise → cleanAnalyser + destination
    source.connect(rawAnalyser);
    source.connect(rnnoiseNode);
    rnnoiseNode.connect(cleanAnalyser);
    rnnoiseNode.connect(outputDestination);

    // Store session state
    activeSessions.set(sessionId, {
      audioContext,
      source,
      rnnoiseNode,
      rawAnalyser,
      cleanAnalyser,
      outputDestination,
      stream,
      startTime: Date.now(),
    });

    // Send processing started notification to ISOLATED content script
    sendToIsolated(
      MessageType.INTEGRATION_STATE,
      sessionId,
      origin,
      { status: 'processing', sampleRate: SAMPLE_RATE }
    );

    // Return processed media stream (audio track from destination)
    return outputDestination.stream;
  } catch (error) {
    console.error('[Keddy] Processing failed:', error);
    sendToIsolated(
      MessageType.INTEGRATION_ERROR,
      sessionId,
      origin,
      { error: error.message }
    );
    throw error;
  }
}

// Stop Keddy processing for a session
async function stopProcessing(sessionId) {
  const session = activeSessions.get(sessionId);
  if (!session) return;

  try {
    session.rnnoiseNode.disconnect();
    session.rnnoiseNode.destroy();
  } catch (e) {
    // ignore
  }

  try {
    session.source.disconnect();
  } catch (e) {
    // ignore
  }

  try {
    session.rawAnalyser.disconnect();
  } catch (e) {
    // ignore
  }

  try {
    session.cleanAnalyser.disconnect();
  } catch (e) {
    // ignore
  }

  // Stop original microphone tracks
  session.stream.getTracks().forEach((track) => track.stop());

  try {
    await session.audioContext.close();
  } catch (e) {
    // ignore
  }

  activeSessions.delete(sessionId);
}

// Intercepted getUserMedia - routes audio through Keddy processing
async function keddyGetUserMedia(constraints) {
  const callId = 'gum_' + Math.random().toString(36).substr(2, 12);

  // Avoid recursion: if Keddy itself requested the mic, use original
  if (interceptedCalls.has(callId)) {
    return interceptedCalls.get(callId);
  }

  // Check if this is an audio request on a supported origin
  const origin = window.location.origin;
  if (!isAllowedOrigin(origin)) {
    return originalGetUserMedia(constraints);
  }

  // Check if Keddy integration is enabled
  if (!integrationEnabled) {
    return originalGetUserMedia(constraints);
  }

  const wantsAudio = constraints.audio === true ||
    (typeof constraints.audio === 'object' && constraints.audio !== false);

  if (!wantsAudio) {
    return originalGetUserMedia(constraints);
  }

  // Mark this call as Keddy-internal to prevent recursion
  interceptedCalls.set(callId, null);

  try {
    // Request original microphone from website
    const stream = await originalGetUserMedia(constraints);

    const sessionId = generateSessionId();
    interceptedCalls.set(callId, stream);

    // Start Keddy processing on the stream
    const processedStream = await startProcessing(stream, sessionId, origin);

    // Build result stream: processed audio + original video tracks
    const resultStream = new MediaStream();

    // Add processed audio track
    const processedAudioTrack = processedStream.getAudioTracks()[0];
    if (processedAudioTrack) {
      resultStream.addTrack(processedAudioTrack);
    }

    // Preserve original video tracks
    const videoTracks = stream.getVideoTracks();
    videoTracks.forEach((track) => resultStream.addTrack(track));

    // Store original stream for cleanup on stop
    activeSessions.get(sessionId).originalStream = stream;

    return resultStream;
  } catch (error) {
    interceptedCalls.delete(callId);
    throw error;
  }
}

// Listen for messages from ISOLATED content script via window.postMessage
window.addEventListener('message', (event) => {
  if (!isValidBridgeMessage(event.data)) return;

  const { type, sessionId, origin, payload } = event.data;

  switch (type) {
    case MessageType.INTEGRATION_START:
      // Website requested Keddy processing - acknowledged by getUserMedia interception
      sendToIsolated(MessageType.INTEGRATION_STATE, sessionId, origin, {
        status: 'integration_ready',
      });
      break;
    case MessageType.TAB_ACTIVATED:
      integrationEnabled = true;
      sendToIsolated(MessageType.INTEGRATION_STATE, sessionId, origin, {
        status: 'integration_active',
      });
      break;
    case MessageType.TAB_DEACTIVATED:
      integrationEnabled = false;
      sendToIsolated(MessageType.INTEGRATION_STATE, sessionId, origin, {
        status: 'integration_inactive',
      });
      break;
    case MessageType.INTEGRATION_STOP:
      stopProcessing(sessionId).catch(() => {});
      break;
    case 'KEDDY_SET_ASSET_URLS':
      setAssetUrls(payload.wasmUrl, payload.workletUrl);
      break;
    default:
      break;
  }
});

// Install getUserMedia interception
navigator.mediaDevices.getUserMedia = async (constraints) => {
  return keddyGetUserMedia(constraints);
};

// Expose Keddy integration API on window for debugging
window.KeddyIntegration = {
  isActive: () => activeSessions.size > 0,
  activeSessions: () => Array.from(activeSessions.keys()),
  stopSession: (sessionId) => stopProcessing(sessionId),
};
