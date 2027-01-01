// Silly awards at the end of a kid friendly race, so that everybody wins something.
// Whoever runs the race hands them out: this device, or the room in a game with friends, so that everyone sees the same ones.
import { boatOf } from './deeds.ts';
import type { Boat, Race, RaceEvent } from './types.ts';

/** How much each thing that happened is worth, and the award for it. The best story wins. */
const AWARDS: Record<string, [worth: number, title: string]> = {
  plane: [6, 'Closest look at a plane'],
  eaten: [5.5, 'Most chips lost to a seagull'],
  boing: [5, 'Bounciest boat'],
  boarded: [5, 'Bravest pirate hunter'],
  blessed: [5, 'Neptune\u2019s best friend'],
  gift: [5, 'Santa\u2019s best helper'],
  treasure: [5, 'Shiniest treasure'],
  spooked: [4.5, 'Best ghost impression'],
  soaked: [4.5, 'Soggiest socks'],
  jimothy: [4.5, 'Jimothy\u2019s favorite sailor'],
  goose: [4.5, 'Most honked at'],
  flat: [4, 'Best sideways sailing'],
  spilled: [4, 'Best lunch for the fish'],
  lunch: [4, 'Best surprise picnic'],
  splash: [3.5, 'Biggest splash'],
  duck: [3.5, 'Nicest apology to a duck'],
  shrimp: [3.5, 'Best sail washing'],
  bump: [3, 'Best bumper boat'],
  aground: [3, 'Best beach finder'],
  wrongway: [2.5, 'Best explorer'],
  early: [2.5, 'Most excited to start'],
  bribe: [2, 'Best lunch delivery'],
  rode: [1.5, 'Best gust tamer'],
  hoist: [1.2, 'Fanciest big sail'],
  beer: [0.8, 'Hungriest crew'],
};
/** For a boat that never startled a duck. */
const FRIEND = 'Best friend of ducks';
/** For when the good ones have gone. There is one for every boat. */
const SPARE = [
  'Best waving',
  'Best hair in the wind',
  'Best singing on board',
  'Shiniest hull',
  'Calmest captain',
  'Tidiest ropes',
];

/** Remembers what happened to each boat, until it has its award. */
export function witness(S: Race, e: RaceEvent) {
  if (!S.kids) return;
  const add = (b: Boat | null, k: string) => {
    if (b && !b.award && AWARDS[k]) b.tally = { ...b.tally, [k]: (b.tally?.[k] || 0) + 1 };
  };
  add(boatOf(e), e.type === 'gull' ? 'eaten' : e.type);
  if (e.type === 'spilled') add(e.o, 'lunch');
}

/** Gives an award to every boat that has finished. Once all the people have, or over = true, everyone else gets theirs too. */
export function reward(S: Race, over = false) {
  if (!S.kids) return;
  const all = over || S.boats.every(b => !b.human || b.finish);
  for (const b of S.order()) {
    if (b.award || !(all || b.finish)) continue;
    const gone = (t: string) => S.boats.some(o => o.award === t);
    const n = (o: Boat, k: string) => o.tally?.[k] || 0;
    let best = 0;
    for (const [k, [worth, title]] of Object.entries(AWARDS)) {
      // the titles say best or most, so nobody else can have done it more often
      if (!n(b, k) || gone(title) || S.boats.some(o => n(o, k) > n(b, k))) continue;
      const score = worth * (1 + n(b, k) / 10);
      if (score > best) [best, b.award] = [score, title];
    }
    if (best < 2 && !n(b, 'duck') && !gone(FRIEND)) b.award = FRIEND;
    b.award ??= SPARE.find(t => !gone(t))!;
  }
}
