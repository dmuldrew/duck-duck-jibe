// Computer boats that stay upwind of a person and copy their turns, and the ways to shake them off.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advice } from '../src/helm.ts';
import { D, clamp, wrap } from '../src/sim.ts';
import type { RaceOptions } from '../src/types.ts';
import { happened, put, quiet } from './helpers.ts';

/** You are zigzagging to the right, with a rival straight upwind. sail() steers you, and turns = the seconds at which you turn. */
function chase(opt: RaceOptions = {}) {
  const { S, me, rival } = quiet({ level: 'advanced', ...opt });
  S.gusts.length = 0;
  S.gangs.length = 0;
  Object.assign(rival, { ai: true, skill: 0.9, corridor: 60, tack: 1, lastTack: -99 });
  put(me, -30, 110, 45, 5);
  put(rival, -30, 92, 45, 5);
  let side = 1;
  const sail = (seconds: number, { turns = [] as number[], fake = false } = {}) => {
    for (let i = 0; i < seconds * 60; i++) {
      if (turns.some(t => Math.round(t * 60) === i)) side = -side;
      const want = S.windDir + side * (fake ? 10 : 45) * D;
      me.rudder = clamp(wrap(want - me.h) * 2.6, -1, 1);
      S.step(1 / 60);
    }
  };
  return { S, me, rival, sail };
}

test('a rival that is ahead copies your turn and gets back into your wind', () => {
  const { S, me, rival, sail } = chase();
  sail(3);
  assert.equal(rival.foe, me);
  assert.equal(me.thief, rival);
  assert.match(advice(S, me).t, /copies your turns/);
  sail(4, { turns: [0] });
  assert.equal(rival.side, -1);
  assert.equal(me.side, -1);
  sail(9);
  assert.equal(me.thief, rival);
  assert.ok(me.shade > 0.12, `${me.shade}`);
  assert.equal(happened(S, 'eluded'), 0);
});

test('a fake turn sends it the wrong way, and then it rests', () => {
  const { S, me, rival, sail } = chase();
  sail(3);
  sail(0.7, { fake: true });
  assert.equal(me.side, 1, 'you never turned through the wind');
  sail(4);
  assert.equal(rival.side, -1);
  assert.equal(me.side, 1);
  assert.equal(happened(S, 'eluded'), 1);
  sail(2);
  assert.equal(me.thief, null);
  assert.equal(rival.foe, null);
});

test('two quick turns leave it behind', () => {
  const { S, rival, sail } = chase();
  sail(3);
  sail(7, { turns: [0, 2.5] });
  assert.equal(happened(S, 'eluded'), 1);
  assert.equal(rival.foe, null);
});

test('rivals only defend on the advanced level, in a race, against a person', () => {
  for (const opt of [{ level: 'normal' }, { level: 'kids' }, { free: 180 }] as const) {
    const { rival, sail } = chase(opt);
    sail(3);
    assert.equal(rival.foe, null, JSON.stringify(opt));
  }
  const { S, me, rival } = chase();
  me.robot = true;
  for (let i = 0; i < 180; i++) S.step(1 / 60);
  assert.equal(rival.foe, null);
});

test('near the buoy or on another leg, it just races', () => {
  const near = chase();
  put(near.me, 0, -40, 45, 5);
  put(near.rival, 0, -58, 45, 5);
  near.sail(1);
  assert.equal(near.rival.foe, null);
  const ahead = chase();
  ahead.rival.leg = 3;
  ahead.sail(1);
  assert.equal(ahead.rival.foe, null);
});
