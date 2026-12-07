export const SAMPLE_RATE = 48000;
export const PERMISSION_TIMEOUT_MS = 10000;
export const METER_INTERVAL_MS = 100;
export const OFFSCREEN_DOC_PATH = '/offscreen/offscreen.html';

export const RNNOISE_WASM_PATH = 'assets/rnnoise.wasm';
export const RNNOISE_SIMD_WASM_PATH = 'assets/rnnoise_simd.wasm';
export const RNNOISE_WORKLET_PATH = 'assets/rnnoiseWorklet.js';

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

export const SUPPORTED_ORIGINS = [
  'https://meet.google.com',
  'https://zoom.us',
  'https://*.zoom.us',
];

export const MESSAGE_VALIDATION = {
  MAX_SESSION_ID_LENGTH: 64,
  MAX_ORIGIN_LENGTH: 256,
};
