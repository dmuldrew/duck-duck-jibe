// Features that meet in the same race: bread, lunch deliveries, stolen wind and the buoys.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { advice } from '../src/helm.ts';
import { COURSE, D, create } from '../src/sim.ts';
import { createWire } from '../src/wire.ts';
import { happened, put, quiet, run } from './helpers.ts';

test('bread can be thrown while lunch is on its way, and a friend sees both', () => {
  const opt = { seed: 1, kids: true, friends: 1 };
  const [S, there] = [create(opt), create(opt)];
  const [wire, other] = [createWire(S), createWire(there)];
  run(S, 20);
  const me = S.boats[0];
  put(me, -60, 0, 90);
  put(S.boats[2], -35, 0, 90);
  Object.assign(S.boats[2], { started: true, hold: true });
  Object.assign(me, { started: true, owe: 360, sorry: true, beer: 1, cool: 0, flat: 0, hold: true });
  run(S, 4.5); // there is no bread in the first moments after a penalty
  const skiff = S.skiffs.find(s => s.by === me)!;
  assert.ok(skiff.on && me.held);
  assert.ok(S.toss(me));
  Object.assign(S.gull, { mode: 'swoop', b: null, s: skiff });
  other.unpack(JSON.parse(JSON.stringify(wire.pack())));
  const mine = S.boats.indexOf(me);
  assert.equal(there.gull.s, there.skiffs[S.skiffs.indexOf(skiff)]); // the delivery boat, not a slice of bread
  assert.equal(there.slices[0].by, there.boats[mine]);
  const keen = S.ducks.findIndex(d => d.snack);
  assert.ok(keen >= 0);
  assert.equal(there.ducks[keen].snack, there.slices[0]);
});

test('stolen wind is no reason to turn away from a buoy you are rounding', () => {
  const { S, me, rival } = quiet();
  const m = COURSE.marks[0];
  const told = (away: number) => {
    put(me, m.x, m.z + away, 50, 4);
    Object.assign(me, { twa: 50, power: 1, shade: 0.3, thief: rival });
    return advice(S, me).t;
  };
  assert.match(told(60), /stealing your wind/);
  assert.doesNotMatch(told(15), /stealing your wind/);
});

test('kid help turning a stuck boat is not a roll, and does not spoil a real one', () => {
  const { S, me } = quiet({ kids: true });
  for (const g of S.gusts) g.k = 0;
  put(me, 0, 20, S.windDir / D + 4, 0);
  me.rudder = 0;
  run(S, 10);
  assert.ok(me.twa > 33, 'still stuck');
  put(me, 0, 20, S.windDir / D - 45, 4);
  run(S, 1);
  for (const [rudder, seconds] of [
    [1, 0.5],
    [0, 3], // lets go, and the help finishes the turn
  ]) {
    me.rudder = rudder;
    run(S, seconds);
  }
  assert.equal(happened(S, 'roll'), 0);
  put(me, 0, 20, S.windDir / D - 45, 4);
  me.rudder = 0;
  run(S, 1);
  me.rudder = 1;
  run(S, 0.5);
  for (let i = 0; i < 180 && !S.rollNow(me); i++) {
    me.rudder = 0;
    S.step(1 / 60);
  }
  me.rudder = 1;
  S.step(1 / 60);
  assert.equal(happened(S, 'roll'), 1);
});

test('with kid help, a duck that came for your bread costs you one spin', () => {
  const { S, me, rival } = quiet({ kids: true });
  const d = create({ seed: 1 }).ducks.find(d => !d.kids)!;
  Object.assign(d, { x: -10, z: 10, rest: 1e9, trip: 1e9, play: 1e9 });
  S.ducks.push(d);
  put(me, -60, 0, 90);
  put(rival, -35, 0, 90);
  me.hold = rival.hold = true;
  assert.ok(S.toss(me));
  run(S, 12);
  me.hold = false;
  put(me, d.x, d.z + 3, 0);
  S.step(1 / 60);
  assert.equal(me.owe, 360);
  assert.equal(S.events.find(e => e.type === 'duck')!.by, me);
});
