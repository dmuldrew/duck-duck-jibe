// Two browsers race each other. The room runs here instead of on Cloudflare.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import type { Browser, BrowserContextOptions } from 'playwright';
import { build, preview } from 'vite';
import type { ToPlayer } from '../../src/wire.ts';
import { BEAT, createRoom } from '../../worker/room.ts';
import { fakePads, frames, setPad, tapPad } from './pads.ts';

type Room = ReturnType<typeof createRoom>;

type Page = Awaited<ReturnType<Browser['newPage']>>;
/** Things that are slow or hard to wait for. */
interface Trouble {
  /** Moves the room on by some seconds of racing. */
  skip(seconds: number): void;
  /** Takes the network away from one page, until mend. */
  cut(page: Page): void;
  mend(): void;
}
/** The kind of every message that reached the room. */
const heard: string[] = [];
/** Runs the Cloudflare site and one room, and hands over a way to open pages on it. */
async function lake(
  play: (
    site: string,
    visit: (address: string, more?: BrowserContextOptions) => Promise<Page>,
    room: Room,
    line: Trouble,
  ) => Promise<void>,
) {
  const outDir = await mkdtemp(join(tmpdir(), 'duck-'));
  await build({ mode: 'cloudflare', logLevel: 'error', build: { outDir, emptyOutDir: true } });
  const site = await preview({ preview: { port: 4197, open: false }, build: { outDir }, logLevel: 'error' });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const room = createRoom();
  let ahead = 0;
  const now = () => Date.now() + ahead;
  const beat = setInterval(() => room.beat(now()), BEAT);
  const sockets = new Map<Page, { close(): unknown }>();
  let dead: Page | null = null;
  const trouble: Trouble = {
    skip(seconds) {
      for (let i = 0; i < seconds * 2; i++) {
        ahead += 500; // the room ignores a big jump
        room.beat(now());
      }
    },
    cut(page) {
      dead = page;
      sockets.get(page)?.close();
    },
    mend() {
      dead = null;
    },
  };
  const errors: string[] = [];
  const visit = async (address: string, more: BrowserContextOptions = {}) => {
    const context = await browser.newContext({ viewport: { width: 700, height: 480 }, ...more });
    context.setDefaultTimeout(60_000);
    context.on('weberror', e => errors.push(String(e.error())));
    await context.route('**/api/runs', route => route.fulfill({ json: [] }));
    const page = await context.newPage();
    await context.routeWebSocket(/\/api\/rooms\/[a-z]{6}$/, ws => {
      if (dead === page) return void ws.close();
      sockets.set(page, ws);
      const line = room.join({ send: text => ws.send(text), close: () => void ws.close() });
      ws.onMessage(text => {
        heard.push(JSON.parse(String(text)).k);
        line.hear(String(text), now());
      });
      ws.onClose(() => line.gone(now()));
    });
    await page.goto(address);
    return page;
  };
  try {
    await play(site.resolvedUrls!.local[0], visit, room, trouble);
    assert.deepEqual(errors, []);
  } finally {
    clearInterval(beat);
    await browser.close();
    await site.close();
    await rm(outDir, { recursive: true });
  }
}

/** A player who is only a name in the room, with no browser. */
function crew(room: Room, name: string, how: 'make' | 'join', heard: (names: string[]) => void = () => {}) {
  const line = room.join({
    send(text) {
      const m: ToPlayer = JSON.parse(text);
      if (m.k === 'room') heard(m.crew.map(q => q.name));
    },
    close: () => {},
  });
  const hi = { k: 'hi', name, key: name.padEnd(20, '-'), make: how === 'make', easy: true };
  line.hear(JSON.stringify(hi), Date.now());
  return line;
}

test('a friend joins by link, and both sail the same race', () =>
  lake(async (site, visit) => {
    const ann = await visit(site);
    await ann.click('#raft1');
    await ann.click('#friend1');
    await ann.fill('#fname', 'Ann');
    await ann.locator('#fqr path').waitFor();
    assert.equal(await ann.locator('#fgo').isDisabled(), true);

    const bo = await visit((await ann.getAttribute('#fqr', 'data-link'))!);
    await bo.fill('#fname', '<b>Bo</b>');
    await bo.click('#fgo');
    await ann.locator('#fgo:enabled').click();
    for (const page of [ann, bo]) await page.waitForFunction(() => window.duck.S.t > -12 && window.duck.S.t < 0);

    // Ann steers, and Bo sees Ann turn
    const heading = () => bo.evaluate(() => window.duck.S.boats.find(b => b.name === 'Ann')!.h);
    const was = await heading();
    await ann.keyboard.down('d');
    await bo.waitForFunction(h => window.duck.S.boats.find(b => b.name === 'Ann')!.h - h > 0.5, was);
    await ann.keyboard.up('d');
    const where = await Promise.all([
      ann.evaluate(() => window.duck.S.boats.map(b => b.name)),
      bo.evaluate(() => window.duck.S.boats.map(b => b.name)),
    ]);
    assert.deepEqual(where[0].slice(0, 2), ['You', 'bBo/b']); // no way to slip a tag in
    assert.deepEqual(where[1].slice(0, 2), ['You', 'Ann']);

    // Bo reloads the page and is back in the same boat
    await bo.reload();
    await bo.waitForFunction(() => window.duck?.S.boats[1].name === 'Ann');

    // Bo pauses, so Bo's boat looks after itself, and then Bo leaves
    await bo.click('#stop');
    await ann.waitForFunction(() => window.duck.S.boats[1].robot === true);
    await bo.click('#quit');
    await bo.locator('#menu').waitFor();
    assert.equal(await ann.locator('#hud').isVisible(), true);
  }));

// The players here are only names in the room, because three 3D pages at once are too much for a small test computer
const PEOPLE = ['Ann', 'Bo', 'Cy', 'Di'];
test('a TV shows every player, with a code typed in', () =>
  lake(async (site, visit, room) => {
    let names: string[] = [];
    const lines = PEOPLE.map(name => crew(room, name, name === 'Ann' ? 'make' : 'join', m => (names = m)));
    const [ann] = lines;
    assert.deepEqual(names, PEOPLE);

    const tv = await visit(new URL('watch', site).href);
    await tv.fill('#wcode', 'BCDFGH');
    await tv.click('#wform button');
    await tv.locator('#wsay', { hasText: 'Ann, Bo, Cy, and Di are here' }).waitFor();
    ann.hear('{"k":"go"}', Date.now());
    await tv.locator('.pane').nth(3).waitFor();
    assert.deepEqual(await tv.locator('.pane b').allTextContents(), PEOPLE);
    assert.equal(await tv.locator('#watch').isVisible(), false);
    const spot = () => tv.evaluate(() => window.duck.S.boats.slice(0, 4).map(b => b.x + b.z));
    const was = await spot();
    await tv.waitForFunction(() => window.duck.S.t > -10);
    const now = await spot();
    for (const i of [0, 1, 2, 3]) assert.notEqual(now[i], was[i]);

    // Tips show at the upper left of a player's own view, and trouble at the upper right with what to press, clear of the clock and the button
    PEOPLE.forEach((_, b) => {
      const words = {
        k: 'tell',
        t: 'You knocked a paddle boarder in',
        act: 'Bottom button: so sorry!',
        bad: b % 3 > 0,
      };
      lines[b].hear(JSON.stringify(words), Date.now());
    });
    await tv.locator('.pane .act:visible').nth(3).waitFor();
    const box = async (q: string, i = 0) => (await tv.locator(q).nth(i).boundingBox())!;
    const [clock, full] = [await box('#wclock'), await box('#wfull')];
    for (const i of [0, 1, 2, 3]) {
      const [pane, tell, card] = [await box('.pane', i), await box('.pane .tell', i), await box('.pane .card', i)];
      const [left, right] = [tell.x - pane.x, pane.x + pane.width - tell.x - tell.width];
      assert.ok(left >= 0 && right >= 0 && (i % 3 ? right : left) < 20);
      if (pane.width > 300) assert.ok((i % 3 ? left : right) > 20);
      assert.ok(tell.y > pane.y && tell.y + tell.height < card.y);
      if (i < 2) assert.ok(tell.y >= Math.max(clock.y + clock.height, full.y + full.height));
    }

    // Once they are off, the strip along the top lists every player, wherever they are
    await tv.waitForFunction(() => window.duck.S.t > 0.5);
    assert.deepEqual((await tv.locator('#l1 .you span').allTextContents()).sort(), PEOPLE);

    // F fills the screen, and leaves it again
    const filled = (on: boolean) => tv.waitForFunction(on => !!document.fullscreenElement === on, on);
    await tv.keyboard.press('f');
    await filled(true);
    await tv.click('#wfull');
    await filled(false);

    // A reload comes back to the same race
    await tv.reload();
    await tv.locator('.pane').nth(3).waitFor();
  }));

test('a TV stacks three wide views, with nothing on top of anything else', () =>
  lake(async (site, visit, room) => {
    const tv = await visit(new URL('watch', site).href);
    await tv.setViewportSize({ width: 960, height: 540 });
    await tv.click('#wnew');
    await tv.locator('#wbig', { hasText: /./ }).waitFor();
    const lines = PEOPLE.slice(0, 3).map(name => crew(room, name, 'join'));
    lines[0].hear('{"k":"go"}', Date.now());
    await tv.locator('.pane').nth(2).waitFor();
    // Pictures of the controls come up for whoever steers with a phone, clear of the words, the dial and the clock
    const hint = 'Slide your left thumb to steer. Hold your right thumb down to ease the sail in a gust.';
    for (const line of lines) line.hear(JSON.stringify({ k: 'tell', t: hint, act: '', bad: false }), Date.now());
    // measured inside the page the moment they show, because a slow test computer could miss them
    const spots = await tv.waitForFunction(() => {
      if (document.querySelectorAll('.guide:not([hidden])').length < 3) return null;
      const at = (e: Element) => e.getBoundingClientRect().toJSON() as DOMRect;
      return {
        clock: at(document.querySelector('#wclock')!),
        views: [...document.querySelectorAll('.pane')].map(p => ({
          pane: at(p),
          tell: at(p.querySelector('.tell')!),
          guide: at(p.querySelector('.guide')!),
          dial: at(p.querySelector('canvas')!),
        })),
      };
    });
    const { clock: top, views } = (await spots.jsonValue())!;
    for (const { pane, tell, guide, dial } of views) {
      assert.ok(tell.right <= guide.left && guide.right <= dial.left);
      assert.ok(guide.bottom <= pane.bottom);
    }
    assert.ok(views[0].guide.top >= top.bottom);
    // and make way for trouble
    for (const line of lines) {
      const t = 'Hit by the plane! Torn sail, two spins, and your 2 beers are in the lake.';
      line.hear(JSON.stringify({ k: 'tell', t, act: 'Bottom button: so sorry!', bad: true }), Date.now());
    }
    await tv.locator('.pane .act:visible').nth(2).waitFor();
    await tv.waitForFunction(() => !document.querySelector('.guide:not([hidden])'));
    const box = async (q: string, i = 0) => (await tv.locator(q).nth(i).boundingBox())!;
    const clock = await box('#wclock');
    for (const i of [0, 1, 2]) {
      const pane = await box('.pane', i);
      assert.deepEqual([pane.x, pane.y, pane.width, pane.height].map(Math.round), [0, i * 180, 960, 180]);
      const [tell, dial] = [await box('.pane .tell', i), await box('.pane canvas', i)];
      assert.ok(tell.x + tell.width <= dial.x && tell.x > pane.width / 2);
      assert.ok(tell.y + tell.height <= pane.y + pane.height);
      if (!i) assert.ok(tell.y >= clock.y + clock.height);
    }
  }));

test('a TV sets up a game, and a friend joins by typing its code', () =>
  lake(async (site, visit, room) => {
    const tv = await visit(new URL('watch', site).href);
    await tv.click('#wnew');
    await tv.locator('#wqr path').waitFor();
    const code = (await tv.textContent('#wbig'))!;
    assert.match(code, /^[a-z]{6}$/);
    assert.equal(await tv.getAttribute('#wqr', 'data-link'), `${site}?race=${code}`);

    const bo = await visit(site);
    await bo.click('#raft1');
    await bo.click('#join1');
    await bo.fill('#fin', 'abc');
    await bo.click('#fgo');
    await bo.locator('#fsay', { hasText: 'six letters' }).waitFor();
    await bo.fill('#fname', 'Bo');
    await bo.fill('#fin', code.toUpperCase());
    await bo.press('#fin', 'Enter');
    await tv.locator('#wsay', { hasText: 'Bo is here' }).waitFor();
    const players = (...names: string[]) =>
      tv.waitForFunction(
        names => [...document.querySelectorAll('#wcrew li')].map(li => li.textContent).join() === names,
        names.join(),
      );
    await players('Bo', 'Open', 'Open', 'Open');
    const ann = crew(room, 'Ann', 'join');
    await tv.locator('#wsay', { hasText: 'room for 2 more' }).waitFor();
    await players('Bo', 'Ann', 'Open', 'Open');
    const cy = crew(room, 'Cy', 'join');
    await players('Bo', 'Ann', 'Cy', 'Open');
    cy.gone(Date.now());
    await players('Bo', 'Ann', 'Cy (away)', 'Open');
    ann.hear('{"k":"bye"}', Date.now());
    await players('Bo', 'Cy (away)', 'Open', 'Open');
    crew(room, 'Cy', 'join');
    await players('Bo', 'Cy', 'Open', 'Open');
    await bo.locator('#fgo:enabled').click();
    await bo.locator('#hud').waitFor();
    await tv.locator('.pane').nth(1).waitFor();
  }));

test('one person plays on a TV, with a phone as the controller', () =>
  lake(async (site, visit) => {
    // The button on the start screen goes straight to the watch page
    const tv = await visit(site);
    await tv.click('#raft1');
    await tv.click('#tv1');
    await tv.waitForURL(new URL('watch', site).href);
    const bo = await visit('about:blank');
    await tv.click('#wnew');
    const code = await tv.locator('#wbig', { hasText: /./ }).textContent();
    await bo.goto(`${site}?race=${code}`);
    await bo.evaluate(() => localStorage.setItem('duck-pad', '1'));
    await bo.fill('#fname', 'Bo');
    await bo.click('#fgo');
    await bo.click('#flevel [data-level="advanced"]');
    await tv.locator('[data-level="advanced"][aria-pressed="true"]').waitFor();
    await bo.locator('#fgo:enabled', { hasText: 'Start race' }).click();
    await bo.locator('#remote').waitFor();
    assert.equal(await bo.locator('#hud').isVisible(), false);
    await tv.locator('.pane .note', { hasText: 'left thumb' }).waitFor();
    assert.equal(await tv.locator('.pane').count(), 1);

    // Sliding steers from wherever the thumb lands, and the TV sees it
    const at = (await bo.locator('#rsteer').boundingBox())!;
    const [x, y] = [at.x + 60, at.y + at.height / 2];
    await bo.mouse.move(x, y);
    await bo.mouse.down();
    await bo.mouse.move(x + 100, y, { steps: 4 });
    await tv.waitForFunction(() => window.duck.S.boats[0].rudder > 0.9);
    await bo.mouse.up();
    await tv.waitForFunction(() => Math.abs(window.duck.S.boats[0].rudder) < 0.1);

    // The sail stays out for as long as the thumb is down
    const out = (on: boolean) => tv.waitForFunction(on => window.duck.S.boats[0].easing === on, on);
    await bo.hover('#rease');
    await bo.mouse.down();
    await out(true);
    await bo.locator('#rease span', { hasText: 'Sail is out' }).waitFor();
    await bo.mouse.up();
    await out(false);

    // Sliding up on the same pad trims by hand, and a double tap gives it back to auto trim
    const boat = () => tv.evaluate(() => window.duck.S.boats[0].sheet);
    const pad = (await bo.locator('#rease').boundingBox())!;
    const [px, py] = [pad.x + 40, pad.y + pad.height / 2];
    const was = await boat();
    const says = (words: string) => bo.locator('#rauto', { hasText: words }).waitFor();
    await says('Auto trim on');
    await bo.mouse.move(px, py);
    await bo.mouse.down();
    await bo.mouse.move(px, py - 20); // a slow browser merges moves, so wait until the pad has seen this one
    await bo.locator('#rease span', { hasText: 'Up lets out' }).waitFor();
    await bo.mouse.move(px, py - 90);
    await bo.mouse.up();
    await tv.waitForFunction(was => !window.duck.S.boats[0].auto && window.duck.S.boats[0].sheet > was + 0.2, was);
    await says('Auto trim off');
    await bo.mouse.dblclick(px, py);
    await tv.waitForFunction(() => window.duck.S.boats[0].auto);
    await says('Auto trim on');

    // Steering gently into the wind and then hard rolls the boat. The pad turns green when it's time
    await bo.mouse.move(x, y);
    await bo.mouse.down();
    await bo.mouse.move(x - 40, y, { steps: 4 });
    await bo.waitForFunction(() => window.duck.S.boats[0].twa > 55 && window.duck.S.boats[0].v > 2.5);
    await bo.mouse.move(x + 38, y, { steps: 4 });
    await bo.locator('#rsteer.ripe').waitFor();
    await bo.mouse.move(x + 100, y);
    await tv.waitForFunction(() => window.duck.S.boats[0].rollT > -50);
    await bo.mouse.up();

    // Holding the top left pad aims bread, and the TV shows the ring. The race hasn't started, so pretend it has
    await bo.evaluate(() => (window.duck.S.armed = () => true));
    await tv.evaluate(() => {
      const { scene } = window.duck;
      const { aim } = scene;
      scene.aim = list => {
        document.body.dataset.rings = String(list.length);
        aim(list);
      };
    });
    await bo.locator('#rsorry', { hasText: 'Throw bread' }).waitFor();
    await bo.waitForTimeout(400); // a pad that has just changed ignores presses
    const top = (await bo.locator('#rsorry').boundingBox())!;
    await bo.mouse.move(top.x + 60, top.y + 40);
    await bo.mouse.down();
    await tv.locator('body[data-rings="1"]').waitFor();
    await bo.mouse.move(top.x + 160, top.y + 40, { steps: 4 });
    await bo.locator('#rsorry', { hasText: 'Back here' }).waitFor();
    await bo.mouse.move(top.x + 60, top.y + 40, { steps: 4 });
    await bo.mouse.up();
    await tv.locator('body[data-rings="0"]').waitFor();

    // The lake can come back to the phone
    await bo.click('#rpause');
    await bo.click('#more');
    await bo.waitForFunction(() => document.querySelector('#techs dd')!.textContent!.includes('\u00a0ms)'));
    const pings = heard.filter(k => k === 'ping').length;
    await bo.waitForTimeout(5500);
    assert.ok(heard.filter(k => k === 'ping').length > pings);
    await bo.click('#more');
    const shut = heard.filter(k => k === 'ping').length;
    await bo.waitForTimeout(5500);
    assert.ok(heard.filter(k => k === 'ping').length <= shut + 1); // one may have been on its way
    await bo.click('#more');
    assert.match(
      (await bo.locator('#techs').textContent())!,
      /Delay.*Frames per secondNone here\. The TV draws the race/,
    );
    await bo.click('#pad2');
    await bo.locator('#hud').waitFor();
    assert.equal(await bo.locator('#remote').isVisible(), false);
    await bo.locator('#guide').waitFor(); // with pictures of the controls there, which are not the four pads
  }));

test('a phone that is a controller steers by leaning, and holding a thumb still sets straight', () =>
  lake(async (site, visit, room, line) => {
    const tv = await visit(`${site}watch`);
    await tv.click('#wnew');
    const code = await tv.locator('#wbig', { hasText: /./ }).textContent();
    const bo = await visit(site, { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
    await bo.context().addInitScript(() => {
      const w = window as unknown as { gamma: number };
      w.gamma = 0;
      Object.assign(DeviceOrientationEvent, { requestPermission: async () => 'granted' });
      setInterval(
        () => dispatchEvent(new DeviceOrientationEvent('deviceorientation', { beta: 0, gamma: w.gamma })),
        16,
      );
    });
    await bo.evaluate(() => localStorage.setItem('duck-tilt', '1')); // chosen on an earlier visit
    await bo.goto(`${site}?race=${code}`);
    await bo.fill('#fname', 'Bo');
    await bo.click('#fgo');
    await bo.locator('#fgo:enabled', { hasText: 'Start race' }).click();
    await bo.locator('#rsteer', { hasText: 'Hold to set straight' }).waitFor();
    await tv.locator('.pane .note', { hasText: 'Lean your phone' }).waitFor();
    /** Long enough to set straight and turn the rudder, however slowly the phone draws. */
    const settle = () =>
      bo.evaluate(async () => {
        const from = performance.now();
        for (let n = 0; n < 8 || performance.now() - from < 1000; n++) await new Promise(requestAnimationFrame);
      });
    await settle();
    await bo.evaluate(() => {
      (window as unknown as { gamma: number }).gamma = 25;
    });
    await tv.waitForFunction(() => window.duck.S.boats[0].rudder > 0.9);
    const at = (await bo.locator('#rsteer').boundingBox())!;
    await bo.mouse.move(at.x + 60, at.y + 60);
    // A short touch changes nothing
    await bo.tap('#rsteer');
    await settle();
    assert.ok(await bo.evaluate(() => window.duck.S.boats[0].rudder > 0.9));
    await bo.mouse.down();
    await bo.waitForFunction(() => Math.abs(window.duck.S.boats[0].rudder) < 0.02);
    await bo.mouse.up();
    await settle();
    assert.ok(await bo.evaluate(() => Math.abs(window.duck.S.boats[0].rudder) < 0.02));

    // Tilt is still on when they play again, and straight is how the phone is held by then
    line.skip(1000);
    await bo.locator('#again:enabled', { hasText: 'Play again' }).waitFor();
    await bo.waitForTimeout(800);
    await bo.tap('#again');
    await bo.locator('#rsteer', { hasText: 'Hold to set straight' }).waitFor();
    await settle();
    assert.ok(await bo.evaluate(() => Math.abs(window.duck.S.boats[0].rudder) < 0.02));
    await bo.evaluate(() => {
      (window as unknown as { gamma: number }).gamma = 0;
    });
    await tv.waitForFunction(() => window.duck.S.boats[0].rudder < -0.9);
  }));

test('everyone plays again on a TV without a new code, even after a phone was locked', () =>
  lake(async (site, visit, room, line) => {
    const tv = await visit(new URL('watch', site).href);
    await tv.click('#wnew');
    const code = (await tv.locator('#wbig', { hasText: /./ }).textContent())!;
    const bo = await visit('about:blank');
    // its tries to connect again come quickly, to save waiting here
    await bo.addInitScript(() => {
      const wait = window.setTimeout;
      window.setTimeout = ((go: () => void, ms: number) => wait(go, ms === 1500 ? 5 : ms)) as typeof setTimeout;
    });
    await bo.goto(`${site}?race=${code}`);
    await bo.evaluate(() => localStorage.setItem('duck-pad', '1'));
    await bo.fill('#fname', 'Bo');
    await bo.click('#fgo');
    await tv.locator('#wgo', { hasText: 'Start race' }).waitFor();
    await bo.locator('#ffowl:enabled').click();
    await bo.locator('#remote').waitFor();
    /** True the first time it sees a race. */
    const fresh = () =>
      tv.evaluate(() => {
        const S = window.duck.S as object as { seen?: boolean };
        return !S.seen && (S.seen = true);
      });
    await tv.locator('#watch').waitFor({ state: 'hidden' });
    assert.ok(await fresh());
    const next = async () => {
      await bo.locator('#remote').waitFor();
      await tv.locator('#watch').waitFor({ state: 'hidden' });
      assert.ok(await fresh());
      assert.equal(await tv.evaluate(() => window.duck.S.free), 180);
    };

    // From the phone
    line.skip(200);
    await tv.locator('#wsay', { hasText: 'Nobody has to scan again' }).waitFor();
    await bo.locator('#again:enabled', { hasText: 'Play again' }).waitFor();
    await bo.waitForTimeout(800);
    await bo.click('#again');
    await next();

    // From the TV
    line.skip(200);
    await tv.locator('#wgo', { hasText: 'Play again' }).click();
    await next();

    // The phone locks during the game, loses its network for a long time, and the game ends without it
    const hide = (hidden: boolean) =>
      bo.evaluate(hidden => {
        Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
    await hide(true);
    line.cut(bo);
    await bo.waitForTimeout(1000); // it has given up by now
    line.skip(30);
    await tv.locator('#wsay', { hasText: 'Nobody is here right now' }).waitFor();
    line.mend();
    await hide(false);
    await bo.locator('#friends').waitFor();
    assert.equal(await bo.locator('#remote').isVisible(), false);
    await tv.locator('#wcrew .in', { hasText: 'Bo' }).waitFor();
    await bo.locator('#ffowl:enabled').click();
    await next();
    assert.equal(await tv.evaluate(() => new URLSearchParams(location.search).get('race')), code);
  }));

test('two controllers plugged into the TV race with no phones', () =>
  lake(async (site, visit) => {
    const tv = await visit(new URL('watch', site).href);
    await fakePads(tv);
    await tv.reload();
    await tv.locator('#wnew').waitFor();
    await tv.waitForTimeout(800);
    await tapPad(tv, 0, 0); // New game, which this controller then joins
    await tv.locator('#wsay', { hasText: 'Player 1 is here' }).waitFor();
    await tapPad(tv, 1, 0);
    await tv.locator('#wsay', { hasText: 'Player 1 and Player 2 are here' }).waitFor();
    await tv.waitForTimeout(800);
    await tapPad(tv, 1, 0);
    await tv.locator('.pane').nth(1).waitFor();
    await tv.locator('.pane .note', { hasText: 'Left stick steers' }).first().waitFor();

    // Each one steers its own boat
    await setPad(tv, 0, [], [1, 0, 0, 0]);
    await setPad(tv, 1, [5], [-1, 0, 0, 0]);
    await tv.waitForFunction(() => {
      const [a, b] = window.duck.S.boats;
      return a.rudder > 0.9 && b.rudder < -0.9 && !a.easing && b.easing;
    });
    // One that disconnects leaves its boat to sail itself, and gets it back under a new number
    await tv.evaluate(() => {
      const { pads } = window as unknown as { pads: (object | null)[] };
      pads[1] = null;
    });
    await tv.waitForFunction(() => window.duck.S.boats[1].robot);
    await tapPad(tv, 2, 0);
    await setPad(tv, 2, [], [1, 0, 0, 0]);
    await tv.waitForFunction(() => !window.duck.S.boats[1].robot && window.duck.S.boats[1].rudder > 0.9);
  }));

test('two people share a pair of Joy-Cons on the TV', () =>
  lake(async (site, visit) => {
    const tv = await visit(new URL('watch', site).href);
    await fakePads(tv);
    await tv.reload();
    await tv.click('#wnew');
    await tv.locator('#wbig', { hasText: /./ }).waitFor();
    const hold = async (held: number[], axes?: number[]) => {
      await setPad(tv, 0, held, axes, true);
      await frames(tv);
    };
    const here = (t: string) => tv.locator('#wsay', { hasText: t }).waitFor();

    await hold([1]); // an ordinary press only brings up the choice
    await tv.locator('#wpair').waitFor();
    assert.equal(await tv.locator('#wstart').isVisible(), false);
    await hold([4, 5]); // one player with both
    await here('Player 1 is here');
    await hold([18, 19]); // the left one alone, in the same place
    await hold([20, 21]); // then the right one
    await here('Player 1 and Player 2 are here');
    await hold([4, 5]); // back to one player
    await here('Player 1 is here');
    await hold([18, 19]);
    await hold([20, 21]);
    await here('Player 1 and Player 2 are here');
    await hold([]);
    await tv.waitForTimeout(800);
    await hold([1]);
    await tv.locator('.pane').nth(1).waitFor();
    await tv.locator('.pane .note', { hasText: 'The stick steers' }).first().waitFor();
    assert.equal(await tv.locator('.guide:visible').count(), 2);
    await hold([4, 5, 18, 19], [0, 1, 0, 1]); // and nothing splits or joins them now
    await tv.waitForFunction(() => {
      const [a, b] = window.duck.S.boats;
      return a.rudder > 0.9 && a.easing && b.rudder < -0.9 && !b.easing;
    });
  }));

test('friends can play Fowl Play, with both scores on show', () =>
  lake(async (site, visit, room) => {
    crew(room, 'Ann', 'make');
    const bo = await visit(`${site}?race=bcdfgh`);
    await bo.fill('#fname', 'Bo');
    await bo.click('#fgo');
    await bo.locator('#ffowl:enabled').click();
    await bo.locator('#hud').waitFor();
    assert.equal(await bo.evaluate(() => window.duck.S.free), 180);
    await bo.locator('#l1 li', { hasText: 'Ann' }).waitFor();
    assert.deepEqual((await bo.locator('#l1 li span').allTextContents()).sort(), ['Ann', 'You']);
    assert.equal(await bo.textContent('#next'), 'Fowl Play');
  }));

test('friends pick a race night together, and each gets their own back afterwards', () =>
  lake(async (site, visit) => {
    const ann = await visit(site);
    await ann.click('#night1');
    await ann.click('.night[data-id="tropical"]');
    await ann.click('#raft1');
    await ann.click('#friend1');
    await ann.locator('#fnight0', { hasText: 'Tropical night' }).waitFor();
    const bo = await visit((await ann.getAttribute('#fqr', 'data-link'))!);
    await bo.click('#fgo');
    await bo.click('#fnight');
    await bo.click('.night[data-id="pirate"]');
    await bo.locator('#friends').waitFor();
    await ann.locator('#fnight0', { hasText: 'Pirate night' }).waitFor();
    await bo.click('#flevel [data-level="kids"]');
    await ann.locator('#flevel [data-level="kids"][aria-pressed="true"]').waitFor();
    await ann.click('#fkidhelp'); // only for the one who pressed it
    assert.equal(await ann.innerText('#fkidhelp'), 'Kid help off');
    assert.equal(await bo.innerText('#fkidhelp'), 'Kid help on');
    await ann.locator('#fgo:enabled').click();
    const night = (page: Page) =>
      page.evaluate(() => [window.duck.S.night, window.duck.S.guest?.kind, window.duck.S.boats.length]);
    for (const page of [ann, bo]) {
      await page.locator('#hud').waitFor();
      assert.deepEqual(await night(page), ['pirate', 'galleon', 6]);
      await page.click('#stop');
      await page.click('#quit');
      await page.locator('#menu').waitFor();
    }
    assert.equal(await ann.evaluate(() => window.duck.S.kids), false);
    assert.equal((await night(ann))[0], 'tropical');
    assert.equal(await ann.textContent('#night0'), 'Tropical night');
    assert.equal((await night(bo))[0], 'classic');
  }));

test('a TV picks a race night, shows it in every view, and keeps it when they play again', () =>
  lake(async (site, visit, room, line) => {
    const tv = await visit(new URL('watch', site).href);
    await tv.click('#wnew');
    await tv.click('#wnight');
    await tv.click('#nback');
    await tv.locator('#watch').waitFor();
    await tv.click('#wnight');
    await tv.click('.night[data-id="holiday"]');
    await tv.locator('#wnight0', { hasText: 'Holiday lights' }).waitFor();
    await tv.click('[data-level="kids"]');
    await tv.locator('[data-level="kids"][aria-pressed="true"]').waitFor();
    crew(room, 'Ann', 'join');
    crew(room, 'Bo', 'join');
    for (const words of ['Fowl Play', 'Play again']) {
      await tv.locator('#wstart button', { hasText: words }).click();
      await tv.locator('#watch').waitFor({ state: 'hidden' });
      assert.equal(await tv.locator('.pane').count(), 2);
      assert.deepEqual(await tv.evaluate(() => [window.duck.S.night, window.duck.S.guest?.kind]), ['holiday', 'santa']);
      assert.equal(await tv.evaluate(() => window.duck.S.kids), true);
      await frames(tv);
      line.skip(200);
      await tv.locator('#watch').waitFor();
    }
  }));
