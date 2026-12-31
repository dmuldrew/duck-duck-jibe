// Leaderboards kept on the device.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBoard } from '../src/board.ts';
import type { NewRun, Store } from '../src/board.ts';

globalThis.window ??= {} as typeof window; // the board looks there for a shared store
const memory = (start?: string): Store => {
  let saved = start ?? null;
  return { get: () => saved, set: (_, v) => (saved = v) };
};
const sailed = (time: number, more: Partial<NewRun> = {}): NewRun => ({
  name: 'Mildew',
  time,
  place: 1,
  easy: true,
  pts: 0,
  why: '',
  night: 'classic',
  ...more,
});

test('the fastest ten races are kept, fastest first', () => {
  const B = createBoard(memory(), () => {});
  for (let i = 0; i < 12; i++) B.add(sailed(311 - i));
  const times = B.top('easy').map(r => r.time);
  assert.deepEqual(times, [300, 301, 302, 303, 304, 305, 306, 307, 308, 309]);
});

test('easy, keen and Fowl Play runs go on the right boards', () => {
  const B = createBoard(memory(), () => {});
  const easy = B.add(sailed(300));
  const keen = B.add(sailed(290, { easy: false, pts: 5 }));
  const fowl = B.add(sailed(180, { free: true, pts: 40 }));
  const ids = (k: 'easy' | 'keen' | 'black') => B.top(k).map(r => r.id);
  assert.deepEqual(ids('easy'), [easy]);
  assert.deepEqual(ids('keen'), [keen]);
  assert.deepEqual(ids('black'), [fowl, keen]);
  assert.equal(B.rank('black', keen), 2);
});

test('scores and new names are still there next time', () => {
  const store = memory();
  const B = createBoard(store, () => {});
  B.rename(B.add(sailed(300)), 'Slow Toast');
  const again = createBoard(store, () => {}).top('easy');
  assert.deepEqual([again.length, again[0].name, again[0].time], [1, 'Slow Toast', 300]);
});

test('broken saved scores are ignored', () => {
  assert.deepEqual(createBoard(memory('{not json'), () => {}).top('easy'), []);
  const B = createBoard(
    memory('[{"id":"a","time":"fast"},{"id":"b","time":5},{"id":"c","time":300,"easy":true}]'),
    () => {},
  );
  assert.deepEqual(
    B.top('easy').map(r => r.id),
    ['c'],
  );
});
