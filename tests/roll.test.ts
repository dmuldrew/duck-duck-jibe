// Roll tacks: rocking the boat at the right moment of a turn through the wind.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHelm, rolled } from '../src/helm.ts';
import { D, wrap } from '../src/sim.ts';
import { DO } from '../src/wire.ts';
import { happened, put, quiet, run } from './helpers.ts';

/** Turns through the wind and rolls with the bow this many degrees past it, or not at all. */
function tack(at: number | null) {
  const { S, me } = quiet();
  for (const g of S.gusts) g.k = 0;
  put(me, 0, 20, S.windDir / D - 45, 4);
  const steer = (side: number) => {
    me.rudder = Math.max(-1, Math.min(1, wrap(S.windDir + side * 45 * D - me.h) * 4));
    S.step(1 / 60);
  };
  for (let i = 0; i < 120; i++) steer(-1);
  const went = me.v;
  let top = 0;
  for (let i = 0; i < 150; i++) {
    steer(1);
    if (at !== null && wrap(me.h - S.windDir) / D >= at) S.roll(me);
    if (me.push > 0 || (me.rollT > 0 && S.t - me.rollT < 2)) top = Math.max(top, me.v);
  }
  return { S, me, went, top };
}

test('a well-timed roll brings the boat out of a turn faster, but not faster than it went in', () => {
  const plain = tack(null);
  const good = tack(0);
  assert.ok(good.me.v > plain.me.v + 0.3, `${good.me.v} against ${plain.me.v}`);
  assert.ok(good.top <= good.went);
  assert.equal(rolled(good.me), 'Perfect roll tack!');
});

test('a roll that is too early or too late does nothing, and there is one try for each turn', () => {
  const plain = tack(null);
  for (const [at, words] of [
    [-35, /^Too early/],
    [33, /^Too late/],
  ] as const) {
    const t = tack(at); // keeps trying until the turn is over
    assert.equal(happened(t.S, 'roll'), 1);
    assert.match(rolled(t.me), words);
    assert.ok(Math.abs(t.me.v - plain.me.v) < 0.01);
  }
});

test('nobody can roll while sailing straight, spinning for a penalty or finished', () => {
  const { S, me } = quiet();
  put(me, 0, 20, 60, 4);
  run(S, 1);
  assert.equal(S.roll(me), false);
  for (const no of [{ owe: 360 }, { finish: 1 }]) {
    put(me, 0, 20, S.windDir / D - 20, 4);
    Object.assign(me, { owe: 0, finish: 0, tackV: 4, rate: 0.7, twa: 20 });
    assert.equal(S.canRoll(me), true);
    Object.assign(me, no);
    assert.equal(S.roll(me), false);
  }
});

test('on a controller the spinnaker button rolls the boat during a turn', () => {
  const { S, me } = quiet();
  const pad = { steer: 0, trim: 0, ease: false, down: new Set<never>(), hit: new Set(['kite'] as const) };
  put(me, 0, 20, 90, 4);
  run(S, 1);
  assert.equal(createHelm().move(S, me, pad, 1 / 60)[4], DO.hoist);
  put(me, 0, 20, S.windDir / D - 20, 4);
  Object.assign(me, { tackV: 4, rate: 0.7, twa: 20 });
  assert.equal(createHelm().move(S, me, pad, 1 / 60)[4], DO.roll);
});
