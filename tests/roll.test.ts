// Roll tacks: starting a turn through the wind gently, then steering hard at the right moment.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rolled } from '../src/helm.ts';
import { D, wrap } from '../src/sim.ts';
import { happened, put, quiet, run } from './helpers.ts';

/** Turns through the wind: gently at first, then hard once the bow is this many degrees past it. null = hard all the way. */
function tack(at: number | null, set: object = {}) {
  const { S, me } = quiet({ level: 'advanced' });
  for (const g of S.gusts) g.k = 0;
  put(me, 0, 20, S.windDir / D - 45, 4);
  const up = () => me.x * Math.sin(S.windDir) - me.z * Math.cos(S.windDir);
  const toward = (side: number) => Math.max(-1, Math.min(1, wrap(S.windDir + side * 45 * D - me.h) * 4));
  for (let i = 0; i < 120; i++) {
    me.rudder = toward(-1);
    S.step(1 / 60);
  }
  Object.assign(me, set);
  const went = me.v;
  const from = up();
  let top = 0;
  let round = false;
  for (let i = 0; i < 480; i++) {
    const past = wrap(me.h - S.windDir) / D;
    round ||= past > 36;
    me.rudder = round ? toward(1) : at === null || past >= at ? 1 : 0.45;
    S.step(1 / 60);
    if (S.t - me.rollT < 2.5) top = Math.max(top, me.v);
  }
  return { S, me, went, top, gain: up() - from };
}

test('a well-timed roll gets further upwind than a plain turn, and never comes out faster than it went in', () => {
  const plain = tack(null);
  const good = tack(-8);
  assert.equal(happened(plain.S, 'roll'), 0, 'steering hard all the way is an ordinary turn');
  assert.equal(happened(good.S, 'roll'), 1);
  assert.equal(rolled(good.me), 'Perfect roll tack!');
  assert.ok(good.gain > plain.gain + 1.5, `${good.gain} m against ${plain.gain} m`);
  assert.ok(good.top <= good.went, `${good.top} out, ${good.went} in`);
});

test('swinging the tiller early or late gives less', () => {
  for (const [at, words] of [
    [-33, /^Good roll.*later/],
    [26, /^Good roll.*sooner/],
  ] as const) {
    const t = tack(at);
    assert.equal(happened(t.S, 'roll'), 1);
    assert.match(rolled(t.me), words);
  }
});

test('with the keys, letting go and pressing again is a roll', () => {
  const { S, me } = quiet({ level: 'advanced' });
  for (const g of S.gusts) g.k = 0;
  put(me, 0, 20, S.windDir / D - 45, 4);
  run(S, 1);
  let cue = 0;
  for (const [want, seconds] of [
    [1, 0.4],
    [0, 1.2],
    [1, 0.6],
  ])
    for (let i = 0; i < seconds * 60; i++) {
      me.rudder += Math.max(-0.1, Math.min(0.1, want - me.rudder)); // as fast as the keys move the tiller
      S.step(1 / 60);
      if (S.rollNow(me)) cue++;
    }
  assert.equal(happened(S, 'roll'), 1);
  assert.ok(cue > 45, `the tiller was only green for ${cue} steps`); // long enough to see it and press
});

test('nobody rolls while spinning for a penalty or finished, and the computer never does', () => {
  for (const no of [{ owe: 360 }, { finish: 1 }, { robot: true }]) assert.equal(happened(tack(-8, no).S, 'roll'), 0);
});

test('a boat that comes close to the wind and turns back has not rolled', () => {
  const { S, me } = quiet({ level: 'advanced' });
  put(me, 0, 20, S.windDir / D - 45, 4);
  run(S, 1);
  for (let i = 0; i < 90 && me.twa > 15; i++) {
    me.rudder = 0.45;
    S.step(1 / 60);
  }
  me.rudder = -1;
  run(S, 1);
  assert.equal(happened(S, 'roll'), 0);
});
