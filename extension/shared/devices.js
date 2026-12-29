import { VIRTUAL_MIC_LABEL, VIRTUAL_SINK_LABEL } from './constants.js';

// Keddy's own virtual devices: using them as input would feed Keddy its own output
function isKeddyDevice(label) {
  return label.includes(VIRTUAL_MIC_LABEL) || label.includes(VIRTUAL_SINK_LABEL);
}

// Must run in a page (popup, options): service workers have no navigator.mediaDevices.
// Until the user grants microphone access, Chrome hides device IDs and labels,
// so the list is empty.
export async function listMicrophones() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    // 'default' duplicates the "Default microphone" option already in the UI
    .filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default')
    .filter((d) => !isKeddyDevice(d.label))
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
}

export async function hasMicrophonePermission() {
  const { state } = await navigator.permissions.query({ name: 'microphone' });
  return state === 'granted';
}
