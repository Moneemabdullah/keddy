import {
  start as startAudio,
  stop as stopAudio,
  enableMonitor as enableMonitorAudio,
  disableMonitor as disableMonitorAudio,
  getRms,
  state,
} from './audio.js';

const startBtn = document.querySelector('#startBtn');
const stopBtn = document.querySelector('#stopBtn');
const statusEl = document.querySelector('#status');
const messageEl = document.querySelector('#message');
const deviceSelect = document.querySelector('#deviceSelect');
const monitorToggle = document.querySelector('#monitorToggle');

let animationFrame = 0;

function setMessage(text, type = 'info') {
  messageEl.textContent = text;
  messageEl.className = `message ${type}`;
}

function setStatus(running) {
  statusEl.innerHTML = `<i></i> ${running ? 'Running' : 'Stopped'}`;
  statusEl.classList.toggle('running', running);
}

async function loadDevices() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const microphones = devices.filter((device) => device.kind === 'audioinput');
    const selected = deviceSelect.value;
    deviceSelect.innerHTML = '<option value="">Default microphone</option>';
    microphones.forEach((device, index) => {
      const option = document.createElement('option');
      option.value = device.deviceId;
      option.textContent = device.label || `Microphone ${index + 1}`;
      deviceSelect.append(option);
    });
    deviceSelect.value = selected;
  } catch (error) {
    console.error('Failed to enumerate devices:', error);
  }
}

function updateMeters() {
  if (!state.isRunning) return;
  const rawBar = document.querySelector('#rawBar');
  const cleanBar = document.querySelector('#cleanBar');
  const rawValue = document.querySelector('#rawValue');
  const cleanValue = document.querySelector('#cleanValue');
  if (rawBar && cleanBar && rawValue && cleanValue && state.rawAnalyser && state.cleanAnalyser) {
    const raw = getRms(state.rawAnalyser);
    const clean = getRms(state.cleanAnalyser);
    rawBar.style.width = `${raw}%`;
    cleanBar.style.width = `${clean}%`;
    rawValue.textContent = `${raw}%`;
    cleanValue.textContent = `${clean}%`;
  }
  animationFrame = requestAnimationFrame(updateMeters);
}

async function handleStart() {
  startBtn.disabled = true;
  setMessage('Requesting microphone permission and loading RNNoise…');

  const deviceId = deviceSelect.value || undefined;

  try {
    await startAudio({
      deviceId,
      onError: (msg) => {
        setMessage(msg, 'error');
        startBtn.disabled = false;
      },
      onStarted: () => {
        startBtn.disabled = true;
        stopBtn.disabled = false;
        monitorToggle.disabled = false;
        setStatus(true);
        setMessage('RNNoise is running. Speak and compare the input/output meters.', 'success');
        loadDevices();
        updateMeters();
      },
    });
  } catch (error) {
    console.error(error);
    setMessage(error.message || 'Could not start microphone processing.', 'error');
    startBtn.disabled = false;
  }
}

async function handleStop() {
  await stopAudio();
  cancelAnimationFrame(animationFrame);
  monitorToggle.checked = false;
  const rawBar = document.querySelector('#rawBar');
  const cleanBar = document.querySelector('#cleanBar');
  const rawValue = document.querySelector('#rawValue');
  const cleanValue = document.querySelector('#cleanValue');
  if (rawBar) rawBar.style.width = '0%';
  if (cleanBar) cleanBar.style.width = '0%';
  if (rawValue) rawValue.textContent = '0%';
  if (cleanValue) cleanValue.textContent = '0%';
  setStatus(false);
  startBtn.disabled = false;
  stopBtn.disabled = true;
  monitorToggle.disabled = true;
  setMessage('Stopped. Microphone and audio resources released.');
}

async function handleMonitorChange() {
  if (!state.isRunning) return;
  if (monitorToggle.checked) {
    try {
      await enableMonitorAudio();
      setMessage('Monitoring processed audio. Headphones are strongly recommended.', 'success');
    } catch (error) {
      monitorToggle.checked = false;
      setMessage(`Could not start audio monitoring: ${error.message}`, 'error');
    }
  } else {
    disableMonitorAudio();
    setMessage('Processing continues; audio monitoring is muted.');
  }
}

async function handleDeviceChange() {
  if (state.isRunning) {
    await stopAudio();
    cancelAnimationFrame(animationFrame);
    monitorToggle.checked = false;
    const rawBar = document.querySelector('#rawBar');
    const cleanBar = document.querySelector('#cleanBar');
    const rawValue = document.querySelector('#rawValue');
    const cleanValue = document.querySelector('#cleanValue');
    if (rawBar) rawBar.style.width = '0%';
    if (cleanBar) cleanBar.style.width = '0%';
    if (rawValue) rawValue.textContent = '0%';
    if (cleanValue) cleanValue.textContent = '0%';
    setStatus(false);
    startBtn.disabled = false;
    stopBtn.disabled = true;
    monitorToggle.disabled = true;
    setMessage('Microphone selection changed. Start again to use the selected device.');
  }
}

export function initUI() {
  startBtn.addEventListener('click', handleStart);
  stopBtn.addEventListener('click', handleStop);
  monitorToggle.addEventListener('change', handleMonitorChange);
  deviceSelect.addEventListener('change', handleDeviceChange);

  navigator.mediaDevices?.addEventListener?.('devicechange', loadDevices);
  loadDevices().catch(() => {});
}
