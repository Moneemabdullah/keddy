/**
 * Test: Message validation for window.postMessage bridge
 * Tests pure logic functions without Chrome API dependencies.
 */

import assert from 'node:assert';

import { isSupportedOrigin, isValidBridgeMessage } from '../shared/validation.js';
import { BridgeSource } from '../shared/messages.js';

// Fill in the source so each case tests only the field it names
function isValidMessage(data) {
  const message = data && typeof data === 'object' ? { source: BridgeSource.MAIN, ...data } : data;
  return isValidBridgeMessage(message, BridgeSource.MAIN);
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

test('accepts BRIDGE_CONFIG', () => assertTrue(isValidMessage({ type: 'BRIDGE_CONFIG', sessionId: 'system', origin: 'https://meet.google.com' })));
test('rejects messages from its own world', () => assertFalse(isValidMessage({ source: BridgeSource.ISOLATED, type: 'TAB_ACTIVATED', sessionId: 'system', origin: 'https://meet.google.com' })));

// Test isSupportedOrigin
test('allows meet.google.com', () => assertTrue(isSupportedOrigin('https://meet.google.com')));
test('allows zoom.us', () => assertTrue(isSupportedOrigin('https://zoom.us')));
test('allows subdomain zoom.us', () => assertTrue(isSupportedOrigin('https://us02web.zoom.us')));
test('rejects lookalike suffix', () => assertFalse(isSupportedOrigin('https://evilzoom.us')));
test('rejects lookalike prefix', () => assertFalse(isSupportedOrigin('https://meet.google.com.evil.com')));
test('rejects evil.com', () => assertFalse(isSupportedOrigin('https://evil.com')));
test('rejects http meet.google.com', () => assertFalse(isSupportedOrigin('http://meet.google.com')));
test('rejects empty string', () => assertFalse(isSupportedOrigin('')));

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
