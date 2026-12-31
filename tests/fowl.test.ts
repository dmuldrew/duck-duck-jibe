// Fowl Play: three minutes with no rules.
import assert from 'node:assert/strict';
import { test } from 'node:test';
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
