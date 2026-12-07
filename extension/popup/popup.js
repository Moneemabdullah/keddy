import {
  MessageType,
  Target,
} from '../shared/messages.js';

const startStopBtn = document.querySelector('#startStopBtn');
const btnIcon = document.querySelector('#btnIcon');
const btnLabel = document.querySelector('#btnLabel');
const statusText = document.querySelector('#statusText');
const statusBadge = document.querySelector('#statusBadge');
const badgeDot = document.querySelector('#badge-dot');
const badgeText = document.querySelector('#badgeText');
const deviceSelect = document.querySelector('#deviceSelect');
const monitorToggle = document.querySelector('#monitorToggle');
const monitorHint = document.querySelector('.monitor-hint');
const rawBar = document.querySelector('#rawBar');
const cleanBar = document.querySelector('#cleanBar');
const rawValue = document.querySelector('#rawValue');
const cleanValue = document.querySelector('#cleanValue');
const messageEl = document.querySelector('#message');
const integrationStatus = document.querySelector('#integrationStatus');
const integrationText = document.querySelector('#integrationText');

let isRunning = false;
let isIntegrationActive = false;
let meterAnimationFrame = 0;

function setMessage(text, type = 'info') {
  messageEl.textContent = text;
  messageEl.className = `message ${type}`;
}

function setStatus(running) {
  isRunning = running;
  if (running) {
    startStopBtn.classList.add('active');
    btnIcon.textContent = '⏹';
    btnLabel.textContent = 'Stop';
    statusText.textContent = 'Active';
    statusBadge.classList.add('active');
    badgeText.textContent = 'Noise cancellation is ON';
    monitorToggle.disabled = false;
    if (monitorHint) monitorHint.style.opacity = '1';
  } else {
    startStopBtn.classList.remove('active');
    btnIcon.textContent = '⏻';
    btnLabel.textContent = 'Start';
    statusText.textContent = 'Stopped';
    statusBadge.classList.remove('active');
    badgeText.textContent = 'Noise cancellation is OFF';
    monitorToggle.disabled = true;
    monitorToggle.checked = false;
    if (monitorHint) monitorHint.style.opacity = '0.5';
  }
  updateMetersDisplay(0, 0);
}

function setIntegrationActive(active) {
  isIntegrationActive = active;
  if (active) {
    integrationStatus.style.display = 'flex';
    integrationStatus.classList.add('active');
    integrationText.textContent = 'Processed microphone active';
  } else {
    integrationStatus.style.display = 'none';
    integrationStatus.classList.remove('active');
    integrationText.textContent = 'Engine running';
  }
}

function updateMetersDisplay(raw, clean) {
  if (rawBar) rawBar.style.width = `${raw}%`;
  if (cleanBar) cleanBar.style.width = `${clean}%`;
  if (rawValue) rawValue.textContent = `${raw}%`;
  if (cleanValue) cleanValue.textContent = `${clean}%`;
}

async function loadDevices() {
  try {
    const response = await chrome.runtime.sendMessage({ type: MessageType.GET_DEVICES });
    const selected = deviceSelect.value;
    deviceSelect.innerHTML = '<option value="">Default microphone</option>';
    if (response.status === 'ok' && response.devices && response.devices.length > 0) {
      response.devices.forEach((dev) => {
        const option = document.createElement('option');
        option.value = dev.deviceId;
        option.textContent = dev.label || 'Unknown microphone';
        deviceSelect.append(option);
      });
    } else {
      setMessage('No microphones detected. Grant microphone permission to see devices.', 'info');
    }
    deviceSelect.value = selected || '';
  } catch (error) {
    console.error('Failed to load devices:', error);
    deviceSelect.innerHTML = '<option value="">Default microphone</option>';
    setMessage('Could not load microphone devices. Grant microphone permission to see devices.', 'error');
  }
}

async function handleStartStop() {
  if (isRunning) {
    const response = await chrome.runtime.sendMessage({ type: MessageType.STOP });
    if (response.status === 'stopped') {
      setStatus(false);
      setIntegrationActive(false);
      setMessage('Stopped. Microphone and audio resources released.', 'info');
    }
  } else {
    const deviceId = deviceSelect.value || undefined;
    startStopBtn.disabled = true;
    setMessage('Starting Keddy…', 'info');
    const response = await chrome.runtime.sendMessage({
      type: MessageType.START,
      deviceId,
    });
    startStopBtn.disabled = false;
    if (response.status === 'started') {
      setStatus(true);
      setMessage('Keddy is keeping you clear. 🐻', 'success');
      // Re-enumerate devices after permission granted
      loadDevices();
    } else {
      setMessage(response.error || 'Could not start Keddy. Check microphone permissions.', 'error');
    }
  }
}

async function handleMonitorChange() {
  const enabled = monitorToggle.checked;
  const response = await chrome.runtime.sendMessage({
    type: MessageType.TOGGLE_MONITOR,
    enabled,
  });
  if (response.status !== 'ok') {
    monitorToggle.checked = !enabled;
    setMessage(response.error || 'Could not toggle monitoring.', 'error');
  } else {
    setMessage(
      enabled ? 'Monitoring processed audio. Headphones recommended.' : 'Monitoring muted.',
      'info'
    );
  }
}

async function handleDeviceChange() {
  if (isRunning) {
    const response = await chrome.runtime.sendMessage({ type: MessageType.STOP });
    setStatus(false);
    setIntegrationActive(false);
    setMessage('Microphone changed. Click Start to use the new device.', 'info');
  }
}

function onStateUpdate(data) {
  if (data.running !== undefined) {
    setStatus(data.running);
  }
  if (data.integrationActive !== undefined) {
    setIntegrationActive(data.integrationActive);
  }
  if (data.raw !== undefined && data.clean !== undefined) {
    updateMetersDisplay(data.raw, data.clean);
  }
}

function startMeterPolling() {
  cancelAnimationFrame(meterAnimationFrame);
  function poll() {
    if (isRunning) {
      meterAnimationFrame = requestAnimationFrame(poll);
    }
  }
  meterAnimationFrame = requestAnimationFrame(poll);
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === MessageType.STATE_UPDATE) {
    onStateUpdate(message);
  }
  if (message.type === MessageType.INTEGRATION_STATE) {
    setIntegrationActive(message.integrationActive || false);
    setMessage(message.message || 'Integration active on this site.', 'success');
  }
  if (message.type === MessageType.ERROR) {
    setMessage(message.message, 'error');
    if (isRunning) setStatus(false);
    if (isIntegrationActive) setIntegrationActive(false);
  }
});

startStopBtn.addEventListener('click', handleStartStop);
monitorToggle.addEventListener('change', handleMonitorChange);
deviceSelect.addEventListener('change', handleDeviceChange);
document.querySelector('#refreshDevicesBtn')?.addEventListener('click', () => {
  loadDevices();
  setMessage('Refreshing devices...', 'info');
});

// Load devices on open
loadDevices().catch(() => {});

// Get current state
chrome.runtime.sendMessage({ type: MessageType.GET_STATE }).then((response) => {
  if (response && response.status === 'running') {
    setStatus(true);
    startMeterPolling();
  }
  if (response && response.integrationTabs && response.integrationTabs.length > 0) {
    setIntegrationActive(true);
  }
});
