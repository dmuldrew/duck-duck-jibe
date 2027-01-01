// How much one network can use of the Cloudflare site in a day, without Cloudflare.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SEATS } from '../src/wire.ts';
import type { ToPlayer, ToRoom } from '../src/wire.ts';
import { BLOCK, BLOCKS, CALLS, createTally, network } from '../worker/door.ts';
import { BEAT, createRoom } from '../worker/room.ts';
import { door } from './helpers.ts';

const NOON = Date.UTC(2026, 6, 4, 12);
const DAY = 86_400_000;

test('a network has six hours of open rooms a day, and starts again at midnight UTC', async () => {
  const { take } = door();
  for (let i = 0; i < BLOCKS; i++) assert.equal(await take('203.0.113.5', NOON + i), true, `block ${i + 1}`);
  assert.equal(await take('203.0.113.5', NOON), false);
  assert.equal(await take('203.0.113.6', NOON), true, 'someone else was turned away too');
  assert.equal(await take('203.0.113.5', NOON + DAY / 2 - 1), false);
  assert.equal(await take('203.0.113.5', NOON + DAY / 2), true);
});

test('blocks taken at the same moment are all counted', async () => {
  const { take } = door();
  const got = await Promise.all(Array.from({ length: BLOCKS + 20 }, () => take('203.0.113.5', NOON)));
  assert.equal(got.filter(Boolean).length, BLOCKS);
});

test('no address is stored, and nothing is left of yesterday', async () => {
  const { take, all } = door();
  await take('203.0.113.5', NOON);
  await take('203.0.113.6', NOON);
  assert.equal(all().used.length, 2);
  assert.doesNotMatch(JSON.stringify(all()), /203\.0/);
  const before = all().used.map(r => r.who);
  await take('203.0.113.5', NOON + DAY);
  assert.equal(all().days.length, 1);
  assert.equal(all().used.length, 1);
  assert.ok(!before.includes(all().used[0].who), 'the same scramble as yesterday');
});

test('a home counts as one network, however many addresses it has', () => {
  assert.equal(network('2001:db8:12:3401:aaaa::1'), network('2001:db8:12:34ff:1:2:3:4'));
  assert.equal(network('2001:db8:12:3400::'), network('2001:0db8:0012:3400::7'));
  assert.notEqual(network('2001:db8:12:3401::1'), network('2001:db8:12:3501::1'));
  assert.equal(network('2001:db8::1'), '2001:db8:0:0');
  assert.notEqual(network('203.0.113.5'), network('203.0.113.6'));
});

test('one network can only connect so often in a minute', () => {
  const may = createTally();
  for (let i = 0; i < CALLS; i++) assert.ok(may('203.0.113.5', NOON));
  assert.equal(may('203.0.113.5', NOON), false);
  assert.ok(may('203.0.113.6', NOON));
  assert.ok(may('203.0.113.5', NOON + 60_000));
});

/** A room with a clock that the test moves. left = blocks its network can still use. */
function lake(left: number) {
  let now = NOON;
  const paid: string[] = [];
  const room = createRoom(Math.random, async from => {
    paid.push(from);
    return left-- > 0;
  });
  const join = (from: string, hi: ToRoom) => {
    const got: ToPlayer[] = [];
    const line = room.join({ from, close: () => {}, send: text => got.push(JSON.parse(text)) });
    line.hear(JSON.stringify(hi), now);
    return {
      send: (m: ToRoom) => line.hear(JSON.stringify(m), now),
      said: (k: string) => got.some(m => m.k === k),
      got,
    };
  };
  const player = (from: string, name: string, make = false) =>
    join(from, { k: 'hi', name, key: name.padEnd(20, '-'), make, easy: true });
  /** Runs for some seconds, or until the room is forgotten. True if it is still open. */
  const run = async (seconds: number, until = () => false) => {
    for (const end = now + seconds * 1000; now < end && !until(); now += BEAT) {
      if (!room.beat(now)) return false;
      await null; // the answer about paying comes back between beats
    }
    return true;
  };
  return { paid, join, player, run };
}
const NO = { k: 'no', why: 'much' };

test('whoever opens the room pays for it, for as long as it is open', async () => {
  const { paid, player, run } = lake(99);
  player('home', 'Ann', true);
  player('away', 'Bo');
  await run((BLOCK / 1000) * 2.5);
  assert.deepEqual(paid, ['home', 'home', 'home']);
});

test('a flood of messages uses up the day faster', async () => {
  const { paid, player, run } = lake(99);
  const a = player('home', 'Ann', true);
  await run(1);
  assert.equal(paid.length, 1);
  for (let i = 0; i < SEATS * 20 * 300 * 2 + 10; i++) a.send({ k: 'in', n: 1, i: [] });
  assert.equal(paid.length, 3);
});

test('a network with nothing left cannot open a room, from a phone or a TV', async () => {
  const { player, join, run } = lake(0);
  const a = player('home', 'Ann', true);
  assert.equal(await run(1), false);
  assert.deepEqual(a.got.at(-1), NO);
  const tv = join('home', { k: 'watch', make: true });
  assert.equal(await run(1), false);
  assert.deepEqual(tv.got.at(-1), NO);
});

test('running out never stops a race, and the room closes after it', async () => {
  const { player, run, paid } = lake(1);
  const a = player('home', 'Ann', true);
  const b = player('home', 'Bo');
  await run(BLOCK / 1000 - 20);
  a.send({ k: 'go' });
  assert.equal(await run(60), true, 'the race was cut off');
  assert.equal(paid.length, 2);
  assert.ok(!a.said('no') && !a.said('over'));
  // Nobody steers, so the boats sail themselves home
  const open = await run(20 * 60);
  assert.equal(open, false, 'the room stayed open');
  for (const p of [a, b]) {
    assert.ok(p.said('over'), 'the race never finished');
    assert.deepEqual(p.got.at(-1), NO);
  }
});

test('a counter that is not working stops nobody', async t => {
  t.mock.method(console, 'error', () => {});
  const room = createRoom(Math.random, () => Promise.reject(new Error('down')));
  const got: ToPlayer[] = [];
  const line = room.join({ close: () => {}, send: text => got.push(JSON.parse(text)) });
  line.hear(JSON.stringify({ k: 'hi', name: 'Ann', key: 'a'.repeat(20), make: true, easy: true }), NOON);
  await new Promise(done => setTimeout(done));
  assert.equal(room.beat(NOON + BEAT), true);
  assert.equal(got.at(-1)!.k, 'room');
});
