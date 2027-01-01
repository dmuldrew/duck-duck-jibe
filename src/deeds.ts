// Black duck points. Duck Dodge gives its black duck for general outrageousness, so every boat's misdeeds are counted, for the first ten minutes of a race.
// In a game with friends the room keeps the score, so everyone sees the same one, even after a reload.
import type { Boat, Race, RaceEvent } from './types.ts';

export const DEEDS: Record<string, [points: number, one: string, many: string]> = {
  crash: [4, 'crash', 'crashes'],
  bump: [2, 'bump', 'bumps'],
  cut: [2, 'near miss', 'near misses'],
  duck: [-3, 'startled duck', 'startled ducks'],
  splash: [4, 'soaked paddle boarder', 'soaked paddle boarders'],
  close: [8, 'brush with a plane', 'brushes with a plane'],
  hit: [12, 'argument with a plane', 'arguments with a plane'],
  ram: [5, 'dented plane', 'dented planes'],
  around: [5, 'spoiled landing', 'spoiled landings'],
  waiting: [3, 'delayed takeoff', 'delayed takeoffs'],
  bribe: [2, 'bribe', 'bribes'],
  early: [1, 'early start', 'early starts'],
  wrongway: [1, 'wrong turn', 'wrong turns'],
  shrimp: [1, 'soggy spinnaker', 'soggy spinnakers'],
  aground: [1, 'grounding', 'groundings'],
  boing: [2, 'flamingo incident', 'flamingo incidents'],
  boarded: [3, 'rammed pirate ship', 'rammed pirate ships'],
  naughty: [6, 'dunked Santa', 'dunked Santas'],
  beer: [1, 'swiped beer', 'swiped beers'],
};

/** A deed in words. Fish and chips are a snack, and beer isn't for everyone. */
export const named = (k: string, n: number, kids: boolean) => sober(DEEDS[k][n === 1 ? 1 : 2], kids);
/** The same for words that are already written, such as a leaderboard's. */
export const sober = (words: string, kids: boolean) => (kids ? words.replaceAll('swiped beer', 'swiped snack') : words);

/** The boat an event is about. For a bump, that is whoever is to blame. */
export const boatOf = (e: RaceEvent) => (e.type === 'bump' ? e.fault : 'b' in e ? e.b : null);

/** Whose score an event counts towards, and as which deed, or null when it doesn't count. */
export function deedOf(S: Race, e: RaceEvent): { b: Boat; k: string } | null {
  const k = e.type === 'bump' ? (e.hard ? 'crash' : 'bump') : e.type === 'plane' ? e.why : e.type;
  const b = boatOf(e);
  if (!b || !DEEDS[k] || b.finish || (S.t > 600 && !S.free) || (k === 'beer' && !S.free)) return null;
  if (S.free && b.human && b.robot) return null; // nobody is on board to take the credit
  return { b, k };
}
export function credit(b: Boat, k: string) {
  b.did = { ...b.did, [k]: (b.did?.[k] || 0) + 1 };
  b.pts = (b.pts || 0) + DEEDS[k][0];
}
export const pts = (b: Boat) => b.pts || 0;
export const points = (n: number) => `${n < 0 ? '\u2212' + -n : n} ${n === 1 ? 'point' : 'points'}`;
