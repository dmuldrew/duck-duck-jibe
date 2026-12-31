// Opens the finished game in a real browser and plays a little of it. `npm run test:browser` runs these.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import type { Browser, Page } from 'playwright';
import { preview } from 'vite';
import type { PreviewServer } from 'vite';
import { NIGHTS } from '../../src/nights.ts';
import type { NightId } from '../../src/types.ts';

let server: PreviewServer;
let browser: Browser;
let address: string;
before(async () => {
  server = await preview({ preview: { port: 4199, open: false }, logLevel: 'error' });
  address = server.resolvedUrls!.local[0];
  browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); // draws 3D without a graphics card
});
after(async () => {
  await browser?.close();
  await server?.close();
});

/** Opens the game, plays it, then checks that nothing went wrong on the page. */
async function open(size: { width: number; height: number }, play: (page: Page) => Promise<void>) {
  const page = await browser.newPage({ viewport: size });
  page.setDefaultTimeout(60_000); // drawing without a graphics card is slow
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  try {
    await page.goto(address);
    await page.locator('#start').waitFor();
    await play(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
const DESK = { width: 1000, height: 640 };
const PHONE = { width: 390, height: 780 };

for (const [name, size] of Object.entries({ desktop: DESK, phone: PHONE }))
  test(`a race starts, steers and finishes on a ${name}`, () =>
    open(size, async page => {
      await page.click('#start');
      await page.locator('#hud').waitFor();
      await page.waitForFunction(() => window.duck.S.t > -14);
      await page.keyboard.down('d');
      await page.waitForFunction(() => window.duck.S.boats[0].rudder > 0.5);
      await page.keyboard.up('d');
      await page.evaluate(() => {
        // skip to the last few metres
        const { S } = window.duck;
        S.t = 300;
        Object.assign(S.boats[0], { started: true, leg: 6, owe: 0, sorry: true, x: 0, z: 70.5, h: 0.8, v: 4 });
      });
      await page.locator('#end').waitFor();
      assert.match(await page.locator('#won').innerText(), /duck!|place/i);
      assert.equal(await page.locator('#list li').count(), 6);
    }));

test('Fowl Play takes points away for a startled duck', () =>
  open(DESK, async page => {
    await page.click('#fowl');
    await page.waitForFunction(() => window.duck.S.t > 0);
    await page.evaluate(() => {
      const { S } = window.duck;
      const d = S.ducks.find(d => !d.fly && !d.mode)!;
      d.cool = 0;
      Object.assign(S.boats[0], { x: d.x, z: d.z + 3, v: 0 });
    });
    await page.waitForFunction(() => /^\u22123 points/.test(document.getElementById('place')!.innerText));
  }));

test('every race night can be drawn', () =>
  open(DESK, async page => {
    for (const night of Object.keys(NIGHTS) as NightId[]) {
      await page.evaluate(id => window.duckNight(id), night);
      await page.waitForFunction(t => window.duck.S.t > t + 0.5, await page.evaluate(() => window.duck.S.t));
      assert.equal(await page.locator('#night0').textContent(), NIGHTS[night].name);
    }
  }));

test('the lessons, the rules and the leaderboards open', () =>
  open(PHONE, async page => {
    for (const [button, sheet, back] of [
      ['#school1', '#school', '#sclose'],
      ['#rules1', '#rules', '#gotit'],
      ['#board1', '#board', '#bback'],
    ]) {
      await page.click(button);
      await page.locator(sheet).waitFor();
      await page.click(back);
      await page.locator('#menu').waitFor();
    }
  }));
