import { MessageType } from '../shared/messages.js';
import { STORAGE_KEYS, DEFAULT_SETTINGS } from '../shared/constants.js';
import { listMicrophones, hasMicrophonePermission } from '../shared/devices.js';
import { loadTheme } from '../shared/theme.js';

const startStopBtn = document.querySelector('#startStopBtn');
const btnLabel = document.querySelector('#btnLabel');
const statusBadge = document.querySelector('#statusBadge');
const badgeText = document.querySelector('#badgeText');
const deviceSelect = document.querySelector('#deviceSelect');
const monitorToggle = document.querySelector('#monitorToggle');
const monitorHint = document.querySelector('#monitorHint');
const rawBar = document.querySelector('#rawBar');
const cleanBar = document.querySelector('#cleanBar');
const rawValue = document.querySelector('#rawValue');
const cleanValue = document.querySelector('#cleanValue');
const messageEl = document.querySelector('#message');
const integrationStatus = document.querySelector('#integrationStatus');
const connections = document.querySelector('#connections');
const virtualMicStatus = document.querySelector('#virtualMicStatus');

let isRunning = false;

function setMessage(text, type = 'info') {
  messageEl.textContent = text;
  messageEl.className = `message ${type}`;
}

function setStatus(running) {
  isRunning = running;
  startStopBtn.classList.toggle('active', running);
  btnLabel.textContent = running ? 'Stop' : 'Start';
  statusBadge.classList.toggle('active', running);
  badgeText.textContent = running ? 'On' : 'Off';
  monitorToggle.disabled = !running;
  if (!running) monitorToggle.checked = false;
  monitorHint.textContent = running
    ? 'Plays your voice back. Use headphones.'
    : 'Start Keddy to use this';
  setVirtualMicActive(false); // the next meter update shows it if connected
  updateMetersDisplay(0, 0);
}

function updateConnections() {
  connections.hidden = integrationStatus.hidden && virtualMicStatus.hidden;
}

function setIntegrationActive(active) {
  integrationStatus.hidden = !active;
  updateConnections();
}

function setVirtualMicActive(active) {
  virtualMicStatus.hidden = !active;
  updateConnections();
}

function updateMetersDisplay(raw, clean) {
  if (rawBar) rawBar.style.width = `${raw}%`;
  if (cleanBar) cleanBar.style.width = `${clean}%`;
  if (rawValue) rawValue.textContent = `${raw}%`;
  if (cleanValue) cleanValue.textContent = `${clean}%`;
}

async function loadSettings() {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return { ...DEFAULT_SETTINGS, ...stored[STORAGE_KEYS.SETTINGS] };
}

async function loadDevices(selectedId = deviceSelect.value) {
  const microphones = await listMicrophones();
  deviceSelect.replaceChildren(new Option('Default microphone', ''));
  microphones.forEach((mic) => deviceSelect.append(new Option(mic.label, mic.deviceId)));
  const exists = microphones.some((mic) => mic.deviceId === selectedId);
  deviceSelect.value = exists ? selectedId : '';
}

// Opening a tab closes the popup, so the permission page finishes the start itself
function openPermissionPage({ start }) {
  const query = start ? '?start=1' : '';
  return chrome.tabs.create({
    url: chrome.runtime.getURL(`permission/permission.html${query}`),
  });
}

async function start() {
  startStopBtn.disabled = true;
  try {
    if (!(await hasMicrophonePermission())) {
      await openPermissionPage({ start: true });
      return;
    }
    setMessage('Starting Keddy…', 'info');
    const response = await chrome.runtime.sendMessage({
      type: MessageType.START,
      deviceId: deviceSelect.value || undefined,
    });
    if (response?.status === 'started') {
      setStatus(true);
      setMessage('Keddy is keeping you clear. 🐻', 'success');
    } else {
      setStatus(false);
      setMessage(response?.error || 'Could not start Keddy. Please try again.', 'error');
    }
  } finally {
    startStopBtn.disabled = false;
  }
}

async function stop() {
  await chrome.runtime.sendMessage({ type: MessageType.STOP });
  setStatus(false);
  setIntegrationActive(false);
  setMessage('Stopped. Your microphone is released.', 'info');
}

async function handleMonitorChange() {
  const enabled = monitorToggle.checked;
  const response = await chrome.runtime.sendMessage({
    type: MessageType.TOGGLE_MONITOR,
    enabled,
  });
  if (response?.status !== 'ok') {
    monitorToggle.checked = !enabled;
    setMessage(response?.error || 'Could not change this. Please try again.', 'error');
  } else {
    setMessage(
      enabled ? 'You can hear yourself now.' : 'You no longer hear yourself.',
      'info'
    );
  }
}

async function handleDeviceChange() {
  const settings = await loadSettings();
  await chrome.storage.local.set({
    [STORAGE_KEYS.SETTINGS]: { ...settings, defaultDeviceId: deviceSelect.value },
  });
  if (isRunning) {
    await stop();
    await start();
  }
}

async function handleRefresh() {
  if (!(await hasMicrophonePermission())) {
    await openPermissionPage({ start: false });
    return;
  }
  await loadDevices();
  setMessage('Microphone list refreshed.', 'info');
}

chrome.runtime.onMessage.addListener((message) => {
  switch (message.type) {
    case MessageType.STATE_UPDATE:
      if (message.running !== isRunning) setStatus(message.running);
      setIntegrationActive(message.integrationActive);
      monitorToggle.checked = message.monitorEnabled;
      if (message.raw !== undefined) {
        updateMetersDisplay(message.raw, message.clean);
        setVirtualMicActive(message.virtualMic);
      }
      break;
    case MessageType.ERROR:
    case MessageType.INTEGRATION_ERROR:
      setMessage(message.message, 'error');
      break;
  }
});

function reportErrors(handler) {
  return () => handler().catch((error) => {
    console.error(error);
    setMessage(error.message, 'error');
  });
}

startStopBtn.addEventListener('click', reportErrors(() => (isRunning ? stop() : start())));
monitorToggle.addEventListener('change', reportErrors(handleMonitorChange));
deviceSelect.addEventListener('change', reportErrors(handleDeviceChange));
document.querySelector('#refreshDevicesBtn').addEventListener('click', reportErrors(handleRefresh));
// Update the list when a microphone is plugged in or removed
navigator.mediaDevices.addEventListener('devicechange', reportErrors(() => loadDevices()));

loadTheme();

reportErrors(async () => {
  const [state, settings] = await Promise.all([
    chrome.runtime.sendMessage({ type: MessageType.GET_STATE }),
    loadSettings(),
  ]);
  const running = state?.status === 'running';
  setStatus(running);
  if (running) {
    monitorToggle.checked = state.monitorEnabled;
    setIntegrationActive(state.integrationTabs.length > 0);
  }
  await loadDevices(running ? state.deviceId : settings.defaultDeviceId);
  if (!(await hasMicrophonePermission())) {
    setMessage('Click Start to allow microphone access and see all your microphones.', 'info');
  }
})();
