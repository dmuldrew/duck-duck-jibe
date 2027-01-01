// Features that meet in the same race: bread, lunch deliveries, stolen wind and the buoys.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shift } from '../src/dial.ts';
import { advice } from '../src/helm.ts';
import { COURSE, D, create } from '../src/sim.ts';
import { createWire } from '../src/wire.ts';
import { happened, put, quiet, run } from './helpers.ts';

test('bread can be thrown while lunch is on its way, and a friend sees both', () => {
  const opt = { seed: 1, level: 'kids', friends: 1 } as const;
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
  const { S, me, rival } = quiet({ level: 'advanced' });
  const m = COURSE.marks[0];
  const told = (away: number) => {
    put(me, m.x, m.z + away, 50, 4);
    Object.assign(me, { twa: 50, power: 1, shade: 0.3, thief: rival });
    return advice(S, me).t;
  };
  assert.match(told(60), /stealing your wind/);
  assert.doesNotMatch(told(15), /stealing your wind/);
});

test('only the advanced level has stolen wind, room at the buoys, wind shifts and roll tacks', () => {
  for (const level of ['kids', 'normal', 'advanced'] as const) {
    const on = level === 'advanced';
    const { S, me, rival } = quiet({ level });
    put(me, 0, 20, 90, 4);
    put(rival, Math.sin(S.windDir) * 10, 20 - Math.cos(S.windDir) * 10, 90, 4);
    S.step(1 / 60);
    assert.equal(S.cover(rival, me) > 0, on, `${level}: stolen wind`);

    const m = COURSE.marks[2];
    for (const [b, x] of [
      [me, -14],
      [rival, -21],
    ] as const)
      Object.assign(put(b, m.x + x, m.z - 14, 130, 4), { leg: 2 });
    for (let i = 0; i < 60 && !me.room.length && !rival.room.length; i++) S.step(1 / 60);
    assert.equal(me.room.length + rival.room.length > 0, on, `${level}: room at the buoy`);

    put(rival, 0, 200, 0);
    Object.assign(put(me, 0, 60, 55, 4), { leg: 0, twa: 45, owe: 0 });
    S.windDir = 10 * D;
    assert.equal(shift(S, me, 0) !== 0, on, `${level}: wind shifts`);

    put(me, 0, 20, S.windDir / D - 45, 4);
    for (const [rudder, seconds] of [
      [0, 1],
      [1, 0.4],
      [0, 0.8],
      [1, 0.5],
    ]) {
      me.rudder = rudder;
      run(S, seconds);
    }
    assert.equal(happened(S, 'roll') > 0, on, `${level}: roll tacks`);
  }
});

test('with kid help, a duck that came for your bread costs you one spin', () => {
  const { S, me, rival } = quiet({ level: 'kids' });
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
