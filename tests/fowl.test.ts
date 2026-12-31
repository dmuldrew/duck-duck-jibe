// Fowl Play: three minutes with no rules.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deedOf } from '../src/deeds.ts';
import { create } from '../src/sim.ts';
import { happened, put, quiet, run } from './helpers.ts';

test('each boat can only be rammed for points once', () => {
  const { S, me, rival } = quiet({ free: 180 });
  const ram = () => {
    put(me, 0, -20, 90, 3);
    put(rival, 3, -20, -90, 3);
    S.step(1 / 60);
    put(rival, 0, 200, 0);
    run(S, 4);
  };
  ram();
  assert.deepEqual([happened(S, 'bump'), happened(S, 'again')], [1, 0]);
  ram();
  assert.deepEqual([happened(S, 'bump'), happened(S, 'again')], [1, 1]);
});

test('nobody owes a spin or an apology', () => {
  const S = create({ seed: 1, free: 180 });
  run(S, 10);
  const me = S.boats[0];
  const d = S.ducks.find(d => !d.fly && !d.mode)!;
  put(me, d.x, d.z + 3, 0, 5);
  run(S, 0.5);
  assert.ok(S.events.some(e => e.type === 'duck' && e.b === me));
  assert.deepEqual([me.owe, me.sorry], [0, true]);
});

test('the goose is worth nothing, and the orange tag never points at it', () => {
  const { S, me } = quiet({ free: 180 });
  const soak = (pals: string) => {
    const p = S.boarders.find(p => p.pals === pals)!;
    S.events.length = 0;
    p.cool = 0;
    put(me, p.x, p.z + 2, 0);
    const target = S.target(me);
    S.step(1 / 60);
    const splash = S.events.find(e => e.type === 'splash')!;
    p.cool = 1e9;
    return { fell: p.swim > 0, target: target.name, deed: deedOf(S, splash)?.k };
  };
  assert.deepEqual(soak('goose'), { fell: true, target: 'open water', deed: undefined });
  assert.deepEqual(soak('otter hen'), { fell: true, target: 'paddle boarder', deed: 'splash' });
  assert.deepEqual([me.owe, me.sorry], [0, true]);
});

test('a beer adds 30 seconds, and time runs out', () => {
  const S = create({ seed: 1, free: 180 });
  run(S, 10);
  const me = S.boats[0];
  const { x, z } = S.beers[0];
  put(me, x, z, 90);
  S.step(1 / 60);
  assert.equal(S.free, 210);
  for (const m of S.beers) m.gone = 1e9;
  S.mail.wait = 1e9;
  put(me, 0, -20, 90);
  me.hold = true;
  while (!me.finish && S.t < 400) S.step(1 / 60);
  assert.ok(Math.abs(me.finish - 210) < 0.1, String(me.finish));
});

test('friends share the clock, and score each other again and again', () => {
  const { S, me, rival: friend } = quiet({ free: 180, friends: 1 });
  assert.equal(friend.human, true);
  const ram = (by: typeof me, other: typeof me) => {
    S.events.length = 0;
    put(by, 0, -20, 90, 4);
    put(other, 3, -20, 0, 0.5);
    S.step(1 / 60);
    const hits = S.events.flatMap(e => (e.type === 'bump' ? [e.fault] : []));
    put(other, 0, 100, 90);
    return hits;
  };
  assert.deepEqual(ram(me, friend), [me]);
  run(S, 2);
  assert.deepEqual(ram(me, friend), [], 'too soon to score again');
  assert.deepEqual([me.owe, friend.owe], [0, 0]);
  run(S, 6);
  assert.deepEqual(ram(me, friend), [me]);
  run(S, 1);
  assert.deepEqual(ram(friend, me), [friend], 'whoever does the ramming scores');
  me.hold = friend.hold = true;
  while (!me.finish && S.t < 400) S.step(1 / 60);
  assert.equal(me.finish, friend.finish);
});

test('each friend can score the same computer boat once', () => {
  const S = create({ seed: 1, free: 180, friends: 1 });
  run(S, 10);
  const [me, friend, rival] = S.boats;
  const ram = (by: typeof me) => {
    S.events.length = 0;
    for (const b of S.boats) if (b !== by && b !== rival) put(b, b === me ? -60 : 30, 90, 90);
    put(by, 0, -20, 90, 3);
    put(rival, 3, -20, -90, 3);
    S.step(1 / 60);
    const n = S.events.filter(e => e.type === 'bump' && e.fault === by).length;
    put(rival, 0, 60, 0);
    run(S, 4);
    return n;
  };
  assert.deepEqual([ram(me), ram(me), ram(friend), ram(friend)], [1, 0, 1, 0]);
});
