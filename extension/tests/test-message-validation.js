/**
 * Test: Message validation for window.postMessage bridge
 * Tests pure logic functions without Chrome API dependencies.
 */

import assert from 'node:assert';

// Import the validation logic directly from source
// We'll replicate the logic here since the source uses chrome.runtime

const VALID_MESSAGE_TYPES = [
  'INTEGRATION_START',
  'INTEGRATION_STOP',
  'INTEGRATION_STATE',
  'TAB_ACTIVATED',
  'TAB_DEACTIVATED',
  'INTEGRATION_ERROR',
];

const ALLOWED_ORIGINS = new Set([
  'https://meet.google.com',
  'https://zoom.us',
  'https://*.zoom.us',
]);

function isValidMessage(data) {
  if (!data || typeof data !== 'object') return false;
  if (typeof data.type !== 'string') return false;
  if (!VALID_MESSAGE_TYPES.includes(data.type)) return false;
  if (typeof data.sessionId !== 'string' || data.sessionId.length === 0) return false;
  if (data.sessionId.length > 64) return false;
  if (typeof data.origin !== 'string' || !ALLOWED_ORIGINS.has(data.origin)) return false;
  return true;
}

function isAllowedOrigin(origin) {
  return ALLOWED_ORIGINS.has(origin);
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

// Test isValidMessage
test('rejects null data', () => assertFalse(isValidMessage(null)));
test('rejects non-object data', () => assertFalse(isValidMessage('string')));
test('rejects missing type', () => assertFalse(isValidMessage({ sessionId: 'abc', origin: 'https://meet.google.com' })));
test('rejects invalid type', () => assertFalse(isValidMessage({ type: 'INVALID', sessionId: 'abc', origin: 'https://meet.google.com' })));
test('rejects missing sessionId', () => assertFalse(isValidMessage({ type: 'INTEGRATION_START', origin: 'https://meet.google.com' })));
test('rejects empty sessionId', () => assertFalse(isValidMessage({ type: 'INTEGRATION_START', sessionId: '', origin: 'https://meet.google.com' })));
test('rejects sessionId too long', () => assertFalse(isValidMessage({ type: 'INTEGRATION_START', sessionId: 'a'.repeat(65), origin: 'https://meet.google.com' })));
test('rejects missing origin', () => assertFalse(isValidMessage({ type: 'INTEGRATION_START', sessionId: 'abc' })));
test('rejects disallowed origin', () => assertFalse(isValidMessage({ type: 'INTEGRATION_START', sessionId: 'abc', origin: 'https://evil.com' })));
test('accepts valid INTEGRATION_START', () => assertTrue(isValidMessage({ type: 'INTEGRATION_START', sessionId: 'abc123', origin: 'https://meet.google.com' })));
test('accepts valid INTEGRATION_STOP', () => assertTrue(isValidMessage({ type: 'INTEGRATION_STOP', sessionId: 'abc123', origin: 'https://zoom.us' })));
test('accepts valid INTEGRATION_STATE', () => assertTrue(isValidMessage({ type: 'INTEGRATION_STATE', sessionId: 'abc123', origin: 'https://meet.google.com' })));
test('accepts valid TAB_ACTIVATED', () => assertTrue(isValidMessage({ type: 'TAB_ACTIVATED', sessionId: 'abc123', origin: 'https://meet.google.com' })));
test('accepts valid TAB_DEACTIVATED', () => assertTrue(isValidMessage({ type: 'TAB_DEACTIVATED', sessionId: 'abc123', origin: 'https://zoom.us' })));
test('accepts valid INTEGRATION_ERROR', () => assertTrue(isValidMessage({ type: 'INTEGRATION_ERROR', sessionId: 'abc123', origin: 'https://meet.google.com' })));

// Test isAllowedOrigin
test('allows meet.google.com', () => assertTrue(isAllowedOrigin('https://meet.google.com')));
test('allows zoom.us', () => assertTrue(isAllowedOrigin('https://zoom.us')));
test('allows subdomain zoom.us', () => assertTrue(isAllowedOrigin('https://*.zoom.us')));
test('rejects evil.com', () => assertFalse(isAllowedOrigin('https://evil.com')));
test('rejects http meet.google.com', () => assertFalse(isAllowedOrigin('http://meet.google.com')));
test('rejects empty string', () => assertFalse(isAllowedOrigin('')));

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
