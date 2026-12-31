// Two browsers race each other. The room runs here instead of on Cloudflare.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { build, preview } from 'vite';
import { BEAT, createRoom } from '../../worker/room.ts';

test('a friend joins by link, and both sail the same race', async () => {
  const outDir = await mkdtemp(join(tmpdir(), 'duck-'));
  await build({ mode: 'cloudflare', logLevel: 'error', build: { outDir, emptyOutDir: true } });
  const site = await preview({ preview: { port: 4197, open: false }, build: { outDir }, logLevel: 'error' });
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const room = createRoom();
  const beat = setInterval(() => room.beat(Date.now()), BEAT);
  const errors: string[] = [];
  const visit = async (address: string) => {
    const page = await (await browser.newContext({ viewport: { width: 700, height: 480 } })).newPage();
    page.setDefaultTimeout(60_000);
    page.on('pageerror', e => errors.push(String(e)));
    await page.route('**/api/runs', route => route.fulfill({ json: [] }));
    await page.routeWebSocket(/\/api\/rooms\/[a-z]{6}$/, ws => {
      const line = room.join({ send: text => ws.send(text), close: () => void ws.close() });
      ws.onMessage(text => line.hear(String(text), Date.now()));
      ws.onClose(() => line.gone(Date.now()));
    });
    await page.goto(address);
    return page;
  };
  try {
    const ann = await visit(site.resolvedUrls!.local[0]);
    await ann.click('#friend1');
    await ann.fill('#fname', 'Ann');
    await ann.locator('#furl').waitFor();
    assert.equal(await ann.locator('#fgo').isDisabled(), true);

    const bo = await visit(await ann.inputValue('#furl'));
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

    // A TV shows both views, with a code typed in
    const tv = await visit(new URL('watch', site.resolvedUrls!.local[0]).href);
    await tv.fill('#wcode', new URL(ann.url()).searchParams.get('race')!);
    await tv.click('#wform button');
    await tv.locator('.pane').nth(1).waitFor();
    assert.deepEqual(await tv.locator('.pane b').allTextContents(), ['Ann', 'bBo/b']);
    assert.equal(await tv.locator('#watch').isVisible(), false);
    const spot = (page: typeof tv) =>
      page.evaluate(() => {
        const b = window.duck.S.boats.find(b => b.name === 'Ann')!;
        return [b.x, b.z];
      });
    const [p, q] = await Promise.all([spot(tv), spot(bo)]);
    assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) < 6, 'the TV shows Ann somewhere else');
    await tv.close();

    // Bo reloads the page and is back in the same boat
    await bo.reload();
    await bo.waitForFunction(() => window.duck?.S.boats[1].name === 'Ann');

    // Bo pauses, so Bo's boat looks after itself, and then Bo leaves
    await bo.click('#stop');
    await ann.waitForFunction(() => window.duck.S.boats[1].robot === true);
    await bo.click('#quit');
    await bo.locator('#menu').waitFor();
    assert.equal(await ann.locator('#hud').isVisible(), true);
    assert.deepEqual(errors, []);
  } finally {
    clearInterval(beat);
    await browser.close();
    await site.close();
    await rm(outDir, { recursive: true });
  }
});
