/**
 * Runs the built extension in Chromium with simulated microphones and stand-in
 * Meet/Zoom pages. No sound is played and no real device is used.
 *
 * Needs: pnpm build:ext, and once: pnpm exec playwright install chromium
 */

import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'keddy-e2e-'));
const dist = path.resolve(import.meta.dirname, '../../dist');
const contexts = [];

async function launch(name, extensionDir) {
  const context = await chromium.launchPersistentContext(path.join(temp, name), {
    channel: 'chromium', // the headless shell cannot load extensions
    headless: true,
    args: [
      `--disable-extensions-except=${extensionDir}`,
      `--load-extension=${extensionDir}`,
      '--use-fake-device-for-media-stream',
      '--use-fake-ui-for-media-stream',
      '--mute-audio',
    ],
  });
  contexts.push(context);
  // Stand-in for every meeting site
  await context.route(/^https:/, (route) =>
    route.fulfill({ contentType: 'text/html', body: '<button>Join</button>' })
  );
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const popup = await context.newPage();
  await popup.goto(new URL('/popup/popup.html', worker.url()).href);
  return { context, worker, popup };
}

const button = (popup, name) => popup.getByRole('button', { name, exact: true });

async function start(popup) {
  await button(popup, 'Start').click();
  await button(popup, 'Stop').waitFor();
}

async function stop(popup) {
  await button(popup, 'Stop').click();
  await button(popup, 'Start').waitFor();
}

function waitForLevel(popup) {
  return popup.waitForFunction(
    () => parseInt(document.querySelector('#cleanValue').textContent) > 0,
    null,
    { polling: 50, timeout: 15000 }
  );
}

// Loudest sample of the stream the site received, over about two seconds
function peakLevel(page) {
  return page.evaluate(async () => {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(window.micStream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    let peak = 0;
    for (let i = 0; i < 40; i++) {
      await new Promise((resolve) => setTimeout(resolve, 50));
      analyser.getFloatTimeDomainData(samples);
      for (const value of samples) peak = Math.max(peak, Math.abs(value));
    }
    await context.close();
    return peak;
  });
}

let keddy;

before(async () => {
  keddy = await launch('main', dist);
});

after(async () => {
  await Promise.all(contexts.map((context) => context.close()));
  fs.rmSync(temp, { recursive: true, force: true });
});

test('popup lists every microphone and starts and stops in place', async () => {
  const { popup } = keddy;
  await popup.waitForFunction(() => document.querySelector('#deviceSelect').options.length > 2);
  for (let i = 0; i < 3; i++) {
    await start(popup);
    await stop(popup);
  }
});

test('popup fits the 600px Chrome allows', async () => {
  const height = await keddy.popup.evaluate(() => {
    document.querySelectorAll('[hidden]').forEach((el) => el.removeAttribute('hidden'));
    document.querySelector('#message').textContent = 'A long message that wraps. '.repeat(4);
    return document.querySelector('.popup').offsetHeight;
  });
  assert.ok(height <= 600, `popup is ${height}px tall`);
  await keddy.popup.reload();
});

test('permission page starts Keddy', async () => {
  const { context, popup } = keddy;
  const page = await context.newPage();
  await page.goto(new URL('/permission/permission.html?start=1', popup.url()).href);
  await page.getByRole('heading', { name: 'Keddy is on' }).waitFor();
  await page.close();
  await popup.reload();
  await stop(popup);
});

for (const url of ['https://meet.google.com/abc', 'https://us02web.zoom.us/wc']) {
  test(`processes the microphone on ${new URL(url).host}`, async () => {
    const { context, popup } = keddy;
    await start(popup);
    const page = await context.newPage();
    await page.goto(url);
    await page.getByRole('button').click();
    const sessions = () => page.evaluate(() => window.KeddyIntegration.activeSessions().length);

    await page.evaluate(async () => {
      window.micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true });
    });
    assert.strictEqual(await sessions(), 1);
    assert.strictEqual(await page.evaluate(() => window.micStream.getVideoTracks().length), 1);
    assert.ok((await peakLevel(page)) > 0.001, 'processed audio is silent');

    await stop(popup);
    await page.waitForFunction(() => !window.KeddyIntegration.isEnabled());
    assert.ok((await peakLevel(page)) > 0.001, 'user was muted by Stop');

    await page.evaluate(() => window.micStream.getTracks().forEach((track) => track.stop()));
    assert.strictEqual(await sessions(), 0);
    await page.close();
  });
}

test('reconnects when the microphone is lost', async () => {
  const testDist = path.join(temp, 'dist');
  fs.cpSync(dist, testDist, { recursive: true });
  fs.copyFileSync(
    path.join(import.meta.dirname, 'fake-mic.js'),
    path.join(testDist, 'offscreen/fake-mic.js')
  );
  const html = path.join(testDist, 'offscreen/offscreen.html');
  fs.writeFileSync(
    html,
    fs.readFileSync(html, 'utf8').replace('<script', '<script src="fake-mic.js"></script><script')
  );

  const { popup } = await launch('recovery', testDist);
  await start(popup);
  await waitForLevel(popup);
  const command = (message) =>
    popup.evaluate(
      (data) =>
        new Promise((resolve) => {
          const channel = new BroadcastChannel('fake-mic');
          channel.onmessage = (event) => {
            channel.close();
            resolve(event.data.opened);
          };
          channel.postMessage(data);
        }),
      message
    );

  assert.strictEqual(await command('unplug'), 1);
  const deadline = Date.now() + 10000;
  while ((await command('count')) < 2) {
    assert.ok(Date.now() < deadline, 'did not reopen the microphone');
    await popup.waitForTimeout(200);
  }
  await popup.waitForTimeout(500); // let meters from the old connection pass
  await waitForLevel(popup);
  await stop(popup);
});
