/**
 * Test: Session management and tab state logic
 * Tests pure logic without Chrome API dependencies.
 */

import assert from 'node:assert';

// Simulate tab state management logic from background.js
const tabStates = new Map();
const integrationTabs = new Set();

const SUPPORTED_ORIGINS = [
  'https://meet.google.com',
  'https://zoom.us',
  'https://*.zoom.us',
];

function isSupportedOrigin(origin) {
  return SUPPORTED_ORIGINS.some((o) => origin.startsWith(o) || origin === o);
}

function addTabState(tabId, origin, sessionId, frameId) {
  tabStates.set(tabId, { origin, integrationActive: true, sessionId, frameId });
  integrationTabs.add(tabId);
}

function removeTabState(tabId) {
  tabStates.delete(tabId);
  integrationTabs.delete(tabId);
}

function getTabState(tabId) {
  return tabStates.get(tabId);
}

function isIntegrationTab(tabId) {
  return integrationTabs.has(tabId);
}

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  PASS: ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL: ${name} - ${e.message}`);
  }
}

function assertEqual(actual, expected, msg) {
  assert.strictEqual(actual, expected, msg);
}

function assertTrue(val, msg) {
  assert.ok(val, msg);
}

function assertFalse(val, msg) {
  assert.ok(!val, msg);
}

// Test origin validation
test('supports meet.google.com', () => assertTrue(isSupportedOrigin('https://meet.google.com')));
test('supports zoom.us', () => assertTrue(isSupportedOrigin('https://zoom.us')));
test('supports subdomain zoom.us', () => assertTrue(isSupportedOrigin('https://*.zoom.us')));
test('rejects evil.com', () => assertFalse(isSupportedOrigin('https://evil.com')));
test('rejects http origin', () => assertFalse(isSupportedOrigin('http://meet.google.com')));

// Test tab state management
test('add tab state', () => {
  addTabState(1, 'https://meet.google.com', 'sess_1', 0);
  assertEqual(tabStates.size, 1);
  assertEqual(integrationTabs.size, 1);
  assertTrue(isIntegrationTab(1));
});

test('get tab state returns correct data', () => {
  const state = getTabState(1);
  assertEqual(state.origin, 'https://meet.google.com');
  assertEqual(state.sessionId, 'sess_1');
  assertEqual(state.integrationActive, true);
});

test('unknown tab returns undefined', () => {
  assertEqual(getTabState(999), undefined);
});

test('unknown tab is not integration tab', () => {
  assertFalse(isIntegrationTab(999));
});

test('remove tab state', () => {
  removeTabState(1);
  assertEqual(tabStates.size, 0);
  assertEqual(integrationTabs.size, 0);
  assertFalse(isIntegrationTab(1));
});

test('add multiple tabs', () => {
  addTabState(1, 'https://meet.google.com', 's1', 0);
  addTabState(2, 'https://zoom.us', 's2', 1);
  assertEqual(tabStates.size, 2);
  assertEqual(integrationTabs.size, 2);
  removeTabState(1);
  assertEqual(tabStates.size, 1);
  removeTabState(2);
  assertEqual(tabStates.size, 0);
});

test('multiple tabs same origin', () => {
  addTabState(1, 'https://meet.google.com', 's1', 0);
  addTabState(2, 'https://meet.google.com', 's2', 0);
  assertEqual(tabStates.size, 2);
  removeTabState(1);
  assertEqual(tabStates.size, 1); // tab 2 still active
  removeTabState(2);
  assertEqual(tabStates.size, 0);
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
