export const MessageType = {
  // Popup -> Background
  START: 'START',
  STOP: 'STOP',
  TOGGLE_MONITOR: 'TOGGLE_MONITOR',
  GET_STATE: 'GET_STATE',

  // Background -> Offscreen (via port)
  OFFSCREEN_START: 'OFFSCREEN_START',
  OFFSCREEN_STOP: 'OFFSCREEN_STOP',
  OFFSCREEN_TOGGLE_MONITOR: 'OFFSCREEN_TOGGLE_MONITOR',

  // Offscreen -> Background (via port response or runtime.sendMessage)
  OFFSCREEN_READY: 'OFFSCREEN_READY',
  OFFSCREEN_STOPPED: 'OFFSCREEN_STOPPED',
  METER_UPDATE: 'METER_UPDATE',
  ERROR: 'ERROR',

  // Background -> Popup (via runtime.sendMessage)
  STATE_UPDATE: 'STATE_UPDATE',

  // Integration mode: Content script (ISOLATED) <-> Background
  INTEGRATION_START: 'INTEGRATION_START',
  INTEGRATION_STOP: 'INTEGRATION_STOP',
  INTEGRATION_STATE: 'INTEGRATION_STATE',
  TAB_ACTIVATED: 'TAB_ACTIVATED',
  TAB_DEACTIVATED: 'TAB_DEACTIVATED',
  INTEGRATION_ERROR: 'INTEGRATION_ERROR',

  // Bridge handshake: MAIN asks for its config, ISOLATED replies with asset URLs + state
  BRIDGE_HELLO: 'BRIDGE_HELLO',
  BRIDGE_CONFIG: 'BRIDGE_CONFIG',
};

// Which world posted a window.postMessage bridge message
export const BridgeSource = {
  MAIN: 'keddy-main',
  ISOLATED: 'keddy-isolated',
};

export const Target = {
  OFFSCREEN: 'offscreen',
  POPUP: 'popup',
  CONTENT: 'content',
};

// Message validation schema for window.postMessage bridge
export const VALID_MESSAGE_TYPES = [
  MessageType.INTEGRATION_START,
  MessageType.INTEGRATION_STOP,
  MessageType.INTEGRATION_STATE,
  MessageType.TAB_ACTIVATED,
  MessageType.TAB_DEACTIVATED,
  MessageType.INTEGRATION_ERROR,
  MessageType.BRIDGE_HELLO,
  MessageType.BRIDGE_CONFIG,
];
