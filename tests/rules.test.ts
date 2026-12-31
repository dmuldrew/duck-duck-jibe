// Right of way, collisions and penalties.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deedOf } from '../src/deeds.ts';
import { happened, put, quiet, run } from './helpers.ts';

test('wind from the left gives way to wind from the right', () => {
  const { S, me, rival } = quiet();
  put(me, 0, -20, 90);
  put(rival, 20, -20, -90);
  for (const d of [S.duty(me, rival), S.duty(rival, me)]) {
    assert.equal(d.rule, 10);
    assert.equal(d.give, me);
  }
});

test('on the same side, the boat closer to the wind gives way', () => {
  const { S, me, rival } = quiet();
  put(me, 0, -20, 90);
  put(rival, 0, -15, 90); // downwind of you
  assert.deepEqual([S.duty(me, rival).rule, S.duty(me, rival).give], [11, me]);
  put(rival, 0, -25, 90);
  assert.equal(S.duty(me, rival).give, rival);
});

test('the boat behind gives way', () => {
  const { S, me, rival } = quiet();
  put(me, 0, -20, 90);
  put(rival, 12, -20, 90);
  assert.deepEqual([S.duty(me, rival).rule, S.duty(me, rival).give], [12, me]);
});

test('a boat that is tacking gives way, and one doing a penalty spin gives way to that', () => {
  const { S, me, rival } = quiet();
  put(me, 0, -20, -90); // would have right of way
  put(rival, 20, -20, 90);
  me.tackEnd = S.t + 3;
  assert.deepEqual([S.duty(me, rival).rule, S.duty(me, rival).give], [13, me]);
  rival.owe = 360;
  assert.deepEqual([S.duty(me, rival).rule, S.duty(me, rival).give], [21, rival]);
});

test('a bump costs the boat at fault one spin, and a crash costs two', () => {
  for (const [speed, owe, hard] of [
    [1, 360, false],
    [4, 720, true],
  ] as const) {
    const { S, me, rival } = quiet();
    put(me, 0, -20, 90, speed);
    put(rival, 3.6, -20, -90, speed);
    S.step(1 / 60);
    const e = S.events.find(e => e.type === 'bump')!;
    assert.equal(e.fault, me);
    assert.equal(e.hard, hard);
    assert.equal(me.owe, owe);
    assert.equal(rival.owe, 0);
  }
});

test('nobody is blamed for a bump at the west buoy', () => {
  const { S, me, rival } = quiet();
  const m = S.COURSE.marks[1];
  put(me, m.x - 8, m.z, 90, 1);
  put(rival, m.x - 4.4, m.z, -90, 1);
  S.step(1 / 60);
  assert.equal(S.events.find(e => e.type === 'bump')!.fault, null);
  assert.deepEqual([me.owe, rival.owe], [0, 0]);
});

test('a full spin one way clears a penalty, and turning back undoes it', () => {
  const { S, me } = quiet();
  put(me, 0, -20, 90, 4);
  me.owe = 360;
  me.rudder = 1;
  while (me.spun < 200) S.step(1 / 60);
  me.rudder = -1;
  run(S, 1.5);
  assert.ok(me.spun < 200);
  assert.equal(me.owe, 360);
  me.rudder = 1;
  run(S, 20);
  assert.equal(me.owe, 0);
  assert.equal(happened(S, 'cleared'), 1);
});

test('spins do not clear, and beer does not help, until you have apologised', () => {
  const { S, me } = quiet();
  put(me, 0, -20, 90, 4);
  Object.assign(me, { owe: 720, sorry: false, rudder: 1, beer: 3 });
  run(S, 25);
  assert.equal(me.owe, 720);
  assert.equal(S.bribe(me), false);
  assert.equal(me.beer, 3);
  S.apologise(me);
  S.step(1 / 60);
  assert.equal(me.owe, 0);
});

test('one beer pays for half of a two-spin penalty', () => {
  const { S, me } = quiet();
  Object.assign(me, { owe: 720, spun: 0, beer: 1 });
  assert.equal(S.price(me), 2);
  assert.ok(S.bribe(me));
  assert.deepEqual([me.owe, me.beer], [360, 0]);
  assert.equal(S.bribe(me), false);
});

test('knocking in a paddle boarder costs a spin and an apology, once for the whole group', () => {
  const { S, me } = quiet();
  const gang = S.gangs.find(g => g.size > 1 && g.mates.every(p => p.pals !== 'raccoon'))!;
  for (const p of gang.mates) {
    p.cool = 0;
    put(me, p.x, p.z + 2, 0);
    S.step(1 / 60);
    assert.ok(p.swim > 0);
  }
  assert.equal(happened(S, 'splash'), gang.size);
  assert.equal(me.owe, 360);
  assert.equal(me.sorry, false);
});

test('Jimothy the raccoon stays on his board and nobody is penalised', () => {
  const { S, me } = quiet();
  const jimothy = S.boarders.find(p => p.pals === 'raccoon')!;
  jimothy.cool = 0;
  put(me, jimothy.x, jimothy.z + 2, 0, 3);
  S.step(1 / 60);
  assert.equal(happened(S, 'jimothy'), 1);
  assert.equal(happened(S, 'splash'), 0);
  assert.equal(jimothy.swim, 0);
  assert.deepEqual([me.owe, me.sorry], [0, true]);
});

/** Waits for the goose to take a board, with nobody in its way. */
function goosed(free = 0) {
  const { S, me } = quiet({ free });
  for (const p of S.boarders) p.cool = 0;
  me.hold = true;
  for (let i = 0; i < 60 * 90 && S.goose.mode !== 'sit'; i++) {
    put(me, 0, -260, 0);
    S.step(1 / 60);
  }
  assert.equal(S.goose.mode, 'sit');
  return { S, me, p: S.goose.p! };
}

test('the goose takes a paddle board, stays a while, and the owner climbs back on', () => {
  const { S, me, p } = goosed();
  assert.equal(happened(S, 'evict'), 1);
  assert.equal(happened(S, 'splash'), 0);
  assert.notEqual(p.pals, 'raccoon');
  run(S, 15);
  assert.equal(S.goose.mode, 'sit');
  assert.ok(p.swim > 0, 'still in the water');
  run(S, 17);
  assert.notEqual(S.goose.mode, 'sit');
  assert.ok(p.swim <= 0, 'back on the board');
  assert.deepEqual([me.owe, me.sorry, me.pts || 0], [0, true, 0], 'nobody is blamed for it');
});

for (const free of [0, 180])
  test(`upsetting the goose sends it away and is worth nothing, ${free ? 'in Fowl Play' : 'in a race'}`, () => {
    const { S, me, p } = goosed(free);
    S.events.length = 0;
    for (const q of S.boarders) q.cool = 1e9; // leave the goose's neighbors out of it
    me.hold = false;
    put(me, p.x, p.z + 2, 0);
    S.step(1 / 60);
    assert.equal(happened(S, 'goose'), 1);
    assert.equal(S.goose.mode, 'out');
    assert.ok(S.events.every(e => !deedOf(S, e)));
    assert.deepEqual([me.owe, me.sorry], free ? [0, true] : [360, false]);
    put(me, 0, -260, 0);
    run(S, 8);
    assert.ok(p.swim <= 0, 'back on the board');
  });

test('a landing plane costs you two spins and all your beer', () => {
  const { S, me } = quiet();
  put(me, 66, -20, 90);
  me.beer = 2;
  Object.assign(S.plane, { mode: 'run', x: 66, z: -17, y: 0, h: 0, v: 20 });
  S.step(1 / 60);
  assert.ok(S.events.some(e => e.type === 'plane' && e.why === 'hit' && e.b === me));
  assert.deepEqual([me.owe, me.beer], [720, 0]);
});

test('bumping the committee boat is free, but you cannot sail through it', () => {
  const { S, me } = quiet();
  const c = S.COURSE.barge;
  put(me, c.x - 6, c.z, 90, 5);
  for (let i = 0; i < 180; i++) {
    S.step(1 / 60);
    assert.ok(Math.hypot(me.x - c.x, me.z - c.z) > c.wide - 0.01);
  }
  assert.equal(me.owe, 0);
});
