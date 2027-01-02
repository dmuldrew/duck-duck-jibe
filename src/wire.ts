// How a race with friends travels: the server's copy of the lake as a flat list of values, and only the ones that changed are sent.
// Both ends build the same race from the same seed, so the lists line up. worker/room.ts packs and sync.ts unpacks.
import type { Level } from './levels.ts';
import type { Echo } from './meter.ts';
import type {
  Beer,
  Boarder,
  Boat,
  Courier,
  Duck,
  Gang,
  Goose,
  Guest,
  Gull,
  Gust,
  NightId,
  Plane,
  Point,
  Puff,
  Race,
  RaceEvent,
  Slice,
  Skiff,
} from './types.ts';

/** Moves in one step, 60 to a second: when, tiller, sail, 1 = easing + 2 = auto trim, and something done on that step (see DO). */
export type Move = [tick: number, rudder: number, sheet: number, flags: number, act: number];
export const DO = { none: 0, sorry: 1, bribe: 2, hoist: 3, drop: 4, bread: 5 } as const;
/** One of the things in DO, or where to throw bread (see throwAt). */
export type Act = number;
// A point on the lake as one number, to the half metre. It comes after everything in DO.
const AIM = 100;
const SIDE = 2048;
const half = (v: number) => Math.max(0, Math.min(SIDE - 1, Math.round(v * 2) + SIDE / 2));
export const throwAt = (p: Point) => AIM + half(p.x) * SIDE + half(p.z);
const aimed = (act: number): Point | null => {
  const n = act - AIM;
  if (!Number.isInteger(n) || n < 0 || n >= SIDE * SIDE) return null;
  return { x: (Math.floor(n / SIDE) - SIDE / 2) / 2, z: ((n % SIDE) - SIDE / 2) / 2 };
};

/** Where a player is aiming bread, in metres east and south of their boat. */
export type Ring = [x: number, z: number];

/** From the player's device to the room. */
export type ToRoom =
  /** night and level = what a new room starts with. back = the connection was lost, so this device may still show a race that has ended since. */
  | {
      k: 'hi';
      name: string;
      key: string;
      make: boolean;
      easy: boolean;
      back?: boolean;
      night?: NightId;
      level?: Level;
    }
  /** Only wants to look on, instead of hi. make = a big screen setting up a game for others to join. */
  | { k: 'watch'; make?: boolean; back?: boolean; night?: NightId; level?: Level }
  | { k: 'name'; name: string }
  /** Pick the night for the next race. Whoever can start one can do this. */
  | { k: 'night'; night: NightId }
  /** Fish and chips or beer, for the next race. The same people can change this. */
  | { k: 'level'; level: Level }
  /** Start a race, or Fowl Play. A screen can do this too, in a room set up from the watch page. */
  | { k: 'go'; fowl?: boolean }
  /** Moves up to step n. Steps that are left out were the same as the one before. d = this device's delay, now and then. */
  | { k: 'in'; n: number; i: Move[]; d?: number }
  /** Only to measure the delay, from a paused player. n counts down from -1, so it is never mistaken for a step. */
  | { k: 'ping'; n: number; d?: number }
  /** For the TV, when this device is the controller: what to know now and what to press. */
  | { k: 'tell'; t: string; act: string; bad: boolean; aim?: Ring | null }
  | { k: 'bye' };
/** Why there is no place in a room. cap = Cloudflare's free allowance for the day is used up, down = its server isn't working, much = whoever opened the room has used up their network's share of the day. */
export type No = 'gone' | 'full' | 'taken' | 'idle' | 'cap' | 'down' | 'much';
/** From the room to the player's device, or to one that only watches, which gets you = -1. */
export type ToPlayer =
  | { k: 'no'; why: No }
  /** tv = set up from the watch page, and still on it. Then one player is enough. night = the one picked for the next race. */
  | {
      k: 'room';
      crew: { name: string; here: boolean }[];
      you: number;
      racing: boolean;
      tv: boolean;
      night: NightId;
      level: Level;
    }
  /** free = seconds of Fowl Play, or 0 for a race. */
  | { k: 'go'; seed: number; easy: boolean; free: number; night: NightId; level: Level; names: string[]; you: number }
  /** The lake after step n, what happened, and how many steps early your last moves came. f = everything, not only changes.
   *  o = milliseconds from that step to sending this. p = the last moves heard, to measure the delay with. d = each player's delay in milliseconds, for a screen that watches, when one changed. */
  | {
      k: 's';
      m: number | null;
      f?: 1;
      n: number;
      o?: number;
      w: unknown[];
      e?: unknown[];
      p?: Echo;
      d?: (number | null)[];
    }
  /** What the player of boat b should know, for a screen that watches. */
  | { k: 'tell'; b: number; t: string; act: string; bad: boolean; aim?: Ring | null }
  | { k: 'over' };

/** People in one race. */
export const SEATS = 4;
/** Screens that can watch one race. */
export const WATCHERS = 4;

// Everything that changes during a race and that the other end can't work out for itself.
const BOAT = [
  ...([
    'x',
    'z',
    'h',
    'v',
    'rudder',
    'rate',
    'boom',
    'side',
    'heel',
    'power',
    'sheet',
    'auto',
    'wind',
    'twa',
    'shade',
    'thief',
  ] as const),
  ...(['tackV', 'rollT', 'rollTo', 'rollAt', 'push', 'rollV', 'soft'] as const),
  ...([
    'robot',
    'tackEnd',
    'hold',
    'started',
    'below',
    'leg',
    'crossed',
    'finish',
    'place',
    'owe',
    'held',
    'unfed',
    'help',
    'spun',
  ] as const),
  ...([
    'still',
    'sorry',
    'cool',
    'aground',
    'victim',
    'pals',
    'beer',
    'lost',
    'puff',
    'load',
    'ease',
    'easing',
  ] as const),
  ...(['tip', 'flat', 'dry', 'clumsy', 'kiteOn', 'kite', 'fill', 'jib', 'strain', 'wet', 'kiteT', 'flew'] as const),
  ...(['broke', 'struck', 'flung', 'twirl', 'part', 'partEnd', 'partH', 'partRest', 'tack', 'lastTack'] as const),
  ...(['foe', 'copyAt', 'copyTo', 'copied', 'rested', 'eluded'] as const),
  ...(['stage', 'back', 'asked', 'wasLeg', 'legT', 'slow', 'bail', 'round', 'roundT', 'kiteLeg', 'keenKite'] as const),
  ...(['oops', 'got', 'pts', 'did', 'tally', 'award', 'bounced', 'soaked', 'rammed', 'spooked'] as const),
  ...(['mob', 'bread', 'tossed', 'zone', 'room'] as const),
] as const satisfies (keyof Boat)[];
const DUCK = [
  ...(['x', 'y', 'z', 'h', 'v', 'turn', 'fly', 'len', 'cool', 'mode', 'snack', 'to', 'radar', 'till'] as const),
  ...(['fx', 'fy', 'fz', 'tx', 'ty', 'tz'] as const),
] as const satisfies (keyof Duck)[];
const BOARD = [
  ...(['x', 'z', 'h', 'v', 'to', 'swim', 'cool', 'rest', 'kx', 'kz', 'wob', 'met'] as const),
] as const satisfies (keyof Boarder)[];
const GANG = ['x', 'z', 'by', 'at'] as const satisfies (keyof Gang)[];
const GUST = ['x', 'z', 'k'] as const satisfies (keyof Gust)[];
const PUFF = ['on', 'next', 'hit', 'at'] as const satisfies (keyof Puff)[];
const BEER = ['x', 'z', 'gone', 'drop', 'fall'] as const satisfies (keyof Beer)[];
const SLICE = ['x', 'z', 'left', 'by', 'at', 'down', 'to', 'on'] as const satisfies (keyof Slice)[];
const MAIL = ['on', 'x', 'y', 'z', 'h', 'climb', 'can', 'm', 't', 'n'] as const satisfies (keyof Courier)[];
const GULL = ['mode', 'x', 'y', 'z', 'h', 't', 'a', 'climb', 'can', 'b', 's'] as const satisfies (keyof Gull)[];
const SKIFF = ['on', 'x', 'z', 'h', 'v', 'n', 't', 'tack'] as const satisfies (keyof Skiff)[];
const GOOSE = ['mode', 'x', 'y', 'z', 'h', 't', 'climb', 'honk', 'p'] as const satisfies (keyof Goose)[];
const PLANE = [
  ...(['mode', 't', 'x', 'y', 'z', 'h', 'v', 'held', 'hot', 'hurt', 'ok', 'told'] as const),
] as const satisfies (keyof Plane)[];
/** What changes about each night's visitor. When it comes next is up to the server, so that isn't sent (see calm in sync.ts). */
const GUEST: { [K in Guest['kind']]: readonly (keyof Extract<Guest, { kind: K }>)[] } = {
  flamingo: ['on', 'who', 'x', 'z', 'h', 'spin', 'sx', 'sz', 't'],
  galleon: ['x', 'z', 'h', 'v', 'way', 'sail', 'dropped', 'shots', 'gifts'],
  neptune: ['on', 'who', 'x', 'z', 'h', 'up', 't'],
  ghost: ['on', 'who', 'x', 'z', 'h', 'v', 'fade', 't'],
  santa: ['x', 'z', 'h', 'v', 'i', 'cool', 'wet', 'gifts'],
  show: ['show', 'count', 'done', 'year'],
};

/** Timers that run on below zero without meaning anything. Stopping them at zero saves sending them. */
const IDLE = new Set(['rest', 't']);

export function createWire(S: Race) {
  // Taken now, because sync.ts moves the player's boat to the front afterwards
  const fleet = [...S.boats];
  const slots: { o: Record<string, unknown>; key: string; idle: boolean }[] = [];
  const add = (o: object, keys: readonly string[]) => {
    for (const key of keys) slots.push({ o: o as Record<string, unknown>, key, idle: o !== S && IDLE.has(key) });
  };
  add(S, ['t', 'windDir', 'free']);
  for (const b of fleet) add(b, BOAT);
  for (const d of S.ducks) add(d, DUCK);
  for (const p of S.boarders) add(p, BOARD);
  for (const g of S.gangs) add(g, GANG);
  for (const g of S.gusts) add(g, GUST);
  add(S.puff, PUFF);
  for (const m of S.beers) add(m, BEER);
  for (const s of S.slices) add(s, SLICE);
  for (const s of S.skiffs) add(s, SKIFF);
  add(S.mail, MAIL);
  add(S.gull, GULL);
  add(S.goose, GOOSE);
  add(S.plane, PLANE);
  if (S.guest) add(S.guest, GUEST[S.guest.kind]);

  // Things that values and events point at travel as a letter and a number
  const things: Record<string, object[]> = {
    b: fleet,
    d: S.ducks,
    p: S.boarders,
    m: S.beers,
    s: S.slices,
    v: S.skiffs,
    k: S.COURSE.marks,
  };
  const out = (v: unknown): unknown => {
    if (typeof v === 'number') return Math.round(v * 1000) / 1000;
    if (v === undefined || v === null) return null;
    if (typeof v !== 'object') return v;
    for (const k in things) {
      const i = things[k].indexOf(v);
      if (i >= 0) return { [k]: i };
    }
    return Array.isArray(v) ? v.map(out) : Object.fromEntries(Object.entries(v).map(([k, q]) => [k, out(q)]));
  };
  const back = (v: unknown): unknown => {
    if (!v || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map(back);
    for (const k in things) if (k in v) return things[k][(v as Record<string, number>)[k]];
    return Object.fromEntries(Object.entries(v).map(([k, q]) => [k, back(q)]));
  };
  const same = (a: unknown, b: unknown) =>
    a === b || (!!a && !!b && typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b));

  return {
    fleet,
    /** The whole lake, in order. */
    pack: () =>
      slots.map(({ o, key, idle }) => {
        const v = o[key];
        return out(idle ? Math.max(0, v as number) : v);
      }),
    /** What changed, as place, value, place, value. */
    diff(was: unknown[] | null, now: unknown[]) {
      const w: unknown[] = [];
      now.forEach((v, i) => {
        if (!was || !same(v, was[i])) w.push(i, v);
      });
      return w;
    },
    merge(all: unknown[], w: unknown[]) {
      for (let i = 0; i < w.length; i += 2) all[w[i] as number] = w[i + 1];
    },
    /** Puts the race back to how the list says it was. */
    unpack(all: unknown[]) {
      slots.forEach(({ o, key }, i) => {
        o[key] = back(all[i]);
      });
      S.results = fleet.filter(b => b.finish).sort((a, b) => (a.place ?? 9) - (b.place ?? 9));
    },
    tell: (e: RaceEvent) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, out(v)])),
    hear: (e: unknown) =>
      Object.fromEntries(Object.entries(e as object).map(([k, v]) => [k, back(v)])) as unknown as RaceEvent,
  };
}
export type Wire = ReturnType<typeof createWire>;

/** Does what a player did on one step. Both ends use this, so they agree. */
export function play(S: Race, b: Boat, [, rudder, sheet, flags, act]: Move) {
  if (b.robot) b.hold = false; // a boat that waits for the start by itself would go on waiting
  b.robot = false;
  b.rudder = rudder;
  b.easing = !!(flags & 1);
  b.auto = !!(flags & 2);
  b.help = S.kids && !!(flags & 4);
  if (!b.auto) b.sheet = sheet;
  if (act === DO.sorry) S.apologise(b);
  if (act === DO.bribe) S.bribe(b);
  if (act === DO.hoist) S.hoist(b, true);
  if (act === DO.drop) S.hoist(b, false);
  if (act === DO.bread) S.toss(b);
  const at = aimed(act);
  if (at) S.toss(b, at);
}
/** Lets a boat sail itself when nobody is steering it. */
export function letGo(S: Race, b: Boat) {
  if (b.robot) return;
  const rel = Math.sin(b.h - S.windDir);
  Object.assign(b, { robot: true, auto: true, easing: false, tack: rel < 0 ? -1 : 1, lastTack: -99, stage: 0 });
}
