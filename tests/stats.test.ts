// The numbers on the pause screen, and how the delay to a room is measured.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createMeter } from '../src/meter.ts';
import { create } from '../src/sim.ts';
import { createStats, left } from '../src/stats.ts';
import type { Boat, Race } from '../src/types.ts';
import { put, quiet, robot } from './helpers.ts';

const value = (stats: ReturnType<typeof createStats>, label: string) => stats.list().find(s => s[0] === label)?.[1];
/** Sails on, counting as the game does. */
function sail(S: Race, stats: ReturnType<typeof createStats>, seconds: number) {
  for (let i = 0; i < seconds * 60; i++) {
    S.step(1 / 60);
    for (const e of S.events) stats.hear(e);
    S.events.length = 0;
    stats.watch(1 / 60);
  }
}

test('a whole race adds up', () => {
  const S = create({ seed: 5, level: 'advanced' });
  const me = robot(S);
  const stats = createStats(S, me);
  assert.equal(value(stats, 'Top speed'), '\u2013');
  while (!me.finish && S.t < 900) sail(S, stats, 1);
  assert.ok(me.finish);
  const [top, average] = ['Top speed', 'Average speed'].map(l => parseFloat(value(stats, l)!));
  assert.ok(top > average && average > 1 && top < 20, `${top} and ${average}`);
  assert.match(value(stats, 'Place')!, /^[1-6](st|nd|rd|th) of 6$/);
  assert.equal(value(stats, 'Lap'), '2 of 2');
});

test('a startled duck is one penalty, and only the spinning counts as lost time', () => {
  const { S, me } = quiet();
  const stats = createStats(S, me);
  S.ducks.length = 0;
  const e = { type: 'duck', b: me, d: S.ducks[0], by: null } as const;
  stats.hear(e);
  put(me, 0, 100, 90, 4);
  Object.assign(me, { owe: 720, sorry: true, spun: 0, beer: 0 });
  sail(S, stats, 2);
  assert.equal(value(stats, 'Time lost spinning'), '0 s');
  for (let i = 0; i < 60 && me.owe; i++) {
    me.rudder = 1;
    sail(S, stats, 1);
  }
  assert.equal(me.owe, 0);
  assert.ok(parseInt(value(stats, 'Time lost spinning')!) >= 4);
  assert.equal(value(stats, 'Penalties'), '1');
  assert.equal(value(stats, 'Ducks startled'), '1');
});

test('the gap follows the course around the buoys, not the shortest way', () => {
  const { S, me, rival } = quiet();
  const [one, two] = S.COURSE.marks;
  put(me, one.x, one.z + 10, 0);
  put(rival, one.x, one.z + 40, 0);
  const stats = createStats(S, me);
  assert.equal(value(stats, `Lead over ${rival.name}`), '30 m');
  Object.assign(rival, { leg: 1, x: one.x, z: one.z });
  assert.equal(value(stats, `Gap to ${rival.name}`), '10 m');
  rival.leg = 2; // at the same buoy, but a whole leg further on
  Object.assign(rival, { x: two.x, z: two.z });
  assert.ok(Math.abs(left(S, me) - left(S, rival) - 10 - Math.hypot(one.x - two.x, one.z - two.z)) < 0.01);
});

test('each level uses its own words', () => {
  const labels = (level: 'kids' | 'normal' | 'advanced', free = 0) => {
    const S = create({ seed: 1, level, free });
    return createStats(S, S.boats[0])
      .list()
      .map(s => s[0])
      .join();
  };
  for (const free of [0, 180]) assert.doesNotMatch(labels('kids', free), /beer/i);
  assert.match(labels('normal'), /Beers won/);
  assert.doesNotMatch(labels('normal'), /wind|roll/);
  assert.match(labels('advanced'), /Good roll tacks,Time in stolen wind/);
  assert.doesNotMatch(labels('advanced', 180), /Place|Penalties/); // nobody is keeping track
});

test('beer that was found and beer that was stolen both count', () => {
  const { S, me, rival } = quiet();
  const stats = createStats(S, me);
  const hear = (type: 'beer' | 'gull', b: Boat) => stats.hear({ type, b });
  hear('beer', me);
  hear('beer', me);
  hear('beer', rival);
  hear('gull', me);
  assert.equal(value(stats, 'Beers won'), '2');
  assert.equal(value(stats, 'Beers lost to the seagull'), '1');
  me.beer = 1;
  for (let i = 0; i < 70; i++) stats.watch(1 / 60);
  me.beer = S.T.crate;
  stats.watch(1 / 60);
  stats.hear({ type: 'treasure', b: me }); // fills the crate
  assert.equal(value(stats, 'Beers won'), `${2 + S.T.crate - 1}`);
});

test('the meter leaves out the time a room waited, and moves it cannot tell apart', () => {
  const m = createMeter();
  assert.equal(m.delay(), null);
  for (let i = 0; i < 10; i++) {
    m.sent(i, i * 1000);
    m.heard([i, 50], i * 1000 + 130);
  }
  assert.equal(m.delay(), 80);
  assert.equal(m.news(20_000), 80);
  assert.equal(m.news(30_000), undefined); // nothing new to say
  m.sent(20, 1000);
  m.sent(20, 1040);
  m.heard([20, 0], 9000);
  m.sent(21, 1000);
  m.fresh();
  m.heard([21, 0], 9000);
  assert.equal(m.delay(), 80);
});

test('the delay follows a connection that gets worse during a pause', () => {
  const m = createMeter();
  let now = 0;
  const trip = (n: number, ms: number, gap: number) => {
    m.sent(n, (now += gap));
    m.heard([n, 0], now + ms);
  };
  for (let i = 0; i < 100; i++) trip(i, 50, 250);
  for (let i = 1; i <= 4; i++) trip(-i, 300, 5000);
  assert.equal(m.delay(), 300);
});

test('steadiness comes from how evenly updates arrive, not how late they are', () => {
  const uneven = (wobble: number) => {
    const m = createMeter();
    for (let i = 0; i < 100; i++) m.came(i * 4, i % 3, 500 + (i % 3) + (i * 4000) / 60 + (i % 2) * wobble, false);
    return m.jumps();
  };
  assert.equal(createMeter().jumps(), null);
  assert.equal(uneven(0), 0);
  assert.equal(uneven(80), 80);
  // a pause doesn't change what sailing was like
  const m = createMeter();
  for (let i = 0; i < 60; i++) m.came(i * 4, 0, (i * 4000) / 60, false);
  for (let i = 60; i < 120; i++) m.came(i * 4, 0, (i * 4000) / 60 + (i % 2) * 90, true);
  assert.deepEqual([m.jumps(), m.jumps(true)], [0, 90]);
});
