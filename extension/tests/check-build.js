/**
 * Checks extension/dist after a build: every file the manifest names exists,
 * content scripts are self-contained, and no unexpected permissions crept in.
 */

import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const dist = path.resolve(import.meta.dirname, '../dist');
const read = (file) => fs.readFileSync(path.join(dist, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));

const contentScripts = manifest.content_scripts.flatMap((entry) => entry.js);
const files = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  manifest.options_page,
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
  ...manifest.web_accessible_resources.flatMap((entry) => entry.resources),
  ...contentScripts,
  'offscreen/offscreen.html',
  'permission/permission.html',
  'assets/THIRD_PARTY_LICENSES.txt',
];
for (const file of files) {
  assert.ok(fs.existsSync(path.join(dist, file)), `Missing from dist: ${file}`);
}

// Chrome loads content scripts as classic scripts, where imports are a syntax error
for (const file of contentScripts) {
  assert.doesNotThrow(() => new Function(read(file)), `Not a classic script: ${file}`);
  assert.doesNotMatch(read(file), /\bimport\(/, `Dynamic import in ${file}`);
}

// Changing these needs a matching update to docs/PRIVACY.md and the store listing
assert.deepStrictEqual(manifest.permissions, ['offscreen', 'storage']);
assert.deepStrictEqual(manifest.host_permissions, [
  '*://meet.google.com/*',
  '*://zoom.us/*',
  '*://*.zoom.us/*',
]);

console.log(`Build OK: ${new Set(files).size} files checked, version ${manifest.version}`);
