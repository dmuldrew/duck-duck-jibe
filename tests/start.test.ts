// The start on the Advanced level: the closer end of the line, rivals who want it, and flying starts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { D, T, create } from '../src/sim.ts';
import { begun, closeEnd, startTip } from '../src/start.ts';
import { put, run } from './helpers.ts';

/** Just you, just below the line, at the moment when the start signal goes. */
function ready(seed: number, after = 0) {
  const S = create({ seed, level: 'advanced' });
  const [me] = S.boats.splice(1) && S.boats;
  for (const o of [S.ducks, S.beers, S.boarders, S.gangs]) o.length = 0;
  for (const g of S.gusts) g.k = 0;
  S.plane.t = S.puff.next = 1e9;
  me.hold = true;
  run(S, after - S.t);
  me.hold = false;
  return { S, me };
}
const heading = (S: { windDir: number }) => S.windDir / D - 45;

test('the end that glows gets you to the first buoy sooner', () => {
  for (const seed of [1, 2, 3, 4, 8, 9]) {
    const time = (end: number) => {
      const { S, me } = ready(seed);
      put(me, end * closeEnd(S) * 22, 70.1, heading(S), 5);
      Object.assign(me, { robot: true, tack: -1, lastTack: 0 });
      while (me.leg < 1 && S.t < 200) S.step(1 / 60);
      return S.t;
    };
    const [near, far] = [time(1), time(-1)];
    assert.ok(near < far - 0.5, `seed ${seed}: ${near} s against ${far} s`);
  }
});

test('crossing at full speed on the signal gives a short boost, and late or slow does not', () => {
  const start = (after: number, v: number) => {
    const { S, me } = ready(1, after);
    put(me, 0, 70.2, heading(S), v);
    run(S, 0.3);
    assert.ok(me.started);
    const top = T.jumpFor - 0.5;
    run(S, top);
    return { said: begun(S, me), v: me.v, boosted: me.jump > S.t, over: me.jump < S.t + 1 };
  };
  const good = start(0.1, 5);
  const late = start(4, 5);
  const slow = start(0.1, 3);
  assert.ok(good.boosted && good.over && good.v > late.v * 1.1, `${good.v} against ${late.v}`);
  assert.match(good.said, /^Flying start/);
  assert.equal(late.boosted || slow.boosted, false);
  assert.match(late.said, /4 seconds late/);
  assert.match(slow.said, /too slow/);
});

test('crossing early gives nothing until you have gone back', () => {
  const { S, me } = ready(1, -1);
  put(me, 0, 70.2, heading(S), 5);
  run(S, 2);
  assert.equal(S.events.filter(e => e.type === 'early').length, 1);
  assert.equal(me.started, false);
});

test('computer boats crowd the closer end, and nobody crosses early', () => {
  let flying = 0;
  let side = 0;
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
    const S = create({ seed, level: 'advanced' });
    put(S.boats[0], 0, 200, 0);
    S.boats[0].hold = true;
    const end = closeEnd(S);
    const rivals = S.boats.slice(1);
    const crossed = new Map<object, number>();
    while (S.t < 12) {
      S.step(1 / 60);
      for (const b of rivals) {
        if (S.t < 0) assert.ok(b.z > S.COURSE.line.z, `${b.name} was early`);
        if (b.started && !crossed.has(b)) crossed.set(b, b.x);
      }
    }
    assert.equal(crossed.size, rivals.length, `seed ${seed}`);
    for (const x of crossed.values()) side += (x * end) / crossed.size / 8;
    flying += rivals.filter(b => b.jump > 0).length;
  }
  assert.ok(side > 7, `${side} m towards it on average`);
  assert.ok(flying > 8 && flying < 32, `${flying} of 40`); // some of them, so that there is something to beat
});

test('only races on the Advanced level have it', () => {
  for (const opt of [{}, { level: 'kids' }, { level: 'advanced', free: 180 }] as const) {
    const S = create({ seed: 1, ...opt });
    assert.equal(closeEnd(S), 0);
    assert.equal(startTip(S, S.boats[0]), '');
    run(S, 20 - S.t);
    assert.ok(S.boats.every(b => b.jump < 0));
  }
  assert.equal(create({ seed: 1 }).t, -T.countdown);
});

test('the countdown tells you which end is closer, then how your timing is', () => {
  const { S, me } = ready(1, -15);
  assert.match(startTip(S, me), closeEnd(S) > 0 ? /^The committee boat end/ : /^The flag end/);
  const told = (z: number, after: number) => {
    const { S, me } = ready(1, after);
    put(me, 0, z, heading(S), 5);
    return startTip(S, me);
  };
  assert.match(told(80, -8), /^You would be \d seconds early/);
  assert.match(told(90, -4.5), /^Good timing/);
  assert.match(told(110, -3), /^Head for the line|^You would miss/);
  assert.match(told(60, -5), /^Go back/);
});
