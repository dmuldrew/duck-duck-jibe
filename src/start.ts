// The start on the Advanced level: which end of the line is closer, where the computer boats line up, and who gets a flying start.
// No drawing here, and no dice of its own, so sim.ts can use it for the rules.
import type { Boat, Race } from './types.ts';

/** The start is raced for: a race on the Advanced level, not Fowl Play. */
export const keenStart = (S: Pick<Race, 'level' | 'free'>) => S.level === 'advanced' && !S.free;

/** How far the wind leans to one side during the countdown, in degrees. That end of the line is then closer to the top buoy. */
const LEAN = 10;
/** The lean holds until the first time, then eases into the usual wind by the second. */
const HOLD = 15;
const USUAL = 55;
/** The wind around the start. usual = what it would be at any time, in degrees either side of north. */
export function startWind(usual: (t: number) => number) {
  // lean the way the wind is going anyway, so that it doesn't swing straight across and punish whoever chose well
  let sum = 0;
  for (let t = 0; t <= 60; t += 5) sum += usual(t);
  const lean = (sum < 0 ? -1 : 1) * LEAN;
  return (t: number) => {
    const u = Math.max(0, Math.min(1, (t - HOLD) / (USUAL - HOLD)));
    const k = 0.15 + 0.85 * u * u * (3 - 2 * u);
    return lean * (1 - k) + usual(t) * k;
  };
}
/** The end of the line that is closer to the top buoy: 1 = the committee boat's, -1 = the flag's, 0 = it makes no difference here. */
export const closeEnd = (S: Race) => (keenStart(S) ? (S.windDir < 0 ? -1 : 1) : 0);

/** Places along the line for the front row, in metres from the closer end. One near that end is left open for somebody brave. */
const PLACES = 4;
const FIRST = 5.5;
const APART = 7.5;
/** The second row is this many seconds behind. */
const BEHIND = 2.5;
export interface Spot {
  x: number;
  /** When to cross the line, in seconds after the start signal. */
  at: number;
  /** How many seconds further back it waits. */
  back: number;
}
/** Everyone crowds the closer end, so not everyone fits at the front. The better sailors usually do. */
export function lineUp(skills: number[], end: number, half: number, R: () => number): Spot[] {
  const gap = Math.floor(R() * 3);
  const front = Array.from({ length: PLACES }, (_, i) => i).filter(i => i !== gap);
  const places = [...front.map(p => ({ p, back: 0 })), ...front.map(p => ({ p: p + 0.5, back: BEHIND }))];
  const rank = skills.map((s, i) => ({ i, s: s + R() * 0.12 })).sort((a, b) => b.s - a.s);
  const spots: Spot[] = [];
  rank.forEach(({ i }, n) => {
    const { p, back } = places[n];
    spots[i] = { x: end * (half - FIRST - p * APART), at: 0.5 + R() ** 2 * 2 + back, back };
  });
  return spots;
}

/** Cross within this many seconds of the start signal, this close to full speed, for a flying start. */
export const PROMPT = 1.5;
export const BRISK = 0.8;

const secs = (n: number) => `${n} ${n === 1 ? 'second' : 'seconds'}`;
/** How a boat's start went, and what to do better. */
export function begun(S: Race, b: Boat) {
  const late = b.begun;
  if (!keenStart(S) || late > 12) return 'You are racing. Zigzag up to the top buoy.';
  if (b.jump > late) return 'Flying start! Enjoy the burst of speed.';
  if (late <= PROMPT) return 'Right on time, but too slow for a boost. Next time, cross at full speed.';
  return `You started ${secs(Math.round(late))} late. Next time, be at the line as the clock hits zero.`;
}
/** Help with the start during the countdown, or nothing when there is none to give. */
function tip(S: Race, b: Boat) {
  const { z, x1 } = S.COURSE.line;
  if (b.z < z) return 'Go back below the line, then cross it.';
  if (S.t < -12)
    return `The ${closeEnd(S) > 0 ? 'committee boat' : 'flag'} end is closer to the first buoy. Start there if you can.`;
  const up = Math.cos(b.h);
  const headed = up > 0.4; // sailing up to the line, more or less
  const miss = Math.abs(b.x + (Math.sin(b.h) / up) * (b.z - z)) > x1;
  if (headed && miss && b.v > 1.5) return 'You would miss the line. Aim between the flag and the committee boat.';
  // How early it would be by going up to the line at full speed from now on
  const full = 4.9;
  const spare = -S.t - (b.z - z) / (headed ? up * Math.max(full, b.v) : 3.5) - Math.max(0, 1 - b.v / full) * S.T.gain;
  if (spare > 0) return `You would be ${secs(Math.ceil(spare))} early. Slow down or turn away.`;
  return spare > -PROMPT ? 'Good timing. Cross the line at full speed.' : 'Head for the line at full speed.';
}
/** What each boat was last told, and when, so that the words stay up long enough to read. */
const told = new WeakMap<Boat, { t: number; words: string }>();
export function startTip(S: Race, b: Boat) {
  if (!keenStart(S) || b.started || S.t >= 0 || S.t < -19) return '';
  const last = told.get(b);
  if (last && S.t >= last.t && S.t < last.t + 1.2) return last.words;
  const words = tip(S, b);
  if (words !== last?.words) told.set(b, { t: S.t, words });
  return words;
}
