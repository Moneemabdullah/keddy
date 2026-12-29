import {
  STORAGE_KEYS,
  DEFAULT_SETTINGS,
} from '../shared/constants.js';
import { listMicrophones } from '../shared/devices.js';
import { applyTheme } from '../shared/theme.js';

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

let savedTimeout;
function markSaved() {
  savedIndicator.textContent = 'Saved';
  clearTimeout(savedTimeout);
  savedTimeout = setTimeout(() => { savedIndicator.textContent = ''; }, 2000);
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
  applyTheme(settings.theme);
  if (settingStartOnStart) settingStartOnStart.checked = settings.startOnBrowserStart || false;
  if (settingMonitorByDefault) settingMonitorByDefault.checked = settings.monitorByDefault || false;
  themeBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.theme === settings.theme);
  });
}

async function saveSettings() {
  const newSettings = {
    ...settings,
    defaultDeviceId: settingDefaultDevice.value,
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
    const microphones = await listMicrophones();
    settingDefaultDevice.innerHTML = '<option value="">Default microphone</option>';
    microphones.forEach((dev) => {
      const option = document.createElement('option');
      option.value = dev.deviceId;
      option.textContent = dev.label;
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
    applyTheme(btn.dataset.theme);
    saveSettings();
  });
});

settingDefaultDevice.addEventListener('change', saveSettings);
settingStartOnStart.addEventListener('change', saveSettings);
settingMonitorByDefault.addEventListener('change', saveSettings);

showSection('general');
document.querySelector('#version').textContent = `Version ${chrome.runtime.getManifest().version}`;
// Devices last: the saved microphone can only be selected once settings are loaded
loadSettings().then(loadDevices);
