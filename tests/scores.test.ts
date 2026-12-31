// The shared leaderboards on the Cloudflare site, without Cloudflare.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBoard } from '../src/board.ts';
import { createCloud } from '../src/cloud.ts';
import { reason } from '../worker/refuse.ts';
import { scores } from './helpers.ts';

const SITE = 'https://duck.example';
const KEY = 'a'.repeat(32);
const run = (more = {}) => ({
  key: KEY,
  name: 'Mildew',
  time: 300,
  place: 1,
  easy: true,
  pts: 0,
  why: '',
  night: 'classic',
  free: false,
  ...more,
});
type Handle = ReturnType<typeof scores>;
const put = (handle: Handle, id: string, body: object, headers = {}, now?: number) =>
  handle(new Request(`${SITE}/api/runs/${id}`, { method: 'PUT', body: JSON.stringify(body), headers }), now);
const list = async (handle: Handle): Promise<any[]> => (await handle(new Request(`${SITE}/api/runs`))).json();

test('a score is saved and everyone can see it, but not the key behind it', async () => {
  const handle = scores();
  assert.equal((await put(handle, 'run00001', run({ pts: 6, why: '2 bumps, 1 bribe' }), {}, 1000)).status, 200);
  const { key, ...seen } = run({ pts: 6, why: '2 bumps, 1 bribe' });
  assert.deepEqual(await list(handle), [{ id: 'run00001', ...seen, at: 1000 }]);
});

test('only the device that set a score can rename it, and the score itself never changes', async () => {
  const handle = scores();
  await put(handle, 'run00001', run());
  assert.equal((await put(handle, 'run00001', run({ key: 'b'.repeat(32), name: 'Thief' }))).status, 403);
  assert.equal((await put(handle, 'run00001', run({ name: 'Slow Toast', time: 120 }))).status, 200);
  const [r] = await list(handle);
  assert.deepEqual([r.name, r.time], ['Slow Toast', 300]);
});

test('impossible or messy scores are turned away', async () => {
  const handle = scores();
  for (const bad of [
    { time: 20 },
    { time: '300' },
    { time: 120, free: true },
    { pts: 99999 },
    { pts: 1.5 },
    { place: 7 },
    { night: 'constructor' },
    { why: 'visit my site' },
    { key: 'short' },
    { name: 'x'.repeat(3000) },
  ])
    assert.ok((await put(handle, 'run00001', run(bad), {}, 0)).status >= 400, JSON.stringify(bad).slice(0, 60));
  assert.equal((await put(handle, 'NOT-AN-ID', run())).status, 404);
  assert.deepEqual(await list(handle), []);
});

test('other sites cannot send scores, and one address cannot flood the board', async () => {
  const handle = scores();
  assert.equal((await put(handle, 'run00001', run(), { origin: 'https://elsewhere.example' })).status, 403);
  const statuses: number[] = [];
  for (let i = 0; i < 14; i++) {
    const r = await put(handle, `run000${10 + i}`, run(), { 'cf-connecting-ip': '192.0.2.1' }, 0);
    statuses.push(r.status);
  }
  assert.deepEqual([statuses[0], statuses[13]], [200, 429]);
  assert.equal((await put(handle, 'run00099', run(), { 'cf-connecting-ip': '192.0.2.2' }, 0)).status, 200);
  assert.equal((await put(handle, 'run00098', run(), { 'cf-connecting-ip': '192.0.2.1' }, 60_000)).status, 200);
});

test('each board sends its best ten, and a flood of slow races does not push out the best', async () => {
  const handle = scores();
  for (let i = 0; i < 130; i++) await put(handle, `run${10000 + i}`, run({ time: 429 - i }), {}, i * 60_000);
  await put(handle, 'keen00001', run({ easy: false }), {}, 1e9);
  await put(handle, 'fowl00001', run({ free: true, time: 210, pts: 40, why: '5 crashes' }), {}, 1e9);
  const seen = await list(handle);
  const easy = seen.filter(r => r.easy && !r.free).map(r => r.time);
  assert.deepEqual(easy.sort(), [300, 301, 302, 303, 304, 305, 306, 307, 308, 309]);
  assert.equal(seen.length, 12);
});

test('two devices share one board, and a score set offline is sent later', async t => {
  globalThis.window ??= {} as typeof window;
  const handle = scores();
  let online = true;
  t.mock.method(globalThis, 'fetch', async (url: string, init?: RequestInit) => {
    if (!online) throw new Error('offline');
    return handle(new Request(SITE + url, init));
  });
  const device = () => {
    const saved = new Map<string, string>();
    const store = { get: (k: string) => saved.get(k) ?? null, set: (k: string, v: string) => void saved.set(k, v) };
    return () => createBoard(store, () => {}, createCloud('/api/runs', store));
  };
  const settle = () => new Promise(r => setTimeout(r, 20));
  const [openA, openB] = [device(), device()];
  const { key, ...score } = run();
  const a = openA();
  await settle();
  const id = a.add(score);
  await settle();
  const b = openB();
  await settle();
  assert.equal(b.top('easy')[0].name, 'Mildew');
  assert.match(b.where(), /shared/);
  a.rename(id, 'Nice Try');
  await settle();
  b.refresh();
  await settle();
  assert.equal(b.top('easy')[0].name, 'Nice Try');
  online = false;
  const later = openB();
  await settle();
  assert.match(later.where(), /this device/);
  later.add({ ...score, time: 250, name: 'Offline' });
  online = true;
  openB();
  await settle();
  assert.equal((await list(handle)).length, 2);
});

test('when the free allowance runs out, scores wait on this device and are shared once it is back', async () => {
  const kept = new Map<string, string>();
  const store = { get: (k: string) => kept.get(k) ?? null, set: (k: string, v: string) => void kept.set(k, v) };
  const handle = scores();
  let closed = true;
  const real = globalThis.fetch;
  globalThis.fetch = async (url, init) =>
    closed ? Response.json({ error: 'cap' }, { status: 503 }) : handle(new Request(url as string, init));
  const settle = () => new Promise(r => setTimeout(r, 20));
  try {
    const board = createBoard(store, () => {}, createCloud(`${SITE}/api/runs`, store));
    await settle();
    assert.match(board.where(), /closed for the day/);
    const { key, free, ...mine } = run();
    board.add(mine);
    await settle();
    assert.equal((await list(handle)).length, 0);
    closed = false;
    board.refresh();
    await settle();
    assert.match(board.where(), /shared with everyone/);
    assert.equal((await list(handle)).length, 1);
  } finally {
    globalThis.fetch = real;
  }
});

test("Cloudflare's daily limit is told apart from other trouble", () => {
  assert.equal(reason(new Error('Exceeded allowed duration in Durable Objects free tier.')), 'cap');
  assert.equal(reason(new Error('Durable Object is overloaded. Too many requests queued.')), 'down');
});
