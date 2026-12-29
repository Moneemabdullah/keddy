/**
 * Keddy MAIN-world integration script.
 *
 * Runs in the page's own JavaScript world and replaces
 * navigator.mediaDevices.getUserMedia so that, while Keddy is on, the site gets
 * an RNNoise-processed microphone track. It has no chrome.* APIs; everything
 * goes through the ISOLATED content script via window.postMessage.
 */

import { RnnoiseWorkletNode, loadRnnoise } from '@sapphi-red/web-noise-suppressor';
import { SAMPLE_RATE } from '../shared/constants.js';
import { MessageType, BridgeSource } from '../shared/messages.js';
import { isSupportedOrigin, isValidBridgeMessage } from '../shared/validation.js';

const CONFIG_TIMEOUT_MS = 1000;

const activeSessions = new Map(); // sessionId -> { setEnabled, stop }
let integrationEnabled = false;
let assets = null;
let wasmBinary = null;

// Resolves when the first config arrives, so a getUserMedia call made during
// page load does not miss that Keddy is already on.
let markConfigured;
const configured = new Promise((resolve) => {
  markConfigured = resolve;
});

function sendToIsolated(type, sessionId = 'system', payload = {}) {
  window.postMessage(
    {
      source: BridgeSource.MAIN,
      type,
      sessionId,
      origin: window.location.origin,
      payload,
    },
    window.location.origin
  );
}

function setEnabled(enabled) {
  integrationEnabled = enabled;
  for (const session of activeSessions.values()) session.setEnabled(enabled);
}

// Without a user gesture on the page, Chrome keeps an AudioContext suspended.
// Do not wait for resume(): it would block the site's getUserMedia call.
function keepRunning(audioContext) {
  const events = ['pointerdown', 'keydown'];
  const onGesture = () => audioContext.resume().catch(() => {});
  const update = () => {
    const stalled = !['running', 'closed'].includes(audioContext.state);
    if (stalled) onGesture(); // the browser can also suspend it during a call
    const method = stalled ? 'addEventListener' : 'removeEventListener';
    events.forEach((name) => window[method](name, onGesture, true));
  };
  audioContext.addEventListener('statechange', update);
  update();
}

// The site only sees the processed track. Release the real microphone when the
// site has stopped that track and every clone of it.
function linkTrackLifetime(processedTrack, micTrack, onAllStopped) {
  const live = new Set();

  function wrap(track) {
    live.add(track);
    const nativeStop = track.stop.bind(track);
    const nativeClone = track.clone.bind(track);
    const nativeSettings = track.getSettings.bind(track);
    track.stop = () => {
      nativeStop();
      if (live.delete(track) && live.size === 0) onAllStopped();
    };
    track.clone = () => wrap(nativeClone());
    // Sites use these to show which microphone is selected
    track.getSettings = () => ({ ...nativeSettings(), ...micTrack.getSettings() });
    Object.defineProperty(track, 'label', { get: () => micTrack.label });
    return track;
  }

  // Microphone unplugged or permission revoked
  micTrack.addEventListener('ended', () => {
    for (const track of [...live]) {
      track.stop();
      track.dispatchEvent(new Event('ended'));
    }
  });

  return wrap(processedTrack);
}

async function createProcessedTrack(micTrack) {
  if (!assets) throw new Error('Keddy assets are not available');

  const audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    if (audioContext.sampleRate !== SAMPLE_RATE) {
      throw new Error(`RNNoise requires a ${SAMPLE_RATE} Hz AudioContext`);
    }
    wasmBinary ??= await loadRnnoise({ url: assets.wasmUrl, simdUrl: assets.simdWasmUrl });
    await audioContext.audioWorklet.addModule(assets.workletUrl);

    const source = audioContext.createMediaStreamSource(new MediaStream([micTrack]));
    const rnnoiseNode = new RnnoiseWorkletNode(audioContext, { wasmBinary, maxChannels: 1 });
    // Downmix stereo microphones instead of dropping a channel
    rnnoiseNode.channelCount = 1;
    rnnoiseNode.channelCountMode = 'explicit';
    const destination = audioContext.createMediaStreamDestination();
    rnnoiseNode.connect(destination);
    keepRunning(audioContext);

    const sessionId = `keddy_${crypto.randomUUID()}`;
    const session = {
      // When Keddy is switched off mid-call, pass the raw microphone through so
      // the user is not muted
      setEnabled(enabled) {
        source.disconnect();
        source.connect(enabled ? rnnoiseNode : destination);
      },
      stop() {
        if (!activeSessions.delete(sessionId)) return;
        micTrack.stop();
        source.disconnect();
        rnnoiseNode.disconnect();
        rnnoiseNode.destroy();
        audioContext.close().catch(() => {});
        sendToIsolated(MessageType.INTEGRATION_STOP, sessionId);
      },
    };
    session.setEnabled(integrationEnabled);
    activeSessions.set(sessionId, session);

    const track = linkTrackLifetime(
      destination.stream.getAudioTracks()[0],
      micTrack,
      session.stop
    );
    sendToIsolated(MessageType.INTEGRATION_START, sessionId);
    return track;
  } catch (error) {
    audioContext.close().catch(() => {});
    throw error;
  }
}

function install() {
  const { mediaDevices } = navigator;
  const originalGetUserMedia = mediaDevices.getUserMedia.bind(mediaDevices);

  mediaDevices.getUserMedia = async (constraints) => {
    if (!constraints?.audio) return originalGetUserMedia(constraints);

    await Promise.race([
      configured,
      new Promise((resolve) => setTimeout(resolve, CONFIG_TIMEOUT_MS)),
    ]);
    const stream = await originalGetUserMedia(constraints);
    if (!integrationEnabled) return stream;

    try {
      const track = await createProcessedTrack(stream.getAudioTracks()[0]);
      const result = new MediaStream([track, ...stream.getVideoTracks()]);
      // Native stream.clone() would bypass the wrapped track.clone()
      result.clone = () => new MediaStream(result.getTracks().map((t) => t.clone()));
      return result;
    } catch (error) {
      // A working unprocessed microphone beats none
      console.error('[Keddy] Processing failed, using the original microphone:', error);
      sendToIsolated(MessageType.INTEGRATION_ERROR, 'system', { error: error.message });
      return stream;
    }
  };

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (!isValidBridgeMessage(event.data, BridgeSource.ISOLATED)) return;

    const { type, payload } = event.data;
    switch (type) {
      case MessageType.BRIDGE_CONFIG:
        assets = payload;
        setEnabled(payload.active);
        markConfigured();
        break;
      case MessageType.TAB_ACTIVATED:
        setEnabled(true);
        break;
      case MessageType.TAB_DEACTIVATED:
        setEnabled(false);
        break;
    }
  });

  // For debugging from the page console
  window.KeddyIntegration = {
    isEnabled: () => integrationEnabled,
    activeSessions: () => Array.from(activeSessions.keys()),
  };

  sendToIsolated(MessageType.BRIDGE_HELLO);
}

// mediaDevices is missing on insecure (http) pages
if (isSupportedOrigin(window.location.origin) && navigator.mediaDevices) install();
