/**
 * Test: Session management (background/tab-sessions.js)
 * Tests pure logic without Chrome API dependencies.
 */

import assert from 'node:assert';

import {
  addSession,
  removeSession,
  removeTab,
  getActiveTabs,
} from '../background/tab-sessions.js';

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

test('starts with no active tabs', () => assertEqual(getActiveTabs().length, 0));

test('tab stays active until its last session ends', () => {
  addSession(1, 'a');
  addSession(1, 'b');
  removeSession(1, 'a');
  assertTrue(getActiveTabs().includes(1));
  removeSession(1, 'b');
  assertFalse(getActiveTabs().includes(1));
});

test('adding the same session twice counts once', () => {
  addSession(1, 'a');
  addSession(1, 'a');
  removeSession(1, 'a');
  assertEqual(getActiveTabs().length, 0);
});

test('tabs are independent', () => {
  addSession(1, 'a');
  addSession(2, 'b');
  removeSession(1, 'a');
  assert.deepStrictEqual(getActiveTabs(), [2]);
  removeTab(2);
});

test('closing a tab drops all its sessions', () => {
  addSession(3, 'a');
  addSession(3, 'b');
  removeTab(3);
  assertEqual(getActiveTabs().length, 0);
});

test('removing unknown tabs and sessions is harmless', () => {
  removeSession(99, 'x');
  removeTab(99);
  assertEqual(getActiveTabs().length, 0);
});

console.log(`\nResults: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
