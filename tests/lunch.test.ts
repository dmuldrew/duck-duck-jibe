// The kid friendly version: fish and chips instead of beer, and a toy sailboat that takes them to the committee.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reward, witness } from '../src/awards.ts';
import { advice } from '../src/helm.ts';
import { create } from '../src/sim.ts';
import type { RaceOptions } from '../src/types.ts';
import { happened, put, quiet, run } from './helpers.ts';

/** You, far from everyone, with lunch aboard and the seagull asleep. */
function hungry(beer = 1, opt: RaceOptions = {}) {
  const q = quiet({ level: 'kids', ...opt });
  put(q.me, -60, 0, 90);
  Object.assign(q.me, { owe: 0, beer, help: false }); // without kid help, to have two spins to play with
  q.S.gull.t = 1e9;
  for (let i = 0; i < 4; i++) q.S.beers.push({ x: 0, z: 0, gone: 1e9, drop: 0, fall: 0, spare: true });
  return { ...q, skiff: q.S.skiffs.find(s => s.by === q.me)! };
}

test('lunch sets off by itself after a penalty, and the spin is forgotten when it arrives', () => {
  const { S, me, skiff } = hungry();
  me.owe = 360;
  run(S, 0.1);
  assert.ok(skiff.on);
  assert.deepEqual([me.owe, me.held, me.beer], [0, 360, 0]);
  assert.equal(happened(S, 'bribe'), 0, 'not until it gets there');
  run(S, 20);
  assert.equal(happened(S, 'bribe'), 1);
  assert.ok(!skiff.on);
  assert.deepEqual([me.owe, me.held], [0, 0]);
});

test('lunch waits until you have said sorry', () => {
  const { S, me, skiff } = hungry(3);
  Object.assign(me, { owe: 720, sorry: false });
  run(S, 1);
  assert.ok(!skiff.on);
  S.apologise(me);
  run(S, 0.1);
  assert.deepEqual([skiff.on, skiff.n, me.held, me.beer], [true, 2, 720, 1]);
});

test('one basket covers one of two spins, and with none aboard you spin', () => {
  const { S, me } = hungry();
  me.owe = 720;
  run(S, 0.1);
  assert.deepEqual([me.owe, me.held], [360, 360]);
  const other = hungry(0);
  other.me.owe = 360;
  run(other.S, 0.1);
  assert.deepEqual([other.me.owe, other.skiff.on], [360, false]);
});

test('a boat that runs over your lunch brings the penalty back and leaves the basket floating', () => {
  const { S, me, rival, skiff } = hungry(3);
  me.owe = 360;
  run(S, 3);
  put(rival, skiff.x, skiff.z, 90);
  run(S, 1 / 60);
  assert.equal(happened(S, 'spilled'), 1);
  assert.deepEqual([me.owe, me.held, skiff.on], [360, 0, false]);
  assert.equal(S.beers.filter(m => m.spare && m.gone === 0).length, 1);
  run(S, 0.5);
  assert.deepEqual([me.owe, me.beer], [360, 2], 'the rest of the lunch stays aboard');
});

test('the seagull can eat your lunch, and the penalty comes back', () => {
  const { S, me, skiff } = hungry();
  me.owe = 360;
  run(S, 2);
  Object.assign(S.gull, { t: 0 });
  Object.assign(S.gull.p, { x: skiff.x, z: skiff.z + 10 });
  run(S, 5);
  assert.equal(happened(S, 'spotted'), 1);
  assert.equal(happened(S, 'eaten'), 1);
  assert.deepEqual([me.owe, me.held], [360, 0]);
});

test('lunch arrives within 20 seconds from anywhere, even upwind', () => {
  for (const [x, z] of [
    [-150, 0],
    [0, -150],
    [20, 200],
    [36, 160],
    [100, -100],
  ]) {
    const { S, me, skiff } = hungry();
    put(me, x, z, 0);
    me.owe = 360;
    run(S, 20);
    assert.ok(!skiff.on && happened(S, 'bribe') === 1, `from ${x}, ${z}`);
  }
});

test('you cannot finish until your lunch has arrived', () => {
  const { S, me } = hungry();
  Object.assign(me, { leg: 3 * S.T.laps, owe: 360 });
  put(me, 0, 71, 0, 3);
  run(S, 2);
  assert.ok(me.crossed && me.held);
  assert.equal(me.finish, 0);
  run(S, 20);
  assert.ok(me.finish > 0);
});

test('the kid friendly version only changes the food, so beer never gets a delivery boat', () => {
  assert.equal(create({ seed: 1 }).skiffs.length, 0);
  const { S, me } = quiet();
  Object.assign(me, { owe: 360, beer: 1 });
  run(S, 1);
  assert.deepEqual([me.owe, me.beer], [360, 1], 'beer waits to be thrown');
  const lunch = quiet({ level: 'kids', free: 180 });
  lunch.S.beers.push({ x: lunch.me.x, z: lunch.me.z, gone: 0, drop: 0, fall: 0 });
  run(lunch.S, 0.1);
  assert.equal(lunch.S.free, 210, 'in Fowl Play a basket adds 30 seconds');
});

// ---- Kid help ----

/** Stuck head to wind, stopped, with nobody steering. */
function stuck(opt: RaceOptions = { level: 'kids' }, off = 5) {
  const q = quiet(opt);
  put(q.me, 0, 0, off);
  Object.assign(q.me, { v: 0, rudder: 0, rate: 0 });
  return q;
}

test('kid help turns a stuck boat out of the wind, whichever side it is on', () => {
  for (const off of [5, -5]) {
    const { S, me } = stuck({ level: 'kids' }, off);
    S.t = Math.max(S.t, 1);
    run(S, 1 / 60);
    assert.equal(advice(S, me).t, 'Turning you out of the wind.');
    run(S, 6);
    assert.ok(me.twa > 38, `still at ${me.twa}`);
    assert.equal(Math.sign(Math.sin(me.h - S.windDir)), Math.sign(off));
  }
});

test('nobody else is turned: not with kid help off, and not in the game with beer', () => {
  const { S, me } = stuck();
  me.help = false;
  run(S, 6);
  assert.ok(me.twa < 15);
  const beer = stuck({});
  assert.equal(beer.me.help, false);
  run(beer.S, 6);
  assert.ok(beer.me.twa < 15);
});

test('kid help lets you tack', () => {
  const { S, me } = stuck({ level: 'kids' }, 45);
  me.v = 5;
  me.rudder = -1;
  run(S, 1.4);
  me.rudder = 0;
  run(S, 6);
  assert.ok(Math.sin(me.h - S.windDir) < 0, 'on the other tack');
  assert.ok(me.twa > 38);
});

test('with kid help a duck costs one spin, and two without', () => {
  for (const [help, owe] of [
    [true, 360],
    [false, 720],
  ] as const) {
    const { S, me } = hungry(0);
    me.help = help;
    S.ducks.push({ ...create().ducks[0], x: me.x, z: me.z, fly: 0, cool: -99 });
    run(S, 1 / 60);
    assert.equal(happened(S, 'duck'), 1);
    assert.equal(me.owe, owe);
  }
});

test('computer boats still owe two', () => {
  const { S, me, rival } = hungry(0);
  me.help = true;
  me.owe = rival.owe = 720;
  run(S, 1 / 60);
  assert.equal(me.owe, 360);
  assert.ok(rival.owe > 360);
});

// ---- Silly awards ----

test('everybody wins something, and no two boats win the same thing', () => {
  const S = create({ level: 'kids', seed: 3, friends: 1 });
  const [a, b] = S.boats;
  for (const o of S.boats) witness(S, { type: 'hoist', b: o });
  witness(S, { type: 'eaten', b: a, owed: true });
  witness(S, { type: 'duck', b, d: S.ducks[0], by: null });
  a.finish = 100;
  reward(S);
  assert.equal(a.award, 'Most chips lost to a seagull');
  assert.deepEqual(
    S.boats.slice(1).map(o => o.award),
    S.boats.slice(1).map(() => undefined),
  );
  b.finish = 120;
  reward(S);
  const all = S.boats.map(o => o.award);
  assert.ok(all.every(Boolean));
  assert.equal(new Set(all).size, S.boats.length);
  assert.notEqual(b.award, 'Best friend of ducks');
  witness(S, { type: 'plane', b: a, why: 'hit' });
  reward(S);
  assert.deepEqual(
    S.boats.map(o => o.award),
    all,
    'nobody has theirs swapped',
  );
});

test('there are no awards in the game with beer', () => {
  const S = create({ seed: 3 });
  witness(S, { type: 'hoist', b: S.boats[0] });
  S.boats[0].finish = 9;
  reward(S);
  assert.ok(S.boats.every(b => !b.award && !b.tally));
});
