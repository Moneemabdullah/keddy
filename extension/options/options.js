import {
  STORAGE_KEYS,
  DEFAULT_SETTINGS,
} from '../shared/constants.js';

const navItems = document.querySelectorAll('.nav-item');
const sections = document.querySelectorAll('.settings-section');
const savedIndicator = document.querySelector('#savedIndicator');

const settingDefaultDevice = document.querySelector('#settingDefaultDevice');
const settingStartOnStart = document.querySelector('#settingStartOnStart');
const settingMonitorByDefault = document.querySelector('#settingMonitorByDefault');
const themeBtns = document.querySelectorAll('.theme-btn');

let settings = { ...DEFAULT_SETTINGS };

function showSection(sectionId) {
  sections.forEach((s) => s.classList.remove('active'));
  navItems.forEach((n) => n.classList.remove('active'));
  const section = document.querySelector(`#section-${sectionId}`);
  const nav = document.querySelector(`[data-section="${sectionId}"]`);
  if (section) section.classList.add('active');
  if (nav) nav.classList.add('active');
}

function markSaved() {
  savedIndicator.style.opacity = '1';
  setTimeout(() => { savedIndicator.style.opacity = '0.5'; }, 1500);
}

async function loadSettings() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
    settings = result[STORAGE_KEYS.SETTINGS] || DEFAULT_SETTINGS;
    applySettingsToUI();
  } catch (e) {
    console.error('Failed to load settings:', e);
  }
}

function applySettingsToUI() {
  if (settingStartOnStart) settingStartOnStart.checked = settings.startOnBrowserStart || false;
  if (settingMonitorByDefault) settingMonitorByDefault.checked = settings.monitorByDefault || false;
  themeBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === settings.theme);
  });
}

async function saveSettings() {
  const newSettings = {
    ...settings,
    startOnBrowserStart: settingStartOnStart.checked,
    monitorByDefault: settingMonitorByDefault.checked,
    theme: document.querySelector('.theme-btn.active').dataset.theme,
  };
  try {
    await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: newSettings });
    settings = newSettings;
    markSaved();
  } catch (e) {
    console.error('Failed to save settings:', e);
  }
}

async function loadDevices() {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const microphones = devices.filter((d) => d.kind === 'audioinput');
    settingDefaultDevice.innerHTML = '<option value="">Default microphone</option>';
    microphones.forEach((dev, idx) => {
      const option = document.createElement('option');
      option.value = dev.deviceId;
      option.textContent = dev.label || `Microphone ${idx + 1}`;
      settingDefaultDevice.append(option);
    });
    settingDefaultDevice.value = settings.defaultDeviceId || '';
  } catch (e) {
    console.error('Failed to load devices:', e);
  }
}

navItems.forEach((item) => {
  item.addEventListener('click', () => showSection(item.dataset.section));
});

themeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    themeBtns.forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    saveSettings();
  });
});

settingStartOnStart.addEventListener('change', saveSettings);
settingMonitorByDefault.addEventListener('change', saveSettings);

showSection('general');
loadSettings();
loadDevices().catch(() => {});
