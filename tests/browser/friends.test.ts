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
import { fakePads, setPad, tapPad } from './pads.ts';

type Room = ReturnType<typeof createRoom>;

type Page = Awaited<ReturnType<Browser['newPage']>>;
/** Runs the Cloudflare site and one room, and hands over a way to open pages on it. */
async function lake(
  play: (
    site: string,
    visit: (address: string, more?: BrowserContextOptions) => Promise<Page>,
    room: Room,
  ) => Promise<void>,
) {
  const outDir = await mkdtemp(join(tmpdir(), 'duck-'));
  await build({ mode: 'cloudflare', logLevel: 'error', build: { outDir, emptyOutDir: true } });
  const site = await preview({ preview: { port: 4197, open: false }, build: { outDir }, logLevel: 'error' });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const room = createRoom();
  const beat = setInterval(() => room.beat(Date.now()), BEAT);
  const errors: string[] = [];
  const visit = async (address: string, more: BrowserContextOptions = {}) => {
    const context = await browser.newContext({ viewport: { width: 700, height: 480 }, ...more });
    context.setDefaultTimeout(60_000);
    context.on('weberror', e => errors.push(String(e.error())));
    await context.route('**/api/runs', route => route.fulfill({ json: [] }));
    await context.routeWebSocket(/\/api\/rooms\/[a-z]{6}$/, ws => {
      const line = room.join({ send: text => ws.send(text), close: () => void ws.close() });
      ws.onMessage(text => line.hear(String(text), Date.now()));
      ws.onClose(() => line.gone(Date.now()));
    });
    const page = await context.newPage();
    await page.goto(address);
    return page;
  };
  try {
    await play(site.resolvedUrls!.local[0], visit, room);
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
test('a TV shows every player, with a code typed in', () =>
  lake(async (site, visit, room) => {
    let names: string[] = [];
    const [ann] = ['Ann', 'Bo'].map(name => crew(room, name, name === 'Ann' ? 'make' : 'join', m => (names = m)));
    assert.deepEqual(names, ['Ann', 'Bo']);

    const tv = await visit(new URL('watch', site).href);
    await tv.fill('#wcode', 'BCDFGH');
    await tv.click('#wform button');
    await tv.locator('#wsay', { hasText: 'Ann and Bo are here' }).waitFor();
    ann.hear('{"k":"go"}', Date.now());
    await tv.locator('.pane').nth(1).waitFor();
    assert.deepEqual(await tv.locator('.pane b').allTextContents(), ['Ann', 'Bo']);
    assert.equal(await tv.locator('#watch').isVisible(), false);
    const spot = () => tv.evaluate(() => window.duck.S.boats.slice(0, 2).map(b => b.x + b.z));
    const was = await spot();
    await tv.waitForFunction(() => window.duck.S.t > -10);
    const now = await spot();
    for (const i of [0, 1]) assert.notEqual(now[i], was[i]);

    // Once they are off, the strip along the top lists both players, wherever they are
    await tv.waitForFunction(() => window.duck.S.t > 0.5);
    assert.deepEqual((await tv.locator('#l1 .you span').allTextContents()).sort(), ['Ann', 'Bo']);

    // A reload comes back to the same race
    await tv.reload();
    await tv.locator('.pane').nth(1).waitFor();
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
    crew(room, 'Ann', 'join');
    await tv.locator('#wscan').waitFor({ state: 'hidden' });
    await bo.locator('#fgo:enabled').click();
    await bo.locator('#hud').waitFor();
    await tv.locator('.pane').nth(1).waitFor();
  }));

test('one person plays on a TV, with a phone as the controller', () =>
  lake(async (site, visit) => {
    // The link on the start screen opens the watch page in its own window
    const bo = await visit(site);
    await bo.click('#raft1');
    await bo.click('#tv1');
    const [tv] = await Promise.all([bo.context().waitForEvent('page'), bo.click('#fopen')]);
    assert.equal(tv.url(), new URL('watch', site).href);
    assert.equal(await bo.locator('#fopen').isVisible(), true);
    await tv.click('#wnew');
    const code = await tv.locator('#wbig', { hasText: /./ }).textContent();
    await bo.goto(`${site}?race=${code}`);
    await bo.evaluate(() => localStorage.setItem('duck-pad', '1'));
    await bo.fill('#fname', 'Bo');
    await bo.click('#fgo');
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
    await bo.mouse.up();
    await out(false);

    // Sliding up on the same pad trims by hand, and a double tap gives it back to auto trim
    const boat = () => tv.evaluate(() => window.duck.S.boats[0].sheet);
    const pad = (await bo.locator('#rease').boundingBox())!;
    const [px, py] = [pad.x + 40, pad.y + pad.height / 2];
    const was = await boat();
    await bo.mouse.move(px, py);
    await bo.mouse.down();
    await bo.mouse.move(px, py - 70, { steps: 5 });
    await bo.mouse.up();
    await tv.waitForFunction(was => !window.duck.S.boats[0].auto && window.duck.S.boats[0].sheet > was + 0.2, was);
    await bo.mouse.dblclick(px, py);
    await tv.waitForFunction(() => window.duck.S.boats[0].auto);

    // The lake can come back to the phone
    await bo.click('#rpause');
    await bo.click('#pad2');
    await bo.locator('#hud').waitFor();
    assert.equal(await bo.locator('#remote').isVisible(), false);
  }));

test('a phone that is a controller steers by leaning, and holding a thumb still sets straight', () =>
  lake(async (site, visit) => {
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
    const settle = async () =>
      bo.waitForFunction(t => window.duck.S.t > t + 1, await bo.evaluate(() => window.duck.S.t));
    await settle();
    await bo.evaluate(() => {
      (window as unknown as { gamma: number }).gamma = 25;
    });
    await tv.waitForFunction(() => window.duck.S.boats[0].rudder > 0.9);
    const at = (await bo.locator('#rsteer').boundingBox())!;
    await bo.mouse.move(at.x + 60, at.y + 60);
    // A short touch changes nothing
    await bo.mouse.down();
    await bo.mouse.up();
    await settle();
    assert.ok(await bo.evaluate(() => window.duck.S.boats[0].rudder > 0.9));
    await bo.mouse.down();
    await bo.waitForFunction(() => Math.abs(window.duck.S.boats[0].rudder) < 0.02);
    await bo.mouse.up();
    await settle();
    assert.ok(await bo.evaluate(() => Math.abs(window.duck.S.boats[0].rudder) < 0.02));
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
