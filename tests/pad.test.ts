// Game controllers: what the buttons mean, and sailing a boat with one from the TV.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHelm } from '../src/helm.ts';
import { jolt, read } from '../src/pad.ts';
import type { Press, Raw } from '../src/pad.ts';
import { DO, play } from '../src/wire.ts';
import { quiet, run } from './helpers.ts';

const raw = (buttons: number[] = [], axes = [0, 0, 0, 0], mapping: GamepadMappingType = 'standard'): Raw => ({
  mapping,
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: buttons.includes(i), value: +buttons.includes(i) })),
});
const hold = (r: Raw, ...hit: Press[]) => ({ ...read(r), hit: new Set(hit) });

test('swapped letters make no difference, and a worn stick stays straight', () => {
  for (const i of [0, 1]) assert.deepEqual([...read(raw([i])).down], ['sorry']);
  for (const i of [2, 3]) assert.deepEqual([...read(raw([i])).down], ['kite']);
  assert.equal(Math.abs(read(raw([], [0.1, 0, 0, -0.2])).steer), 0);
  assert.equal(Math.abs(read(raw([], [0.1, 0, 0, -0.2])).trim), 0);
  assert.equal(read(raw([], [-1, 0, 0, -1])).steer, -1);
  assert.equal(read(raw([], [0, 0, 0, -1])).trim, 1);
});

test('a sideways Joy-Con steers and eases with one stick and four small buttons', () => {
  const g = read({ mapping: 'standard', axes: [1, 0], buttons: raw([5]).buttons });
  assert.deepEqual([g.steer, g.trim, g.ease], [1, 0, true]);
});

test('an unknown controller never trims by accident', () => {
  assert.equal(Math.abs(read(raw([], [0, 0, 0, -1], '')).trim), 0);
});

test('from the TV, a controller steers, trims and eases', () => {
  const { S, me } = quiet();
  const helm = createHelm();
  for (let i = 0; i < 30; i++) play(S, me, helm.move(S, me, hold(raw([7], [1, 0, 0, 0])), 1 / 60));
  assert.deepEqual([me.rudder, me.easing, me.auto], [1, true, true]);
  const was = me.sheet;
  for (let i = 0; i < 30; i++) play(S, me, helm.move(S, me, hold(raw([], [0, 0, 0, was > 0.5 ? 1 : -1])), 1 / 60));
  assert.equal(me.auto, false);
  assert.ok(Math.abs(me.sheet - was) > 0.2);
  play(S, me, helm.move(S, me, hold(raw([11]), 'auto'), 1 / 60));
  assert.equal(me.auto, true);
});

test('from the TV, an apology says itself, the spins do themselves, and a second press keeps the beer', () => {
  const { S, me } = quiet();
  const helm = createHelm();
  Object.assign(me, { owe: 360, spun: 0, sorry: false, victim: 'duck', beer: 1 });
  const acts: number[] = [];
  const step = (...hit: Press[]) => {
    const m = helm.move(S, me, hold(raw(), ...hit), 1 / 60);
    acts.push(m[4]);
    play(S, me, m);
    run(S, 1 / 60);
  };
  step('sorry');
  assert.equal(me.sorry, true);
  step('sorry');
  assert.equal(acts[1], DO.none);
  for (let i = 0; i < 30; i++) step();
  step('sorry');
  assert.equal(acts.at(-1), DO.bribe);
  assert.equal(me.owe, 0);

  Object.assign(me, { owe: 360, spun: 0, sorry: false, beer: 0 });
  for (let i = 0; i < 60 * 40 && me.owe; i++) step();
  assert.equal(me.owe, 0);
});

test('only your own bumps shake your hands', () => {
  const { S, me, rival } = quiet();
  const bump = { type: 'bump', a: me, b: rival, fault: null, rule: 10, hard: true, shut: 0 } as const;
  assert.equal(jolt(bump, me), 1);
  assert.equal(jolt({ ...bump, a: S.boats[1] }, me), 0);
});
