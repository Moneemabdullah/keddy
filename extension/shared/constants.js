export const SAMPLE_RATE = 48000;
export const PERMISSION_TIMEOUT_MS = 10000;
export const ENGINE_START_TIMEOUT_MS = 20000;
export const METER_INTERVAL_MS = 100;

// Engine self-checks (offscreen/audio-engine.js)
export const HEALTH_CHECK_MS = 1000;
export const STALL_CHECKS = 4; // failed checks in a row before reconnecting
export const QUIET_REFRESH_MS = 5 * 60 * 1000;
export const QUIET_PEAK = 0.01; // processed level below this counts as not talking
export const RECONNECT_MIN_MS = 2000;
export const RECONNECT_MAX_MS = 30000;
export const OFFSCREEN_DOC_PATH = '/offscreen/offscreen.html';

export const RNNOISE_WASM_PATH = 'assets/rnnoise.wasm';
export const RNNOISE_SIMD_WASM_PATH = 'assets/rnnoise_simd.wasm';
export const RNNOISE_WORKLET_PATH = 'assets/rnnoiseWorklet.js';

// Device names created by scripts/keddy-virtual-mic.sh
export const VIRTUAL_SINK_LABEL = 'Keddy Output';
export const VIRTUAL_MIC_LABEL = 'Keddy Microphone';

export const DEFAULT_SETTINGS = {
  defaultDeviceId: '',
  monitorByDefault: false,
  theme: 'auto',
  startOnBrowserStart: false,
};

export const STORAGE_KEYS = {
  SETTINGS: 'keddy_settings',
};

// Integration mode constants
export const INTEGRATION_MODES = {
  STANDALONE: 'standalone',
  INTEGRATION: 'integration',
};

export const MESSAGE_VALIDATION = {
  MAX_SESSION_ID_LENGTH: 64,
};
