// Opens the finished game in a real browser and plays a little of it. `npm run test:browser` runs these.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';
import type { Browser, Page } from 'playwright';
import { build, preview } from 'vite';
import type { PreviewServer } from 'vite';
import { NIGHTS } from '../../src/nights.ts';
import type { NightId } from '../../src/types.ts';
import { scores } from '../helpers.ts';
import { fakePads, setPad, tapPad } from './pads.ts';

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
async function open(size: { width: number; height: number }, play: (page: Page) => Promise<void>, at = address) {
  const page = await browser.newPage({ viewport: size });
  page.setDefaultTimeout(60_000); // drawing without a graphics card is slow
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => {
    if (m.type() === 'error') errors.push(m.text());
  });
  try {
    await page.goto(at);
    if (at === address) await page.locator('#start').waitFor();
    await play(page);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}
/** Skips to the last few metres of the race and sails over the line. */
async function finish(page: Page) {
  await page.evaluate(() => {
    const { S } = window.duck;
    S.t = 300;
    Object.assign(S.boats[0], { started: true, leg: 6, owe: 0, sorry: true, x: 0, z: 70.5, h: 0.8, v: 4 });
  });
  await page.locator('#end').waitFor();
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
      await finish(page);
      assert.match(await page.locator('#won').innerText(), /duck!|place/i);
      assert.equal(await page.locator('#list li').count(), 6);
    }));

test('the beer button counts down, then goes quiet when the spin starts but still works', () =>
  open(DESK, async page => {
    await page.click('#start');
    await page.locator('#hud').waitFor();
    await page.evaluate(() => {
      const { S } = window.duck;
      S.t = 30;
      Object.assign(S.boats[0], { started: true, x: 0, z: 0, owe: 720, spun: 0, sorry: true, beer: 2 });
    });
    const beer = page.locator('#bribe');
    await page.waitForFunction(() => /both \([123]\)$/.test(document.querySelector('#bribe')!.textContent!));
    assert.equal(await beer.evaluate(e => e.classList.contains('quiet')), false);
    await page.locator('#bribe.quiet').waitFor();
    assert.equal(await beer.innerText(), 'Give 2 beers to skip both');
    assert.equal(await page.locator('#how').innerText(), 'Spinning for you');
    await beer.click();
    await page.waitForFunction(() => window.duck.S.boats[0].owe === 0);
  }));

test('pictures of the controls show what is in your hands, until the race is about to start', () =>
  open(DESK, async page => {
    await fakePads(page);
    await page.reload();
    await page.click('#start');
    const guide = page.locator('#guide');
    await guide.locator('text', { hasText: 'Space' }).waitFor();
    await setPad(page, 0, [], [1, 0, 0, 0]);
    await guide.getByText('Sorry or bread').waitFor();
    await page.evaluate(() => (window.duck.S.t = -5));
    await guide.waitFor({ state: 'hidden' });
  }));

for (const [name, size] of Object.entries({ desktop: DESK, phone: PHONE }))
  test(`the bread button throws a slice, and goes away while you owe a spin, on a ${name}`, () =>
    open(size, async page => {
      await page.click('#start');
      await page.locator('#hud').waitFor();
      assert.equal(await page.locator('#bread').isVisible(), false); // not before the start
      // Held still in open water, so that nothing else happens to the boat
      await page.evaluate(() => {
        const { S } = window.duck;
        for (const b of S.boats.slice(1)) b.finish = 1;
        for (const p of S.boarders) p.cool = 1e9;
        S.t = 30;
        S.plane.t = S.puff.next = 1e9;
        Object.assign(S.boats[0], { started: true, x: -40, z: -20, h: 1.5, hold: true });
        Object.assign(S.boats[1], { started: true, finish: 0, x: -10, z: -20, h: 1.5, hold: true }); // somebody to throw it at
      });
      await page.locator('#bread', { hasText: '2' }).click();
      await page.waitForFunction(() => window.duck.S.slices[0].left > 0);
      await page.locator('#bread', { hasText: '1' }).waitFor();
      await page.evaluate(() => Object.assign(window.duck.S.boats[0], { owe: 360 }));
      await page.locator('#bread').waitFor({ state: 'hidden' });
    }));

for (const [name, size] of Object.entries({ desktop: DESK, phone: PHONE }))
  test(`letting go and steering again rolls the boat through the wind, on a ${name}`, () =>
    open(size, async page => {
      await page.click('[data-level="advanced"]');
      await page.click('#start');
      await page.locator('#hud').waitFor();
      await page.evaluate(() => {
        const { S } = window.duck;
        for (const b of S.boats.slice(1)) b.finish = 1;
        for (const p of S.boarders) p.cool = 1e9;
        S.ducks.length = 0;
        S.t = 30;
        S.plane.t = S.puff.next = 1e9;
        Object.assign(S.boats[0], { started: true, x: -40, z: 20, h: S.windDir - 1.05, twa: 60, v: 4, side: -1 });
        // steered from inside the page, because the right moment is short
        const press = (type: string) => dispatchEvent(new KeyboardEvent(type, { key: 'd' }));
        const tiller = document.querySelector('#tiller')!;
        let gentle = false;
        const look = () => {
          if (S.boats[0].twa < 34 && !gentle) {
            press('keyup');
            gentle = true;
          }
          if (tiller.classList.contains('ripe')) press('keydown');
          else requestAnimationFrame(look);
        };
        press('keydown');
        look();
      });
      await page.waitForFunction(() => window.duck.S.boats[0].rollT > 0);
      await page.keyboard.press('d');
      const at = await page.evaluate(() => window.duck.S.boats[0].rollAt); // the words only stay up for three seconds
      assert.ok(Math.abs(at) <= 34, `rolled ${at} degrees past the wind`);
    }));

for (const [name, size] of Object.entries({ desktop: DESK, phone: PHONE }))
  test(`holding the bread button aims, and going back to it calls it off, on a ${name}`, () =>
    open(size, async page => {
      await page.click('#start');
      await page.locator('#hud').waitFor();
      await page.evaluate(() => {
        const { S } = window.duck;
        for (const b of S.boats.slice(1)) b.finish = 1;
        for (const p of S.boarders) p.cool = 1e9;
        S.t = 30;
        S.plane.t = S.puff.next = 1e9;
        Object.assign(S.boats[0], { started: true, x: -40, z: 20, h: 1.5, hold: true });
      });
      const button = page.locator('#bread', { hasText: '2' });
      await button.click(); // nobody to throw at, so it stays aboard
      await page.locator('#say', { hasText: 'Hold the button' }).waitFor();
      const r = (await button.boundingBox())!;
      const [x, y] = [r.x + r.width / 2, r.y + r.height / 2];
      const bread = () => page.evaluate(() => window.duck.S.boats[0].bread);
      const hold = async () => {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.locator('#bread', { hasText: 'Let go to throw' }).waitFor();
        await page.mouse.move(x - 90, y - 40, { steps: 5 });
        await page.locator('#bread', { hasText: 'Back here' }).waitFor();
      };
      await hold();
      await page.mouse.move(x, y, { steps: 5 });
      await page.locator('#bread', { hasText: 'Let go to cancel' }).waitFor();
      await page.mouse.up();
      assert.equal(await bread(), 2);
      await hold();
      await page.mouse.up();
      await page.waitForFunction(() => window.duck.S.slices[0].left > 0);
      const at = await page.evaluate(() => [window.duck.S.slices[0].x + 40, window.duck.S.slices[0].z - 20]);
      assert.ok(Math.hypot(...at) < 61 && at[1] < -5, `it went to ${at}`); // left of a boat heading east

      // With the keys: hold F, push the ring, and Escape calls it off without pausing
      await page.waitForFunction(() => window.duck.S.armed(window.duck.S.boats[0]));
      await page.keyboard.down('f');
      await page.locator('#bread', { hasText: 'Let go to throw' }).waitFor();
      await page.keyboard.press('Escape');
      await page.keyboard.up('f');
      await page.locator('#bread', { hasText: 'Throw bread' }).waitFor(); // the words change with the next frame
      assert.equal(await bread(), 1);
      assert.equal(await page.locator('#pause').isVisible(), false);
      await page.keyboard.down('f');
      await page.locator('#bread', { hasText: 'Let go to throw' }).waitFor();
      await page.keyboard.up('f');
      await page.waitForFunction(() => window.duck.S.boats[0].bread === 0);
    }));

test('in the kid friendly version, lunch sets off by itself and nothing mentions beer', () =>
  open(DESK, async page => {
    await page.click('[data-level="kids"]');
    assert.match(await page.innerText('#levelsay'), /^Fish and chips/);
    await page.click('#start');
    await page.waitForFunction(() => window.duck.S.kids && window.duck.S.t > -14);
    await page.evaluate(() => {
      const { S } = window.duck;
      S.t = Math.max(S.t, 20);
      Object.assign(S.boats[0], { started: true, x: -60, z: 0, rudder: 0, v: 0, rate: 0, twa: 0, h: S.windDir });
    });
    await page.waitForFunction(() => window.duck.S.boats[0].twa > 38); // kid help turned it out of the wind
    await page.evaluate(() => {
      const { S } = window.duck;
      S.t = 20;
      S.gull.t = 1e9;
      // nothing to startle or bump into, which would earn another penalty
      for (const o of [...S.ducks, ...S.boarders, ...S.boats.slice(1)]) o.x += 5000;
      Object.assign(S.boats[0], { started: true, x: -60, z: 0, owe: 360, spun: 0, sorry: true, beer: 1 });
    });
    await page.locator('#owe', { hasText: 'Spin on hold' }).waitFor();
    assert.equal(await page.locator('#bribe').isVisible(), false);
    assert.doesNotMatch(await page.innerText('#hud'), /beer/i);
    await page.evaluate(() => (window.duck.S.skiffs[0].t = 2));
    await page.locator('#debt').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.duck.S.boats[0].owe), 0);
    await page.click('#stop');
    await page.click('#kidhelp2');
    assert.equal(await page.innerText('#kidhelp2'), 'Kid help off');
    await page.click('#resume');
    await page.waitForFunction(() => !window.duck.S.boats[0].help);
    await page.evaluate(() => Object.assign(window.duck.S.boats[0], { leg: 6, crossed: true, finish: 99, place: 6 }));
    await page.locator('#end').waitFor();
    assert.match(await page.innerText('#award'), /^You also win: .+!$/);
    assert.equal(await page.locator('#list .prize').count(), 6);
    await page.reload(); // the choices are kept
    await page.locator('[data-level="kids"][aria-pressed="true"]').waitFor();
    await page.locator('#kidhelp1[aria-pressed="false"]').waitFor();
  }));

test('a game controller starts a race, sails, pauses and carries on', () =>
  open(DESK, async page => {
    await fakePads(page);
    await page.reload();
    await page.locator('#start').waitFor();
    await tapPad(page, 0, 13); // down picks the first button
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'start');
    await tapPad(page, 0, 15);
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'school1');
    await tapPad(page, 0, 14);
    await page.waitForTimeout(800);
    await tapPad(page, 0, 0);
    await page.locator('#hud').waitFor();
    await setPad(page, 0, [7], [-1, 0, 0, -1]);
    await page.waitForFunction(() => {
      const b = window.duck.S.boats[0];
      return b.rudder < -0.9 && b.easing && !b.auto;
    });
    await tapPad(page, 0, 11);
    await page.waitForFunction(() => window.duck.S.boats[0].auto);
    await page.evaluate(() => Object.assign(window.duck.S.boats[0], { owe: 360, spun: 0, sorry: false, beer: 0 }));
    await page.locator('#sorry').waitFor();
    await tapPad(page, 0, 1);
    await page.waitForFunction(() => window.duck.S.boats[0].sorry);
    await tapPad(page, 0, 9);
    await page.locator('#pause').waitFor();
    assert.equal(await page.locator('#padsay2').isVisible(), true);
    await tapPad(page, 0, 9);
    await page.locator('#pause').waitFor({ state: 'hidden' });
    // Losing the controller stops the race
    await page.evaluate(() => ((window as unknown as { pads: object[] }).pads.length = 0));
    await page.locator('#pause').waitFor();
  }));

test('the pause screen shows your race, with the details behind a button', () =>
  open(PHONE, async page => {
    await page.evaluate(() => {
      const w = window as unknown as { copied: string };
      navigator.clipboard.writeText = async t => void (w.copied = t);
    });
    await page.click('#start');
    await page.waitForFunction(() => window.duck.S.t > -30);
    await page.evaluate(() => {
      const { S } = window.duck;
      S.t = 65;
      Object.assign(S.boats[0], { started: true, leg: 3 });
    });
    await page.waitForFunction(() => window.duck.S.t > 66);
    await page.keyboard.press('p');
    const mine = page.locator('#mine');
    await mine.getByText('2 of 2').waitFor();
    assert.match((await mine.textContent())!, /Time1:0\d.*Top speed\d+\.\d knots.*Beers won0/);
    assert.equal(await page.locator('#tech').isVisible(), false);
    await page.click('#more');
    const tech = (await page.locator('#techs').textContent())!;
    assert.match(tech, /Frames per second.*Game version\d{4}-\d\d-\d\d \(\w+\)/);
    assert.doesNotMatch(tech, /Delay|reconnected/); // racing alone has no connection
    await page.click('#copy');
    await page.getByText('Copied').waitFor();
    assert.match(await page.evaluate(() => (window as unknown as { copied: string }).copied), /\nGame version: 2/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }));

test('Fowl Play takes points away for a startled duck', () =>
  open(DESK, async page => {
    await page.click('#fowl');
    await page.waitForFunction(() => window.duck.S.t > 0);
    await page.evaluate(() => {
      const { S } = window.duck;
      const d = S.ducks.find(d => !d.fly && !d.mode)!;
      d.cool = 0;
      for (const m of S.beers) m.x = 1e4; // a beer beside the duck would add a point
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

test('during a holiday, the start page offers to switch to its night', () =>
  open(PHONE, async page => {
    const on = async (day: string) => {
      await page.clock.setFixedTime(new Date(`${day}T12:00:00`));
      await page.reload();
      await page.locator('#start').waitFor();
    };
    await on('2026-06-01');
    assert.equal(await page.locator('#hot1').isVisible(), false);
    await on('2026-12-31');
    assert.equal(await page.locator('#hot0').textContent(), "Switch to New Year's Eve");
    await page.click('#hot1');
    assert.equal(await page.locator('#night0').textContent(), "New Year's Eve");
    assert.equal(await page.locator('#hot1').isVisible(), false);
    assert.equal(await page.locator('#pitch').textContent(), NIGHTS.newyear.pitch);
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

test('the lessons come in three short sections, and the first leads straight into a race', () =>
  open(PHONE, async page => {
    const through = async (section: string) => {
      await page.click(section);
      const seen = [];
      for (;;) {
        seen.push(await page.innerText('#sh'));
        const words = await page.innerText('#snext');
        if (words !== 'Next') return { seen, words };
        await page.click('#snext');
      }
    };
    await page.click('#school1');
    assert.equal(await page.locator('#s-play').getAttribute('aria-pressed'), 'true');
    const play = await through('#s-play');
    assert.ok(play.seen.length <= 7, 'a new player should be racing after a handful of pages');
    assert.equal(play.words, 'Start race');
    const sail = await through('#s-sail');
    assert.ok(sail.seen.includes('Zigzag towards the wind'));
    assert.equal(sail.words, 'Start race');
    const advanced = await through('#s-advanced');
    assert.ok(advanced.seen.includes('Steal their wind'));
    assert.equal(advanced.words, 'Done');
    assert.equal(await page.locator('#sneed').isVisible(), true);
    await page.click('#sclose');
    await page.click('[data-level="advanced"]');
    await page.click('#school1');
    assert.equal((await through('#s-advanced')).words, 'Start race');
    assert.equal(await page.locator('#sneed').isVisible(), false);
    await through('#s-play');
    await page.click('#snext');
    await page.locator('#hud').waitFor();
  }));

test('on the Cloudflare site, a finished race shows up for the next visitor', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'duck-'));
  await build({ mode: 'cloudflare', logLevel: 'error', build: { outDir, emptyOutDir: true } });
  const site = await preview({ preview: { port: 4198, open: false }, build: { outDir }, logLevel: 'error' });
  const home = site.resolvedUrls!.local[0];
  const handle = scores();
  const visit = (play: (page: Page) => Promise<void>) =>
    open(
      DESK,
      async page => {
        await page.route('**/api/runs**', async route => {
          const q = route.request();
          const r = await handle(new Request(q.url(), { method: q.method(), body: q.postData() }));
          await route.fulfill({ status: r.status, contentType: 'application/json', body: await r.text() });
        });
        await page.goto(home);
        await page.locator('#start').waitFor();
        await play(page);
      },
      'about:blank',
    );
  try {
    await visit(async page => {
      await page.click('#start');
      await finish(page);
      await page.fill('#sailor', 'Bread Crumbs');
      const sent = page.waitForResponse(
        r => r.request().method() === 'PUT' && /Bread Crumbs/.test(r.request().postData()!),
      );
      await page.press('#sailor', 'Enter');
      await sent;
    });
    await visit(async page => {
      await page.click('#board1');
      await page.locator('#blist li', { hasText: 'Bread Crumbs' }).waitFor();
      assert.match(await page.locator('#bwhere').innerText(), /shared with everyone/);
    });
  } finally {
    await site.close();
    await rm(outDir, { recursive: true });
  }
});
