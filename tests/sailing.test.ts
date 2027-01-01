// The course, the wind and the sails.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bestBoom, create, polar, shore, trimPower } from '../src/sim.ts';
import { happened, put, quiet, robot, run } from './helpers.ts';

test('crossing the line early does not count until you go back', () => {
  const S = create({ seed: 1 });
  const me = S.boats[0];
  run(S, 5);
  put(me, 0, 70.05, 45, 4);
  run(S, 0.5);
  assert.equal(happened(S, 'early'), 1);
  put(me, -150, 40, 90); // out of the way until the start
  run(S, 11);
  assert.ok(S.t > 0);
  put(me, 0, 70.05, 45, 4);
  run(S, 0.5);
  assert.equal(me.started, true);
  assert.equal(happened(S, 'early'), 1);
});

test('a buoy only counts with it on your left', () => {
  const { S, me } = quiet();
  const top = S.COURSE.marks[0];
  put(me, top.x - 1, top.z - 8, 90, 5);
  run(S, 1);
  assert.equal(happened(S, 'wrongway'), 1);
  assert.equal(me.leg, 0);
  put(me, top.x + 1, top.z - 8, -90, 5);
  run(S, 1);
  assert.equal(happened(S, 'mark'), 1);
  assert.equal(me.leg, 1);
});

test('you cannot finish while you owe a spin', () => {
  const { S, me } = quiet();
  Object.assign(me, { leg: 3 * S.T.laps, owe: 360, beer: 1 });
  put(me, 0, 70.05, 45, 4);
  run(S, 0.5);
  assert.equal(happened(S, 'owing'), 1);
  assert.equal(me.finish, 0);
  S.bribe(me);
  S.step(1 / 60);
  assert.ok(me.finish > 0);
  assert.equal(me.place, 1);
});

test('boats stop pointing straight at the wind and are fastest across it', () => {
  assert.equal(polar(0, 10), 0);
  assert.ok(polar(95, 10) > polar(45, 10));
  assert.ok(polar(95, 10) > polar(180, 10));
  assert.ok(polar(95, 15) > polar(95, 10));
});

test('a sail works best at the angle the dial shows', () => {
  for (const deg of [50, 90, 130]) {
    const best = bestBoom(deg);
    assert.equal(trimPower(best, deg), 1);
    assert.ok(trimPower(best + 15, deg) < 1);
    assert.ok(trimPower(best - 15, deg) < 1);
  }
});

test('the spinnaker only goes up with the wind behind you', () => {
  const { S, me } = quiet();
  put(me, 0, -20, 90);
  S.step(1 / 60);
  assert.equal(S.hoist(me, true), false);
  put(me, 0, -20, 150);
  S.step(1 / 60);
  assert.equal(S.hoist(me, true), true);
  assert.equal(happened(S, 'hoist'), 1);
});

test('a strong gust knocks you flat unless you ease the sail', () => {
  for (const easing of [false, true]) {
    const { S, me } = quiet();
    put(me, -40, -20, 90, 4);
    me.easing = easing;
    for (let i = 0; i < 60 * 6; i++) {
      Object.assign(S.puff, { on: true, k: 0.85, x: me.x, z: me.z });
      S.step(1 / 60);
    }
    assert.equal(happened(S, 'flat') > 0, !easing);
  }
});

test('every boat stays on the lake for a whole race', () => {
  for (const seed of [5, 6]) {
    const S = create({ seed });
    robot(S);
    for (let i = 0; i < 300; i++) {
      run(S, 1);
      for (const b of S.boats) assert.ok(Math.hypot(b.x, b.z - 10) < shore(b.x, b.z), `${b.name} at ${S.t}`);
    }
  }
});

test('a boat just upwind takes some of your wind, and turning out of its shadow gets it back', () => {
  const { S, me, rival } = quiet({ level: 'advanced' });
  S.gusts.length = 0;
  /** Your wind after three seconds with the other boat held in one place, measured downwind and sideways from it. */
  const after = (down: number, side: number) => {
    Object.assign(me, { shade: 0, thief: null });
    for (let i = 0; i < 180; i++) {
      const ux = Math.sin(S.windDir);
      const uz = -Math.cos(S.windDir);
      put(me, 0, 20, 90, 3);
      put(rival, ux * down - uz * side, 20 + uz * down + ux * side, 90, 3);
      S.step(1 / 60);
    }
    return me.wind;
  };
  const close = after(10, 0);
  assert.ok(close < S.T.wind * 0.75, `only down to ${close} knots`);
  assert.equal(me.thief, rival);
  assert.ok(after(30, 0) > close, 'it should fade with distance');
  for (const [down, side] of [
    [10, 14],
    [60, 0],
    [-10, 0],
  ]) {
    assert.equal(after(down, side), S.T.wind, `${down} m downwind, ${side} m to the side`);
    assert.equal(me.thief, null);
  }
  rival.finish = 1;
  assert.equal(after(10, 0), S.T.wind, 'a boat that is done racing should not hold anyone up');
});

test('a boat in a wind shadow sails slower', () => {
  const speed = (near: boolean) => {
    const { S, me, rival } = quiet({ level: 'advanced' });
    S.gusts.length = 0;
    put(me, -60, 20, 90, 4);
    for (let i = 0; i < 300; i++) {
      put(rival, me.x + Math.sin(S.windDir) * 10, near ? me.z - Math.cos(S.windDir) * 10 : 200, 90, 4);
      S.step(1 / 60);
    }
    return me.v;
  };
  const [free, robbed] = [speed(false), speed(true)];
  assert.ok(robbed < free * 0.85, `${robbed} against ${free}`);
});
