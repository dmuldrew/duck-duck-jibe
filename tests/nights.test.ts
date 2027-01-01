// Race nights: each one brings its surprise, on the right dates.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { NIGHTS, onNow } from '../src/nights.ts';
import { create } from '../src/sim.ts';
import type { EventType, NightId } from '../src/types.ts';
import { happened, robot, run } from './helpers.ts';

const SURPRISE: Record<Exclude<NightId, 'classic'>, EventType> = {
  tropical: 'flamingo',
  pirate: 'cannon',
  toga: 'neptune',
  july4: 'show',
  halloween: 'ghost',
  holiday: 'present',
  newyear: 'midnight',
};
for (const [night, type] of Object.entries(SURPRISE) as [NightId, EventType][])
  test(`${NIGHTS[night].name}: the surprise turns up`, () => {
    const S = create({ seed: 2, night });
    robot(S);
    for (let i = 0; i < 300 && !happened(S, type); i++) run(S, 1);
    assert.ok(happened(S, type));
  });

test('events are on during their dates, including across the new year', () => {
  const on = (id: NightId, month: number, day: number) => onNow(NIGHTS[id], new Date(2026, month - 1, day));
  assert.ok(on('july4', 7, 4));
  assert.ok(!on('july4', 8, 4));
  assert.ok(on('halloween', 10, 31));
  assert.ok(on('newyear', 12, 31));
  assert.ok(on('newyear', 1, 1));
  assert.ok(!on('newyear', 6, 1));
  assert.ok(!on('classic', 7, 4));
});

test('every event with dates has a line for the start page', () => {
  for (const n of Object.values(NIGHTS)) assert.equal(!!n.hint, !!n.when, n.name);
});

for (const night of ['tropical', 'toga', 'halloween'] as const)
  test(`${NIGHTS[night].name}: with friends, everyone gets a turn with the visitor`, () => {
    const S = create({ seed: 4, night, friends: 2 });
    const people = S.boats.filter(b => b.human);
    for (const b of people) Object.assign(b, { robot: true, tack: -1, lastTack: -99, stage: 0 });
    const met = new Set<string>();
    for (let i = 0; i < 500 && met.size < 3; i++) {
      run(S, 1);
      for (const b of people) if (!b.sorry) S.apologise(b); // or they would be stuck with a penalty
      if (S.guest!.who) met.add(S.guest!.who.color);
    }
    assert.equal(met.size, 3);
  });
