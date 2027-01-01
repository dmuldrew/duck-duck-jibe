// The cue on the dial that says whether the wind has swung for or against you.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shift, shouldTack } from '../src/dial.ts';
import { D } from '../src/sim.ts';
import { put, quiet } from './helpers.ts';

/** Sailing upwind, with the wind swung some degrees and coming over one side: 1 = from the right, -1 = from the left. */
function beat(swing: number, side: number, free = 0) {
  const { S, me } = quiet({ free, level: 'advanced' });
  put(me, 0, 60, swing - side * 45, 4);
  S.windDir = swing * D;
  me.twa = 45;
  return { S, me };
}

test('the same wind shift helps on one side and hurts on the other', () => {
  for (const swing of [10, -10])
    for (const side of [1, -1]) {
      const { S, me } = beat(swing, side);
      const now = shift(S, me, 0);
      assert.equal(now, Math.sign(swing * side));
      // helped means pointing nearer to the buoy, which is straight to the north
      assert.equal(Math.abs(me.h) < 45 * D, now > 0);
    }
});

test('a small wind shift says nothing, and the cue does not flicker', () => {
  const { S, me } = beat(3, 1);
  assert.equal(shift(S, me, 0), 0);
  assert.equal(shift(S, me, 1), 1);
});

test('the cue is only for going upwind in a race', () => {
  const { S, me } = beat(10, -1);
  me.leg = 1; // the west buoy is across the wind
  put(me, 0, -80, 55, 4);
  assert.equal(shift(S, me, 0), 0);
  const fowl = beat(10, -1, 180);
  assert.equal(shift(fowl.S, fowl.me, 0), 0);
});

test('you are only told to turn when a turn is due anyway', () => {
  const { S, me } = beat(10, -1); // heading right
  const told = (x: number, z: number) => {
    put(me, x, z, 55, 4);
    return shouldTack(S, me, shift(S, me, 0));
  };
  assert.equal(told(30, 60), true);
  assert.equal(told(0, 60), false); // still in the middle
  assert.equal(told(-30, 60), false); // already heading back
  assert.equal(told(25, S.COURSE.marks[0].z + 32), false); // nearly at the buoy
  S.windDir = -10 * D; // the wind helps
  put(me, 30, 60, 35, 4);
  assert.equal(shouldTack(S, me, shift(S, me, 0)), false);
});
