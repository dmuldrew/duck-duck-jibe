import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guide } from '../src/guide.ts';
import type { Hands } from '../src/guide.ts';

const ALL: Hands[] = ['touch', 'tilt', 'keys', 'pad', 'half', 'phone'];
const words = (hands: Hands, free: boolean) => guide(hands, free).map(([, t]) => t);

test('everybody is shown how to steer, whatever they hold', () => {
  for (const hands of ALL) assert.match(words(hands, false)[0], /steer/i);
});

test('the pictures leave out bread and sorry in Fowl Play, which has neither', () => {
  for (const hands of ['keys', 'pad', 'half', 'phone'] as const) {
    assert.match(words(hands, false).join(), /bread/);
    assert.doesNotMatch(words(hands, true).join(), /bread|sorry/i);
  }
});

test('the arrow keys are only shown steering when they do', () => {
  const caps = (arrows: boolean) => guide('keys', false, arrows)[0][0].match(/<rect/g)!.length;
  assert.ok(caps(true) > caps(false));
});

test('a sideways Joy-Con is not told to trim, because it stays on auto trim', () => {
  assert.doesNotMatch(words('half', false).join(), /trim/i);
  assert.match(words('pad', false).join(), /trim/i);
});
