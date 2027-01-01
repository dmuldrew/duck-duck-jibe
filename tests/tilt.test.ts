// Tilt steering: holding a phone every which way.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rolled } from '../src/helm.ts';
import { D, clamp } from '../src/sim.ts';
import { FEEL, FULL, createTilt, leanOf } from '../src/tilt.ts';
import type { Feel } from '../src/tilt.ts';
import { happened, put, quiet } from './helpers.ts';

/** A tilt that has been held at `at` degrees long enough to count as straight. Lying flat, gamma is the lean. */
function held(at = 0, change: Partial<Feel> = {}) {
  const aim = createTilt({ ...FEEL, ...change });
  const hold = (deg: number, seconds = 1, hz = 60) => {
    for (let i = 0; i < seconds * hz; i++) {
      aim.read(0, deg, 0);
      aim.step(1 / hz);
    }
    return aim.rudder();
  };
  hold(at);
  return { aim, hold };
}
const near = (a: number, b: number, by = 0.02) => assert.ok(Math.abs(a - b) <= by, `${a} should be close to ${b}`);

test('leaning right is right, whichever way round the device is', () => {
  near(leanOf(0, 20, 0), 20); // flat, upright
  near(leanOf(20, 0, 90), 20); // turned left
  near(leanOf(-20, 0, -90), 20); // turned right
  near(leanOf(-20, 0, 270), 20); // the same, as Android says it
  near(leanOf(0, -20, 180), 20); // upside down
  near(leanOf(90, 0, 0), 0); // held straight up, where gamma is unsteady
});

test('however it is held at the start is straight ahead', () => {
  const { hold } = held(12);
  assert.equal(hold(12), 0);
  assert.ok(hold(24) > 0.3);
  assert.ok(hold(0) < -0.3);
});

test('small wobbles do nothing, and a full lean is full rudder', () => {
  const { hold } = held();
  assert.equal(hold(FEEL.slack - 0.1), 0);
  near(hold(FEEL.full), 1);
  near(hold(-FEEL.full), -1);
  assert.ok(hold(FEEL.full / 2) < 0.5); // gentle near the middle
  assert.ok(held(0, { full: FULL.high }).hold(12) > held(0, { full: FULL.low }).hold(12));
  near(held(0, { flip: true }).hold(FEEL.full), -1);
});

test('Set straight starts again from the current lean, without steering meanwhile', () => {
  const { aim, hold } = held();
  assert.ok(hold(15) > 0.3);
  aim.straight();
  assert.equal(aim.rudder(), 0);
  assert.equal(hold(15), 0);
});

test('Set straight works on a phone that goes quiet while it is still', () => {
  const { aim, hold } = held();
  hold(15);
  aim.straight();
  for (let i = 0; i < 180; i++) aim.step(1 / 60);
  assert.ok(hold(0) < -0.3);
});

test('turning the screen round sets straight again', () => {
  const { aim } = held();
  for (let i = 0; i < 120; i++) {
    aim.read(30, 0, 90);
    aim.step(1 / 60);
    assert.equal(aim.rudder(), 0);
  }
});

test('shaky hands are averaged out, but a quick lean gets through at any frame rate', () => {
  const { aim, hold } = held();
  let most = 0;
  for (let i = 0; i < 300; i++) {
    aim.read(0, 10 + (i % 2 ? 1.5 : -1.5), 0);
    aim.step(1 / 60);
    if (i > 60) most = Math.max(most, Math.abs(aim.lean - 10));
  }
  assert.ok(most < 0.75, `still shakes by ${most}`);
  hold(0);
  for (const hz of [30, 60, 120]) {
    hold(0, 1, hz);
    assert.ok(hold(20, 0.1, hz) > 0.6, `slow at ${hz} frames a second`);
  }
});

test('a roll tack works by leaning a little, then a lot, at every sensitivity', () => {
  for (const full of Object.values(FULL)) {
    const { S, me } = quiet({ level: 'advanced' });
    for (const g of S.gusts) g.k = 0;
    put(me, 0, 20, S.windDir / D - 45, 4);
    const { aim } = held(0, { full });
    let hand = 0;
    let cue = 0;
    for (let i = 0; i < 400 && !happened(S, 'roll'); i++) {
      if (!cue && S.rollNow(me)) cue = S.t;
      const want = cue && S.t > cue + 0.3 ? full + 3 : full * 0.6; // it takes a moment to see the tiller turn green
      hand += clamp(want - hand, -1.5, 1.5); // wrists turn about 90 degrees a second
      aim.read(0, hand, 0);
      aim.step(1 / 60);
      me.rudder += clamp(aim.rudder() - me.rudder, -0.1, 0.1); // as main.ts does
      S.step(1 / 60);
    }
    assert.equal(happened(S, 'roll'), 1, `no roll with full rudder at ${full} degrees`);
    assert.equal(rolled(me), 'Perfect roll tack!');
  }
});
