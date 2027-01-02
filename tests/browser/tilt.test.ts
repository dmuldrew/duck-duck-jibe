// Steers by tilt on a pretend phone.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import type { Page } from 'playwright';
import { build, preview } from 'vite';

/** Holds the pretend phone at an angle, telling the page as often as a real one would. `answer` is what an iPhone's owner says when asked. */
const sensor = (answer: string) => {
  const w = window as unknown as { gamma: number | null; beta: number; asked: number };
  w.gamma = 5;
  w.beta = 0;
  w.asked = 0;
  Object.assign(DeviceOrientationEvent, { requestPermission: async () => (w.asked++, answer) });
  setInterval(() => {
    if (w.gamma !== null)
      dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: w.beta, gamma: w.gamma }));
  }, 16);
};
const hold = (page: Page, deg: number) =>
  page.evaluate(g => {
    (window as unknown as { gamma: number }).gamma = g;
  }, deg);
const tip = (page: Page, deg: number) =>
  page.evaluate(b => {
    (window as unknown as { beta: number }).beta = b;
  }, deg);
const sail = (page: Page, test: string) => page.waitForFunction(`(b => ${test})(window.duck.S.boats[0])`);
const rudder = (page: Page, test: string) => page.waitForFunction(`(r => ${test})(window.duck.S.boats[0].rudder)`);
/** Waits a second of race time, however slowly it is drawn. */
const settle = async (page: Page) =>
  page.waitForFunction(t => window.duck.S.t > t + 1, await page.evaluate(() => window.duck.S.t));

async function phone(mode: string, answer: string, play: (page: Page) => Promise<void>) {
  const outDir = await mkdtemp(join(tmpdir(), 'duck-'));
  await build({ mode, logLevel: 'error', build: { outDir, emptyOutDir: true } });
  const site = await preview({ preview: { port: 4195, open: false }, build: { outDir }, logLevel: 'error' });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    page.setDefaultTimeout(30_000);
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/api/runs', route => route.fulfill({ json: [] }));
    await page.addInitScript(sensor, answer);
    await page.goto(site.resolvedUrls!.local[0] + '#tune');
    await page.locator('#start').waitFor();
    await play(page);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await site.close();
    await rm(outDir, { recursive: true });
  }
}

test('tilt steers, sets straight, gives way to touch and is remembered', () =>
  phone('cloudflare', 'granted', async page => {
    await page.tap('#tilt1');
    await page.locator('#tiltsay1', { hasText: 'Tilt is working' }).waitFor();
    await page.tap('#start');
    await settle(page); // on 5 degrees as straight
    await rudder(page, 'Math.abs(r) < 0.02');
    await hold(page, 30);
    await rudder(page, 'r > 0.9');
    // Touch wins while it lasts
    const box = (await page.locator('#tiller').boundingBox())!;
    await page.mouse.move(box.x + 5, box.y + box.height / 2);
    await page.mouse.down();
    await rudder(page, 'r < -0.9');
    await page.mouse.up();
    await rudder(page, 'r > 0.9');
    await page.tap('#straight');
    await settle(page);
    await rudder(page, 'Math.abs(r) < 0.02');
    await hold(page, 5);
    await rudder(page, 'r < -0.9');
    await page.tap('#stop');
    await page.tap('#sense2');
    assert.equal(await page.locator('#sense2').innerText(), 'Tilt sensitivity: high');
    assert.match(await page.locator('#tune output').innerText(), /lean 15,/);
    await page.reload();
    assert.equal(await page.locator('#tilt1').innerText(), 'Tilt steering on');
    assert.equal(await page.locator('#sense1').innerText(), 'Tilt sensitivity: high');
    await page.tap('#start');
    await page.locator('#straight').waitFor();
    assert.equal(await page.evaluate('asked'), 1);
  }));

test('tipping up lets the sail out, down pulls it in, and a button swaps them', () =>
  phone('cloudflare', 'granted', async page => {
    await page.tap('#tilt1');
    await page.locator('#tiltsay1', { hasText: 'let the sail out' }).waitFor();
    await page.tap('#start');
    await page.locator('#guide', { hasText: 'Tip up: sail out' }).waitFor();
    await settle(page);
    await tip(page, 8); // not enough to take over from auto trim
    await settle(page);
    await sail(page, 'b.auto');
    await tip(page, 25);
    await sail(page, '!b.auto && b.sheet === 1');
    await tip(page, 0);
    await settle(page);
    await tip(page, -25);
    await sail(page, 'b.sheet === 0');
    await tip(page, 0);
    await settle(page);
    await sail(page, 'b.sheet < 0.05'); // it stays where you leave it
    await page.tap('#stop');
    await page.tap('#tip2');
    assert.equal(await page.locator('#tip2').innerText(), 'Tip up: pull sail in');
    await page.tap('#resume');
    await settle(page); // carrying on sets straight again
    await tip(page, -25);
    await sail(page, 'b.sheet === 1');
    await page.reload();
    assert.equal(await page.locator('#tip1').innerText(), 'Tip up: pull sail in');
  }));

test('tilt says so when motion access is refused', () =>
  phone('cloudflare', 'denied', async page => {
    await page.tap('#tilt1');
    await page.locator('#tiltsay1', { hasText: 'refused' }).waitFor();
    assert.equal(await page.locator('#tilt1').innerText(), 'Tilt steering off');
  }));

test('itch.io has no tilt steering', () =>
  phone('production', 'granted', async page => {
    assert.equal(await page.locator('#tilt1').isHidden(), true);
  }));
