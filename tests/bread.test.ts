// Bread: throwing a slice over the back of the boat, and who comes for it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHelm } from '../src/helm.ts';
import { create } from '../src/sim.ts';
import type { Duck, Race } from '../src/types.ts';
import { DO, createWire, play } from '../src/wire.ts';
import { happened, put, quiet, run } from './helpers.ts';

/** A quiet lake with one duck on it, this far behind your boat. */
function pond(away: number, kids = 0) {
  const { S, me, rival } = quiet();
  const d = create({ seed: 1 }).ducks.find(d => !d.kids)!;
  Object.assign(d, { kids, x: 0, z: -20 + away, rest: 1e9, trip: 1e9, play: 1e9 } satisfies Partial<Duck>);
  S.ducks.push(d);
  put(me, 0, -20, 0);
  return { S, me, rival, d };
}
const away = (S: Race, d: Duck) => Math.hypot(d.x - S.slices[0].x, d.z - S.slices[0].z);

test('a slice lands behind you, a duck swims over, stays while it lasts, then carries on', () => {
  const { S, me, d } = pond(35);
  me.hold = true;
  assert.ok(S.toss(me));
  const [s] = S.slices;
  assert.ok(s.z > me.z + 6);
  assert.equal(d.fly, 0);
  run(S, 12);
  assert.ok(away(S, d) < 3.5, `${away(S, d)} m away`);
  assert.ok(s.left > 0);
  run(S, 20);
  assert.equal(s.left, 0);
  assert.equal(d.snack, null);
  assert.equal(happened(S, 'duck'), 0);
});

test('when no duck is near, one flies in, but not with ducklings', () => {
  const far = pond(100);
  far.me.hold = true;
  far.S.toss(far.me);
  assert.ok(far.d.fly > 0);
  run(far.S, 8);
  assert.ok(away(far.S, far.d) < 3.5);
  const family = pond(100, 4);
  family.S.toss(family.me);
  assert.equal(family.d.snack, null);
});

test('ducks do not take sides: whoever startles one owes the spins, the thrower included', () => {
  for (const mine of [true, false]) {
    const { S, me, rival, d } = pond(30);
    me.hold = rival.hold = true;
    S.toss(me);
    run(S, 12);
    const b = mine ? me : rival;
    b.hold = false;
    put(b, d.x, d.z + 3, 0);
    S.step(1 / 60);
    assert.equal(b.owe, 720);
    assert.equal((mine ? rival : me).owe, 0);
    assert.equal(S.events.find(e => e.type === 'duck')!.by, me);
    assert.equal(d.snack, null);
  }
});

test('two slices a race, not both at once, and none while you owe a spin or in Fowl Play', () => {
  const { S, me } = quiet();
  me.hold = true;
  me.owe = 360;
  assert.equal(S.toss(me), false);
  me.owe = 0;
  assert.ok(S.toss(me));
  assert.equal(S.toss(me), false);
  run(S, 3);
  assert.ok(S.toss(me));
  run(S, 3);
  assert.equal(S.toss(me), false);
  assert.equal(me.bread, 0);
  const fowl = quiet({ free: 180 });
  assert.equal(fowl.S.toss(fowl.me), false);
});

test('bread never lands on the bank, in a buoy or in the committee boat', () => {
  const { S, me } = quiet();
  const { barge, marks } = S.COURSE;
  for (const [x, z] of [[190, 10], [0, 250], [-200, 10], ...[barge, ...marks].map(o => [o.x, o.z + 0.1])]) {
    put(me, x, z - 9, 0);
    Object.assign(me, { bread: 1, tossed: -99 });
    for (const s of S.slices) s.left = 0;
    assert.ok(S.toss(me));
    const [s] = S.slices;
    assert.ok(Math.hypot(s.x, s.z - 10) < 250);
    assert.ok(Math.hypot(s.x - barge.x, s.z - barge.z) > 9);
    for (const m of marks) assert.ok(Math.hypot(s.x - m.x, s.z - m.z) > 3.9);
  }
});

test('friends see the same bread and the same ducks after it', () => {
  const opt = { seed: 4, friends: 1 };
  const here = create(opt);
  const there = create(opt);
  const wire = createWire(here);
  const other = createWire(there);
  for (const b of here.boats) if (b.human) b.robot = true;
  run(here, 60);
  const b = here.boats[1];
  Object.assign(b, { started: true, owe: 0, cool: 0, part: null, flat: 0 });
  play(here, b, [0, 0, 0, 2, DO.bread]);
  run(here, 2);
  other.unpack(JSON.parse(JSON.stringify(wire.pack())));
  const [s] = there.slices;
  assert.equal(s.by, there.boats[1]);
  assert.ok(Math.abs(s.x - here.slices[0].x) < 0.01);
  assert.equal(there.boats[1].bread, 1);
  const after = (S: Race) => S.ducks.map(d => S.slices.indexOf(d.snack!));
  assert.ok(after(here).includes(0));
  assert.deepEqual(after(there), after(here));
});

test('on a controller, the button that says sorry throws bread when nothing is owed', () => {
  const { S, me } = quiet();
  const press = () =>
    createHelm().move(S, me, { steer: 0, trim: 0, ease: false, down: new Set(), hit: new Set(['sorry']) }, 1 / 60)[4];
  assert.equal(press(), DO.bread);
  Object.assign(me, { owe: 360, sorry: false });
  assert.equal(press(), DO.sorry);
});
