export const MessageType = {
  // Popup -> Background
  START: 'START',
  STOP: 'STOP',
  TOGGLE_MONITOR: 'TOGGLE_MONITOR',
  GET_DEVICES: 'GET_DEVICES',
  GET_STATE: 'GET_STATE',

  // Background -> Offscreen (via port)
  OFFSCREEN_START: 'OFFSCREEN_START',
  OFFSCREEN_STOP: 'OFFSCREEN_STOP',
  OFFSCREEN_TOGGLE_MONITOR: 'OFFSCREEN_TOGGLE_MONITOR',

  // Offscreen -> Background (via port response or runtime.sendMessage)
  OFFSCREEN_READY: 'OFFSCREEN_READY',
  OFFSCREEN_STOPPED: 'OFFSCREEN_STOPPED',
  METER_UPDATE: 'METER_UPDATE',
  STATUS_CHANGE: 'STATUS_CHANGE',
  ERROR: 'ERROR',

  // Background -> Popup (via runtime.sendMessage)
  STATE_UPDATE: 'STATE_UPDATE',
};

export const Target = {
  OFFSCREEN: 'offscreen',
  POPUP: 'popup',
};
