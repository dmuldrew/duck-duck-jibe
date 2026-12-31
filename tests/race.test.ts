// The rules of the race, run without any graphics. `npm test` runs these.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NIGHTS } from '../src/nights.ts';
import { create } from '../src/sim.ts';
import type { NightId, Race } from '../src/types.ts';

/** Hands the player's boat to the computer, as the game does behind the menu. */
const robot = (S: Race) => Object.assign(S.boats[0], { robot: true, tack: -1, lastTack: -99, stage: 0, corridor: 45 });
const run = (S: Race, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) S.step(1 / 60);
};
const where = (S: Race) => S.boats.map(b => [b.x, b.z, b.h]);

test('the same seed gives the same race', () => {
  const [a, b, c] = [3, 3, 4].map(seed => create({ seed }));
  for (const S of [a, b, c]) run(S, 40);
  assert.deepEqual(where(a), where(b));
  assert.notDeepEqual(where(a), where(c));
});

test('the five computer boats all finish', () => {
  const S = create({ seed: 1 });
  robot(S);
  const rivals = S.boats.slice(1);
  for (let i = 0; i < 60 * 600 && !rivals.every(b => b.finish); i++) S.step(1 / 60);
  assert.equal(rivals.length, 5);
  for (const b of rivals) assert.ok(b.finish > 0, b.name);
  assert.equal(new Set(rivals.map(b => b.place)).size, 5);
});

test('every race night runs', () => {
  for (const night of Object.keys(NIGHTS) as NightId[]) {
    const S = create({ seed: 2, night });
    robot(S);
    run(S, 90);
    assert.ok(
      S.boats.every(b => Number.isFinite(b.x) && Number.isFinite(b.z) && Number.isFinite(b.h)),
      night,
    );
  }
});

test('one beer pays for one penalty spin', () => {
  const S = create({ seed: 1 });
  const me = S.boats[0];
  Object.assign(me, { owe: 360, sorry: true, beer: 2 });
  assert.equal(S.price(me), 1);
  assert.ok(S.bribe(me));
  assert.equal(me.beer, 1);
  assert.equal(me.owe, 0);
  assert.ok(S.events.some(e => e.type === 'bribe' && e.b === me));
});

test('startling a duck costs two spins and an apology', () => {
  const S = create({ seed: 1 });
  run(S, 20); // the ducks only mind once the race has started
  const me = S.boats[0];
  const d = S.ducks.find(d => !d.fly && !d.mode)!;
  Object.assign(me, { x: d.x, z: d.z + 3, h: 0, v: 5, owe: 0, spun: 0 });
  S.events.length = 0;
  run(S, 0.5);
  assert.ok(S.events.some(e => e.type === 'duck' && e.b === me));
  assert.equal(me.owe, 720);
  assert.equal(me.sorry, false);
  S.apologise(me);
  assert.equal(me.sorry, true);
});
