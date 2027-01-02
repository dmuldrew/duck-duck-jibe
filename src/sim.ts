// Duck, Duck, Jibe prototype: wind, sailing and race rules. No drawing here, so it can run in Node for tests.
// Units: metres, seconds, radians. x = east, z = south. Heading 0 = north, clockwise positive.
import { visit } from './nights.ts';
import type {
  Approach,
  Bank,
  Beer,
  Boarder,
  Boat,
  Courier,
  Course,
  Duck,
  Duty,
  EventData,
  EventType,
  Gang,
  Goose,
  Gull,
  Line,
  Lookout,
  Plane,
  PlaneTrouble,
  Point,
  Puff,
  Race,
  RaceEvent,
  RaceOptions,
  Rule,
  Slice,
  Skiff,
  Target,
  Tuning,
} from './types.ts';

type Pair = [x: number, z: number];

const D = Math.PI / 180;
const TAU = Math.PI * 2;
const wrap = (a: number) => {
  a = (a + Math.PI) % TAU;
  return (a < 0 ? a + TAU : a) - Math.PI;
};
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const rng = (seed: number) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

// ---- Tuning. Change these to change how the game feels. ----
const T: Tuning = {
  wind: 10,
  shift: 13,
  speedUp: 2.2, // knots, degrees either side, faster than a real boat so a race stays short
  polar: [
    [0, 0],
    [25, 0.4],
    [35, 2.3],
    [42, 4.3],
    [52, 5.2],
    [75, 6.5],
    [95, 7.1],
    [120, 6.8],
    [140, 5.7],
    [160, 4.6],
    [180, 3.9],
  ], // boat knots in 10 knots of wind
  noGo: 38,
  turn: 48,
  spin: 1.7,
  gain: 3.2,
  lose: 3.8,
  turnDrag: 0.32,
  autoTrim: 0.95,
  duckScare: 4.2,
  duckWarn: 15,
  bump: 3.8,
  clear: 10,
  crash: 4.5,
  countdown: 15,
  laps: 2,
  boarders: [3, 2, 2, 1, 1],
  boardScare: 4,
  beers: 6,
  crate: 3,
  grab: 4.5,
  smell: 50,
  kite: 0.3,
  roll: 2.2, // speed that a well-timed roll tack gives back, in m/s
  mend: 20,
  bread: 2, // slices for each person in a race
  crumbs: 18, // seconds it takes ducks to eat one
  throw: 60, // how far ahead a boat can be and still get bread, in metres
  lead: 25, // how far in front of it the bread lands
  near: 10, // and how near, so that the ducks aren't at your own feet
  toss: 2.5, // seconds that bread is in the air, so a sharp turn can dodge it
  deck: 2.5, // this close to a boat, it lands on deck
  munch: 8, // seconds it takes ducks to eat one there
  mob: 0.4, // how much they slow that boat down
  swim: 45, // ducks this close swim over, and others fly in
  steal: 0.4,
  reach: 42,
  notice: 0.7,
  breath: 6,
  copies: 3,
  sulk: 15,
};
const COURSE: Course = {
  line: { z: 70, x0: -28, x1: 28 },
  barge: { x: 33.9, z: 70, h: -0.4, half: 3, wide: 4.1 }, // the committee boat, anchored at the end of the line; half and wide are the shape other boats bounce off
  marks: [
    // out = direction pointing away from the course; boats pass on that side with the mark on their left
    { name: 'top buoy', x: 0, z: -88, out: [0, -1] },
    { name: 'west buoy', x: -112, z: 22, out: [-1, 0] },
    { name: 'bottom buoy', x: 8, z: 120, out: [0, 1] },
  ],
};
const PALS = ['dog0', 'duck parrot', 'cat', 'dog1', 'raccoon', 'dog2 duck', 'dog3 gull', '', 'otter hen']; // who rides on each paddle board
const LANE = { x: 66, half: 14, z0: -150, z1: 165, buoys: [-140, -70, 0, 70, 140], dock: [168, -50] as Pair }; // float planes land and take off here, into the wind
const FLEET = [
  // skill = share of best speed; gun = seconds after the start signal
  { name: 'Slow Toast', skill: 0.81, gun: -8, corridor: 38, color: '#3f8f6b' },
  { name: 'Second Mortgage', skill: 0.85, gun: -5, corridor: 55, color: '#6a5acd' },
  { name: 'Mildew', skill: 0.9, gun: 0, corridor: 30, color: '#2f7fc1' },
  { name: 'Bread Crumbs', skill: 0.94, gun: 0, corridor: 62, color: '#e08a1e' },
  { name: 'Nice Try', skill: 0.985, gun: 5, corridor: 48, color: '#c2468a' },
];

// The lake is a made-up, squashed Lake Union. Radius of the shore in a given direction from the centre (0, 10).
function shore(x: number, z: number) {
  const a = Math.atan2(z - 10, x);
  const c = Math.cos(a);
  const s = Math.sin(a);
  return (1 / Math.sqrt((c / 215) ** 2 + (s / 262) ** 2)) * (1 + 0.05 * Math.sin(3 * a + 1) + 0.03 * Math.sin(5 * a));
}
// What stands in the water along the bank: middle and half width as angles from the middle of the lake, how far out boats must stay so that bows don't reach it, and what it is.
const EDGE: [middle: number, half: number, out: number, what: Bank][] = [
  [0.08, 0.62, 26, 'homes'],
  [Math.PI + 0.02, 0.4, 26, 'homes'],
  [Math.PI - 0.52, 0.14, 30.5, 'marina'],
  [2.02, 0.17, 30.5, 'marina'],
  [1.22, 0.13, 30.5, 'marina'],
  [-0.334, 0.02, 34, 'dock'],
  [2.46, 0.1, 24, 'dock'],
];
function edge(x: number, z: number) {
  // how close to the bank a boat can get here, easing from one stretch to the next
  const a = Math.atan2(z - 10, x);
  let out = 14;
  let what: Bank = '';
  for (const [c, w, d, k] of EDGE) {
    const t = clamp((w + 0.11 - Math.abs(wrap(a - c))) / 0.06, 0, 1);
    const v = 14 + (d - 14) * t * t * (3 - 2 * t);
    if (v > out) {
      out = v;
      what = k;
    }
  }
  return { out, what };
}
function polar(deg: number, kn: number) {
  const P = T.polar;
  let i = 1;
  deg = clamp(Math.abs(deg), 0, 180);
  while (P[i][0] < deg) i++;
  const [a0, v0] = P[i - 1];
  const [a1, v1] = P[i];
  return (v0 + ((v1 - v0) * (deg - a0)) / (a1 - a0)) * Math.pow(Math.max(kn, 0) / 10, 1.05);
}
const bestBoom = (deg: number) => clamp((Math.abs(deg) - 32) * 0.62, 6, 84); // degrees off the centreline
// Sail let out too far flaps and loses drive fast; pulled in too tight it stalls and loses drive slowly.
function trimPower(boom: number, deg: number) {
  const e = boom - bestBoom(deg);
  return e > 0 ? clamp(1 - (e / 32) ** 2, 0.12, 1) : clamp(1 - (e / 62) ** 2 * 0.75, 0.42, 1);
}

/** How long somebody has to steer gently before a hard swing of the tiller counts as a roll, in seconds. */
const SOFT = 0.15;
/** How well a roll tack goes, from 0 to 1, with the bow this many degrees past the wind. It starts early because a boat whose tiller is let go stops turning about 20 to 30 degrees short. */
const rollWorth = (past: number) => clamp(1 - (past < 0 ? -past - 30 : past - 20) / 14, 0, 1);

/** The most a boat can owe at once, in degrees: two spins, or one with kid help. */
const most = (b: Boat) => (b.help ? 360 : 720);
/** True when kid help is turning this boat out of the wind. It leaves anyone who is steering alone. */
const helped = (b: Boat) =>
  b.help && !b.robot && !b.finish && !b.hold && !b.owe && !b.part && !b.flat && b.twa < 43 && Math.abs(b.rudder) < 0.25;

function create(opt: RaceOptions = {}): Race {
  const R = rng(opt.seed ?? 1);
  const G = rng((opt.seed ?? 1) + 7919); // the goose rolls its own dice, so it doesn't change the rest of the race
  const easy = opt.easy ? 0.92 : 1;
  const friends = opt.friends ?? 0;
  const ph = [R() * 6, R() * 6, R() * 6];
  const S = {
    t: opt.free ? (friends ? -8 : -4) : -T.countdown, // friends need a moment to load
    free: opt.free || 0,
    night: opt.night ?? 'classic',
    level: opt.level ?? 'normal',
    kids: opt.level === 'kids',
    boats: [],
    ducks: [],
    gusts: [],
    events: [],
    boarders: [],
    windDir: 0,
    results: [],
    T,
    COURSE,
  } as unknown as Race; // the rest is filled in below
  const L: Line = COURSE.line;
  const boat = (o: Partial<Boat> & { name: string; color: string }): Boat => ({
    x: 0,
    z: 0,
    h: -44 * D,
    v: 0,
    rudder: 0,
    rate: 0,
    boom: 20,
    side: -1,
    heel: 0,
    power: 1,
    sheet: 0.3,
    auto: true,
    started: false,
    below: true,
    leg: 0,
    crossed: false,
    finish: 0,
    owe: 0,
    held: 0,
    unfed: false,
    help: false,
    spun: 0,
    still: 0,
    sorry: true,
    cool: 0,
    aground: 0,
    tackEnd: -99,
    tackV: 0,
    rollT: -99,
    rollTo: 1,
    rollAt: 0,
    push: 0,
    rollV: 0,
    soft: 0,
    wind: T.wind,
    shade: 0,
    thief: null,
    twa: 44,
    skill: 1,
    gun: 0,
    puff: 0,
    load: 0,
    ease: 0,
    easing: false,
    tip: 0,
    flat: 0,
    dry: 0,
    beer: 1,
    mob: 0,
    bread: 0,
    tossed: -99,
    kiteOn: false,
    kite: 0,
    fill: 0,
    jib: 1,
    strain: 0,
    wet: 0,
    kiteT: -99,
    broke: 0,
    struck: -99,
    flung: null,
    twirl: 0,
    part: null,
    partEnd: -99,
    partH: 0,
    partRest: -99,
    zone: false,
    room: [],
    bounced: -99,
    soaked: -99,
    rammed: -99,
    spooked: -99,
    got: [],
    panic: -99,
    dodgeT: -99,
    dodgeH: 0,
    tack: 1,
    lastTack: -99,
    foe: null,
    copyAt: 0,
    copyTo: 0,
    copied: 0,
    rested: 0,
    eluded: -99,
    stage: 0,
    corridor: 45,
    legT: 0,
    slow: 0,
    bail: 0,
    roundT: -99,
    ...o,
  });
  S.boats.push(boat({ name: 'You', you: true, human: true, color: '#e23d2e', x: 14, z: 104, rudder: 0 }));
  FLEET.forEach((f, i) => {
    // friends take the place of the slowest computer boats
    const x = [-26, -12, 0, 26, 38][i];
    const z = [86, 92, 86, 90, 98][i];
    if (i < friends) S.boats.push(boat({ name: 'Friend', human: true, color: f.color, x: [-14, 0, 28][i], z: 104 }));
    else
      S.boats.push(
        boat({
          ...f,
          skill: f.skill * easy,
          ai: true,
          x,
          z,
          tack: i % 2 ? -1 : 1,
          lastTack: -99,
          stage: 0,
        }),
      );
  });
  const people = S.boats.filter(b => b.human);
  for (const b of people) b.help = S.kids;

  if (!S.free) for (const b of people) b.bread = T.bread;
  S.slices = people.flatMap(() =>
    Array.from({ length: T.bread }, (): Slice => ({
      x: 0,
      z: 0,
      left: 0,
      by: null,
      at: -99,
      down: false,
      to: null,
      on: null,
    })),
  );
  if (S.free) for (const b of people) b.started = true; // Fowl Play: no line to cross and no buoys for you. The others race on, round and round.
  for (let i = 0; i < 7; i++)
    S.gusts.push({ x: (R() - 0.5) * 360, z: (R() - 0.5) * 440, r: 26 + R() * 26, k: i < 5 ? 0.22 + R() * 0.2 : -0.26 });
  const legs = [
    [0, 70, 0, -88],
    [0, -88, -112, 22],
    [-112, 22, 8, 120],
    [8, 120, 0, -88],
    [0, -88, -112, 22],
  ];
  for (let i = 0, n = 0; n < 10 && i < 400; i++) {
    const g = legs[n % 5];
    const u = 0.2 + R() * 0.6;
    const x = g[0] + (g[2] - g[0]) * u + (R() - 0.5) * 70;
    const z = g[1] + (g[3] - g[1]) * u + (R() - 0.5) * 40;
    if (z > 48 && z < 125 && Math.abs(x) < 50) continue;
    if (
      COURSE.marks.some(m => Math.hypot(m.x - x, m.z - z) < 26) ||
      S.ducks.some(d => Math.hypot(d.x - x, d.z - z) < 24)
    )
      continue;
    S.ducks.push({
      x,
      z,
      y: 0,
      h: R() * TAU,
      turn: 0,
      fly: 0,
      cool: 0,
      kids: n % 4 === 1 ? 4 : 0,
      hx: x,
      hz: z,
      v: 0,
      mode: '',
      snack: null,
      to: null,
      rest: R() * 4,
      trip: 6 + n * 7 + R() * 8,
      radar: 0,
      play: 14 + n * 3 + R() * 8,
      till: 0,
      near: 0,
      len: 2.6,
      fx: 0,
      fy: 0,
      fz: 0,
      tx: 0,
      ty: 0,
      tz: 0,
    });
    n++;
  }
  for (let i = 0, n = 0; n < T.boarders.length && i < 400; i++) {
    // each spot gets a group of one, two or three
    const g = legs[(n * 2 + 1) % 5];
    const u = 0.15 + R() * 0.7;
    const x = g[0] + (g[2] - g[0]) * u + (R() - 0.5) * 80;
    const z = g[1] + (g[3] - g[1]) * u + (R() - 0.5) * 60;
    if ((z > 45 && z < 125 && Math.abs(x) < 52) || Math.abs(x - LANE.x) < 24) continue;
    if (
      COURSE.marks.some(m => Math.hypot(m.x - x, m.z - z) < 28) ||
      [...S.ducks, ...S.boarders].some(d => Math.hypot(d.x - x, d.z - z) < 24)
    )
      continue;
    const size = T.boarders[n];
    const h = R() * TAU;
    const gang: Gang = { x, z, size, by: null, at: -99, mates: [] };
    for (let k = 0; k < size; k++) {
      const side = [0, 2.9, -2.9][k];
      const back = [0, 1.5, 2.1][k];
      const p: Boarder = {
        board: true,
        x: x + Math.cos(h) * side - Math.sin(h) * back,
        z: z + Math.sin(h) * side + Math.cos(h) * back,
        h,
        hx: x + k * 1.7,
        hz: z + k * 2.3,
        to: null,
        swim: 0,
        cool: 0,
        near: 0,
        v: 0,
        gang,
        side,
        back,
        pals: PALS[S.boarders.length],
        rest: 0,
        kx: 0,
        kz: 0,
        wob: -99,
      };
      gang.mates.push(p);
      S.boarders.push(p);
    }
    n++;
  }
  S.gangs = [...new Set(S.boarders.map(p => p.gang))];
  S.gull = {
    p: S.boarders.find(p => p.pals.includes('gull'))!,
    mode: 'sit',
    x: 0,
    y: 0,
    z: 0,
    h: 0,
    t: 0,
    a: 0,
    climb: 0,
    can: false,
    b: null,
    s: null,
  };
  S.goose = { p: null, mode: 'away', x: 0, y: 0, z: 0, h: 0, t: 34 + G() * 8, climb: 0, honk: -99 };
  S.plane = { mode: 'away', t: 26 + R() * 14, x: LANE.x, z: 700, y: 60, h: 0, v: 0, held: 0, hot: false, hurt: 0 };
  const emit = <K extends EventType>(type: K, data: EventData<K>) => {
    S.events.push({ type, ...data } as unknown as RaceEvent);
  };

  // Strong gusts. One at a time rolls down the wind and is aimed to cross your boat, but it hits whoever is in the way. Friends take turns being aimed at.
  const keen = easy >= 1;
  const puff: Puff = {
    at: S.boats[0],
    x: 0,
    z: 900,
    r: 32,
    k: 0,
    on: false,
    next: 34 + R() * 10,
    hit: 0,
    gap: Infinity,
  };
  S.puff = puff;
  S.gusts.push(puff);
  const inPuff = (x: number, z: number) => {
    const d = Math.hypot(x - puff.x, (z - puff.z) * 1.4) / puff.r;
    return puff.on && d < 1 ? puff.k * T.wind * (1 - d * d * d) : 0;
  };
  function blow(dt: number) {
    const y = puff.at;
    const ux = Math.sin(S.windDir);
    const uz = -Math.cos(S.windDir); // u points upwind
    if (!puff.on) {
      const clear =
        y.started &&
        !y.finish &&
        !y.owe &&
        !y.flat &&
        !S.plane.hot &&
        COURSE.marks.every(m => Math.hypot(m.x - y.x, m.z - y.z) > 38);
      if (S.t > puff.next && clear) {
        const tx = y.x + Math.sin(y.h) * y.v * 6;
        const tz = y.z - Math.cos(y.h) * y.v * 6;
        Object.assign(puff, { on: true, k: keen ? 0.85 : 0.65, x: tx + ux * 74, z: tz + uz * 74, hit: 0 });
        for (const b of S.boats) b.clumsy = b.ai && R() < 0.22;
        emit('puff', { b: y, from: wrap(S.windDir - y.h) });
      } else if (S.t > puff.next && people.length > 1) puff.at = people[(people.indexOf(y) + 1) % people.length];
      return;
    }
    const dx = y.x - puff.x;
    const dz = y.z - puff.z;
    const side = dx * uz - dz * ux;
    const gone = dx * ux + dz * uz; // side = how far it will miss by; gone > 0 once it has blown past
    puff.x += (-ux * 11 + uz * clamp(side, -5, 5) * 0.9) * dt;
    puff.z += (-uz * 11 - ux * clamp(side, -5, 5) * 0.9) * dt;
    puff.gap = Math.hypot(S.boats[0].x - puff.x, S.boats[0].z - puff.z);
    if (y.puff > 1.5 && (y.ease > 0.3 || y.load > 2.2)) puff.hit = 1;
    if (gone > 40) {
      puff.on = false;
      puff.k = 0;
      puff.z = 900;
      puff.next = S.t + (keen ? 24 : 32) + R() * 14;
      if (puff.hit && !y.dry) emit('rode', { b: y });
      y.dry = 0;
    }
  }
  S.windAt = (x, z) => {
    let k = 1;
    k += inPuff(x, z) / T.wind;
    for (const g of S.gusts)
      if (g !== puff) {
        const d = Math.hypot(x - g.x, (z - g.z) * 1.4) / g.r;
        if (d < 1) k += g.k * (1 - d * d);
      }
    return T.wind * k;
  };
  // Stolen wind: sails leave a patch of weak wind straight downwind of them. It is strongest close behind, and widens and fades with distance.
  // A boat that is parked before the start, lying flat or done racing has no sail working, so it takes none.
  S.cover = (o, b) => {
    if (S.level !== 'advanced' || o.hold || o.flat > 0 || o.finish) return 0;
    const ux = Math.sin(S.windDir);
    const uz = -Math.cos(S.windDir); // u points upwind
    const dx = b.x - o.x;
    const dz = b.z - o.z;
    const down = -(dx * ux + dz * uz);
    if (down <= 0 || down >= T.reach) return 0;
    const side = Math.abs(dx * uz - dz * ux) / (4 + down * 0.1);
    if (side >= 1) return 0;
    return T.steal * clamp(down / 3, 0, 1) * (1 - (down / T.reach) ** 2) * (1 - side ** 4);
  };
  function robbed(b: Boat, dt: number) {
    let most = 0;
    for (const o of S.boats) {
      const k = o === b || b.finish ? 0 : S.cover(o, b);
      if (k <= most) continue;
      most = k;
      b.thief = o;
    } // the worst one counts, so a crowd upwind can't stop you dead
    b.shade += (most - b.shade) * Math.min(1, dt * 2.5);
    if (b.shade < 0.005 && !most) {
      b.shade = 0;
      b.thief = null;
    }
  }
  // Where a boat should aim next: two points that swing it around the mark, then the finish line.
  function aim(b: Boat) {
    if (b.crossed) return { x: 20, z: 10 };
    const cross = { x: clamp(b.x, L.x0 + 8, L.x1 - 8), z: b.z < L.z || b.back ? L.z + 9 : L.z - 7 }; // above the line without crossing it: drop back and try again
    if (b.z < L.z) b.back = true;
    else if (b.z > L.z + 6) b.back = false;
    if (!b.started) return cross;
    if (b.leg >= 3 * T.laps) return cross;
    const m = COURSE.marks[b.leg % 3];
    const [ox, oz] = m.out;
    const r = b.room.some(o => Math.hypot(o.x - b.x, o.z - b.z) < 24) ? 17 : 10; // swing wide to leave room
    const a = b.stage ? -0.9 : 0.75;
    const ax = ox * Math.cos(a) - oz * Math.sin(a);
    const az = ox * Math.sin(a) + oz * Math.cos(a);
    return { x: m.x + ax * r, z: m.z + az * r };
  }
  // Fowl Play: the nearest paddle boarder worth bothering. Never a duck, since those cost points. Sticks with one until another is clearly closer.
  const preyOf = new Map<Boat, Boarder | null>();
  /** Someone playing Fowl Play. A person's boat that is sailing itself goes round the buoys instead, and scores nothing. */
  const loose = (b: Boat) => !!S.free && !!b.human && !b.robot;
  const ripe = (o: Boarder) => o.pals !== 'raccoon' && !(o.swim > 0) && !(o.cool > S.t);
  const hunt = (b: Boat): Target => {
    const far = (o: Point) => Math.hypot(o.x - b.x, o.z - b.z);
    const prey = preyOf.get(b);
    let best = prey && ripe(prey) ? prey : null;
    let d = best ? far(best) * 0.7 : 1e9;
    for (const o of S.boarders)
      if (ripe(o) && far(o) < d) {
        best = o;
        d = far(o);
      }
    preyOf.set(b, best);
    return best
      ? { name: best.gang.size > 1 ? 'paddle boarders' : 'paddle boarder', x: best.x, z: best.z }
      : { name: 'open water', x: 0, z: 10 };
  };
  S.target = b => {
    if (loose(b)) return hunt(b);
    if (!b.started) return { name: 'start line', x: clamp(b.x, L.x0, L.x1), z: L.z };
    if (b.leg >= 3 * T.laps) return { name: 'finish line', x: clamp(b.x, L.x0, L.x1), z: L.z };
    return COURSE.marks[b.leg % 3];
  };

  // Who keeps clear? Follows racing rules 10 to 13, 18 at the buoys, and 21 for boats doing penalty turns. COLREGs / US rule 12 agrees on 10 and 11.
  const LEN = 6.8;
  const ZONE = LEN * 3; // how close to a buoy room has to be left, as in the racing rules
  S.duty = (a, b) => {
    const say = (give: Boat, rule: Rule): Duty => ({ give, stand: give === a ? b : a, rule });
    if (!a.owe !== !b.owe) return say(a.owe ? a : b, 21);
    if (a.room.includes(b)) return say(a, 18);
    if (b.room.includes(a)) return say(b, 18);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const ta = S.t < a.tackEnd;
    const tb = S.t < b.tackEnd;
    const ahead = (o: Boat) => {
      const s = o === a ? 1 : -1;
      return s * (dx * Math.sin(o.h) - dz * Math.cos(o.h));
    }; // how far the other boat is ahead of o
    const right = (o: Boat) => {
      const s = o === a ? 1 : -1;
      return s * (dx * Math.cos(o.h) + dz * Math.sin(o.h));
    }; // how far the other boat is to o's right
    if (ta !== tb) return say(ta ? a : b, 13);
    if (ta && tb) return say(right(a) < 0 ? b : a, 13); // both tacking: the one on the other's left keeps clear
    if (a.side !== b.side) return say(a.side > 0 ? a : b, 10);
    if (ahead(a) > LEN && ahead(b) < 0) return say(a, 12);
    if (ahead(b) > LEN && ahead(a) < 0) return say(b, 12);
    return say(right(a) * a.side > 0 ? a : b, 11); // the other boat is on my downwind side, so I am the windward boat
  };
  // Room at the buoy. It is settled once, when the first of two boats gets close: the one on the inside has room, or the one clearly in front.
  // Boats pass with the buoy on their left, so the inside boat is the one on the left. A boat that cuts in later gets nothing.
  function settle(a: Boat, b: Boat, m: Point) {
    const ahead = (o: Boat, p: Boat) => (p.x - o.x) * Math.sin(o.h) - (p.z - o.z) * Math.cos(o.h);
    if (S.t < a.tackEnd || S.t < b.tackEnd || a.room.includes(b) || b.room.includes(a)) return;
    if (m === COURSE.marks[0] && a.side !== b.side) return; // zigzagging up to the top buoy, wind from the right still wins
    if (ahead(a, b) < -LEN) b.room = [...b.room, a];
    else if (ahead(b, a) >= -LEN && Math.abs(wrap(a.h - b.h)) < Math.PI / 2) {
      const x = (a.x + b.x) / 2;
      const z = (a.z + b.z) / 2;
      const right = (b.x - a.x) * (z - m.z) + (b.z - a.z) * (m.x - x); // above zero = b is further right, seen on the way to the buoy
      if (right > 0) b.room = [...b.room, a];
      else a.room = [...a.room, b];
    }
  }
  function buoys() {
    if (S.free || S.level !== 'advanced') return;
    const racing = (b: Boat) => b.started && !b.finish && !(b.owe > 0) && b.leg < 3 * T.laps;
    const by = (b: Boat, m: Point) => Math.hypot(m.x - b.x, m.z - b.z) < ZONE;
    for (const b of S.boats) {
      // it ends when the boat with room sails away from the buoy, or when either turns through the wind
      const done = (o: Boat) =>
        b.owe > 0 ||
        o.owe > 0 ||
        !!b.finish ||
        !!o.finish ||
        S.t < b.tackEnd ||
        S.t < o.tackEnd ||
        !COURSE.marks.some(m => by(o, m));
      if (b.room.some(done)) b.room = b.room.filter(o => !done(o));
    }
    const was = new Map(S.boats.map(b => [b, b.zone]));
    for (const b of S.boats) b.zone = racing(b) && by(b, COURSE.marks[b.leg % 3]);
    S.boats.forEach((a, i) => {
      for (const b of S.boats.slice(i + 1)) {
        if (!racing(a) || !racing(b) || a.leg % 3 !== b.leg % 3 || was.get(a) || was.get(b)) continue;
        if (a.zone) settle(a, b, COURSE.marks[a.leg % 3]);
        else if (b.zone) settle(b, a, COURSE.marks[b.leg % 3]);
      }
    });
  }
  // Closest approach if both hold course: how near, and how soon.
  S.approach = (a, b, turn = 0): Approach => {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const vx = Math.sin(b.h) * b.v - Math.sin(a.h + turn) * a.v;
    const vz = -Math.cos(b.h) * b.v + Math.cos(a.h + turn) * a.v;
    const q = vx * vx + vz * vz;
    const t = q < 0.02 ? 0 : clamp(-(dx * vx + dz * vz) / q, 0, 12);
    return { t, gap: Math.hypot(dx + vx * t, dz + vz * t), now: Math.hypot(dx, dz) };
  };
  // The boat that matters most to b right now, with what to do about it.
  S.lookout = b => {
    let best: Lookout | null = null;
    if (b.finish) return null;
    for (const o of S.boats) {
      if (o === b || o.finish) continue;
      const p = S.approach(b, o);
      const near = (p.gap < 7.5 && p.t < 9 && p.t > 0) || p.now < 8;
      const room = p.now < 20 && (b.room.includes(o) || o.room.includes(b)); // worth knowing early, but a boat on its way to hit you comes first
      if (p.now > 45 || !(near || room)) continue;
      const score = p.t + p.now * 0.08 + (near ? 0 : 20);
      if (best && best.score <= score) continue;
      best = { o, ...p, score, ...S.duty(b, o) };
    }
    if (best && best.give === b) {
      const rel = wrap(b.h - S.windDir);
      const ok = [-28, 28].filter(d => Math.abs(rel + d * D) > 38 * D || Math.abs(rel + d * D) > Math.abs(rel));
      best.turn =
        ok.sort((p, q) => S.approach(b, best.o, q * D).gap - S.approach(b, best.o, p * D).gap)[0] > 0
          ? 'right'
          : 'left';
      if (best.rule === 18) best.turn = 'right'; // the buoy and the other boat are on the left
    }
    return best;
  };

  // The course a good sailor would steer from here: straight there if the wind allows, otherwise the better zigzag, and round the buoys the right way.
  S.guide = b => {
    if (loose(b)) return { want: b.h, off: 0 };
    let w;
    if (!b.started || b.leg >= 3 * T.laps)
      w = { x: clamp(b.x, L.x0 + 8, L.x1 - 8), z: b.z < L.z + 1 ? L.z + 12 : L.z - 9 };
    else {
      const m = COURSE.marks[b.leg % 3];
      const [ox, oz] = m.out;
      const dx = b.x - m.x;
      const dz = b.z - m.z;
      const d = Math.hypot(dx, dz);
      const a = Math.atan2(oz * dx - ox * dz, ox * dx + oz * dz);
      const k = d < 26 ? a + 0.75 : -1.1; // close in, circle it anticlockwise from wherever you are
      w = { x: m.x + (ox * Math.cos(k) + oz * Math.sin(k)) * 11, z: m.z + (oz * Math.cos(k) - ox * Math.sin(k)) * 11 };
    }
    const bearing = Math.atan2(w.x - b.x, -(w.z - b.z));
    const rb = wrap(bearing - S.windDir);
    const rel = wrap(b.h - S.windDir);
    const deg = Math.abs(rel) / D;
    let want = bearing;
    if (Math.abs(rb) < 44 * D) {
      let s = deg > 25 && deg < 80 ? Math.sign(rel) : Math.sign(rb) || 1;
      if (Math.sign(rb) === -s && Math.abs(rb) > 38 * D) s = -s;
      want = S.windDir + s * 45 * D;
    }
    return { want, off: wrap(want - b.h) };
  };

  // Beer floats about in cans. Sail over one to take it aboard, then hand it to the race committee instead of spinning.
  const Q = rng((opt.seed ?? 1) + 77);
  const float = (m: Beer) => {
    for (let i = 0; i < 60; i++) {
      m.x = -92 + Q() * 138;
      m.z = -66 + Q() * 164;
      if (
        COURSE.marks.every(k => Math.hypot(k.x - m.x, k.z - m.z) > 26) &&
        S.beers.every(o => o === m || Math.hypot(o.x - m.x, o.z - m.z) > 30) &&
        S.boats.every(b => Math.hypot(b.x - m.x, b.z - m.z) > 30)
      )
        break;
    }
    m.gone = 0;
  };
  S.beers = [];
  for (let i = 0; i < T.beers; i++) {
    const m: Beer = { x: 0, z: 0, gone: 0, drop: 0, fall: 0 };
    S.beers.push(m);
    float(m);
  }
  // Kid friendly: room for lunch that falls off a delivery boat
  if (S.kids && !S.free)
    for (let i = 0; i < 4; i++) S.beers.push({ x: 0, z: 0, gone: 1e9, drop: 0, fall: 0, spare: true });
  function drinks(dt: number) {
    for (const m of S.beers) {
      if (m.gone > 0) {
        if (!m.spare && (m.gone -= dt) <= 0) float(m);
        continue;
      }
      if (S.t > 0)
        for (const b of S.boats)
          if (!b.finish && (!S.free || loose(b)) && b.beer < T.crate && Math.hypot(b.x - m.x, b.z - m.z) < T.grab) {
            b.beer++;
            m.gone = m.spare ? 1e9 : 40;
            if (S.free) {
              S.free += 30;
              m.gone = 1e9;
            }
            emit('beer', { b });
            break;
          } // Fowl Play: a beer buys 30 seconds, and a seagull brings the next one
    }
  }
  // Fowl Play: when beer has been swiped, a seagull flies in and drops another. Each delivery takes longer to arrive than the last, so a run always ends.
  S.mail = { on: false, x: 0, y: 0, z: 0, h: 0, climb: 0, can: false, m: null, wait: 20, n: 0, t: 0 };
  function deliver(g: Courier, dt: number) {
    for (const m of S.beers)
      if (m.drop > 0) {
        m.fall += 7 * dt;
        m.drop -= m.fall * dt;
        if (m.drop <= 0) {
          m.drop = 0;
          m.gone = 0;
          emit('plop', { m });
        }
      }
    const me = people[g.n % people.length]; // friends take turns having it land near them
    if (!g.on) {
      const m = S.beers.find(m => m.gone > 0 && !m.drop);
      if (S.t < 0 || !m || (g.wait -= dt) > 0) return;
      let best: number[] | null = null;
      for (let i = 0; i < 6; i++) {
        float(m);
        const d = Math.hypot(m.x - me.x, m.z - me.z);
        if (!best || d < best[2]) best = [m.x, m.z, d];
      } // not under your bow, but not across the lake either
      [m.x, m.z] = best!;
      m.gone = 1e9;
      const a = Q() * TAU;
      Object.assign(g, {
        on: true,
        m,
        x: m.x + Math.sin(a) * 95,
        y: 12,
        z: m.z - Math.cos(a) * 95,
        h: wrap(a + Math.PI),
        can: true,
        t: 0,
      });
      emit('delivery', { m });
      return;
    }
    if (g.can && g.m) {
      const dx = g.m.x - g.x;
      const dz = g.m.z - g.z;
      const d = Math.hypot(dx, dz) || 0.01;
      const k = Math.min(d, 15 * dt);
      g.h = Math.atan2(dx, -dz);
      g.x += (dx / d) * k;
      g.z += (dz / d) * k;
      g.climb = -1;
      g.y = 6 + Math.min(1, d / 95) * 6;
      if (d < 0.3) {
        g.can = false;
        g.m.drop = 5;
        g.m.fall = 0;
        g.t = 7;
      }
    } else {
      g.climb = 2;
      g.y += 1.5 * dt;
      g.h = wrap(g.h + 0.25 * dt);
      g.x += Math.sin(g.h) * 15 * dt;
      g.z -= Math.cos(g.h) * 15 * dt;
      if ((g.t -= dt) <= 0) {
        g.on = false;
        g.wait = 20 + 12 * ++g.n;
      }
    }
  }
  S.price = b => Math.max(1, Math.ceil((b.owe - Math.abs(b.spun)) / 360 - 0.02)); // one beer for each spin still to do
  S.bribe = b => !S.kids && pay(b); // lunch sends itself
  const pay = (b: Boat) => {
    if (!(b.owe > 0) || b.held || !b.sorry || !b.beer) return false; // an apology to a duck cannot be bought
    const need = S.price(b);
    const n = Math.min(need, b.beer);
    const all = n === need;
    b.beer -= n;
    if (all) {
      b.owe = 0;
      b.spun = 0;
      b.rate *= 0.3;
      b.cool = S.t + 4;
    } else b.owe -= 360 * n;
    if (S.kids) {
      b.held = 360 * n;
      launch(b, n);
      emit('sent', { b, n, all });
    } else emit('bribe', { b, n, all });
    return true;
  };

  // Kid friendly: lunch goes to the committee on a toy sailboat. It sets off by itself as soon as somebody owes a spin and has said sorry,
  // and the penalty waits until it gets there. The seagull can eat it on the
  // way, and any other boat can run it over. Then the penalty is back, and the spins have to be done.
  S.skiffs = S.kids ? S.boats.map(by => ({ on: false, by, x: 0, z: 0, h: 0, v: 0, n: 0, t: 0, tack: 1 })) : [];
  const bar = COURSE.barge;
  function launch(b: Boat, n: number) {
    const s = S.skiffs.find(s => s.by === b)!;
    const at = Math.atan2(bar.x - b.x, -(bar.z - b.z));
    const side = wrap(at - b.h) < 0 ? -1 : 1; // off the stern, on the side it is going to
    const x = b.x - Math.sin(b.h) * 2.8 + Math.cos(b.h) * side * 2.2;
    const z = b.z + Math.cos(b.h) * 2.8 + Math.sin(b.h) * side * 2.2;
    const t = clamp(Math.hypot(bar.x - x, bar.z - z) / 11, 7, 17); // never long to wait, however far it is
    Object.assign(s, { on: true, x, z, h: at, v: b.v, n, t, tack: Math.sin(at - S.windDir) < 0 ? -1 : 1 });
  }
  /** The lunch is lost, so the penalty is back. True when there was still one to come back. */
  const sink = (s: Skiff) => {
    const b = s.by;
    const owed = b.held > 0;
    s.on = false;
    if (owed) {
      if (!b.owe) b.spun = 0;
      b.owe = Math.min(most(b), b.owe + b.held);
      b.held = 0;
      b.unfed = true;
    }
    return owed;
  };
  function ferry(s: Skiff, dt: number) {
    if (!s.on) return;
    s.t -= dt;
    const dx = bar.x - s.x;
    const dz = bar.z - s.z;
    const d = Math.hypot(dx, dz);
    if (d < bar.wide + 2.6) {
      s.on = false;
      s.by.held = 0;
      emit('bribe', { b: s.by, n: s.n, all: !s.by.owe });
      return;
    }
    let want = Math.atan2(dx, -dz);
    const off = wrap(want - S.windDir);
    const beat = Math.abs(off) < 42 * D; // a toy can't sail into the wind either
    if (beat) {
      if (off * s.tack < -22 * D) s.tack = -s.tack;
      want = S.windDir + s.tack * 45 * D;
    }
    s.v += clamp(clamp(d / Math.max(s.t, 1.2), 5, 20) * (beat ? 1.35 : 1) - s.v, -12 * dt, 12 * dt);
    s.h = wrap(s.h + clamp(wrap(want - s.h), -2.6 * dt, 2.6 * dt));
    s.x += Math.sin(s.h) * s.v * dt;
    s.z -= Math.cos(s.h) * s.v * dt;
    for (const b of S.boats) {
      const ex = s.x - b.x;
      const ez = s.z - b.z;
      const q = Math.hypot(ex, ez) || 0.01;
      const gap = b === s.by ? 3 : 2.6;
      if (q > gap) continue;
      if (b === s.by || b.finish || Math.hypot(s.x - s.by.x, s.z - s.by.z) < 8) {
        // it slips past its own boat, anyone who has finished, and whoever is still alongside after a bump
        s.x = b.x + (ex / q) * gap;
        s.z = b.z + (ez / q) * gap;
        continue;
      }
      for (let i = 0; i < s.n; i++) {
        // thrown clear of whoever hit it, so that anyone nearby can get there first
        const m = S.beers.find(m => m.spare && m.gone > 0);
        if (!m) break;
        const a = Math.atan2(ex, ez) + (i ? 0.7 : 0);
        Object.assign(m, { x: s.x + Math.sin(a) * 9, z: s.z + Math.cos(a) * 9, gone: 0 });
      }
      emit('spilled', { b: s.by, o: b, owed: sink(s) });
      return;
    }
  }

  // After any contact both boats get clear of each other first. Nobody's spin starts, or counts, until there is water between them.
  const part = (a: Boat, b: Boat) => {
    for (const [p, o] of [
      [a, b],
      [b, a],
    ]) {
      p.part = o;
      p.partEnd = S.t + 4.5;
      p.partH = p.h;
    }
  };
  S.clearRudder = b => {
    const o = b.part!;
    const at = wrap(Math.atan2(o.x - b.x, -(o.z - b.z)) - b.h);
    const way = at > 0 ? -1 : 1;
    let want = b.partH + way * (Math.abs(at) < 2.2 ? 35 : 0) * D;
    if (Math.abs(wrap(want - S.windDir)) < 42 * D) want = b.partH; // not into the wind, where the boat would stop
    return clamp(wrap(want - b.h) * 2.6, -1, 1);
  };
  function drift(b: Boat, dt: number) {
    const o = b.part;
    if (!o) return;
    const dx = b.x - o.x;
    const dz = b.z - o.z;
    const d = Math.hypot(dx, dz) || 0.01;
    if (d > T.clear || S.t > b.partEnd) {
      b.part = null;
      b.partRest = S.t + 3;
      return;
    }
    const k = (2.4 * clamp((T.clear + 2 - d) / 5, 0.3, 1) * dt) / d;
    b.x += dx * k;
    b.z += dz * k;
    if (-(dx * Math.sin(b.h) - dz * Math.cos(b.h)) / d > 0.4) b.v *= 1 - Math.min(0.9, 2.6 * dt); // the other boat is in front: stop pushing into it
  }

  // Spinnaker: a big extra sail for when the wind is behind. Fast, but it has to come down before the boat turns back towards the wind.
  S.canHoist = b =>
    b.started && !b.finish && !(b.owe > 0) && !b.part && !b.wet && !b.flat && !(b.broke > 0) && b.twa > 102;
  S.hoist = (b, on) => {
    if (on === b.kiteOn || (on && !S.canHoist(b))) return false;
    b.kiteOn = on;
    b.kiteT = S.t;
    emit(on ? 'hoist' : 'drop', { b });
    return true;
  };
  const soak = (b: Boat) => {
    if (b.kite > 0.3) {
      b.wet = 9;
      emit('shrimp', { b });
    }
    b.kiteOn = false;
    b.kite = b.fill = b.strain = 0;
  };
  function kiteFly(b: Boat, dt: number, jibed: boolean) {
    // returns how much it changes the boat's speed
    if (b.kiteOn && (b.owe > 0 || b.finish)) b.kiteOn = false; // nobody can spin with it up
    // The two front sails take turns. Going up: the spinnaker first, and once it fills the jib comes down. Coming down: the jib goes back up first.
    b.jib = clamp(b.jib + (b.kiteOn && b.kite === 1 && (b.fill > 0.6 || b.jib < 1) ? -dt : dt / 0.9), 0, 1);
    if (b.wet > 0) {
      b.wet = Math.max(0, b.wet - dt);
      return 0.35;
    }
    if (!b.kiteOn && !b.kite) return 1;
    b.kite = clamp(b.kite + (b.kiteOn ? dt / 1.8 : b.jib < 1 ? 0 : -dt / 1.3), 0, 1);
    if (jibed) b.fill = Math.min(b.fill, 0.1);
    const was = b.fill;
    b.fill = clamp(b.fill + (b.kite > 0.95 && b.twa > 102 ? dt / 1.1 : -dt * 2.5), 0, 1);
    if (was < 1 && b.fill === 1 && !b.flew) {
      b.flew = true;
      emit('full', { b });
    }
    if (!b.kite) b.flew = false;
    b.strain = b.kiteOn && b.twa < 94 && b.kite > 0.3 ? b.strain + dt : Math.max(0, b.strain - dt * 2);
    if (b.strain > 3.5) {
      soak(b);
      return 0.5;
    }
    return 1 + T.kite * b.fill - (b.twa < 94 ? 0.4 * b.kite : 0);
  }
  // Roll tack: start the turn gently, then steer hard as the bow passes through the wind. The crew rocks the boat and that pushes it along.
  const pastWind = (b: Boat, way: number) => (wrap(b.h - S.windDir) / D) * way; // degrees the bow has turned past the wind, below zero before
  const turning = (b: Boat, way: number) =>
    S.level === 'advanced' &&
    b.tackV > 1 &&
    b.twa < T.noGo &&
    (b.side !== way || S.t < b.tackEnd) && // not one that came close to the wind and is turning back
    !(b.owe > 0 || b.finish || b.hold || b.part || b.flat > 0 || b.kite > 0 || b.wet > 0);
  /** The side it is turning onto: the other one, until the sail has crossed. */
  const onto = (b: Boat) => (S.t < b.tackEnd ? b.side : -b.side);
  // It still counts when the tiller has been let go and the boat has nearly stopped turning, but not when it turns back
  S.canRoll = b => b.v > 0.7 && turning(b, onto(b)) && b.rate * onto(b) > -5 * D && pastWind(b, onto(b)) < 20;
  S.rollNow = b => S.canRoll(b) && b.soft >= SOFT && rollWorth(pastWind(b, onto(b))) === 1;
  function swing(b: Boat, dt: number) {
    if (!b.human || b.robot) return;
    if (b.twa >= T.noGo) b.soft = 0;
    else if (Math.abs(b.rudder) < 0.6) b.soft += dt;
    if (Math.abs(b.rudder) < 0.85 || !b.soft) return;
    const way = Math.sign(b.rudder);
    const at = pastWind(b, way);
    const push = rollWorth(at) * T.roll;
    const gentle = b.soft >= SOFT;
    b.soft = 0;
    if (!gentle || !push || !turning(b, way)) return;
    Object.assign(b, { push, rollT: S.t, rollTo: way, rollAt: at, rollV: b.tackV, tackV: 0 }); // one roll for each turn
    emit('roll', { b });
  }
  function crew(b: Boat) {
    // when the computer boats put it up and take it down
    const leg = b.leg % 3;
    const m = COURSE.marks[leg];
    const far = Math.hypot(m.x - b.x, m.z - b.z);
    const down = b.leg < 3 * T.laps && leg > 0;
    if (b.kiteLeg !== b.leg) {
      b.kiteLeg = b.leg;
      b.keenKite = b.robot || Q() < (keen ? 0.95 : 0.65);
      b.oops = b.ai && Q() < 0.1;
    }
    if (!b.kiteOn) {
      if (down && b.keenKite && b.twa > 114 && far > 45 && S.t - b.kiteT > 3) S.hoist(b, true);
    } else if (!b.oops && (!down || (leg === 2 && far < 31) || b.twa < 99)) S.hoist(b, false);
  }

  // Defending: on the way up to the top buoy, a computer boat that is ahead of a person stays straight upwind of them and copies their turns.
  // It decides as soon as their bow swings up to the wind, so starting a turn and then turning back fools it. It also needs a breath between turns,
  // so two quick ones leave it on the wrong side. Each person has at most one boat doing this to them.
  const upwind = (b: Boat) =>
    b.started && !b.finish && !b.owe && !b.part && !b.flat && !b.hold && b.leg < 3 * T.laps && b.leg % 3 === 0;
  /** Where o is from b: how far downwind, and how far b is to the right of it, looking upwind. */
  const below = (b: Boat, o: Boat) => {
    const ux = Math.sin(S.windDir);
    const uz = -Math.cos(S.windDir);
    const dx = b.x - o.x;
    const dz = b.z - o.z;
    return { down: dx * ux + dz * uz, right: dz * ux - dx * uz };
  };
  function defend(b: Boat) {
    if (S.level !== 'advanced' || S.free) return;
    const m = COURSE.marks[0];
    const fit = (o: Boat, near: number, far: number) => {
      const { down } = below(b, o);
      return (
        upwind(b) &&
        upwind(o) &&
        o.leg === b.leg &&
        !o.robot &&
        o.twa < 75 &&
        down > near &&
        down < far &&
        !S.plane.hot &&
        !(S.t < b.bail + 6 && b.bail) &&
        Math.hypot(m.x - b.x, m.z - b.z) > 42 &&
        // once it can nearly point at the buoy, getting there comes first
        Math.abs(wrap(Math.atan2(m.x - b.x, b.z - m.z) - S.windDir)) < 40 * D
      );
    };
    const drop = () => Object.assign(b, { foe: null, copyAt: 0, copied: 0 });
    if (!b.foe) {
      if (S.t < b.rested) return;
      const free = people.filter(o => {
        const { right } = below(b, o);
        return fit(o, 9, 38) && Math.abs(right) < (o.side === b.tack ? 20 : 7) && !S.boats.some(q => q.foe === o);
      });
      if (!free.length) return;
      b.foe = free.sort((p, q) => below(b, p).down - below(b, q).down)[0];
    }
    const o = b.foe;
    if (!fit(o, 5, 50)) return void drop();
    const now = o.side; // which way they are zigzagging, as in tack
    const off = Math.abs(below(b, o).right);
    const settled = o.twa > 33;
    // on the wrong side just after copying a turn, or too tired to copy another
    const late = S.t < b.lastTack + T.breath || b.copied >= T.copies;
    if ((now !== b.tack && settled && b.copied && late && S.t > b.lastTack + 1.2) || off > 30) {
      o.eluded = S.t;
      emit('eluded', { b: o, o: b });
      b.rested = S.t + T.sulk;
      return void drop();
    }
    const seen = o.twa < 28 && S.t > o.tackEnd ? -now : now;
    if (!b.copyAt && seen !== b.tack && b.copied < T.copies) {
      b.copyAt = Math.max(S.t + T.notice / b.skill, b.lastTack + T.breath);
      b.copyTo = seen;
    }
    if (b.copyAt && S.t >= b.copyAt) {
      b.tack = b.copyTo;
      b.lastTack = S.t;
      b.copyAt = 0;
      b.copied++;
    }
  }

  function pilot(b: Boat) {
    if (S.t < b.gun - 1.5) {
      b.rudder = 0;
      b.hold = true;
      return;
    }
    b.hold = false;
    if (b.part) {
      b.rudder = S.clearRudder(b);
      return;
    }
    if (b.owe > 0) {
      if (b.ai && !b.asked) {
        b.asked = true;
        if (b.beer >= S.price(b) && Q() < 0.5 && pay(b)) return;
      }
      b.rudder = 1;
      return;
    }
    b.asked = false;
    crew(b);
    const w = aim(b);
    if (b.started && b.leg < 3 * T.laps && !b.stage && Math.hypot(w.x - b.x, w.z - b.z) < 7) b.stage = 1;
    else if (b.stage) {
      const q = Math.hypot(w.x - b.x, w.z - b.z);
      if (q > 28 || q < 5) b.stage = 0;
    } // drifted off, or past the mark without rounding it: go round again
    const bearing = Math.atan2(w.x - b.x, -(w.z - b.z));
    const rb = wrap(bearing - S.windDir);
    const lim = 44 * D;
    let want = bearing;
    if (Math.abs(rb) < lim) {
      const off = b.x - w.x;
      if (
        S.t - b.lastTack > 7 &&
        ((!b.foe && off * b.tack > b.corridor) || (Math.sign(-rb) === b.tack && Math.abs(rb) > lim * 0.93))
      ) {
        b.tack *= -1;
        b.lastTack = S.t;
      }
      // a boat that defends sails a little wider or closer to the wind, to slide across until it is straight upwind
      const slide = b.foe && b.foe.side === b.tack ? clamp(-below(b, b.foe).right * b.tack * 1.2, -3, 13) : 0;
      want = S.windDir + b.tack * (45 + slide) * D;
    } else b.tack = Math.sign(rb) || 1;
    // Stuck, or taking far too long over one leg: sail away for a few seconds and have another go.
    if (b.leg !== b.wasLeg) {
      b.wasLeg = b.leg;
      b.legT = S.t;
    }
    b.slow = b.v < 0.9 ? (b.slow || 0) + 1 / 60 : 0;
    if (S.t > (b.bail || 0) + 20 && (b.slow > 3 || S.t - b.legT > 140)) {
      b.bail = S.t;
      b.stage = 0;
    }
    if (b.bail && S.t < b.bail + 6) want = S.windDir + b.tack * 115 * D;
    let dodge = 0;
    const avoid = (x: number, z: number, reach: number, force: number, out = false) => {
      const dx = x - b.x;
      const dz = z - b.z;
      const d = Math.hypot(dx, dz);
      if (d > reach || d < 0.1) return;
      const rel = wrap(Math.atan2(dx, -dz) - b.h);
      if (Math.abs(rel) > 1.1) return;
      dodge -= (rel >= 0 && !out ? 1 : -1) * force * (1 - d / reach);
    };
    for (const d of S.ducks) if (!d.fly) avoid(d.x, d.z, 20, 1.7);
    for (const g of S.gangs) avoid(g.x, g.z, 17 + 3 * g.size, 1.7 + 0.2 * g.size); // go round a group, never through it
    const g = S.guest;
    if (g && g.on && g.reach) {
      if (g.near) {
        const [, x, z] = g.near(b);
        avoid(x, z, g.reach, 2);
      } else avoid(g.x, g.z, g.reach, 1.8);
    } // whoever is visiting tonight
    const pl = S.plane;
    if (pl.mode === 'taxi' || pl.mode === 'out' || pl.mode === 'wait') avoid(pl.x, pl.z, 30, 1.8);
    if (pl.hot && b.x > LANE.x - LANE.half - 12 && b.x < LANE.x + LANE.half + 12) {
      if (b.tack > 0 && S.t - b.lastTack > 2) {
        b.tack = -1;
        b.lastTack = S.t;
      }
      want = S.windDir - 75 * D;
    } // lights on: leave the lane
    for (const o of S.boats)
      if (o !== b) {
        const w = S.duty(b, o);
        if (w.give === b) avoid(o.x, o.z, 16, 1.6, w.rule === 18);
        else avoid(o.x, o.z, 7, 1.1);
      } // with right of way, only dodge at the last moment
    for (const m of COURSE.marks) avoid(m.x, m.z, 9, 1.2);
    {
      const c = COURSE.barge;
      const ux = Math.sin(c.h);
      const uz = -Math.cos(c.h);
      const k = clamp((b.x - c.x) * ux + (b.z - c.z) * uz, -c.half, c.half); // and round the committee boat: pick the side that is less of a detour, unless that is into the wind
      const x = c.x + ux * k;
      const z = c.z + uz * k;
      const d = Math.hypot(x - b.x, z - b.z);
      const to = Math.atan2(x - b.x, -(z - b.z));
      const half = Math.asin(Math.min(1, (c.wide + 1.6) / d));
      const off = wrap(want - to);
      if (d < 26 && Math.abs(off) < half && Math.hypot(w.x - b.x, w.z - b.z) > d) {
        const ways = [1, -1]
          .map(s => ({
            h: wrap(to + s * half),
            cost:
              Math.abs(wrap(to + s * half - want)) +
              (Math.abs(wrap(to + s * half - S.windDir)) < 42 * D ? 3 : 0) +
              (b.round === s && S.t < b.roundT ? -1 : 0),
            s,
          }))
          .sort((p, q) => p.cost - q.cost);
        want = ways[0].h;
        b.round = ways[0].s;
        b.roundT = S.t + 4;
        if (Math.abs(wrap(want - S.windDir)) < 80 * D) {
          b.tack = Math.sign(wrap(want - S.windDir)) || 1;
          b.lastTack = S.t;
        }
      }
    }
    b.rudder = clamp(wrap(want + clamp(dodge, -1.2, 1.2) - b.h) * 2.6, -1, 1);
    if (S.free && b.ai) evade(b);
  }

  // Fowl Play: they have seen you coming. Turn whichever way leaves the most room, and hold it for a moment so they don't dither.
  function evade(b: Boat) {
    const far = (y: Boat) => Math.hypot(y.x - b.x, y.z - b.z);
    const [y] = people.filter((y, i) => !y.finish && !b.got[i]).sort((p, q) => far(p) - far(q));
    if (!y) return;
    const p = S.approach(b, y);
    b.panic = p.now < 50 && p.t > 0 && p.gap < 15 ? S.t + 2 : b.panic; // a fright makes them quick
    if (p.now < 50 && p.t > 0 && p.t < 9 && p.gap < 15 && S.t > b.dodgeT) {
      const rel = wrap(b.h - S.windDir);
      const pick = [-75, -45, 45, 75]
        .filter(q => Math.abs(wrap(rel + q * D)) > 42 * D)
        .sort((m, n) => S.approach(b, y, n * D).gap - S.approach(b, y, m * D).gap)[0];
      if (pick) {
        b.dodgeH = wrap(b.h + pick * D);
        b.dodgeT = S.t + (p.now < 15 ? 0.9 : 1.6);
      }
    }
    if (S.t < b.dodgeT) b.rudder = clamp(wrap(b.dodgeH - b.h) * 2.6, -1, 1);
  }

  /** Kid help: a little rudder away from the wind, for a boat that is stuck pointing into it with nobody turning it. */
  function nudge(b: Boat) {
    if (!helped(b)) return 0;
    // a tack that is still swinging round carries on to the other side
    const way = Math.abs(b.rate) > 6 * D ? b.rate : wrap(b.h - S.windDir) || b.side;
    return Math.sign(way) * 0.6 * clamp((43 - b.twa) / 8, 0, 1);
  }
  function move(b: Boat, dt: number) {
    robbed(b, dt);
    b.wind = S.windAt(b.x, b.z) * (1 - b.shade);
    let jibed = false;
    const rel = wrap(b.h - S.windDir);
    const deg = Math.abs(rel) / D;
    b.twa = deg;
    if (deg > 4 && deg < 176) {
      const s = Math.sign(rel);
      if (s !== b.side) {
        if (deg < 90) b.tackEnd = S.t + 4;
        else jibed = true;
      }
      b.side = s;
    }
    if (deg >= T.noGo) b.tackEnd = -99; // tacking lasts from head to wind until the boat is sailing again
    // +1 = wind from the left (port tack)
    const want = b.auto ? bestBoom(deg) : 6 + b.sheet * 78;
    b.boom += clamp(want - b.boom, -70 * dt, 70 * dt);
    if (b.auto) b.sheet = clamp((b.boom - 6) / 78, 0, 1);
    // A gust loads the boat up. Easing the sail or pointing closer to the wind spills it; do neither and she goes over.
    b.puff = b.dry || b.finish ? 0 : inPuff(b.x, b.z);
    const slack = b.auto ? 0 : clamp((b.boom - bestBoom(deg)) / 20, 0, 1);
    b.ease +=
      ((b.ai ? (b.puff > 1 && !b.clumsy ? 1 : 0) : b.robot ? (b.puff > 1 ? 1 : 0) : Math.max(b.easing ? 1 : 0, slack)) -
        b.ease) *
      Math.min(1, dt * 5);
    b.power = trimPower(b.boom, deg) * (b.auto && b.human ? T.autoTrim : 1) * (1 - 0.3 * b.ease * (b.auto ? 1 : 0));
    b.load =
      b.flat > 0
        ? 0
        : b.puff *
          clamp((deg - 30) / 16, 0, 1) *
          (deg > 130 ? Math.max(clamp(1 - (deg - 130) / 45, 0.2, 1), b.fill) : 1) *
          (1 + 0.2 * b.fill) *
          (1 - 0.85 * b.ease);
    b.tip = b.flat > 0 ? 0 : clamp(b.tip + (b.load > 2.2 ? (b.load - 2.2) * (keen ? 0.175 : 0.17) : -0.9) * dt, 0, 1);
    if (b.tip >= 1) {
      b.flat = 2.4;
      b.tip = 0;
      b.dry = 1;
      soak(b);
      emit('flat', { b });
    }
    if (b.flat > 0) {
      b.flat = Math.max(0, b.flat - dt);
      b.v *= 1 - 1.6 * dt;
    }
    if (b.dry && !puff.on) b.dry = 0;
    if (b.broke > 0 && !b.flat && (b.broke -= dt) <= 0) {
      b.broke = 0;
      emit('mended', { b });
    }
    if (b.flung) {
      const k = Math.exp(-1.3 * dt);
      b.x += b.flung.x * dt;
      b.z += b.flung.z * dt;
      b.h = wrap(b.h + b.twirl * dt);
      b.flung.x *= k;
      b.flung.z *= k;
      b.twirl *= k;
      if (Math.hypot(b.flung.x, b.flung.z) < 0.4) b.flung = null;
    }
    let goal =
      b.hold || b.flat > 0
        ? 0
        : polar(deg, b.wind) *
          0.5144 *
          T.speedUp *
          b.power *
          b.skill *
          (b.panic > S.t ? 1.4 : 1) *
          kiteFly(b, dt, jibed) *
          (b.broke > 0 ? 0.5 : 1); // half speed on a torn sail
    if (b.finish) goal *= 0.5;
    goal *= 1 - T.mob * b.mob;
    b.v += ((goal - b.v) * dt) / (goal > b.v ? T.gain : T.lose);
    const grip = 0.42 + 0.58 * clamp(b.v / 2.5, 0, 1); // some steering even when stopped, so nobody gets stuck
    b.rate +=
      (-b.side * b.tip * 11 * D +
        (b.flat > 0 ? 0 : b.rudder + nudge(b)) *
          T.turn *
          D *
          grip *
          (b.owe > 0 && !b.part && b.sorry && Math.abs(b.rudder) > 0.6 ? T.spin : b.panic > S.t ? 1.8 : 1) -
        b.rate) *
      Math.min(1, dt * 5);
    b.h = wrap(b.h + b.rate * dt);
    b.v *= 1 - Math.min(0.9, Math.abs(b.rate) * T.turnDrag * dt);
    if (deg >= T.noGo) b.tackV = b.v;
    swing(b, dt);
    if (b.push > 0) {
      // Real racing rules let the crew roll the boat as long as it comes out no faster than it went in, so that's the limit here
      const k = b.side === b.rollTo ? clamp(b.rollV - b.v, 0, Math.min(b.push, 4 * dt)) : 0;
      b.v += k;
      b.push = S.t > b.rollT + 2.5 || b.owe > 0 ? 0 : b.push - k;
    }
    const px = b.x;
    const pz = b.z;
    b.x += Math.sin(b.h) * b.v * dt;
    b.z -= Math.cos(b.h) * b.v * dt;
    const lean =
      deg < 20 ? 0 : clamp(Math.sin(clamp(deg, 0, 180) * D) * b.wind * 1.9 * b.power * clamp(b.v / 3, 0.3, 1), 0, 27);
    const rocked = S.t - b.rollT; // over onto the new side, then the crew climbs across and pulls it flat
    if (rocked < 1.3 && !b.flat) b.heel += (b.rollTo * (rocked < 0.6 ? 34 : -4) - b.heel) * Math.min(1, dt * 6);
    else
      b.heel += ((b.flat > 0.7 ? 72 : lean + b.tip * 28) * b.side - b.heel) * Math.min(1, dt * (b.flat > 0 ? 5 : 2.5));

    const r = Math.hypot(b.x, b.z - 10);
    const bank = edge(b.x, b.z);
    const lim = shore(b.x, b.z) - bank.out;
    if (r > lim) {
      const k = lim / r;
      b.x *= k;
      b.z = 10 + (b.z - 10) * k;
      b.v *= 1 - 2.5 * dt;
      if (S.t - b.aground > 4) emit('aground', { b, what: bank.what });
      b.aground = S.t;
    }

    // Penalty turns: only one continuous spin in one direction counts.
    if (b.owe > 0 && !b.part) {
      if (Math.abs(b.rate) < 6 * D) {
        b.still += dt;
        if (b.still > 1.5) b.spun = 0;
      } else {
        b.still = 0;
        b.spun += (b.rate * dt) / D;
      }
      if (Math.abs(b.spun) >= b.owe && b.sorry) {
        b.owe = 0;
        b.spun = 0;
        b.rate *= 0.3;
        b.cool = S.t + 4;
        emit('cleared', { b });
      }
    }
    track(b, px, pz);
  }

  function track(b: Boat, px: number, pz: number) {
    if (loose(b)) return;
    const inside = b.x > L.x0 && b.x < L.x1;
    const up = pz >= L.z && b.z < L.z;
    if (!b.started) {
      if (b.z > L.z) b.below = true;
      if (S.t < b.gun) {
        if (b.z < L.z) {
          if (b.below && b.human) emit('early', { b });
          b.below = false;
        }
        return;
      }
      if (up && inside && b.below) {
        b.started = true;
        emit('started', { b });
      }
      return;
    }
    if (b.finish) return;
    if (b.leg < 3 * T.laps) {
      const m = COURSE.marks[b.leg % 3];
      const [ox, oz] = m.out;
      const s0 = ox * (pz - m.z) - oz * (px - m.x);
      const s1 = ox * (b.z - m.z) - oz * (b.x - m.x);
      const along = ox * (b.x - m.x) + oz * (b.z - m.z);
      if (along > 0 && along < 90) {
        if (s0 > 0 && s1 <= 0) {
          b.leg++;
          if (S.free && b.leg >= 3 * T.laps) b.leg -= 3;
          b.stage = 0;
          emit('mark', { b, m });
        } else if (s0 < 0 && s1 >= 0 && along < 45) emit('wrongway', { b, m });
      }
    } else if (up && inside && !b.crossed) {
      b.crossed = true;
      if (b.owe > 0 || b.held) emit('owing', { b });
    }
    if (b.crossed && b.owe <= 0 && !b.held) {
      b.finish = S.t;
      S.results.push(b);
      b.place = S.results.length;
      emit('finish', { b });
    }
  }

  const close: Record<number, Duty | null> = {};
  const touching = new Set<number>();
  const AGAIN = 5; // Fowl Play: seconds before hitting the same friend scores again
  S.got = (by, b) => b.got[people.indexOf(by)] || 0;
  // How far apart two hulls are, each taken as a line from near its bow to near its stern, and which way b lies from a.
  function hulls(a: Boat, b: Boat) {
    const ends = (o: Boat): [Pair, Pair] => {
      const x = Math.sin(o.h) * 2.5;
      const z = -Math.cos(o.h) * 2.5;
      return [
        [o.x - x, o.z - z],
        [o.x + x, o.z + z],
      ];
    };
    const A = ends(a);
    const B = ends(b);
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz) || 0.01;
    const side = (o: Pair, p: Pair, q: Pair) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0]);
    if (side(...A, B[0]) * side(...A, B[1]) < 0 && side(...B, A[0]) * side(...B, A[1]) < 0)
      return { d: 0, x: dx / d, z: dz / d }; // one is right across the other
    let best = { d: Infinity, x: 0, z: 0 };
    const near = (p: Pair, [u, v]: [Pair, Pair], k: number) => {
      const x = v[0] - u[0];
      const z = v[1] - u[1];
      const t = clamp(((p[0] - u[0]) * x + (p[1] - u[1]) * z) / (x * x + z * z), 0, 1);
      const nx = (u[0] + x * t - p[0]) * k;
      const nz = (u[1] + z * t - p[1]) * k;
      const e = Math.hypot(nx, nz);
      if (e < best.d) best = { d: e, x: nx / (e || 1), z: nz / (e || 1) };
    };
    for (const p of A) near(p, B, 1);
    for (const p of B) near(p, A, -1);
    if (best.d < 0.05) {
      best.x = dx / d;
      best.z = dz / d;
    }
    return best;
  }
  function meet(dt: number) {
    const B = S.boats;
    for (let i = 0; i < B.length; i++)
      for (let j = i + 1; j < B.length; j++) {
        const a = B[i];
        const b = B[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz) || 0.01;
        if (S.free && a.human) {
          // Fowl Play: each computer boat scores once for each person, whoever had right of way and whoever ran into whom. A friend scores again and again, for whoever was sailing into the other faster. Judged on the hulls themselves, bow to stern, so what looks like a hit is one. Any touch knocks it clear.
          const pair = i * 9 + j;
          if (d > 9) {
            touching.delete(pair);
            continue;
          }
          const g = hulls(a, b);
          const gap = g.d;
          if (gap > 2.2) {
            if (gap > 2.9) touching.delete(pair);
            continue;
          }
          const p = (2.2 - gap) / 2;
          const into = (o: Boat) => (Math.sin(o.h) * g.x - Math.cos(o.h) * g.z) * o.v;
          const theirs = b.human && -into(b) > into(a); // the friend did the ramming
          const shut =
            (Math.sin(a.h) * a.v - Math.sin(b.h) * b.v) * g.x - (Math.cos(a.h) * a.v - Math.cos(b.h) * b.v) * g.z;
          const hard = shut > T.crash;
          a.x -= g.x * p;
          a.z -= g.z * p;
          b.x += g.x * p;
          b.z += g.z * p;
          a.v *= 1 - 1.2 * dt;
          b.v *= 1 - 1.2 * dt;
          if (S.t > 0 && !a.finish && !touching.has(pair)) {
            touching.add(pair);
            const by = theirs ? b : a;
            const o = theirs ? a : b;
            const k = (hard ? 8 : 5) * (theirs ? -1 : 1);
            o.flung = { x: g.x * k, z: g.z * k };
            o.twirl = 0;
            if (by.robot) continue;
            const n = people.indexOf(by);
            const last = o.got[n];
            if (last && !o.human) {
              if (S.t - last > 3)
                emit('again', { b: by, o }); /* bouncing off the same boat twice in one hit isn't worth a telling-off */
            } else if (!last || S.t - last > AGAIN) {
              o.got[n] = Math.max(S.t, 0.01);
              emit('bump', { a, b, fault: by, rule: S.duty(a, b).rule, hard, shut });
            }
          }
          continue;
        }
        // Too close for comfort: a computer boat that should have kept clear, passed within a couple of metres and did not touch, still broke the rule.
        const key = i * 9 + j;
        const shut =
          ((Math.sin(a.h) * a.v - Math.sin(b.h) * b.v) * dx - (Math.cos(a.h) * a.v - Math.cos(b.h) * b.v) * dz) / d;
        const buoy = () => COURSE.marks.some(m => Math.hypot(m.x - a.x, m.z - a.z) < ZONE);
        const free = !(a.cool > S.t || b.cool > S.t || a.owe || b.owe || a.finish || b.finish || S.t < 0);
        if (d < T.bump + 1.8 && d > T.bump && !close[key] && shut > 1.2 && free && !buoy()) {
          const w = S.duty(a, b);
          if (w.give.ai && Math.abs(w.stand.rudder) < 0.35 && S.t > w.stand.tackEnd) close[key] = w;
        } else if (close[key] && d > T.bump + 2.6) {
          const w = close[key];
          close[key] = null;
          if (free) {
            w.give.owe = 360;
            w.give.spun = 0;
            w.give.cool = S.t + 6;
            part(a, b);
            emit('cut', { b: w.give, o: w.stand, rule: w.rule });
          }
        }
        if (d > T.bump) continue;
        close[key] = null;
        const p = (T.bump - d) / 2 / d;
        a.x -= dx * p;
        a.z -= dz * p;
        b.x += dx * p;
        b.z += dz * p;
        a.v *= 1 - 1.2 * dt;
        b.v *= 1 - 1.2 * dt;
        if (S.t > 0 && !a.part && !b.part && !(a.partRest > S.t) && !(b.partRest > S.t)) part(a, b);
        if (a.cool > S.t || b.cool > S.t || a.owe || b.owe || a.finish || b.finish || S.t < 0) continue;
        if (S.t > 0) part(a, b);
        a.cool = b.cool = S.t + 6;
        // At the buoys a boat that should have left room is at fault, and so is port against starboard at the top one. Any other contact there is nobody's fault.
        const m = COURSE.marks.findIndex(m => Math.hypot(m.x - a.x, m.z - a.z) < ZONE);
        const duty = S.duty(a, b);
        const f = m < 0 || duty.rule === 18 || (m === 0 && duty.rule === 10) ? duty.give : null;
        const hard = shut > T.crash;
        if (f) {
          f.owe = hard ? most(f) : 360;
          f.spun = 0;
        } // a proper crash costs double
        emit('bump', { a, b, fault: f, rule: duty.rule, hard, shut });
      }
    for (const b of B)
      for (const m of COURSE.marks) {
        const dx = b.x - m.x;
        const dz = b.z - m.z;
        const d = Math.hypot(dx, dz) || 0.01;
        if (d < 2.6) {
          b.x = m.x + (dx / d) * 2.6;
          b.z = m.z + (dz / d) * 2.6;
          b.v *= 1 - 2 * dt;
        }
      }
    for (const b of B) {
      // the committee boat is solid. Bumping it costs nothing: they were not looking.
      const c = COURSE.barge;
      const ux = Math.sin(c.h);
      const uz = -Math.cos(c.h);
      const dx = b.x - c.x;
      const dz = b.z - c.z;
      const k = clamp(dx * ux + dz * uz, -c.half, c.half);
      const ex = dx - ux * k;
      const ez = dz - uz * k;
      const d = Math.hypot(ex, ez) || 0.01;
      if (d < c.wide) {
        b.x += (ex / d) * (c.wide - d);
        b.z += (ez / d) * (c.wide - d);
        b.v *= 1 - 2 * dt;
      }
    }
    for (const d of S.ducks) {
      d.near = 0;
      if (d.fly || d.cool > S.t || d.snack?.on) continue;
      for (const b of B) {
        if (b.finish || b.hold) continue;
        const q = Math.hypot(b.x - d.x, b.z - d.z);
        if (b.you && q < T.duckWarn) d.near = 1 - q / T.duckWarn;
        if (q > T.duckScare) continue;
        const a = Math.atan2(d.x - b.x, d.z - b.z) + (R() - 0.5);
        d.fly = d.len = 2.6;
        const by = d.snack?.by ?? null;
        d.snack = null; // too upset to eat
        d.mode = 'hop';
        d.radar = 0;
        d.fx = d.x;
        d.fz = d.z;
        d.tx = d.x + Math.sin(a) * 32;
        d.tz = d.z + Math.cos(a) * 32;
        d.h = Math.atan2(d.tx - d.x, -(d.tz - d.z));
        b.owe = Math.max(b.owe, most(b));
        b.spun = 0;
        if (b.human) {
          b.sorry = false;
          b.victim = 'duck';
        }
        emit('duck', { b, d, by });
        break;
      }
    }
  }

  // Paddle boarders wander, stop for a rest, and fall in if a boat comes too close.
  function board(p: Boarder, dt: number) {
    p.near = 0;
    if (p.kx || p.kz) {
      p.x += p.kx * dt;
      p.z += p.kz * dt;
      const k = Math.exp(-2.2 * dt);
      p.kx *= k;
      p.kz *= k;
      if (Math.abs(p.kx) + Math.abs(p.kz) < 0.05) p.kx = p.kz = 0;
    }
    if (p.swim > 0) {
      p.swim -= dt;
      p.v = 0;
      if (p.swim <= 0) p.cool = S.t + (S.free ? 0.5 : 6);
      return;
    }
    const g = p.gang;
    const lead = g.mates[0];
    if (p === lead) {
      g.x = g.mates.reduce((a, q) => a + q.x, 0) / g.size;
      g.z = g.mates.reduce((a, q) => a + q.z, 0) / g.size;
    }
    if (p !== lead) {
      // friends keep station beside and just behind the leader
      const tx = lead.x + Math.cos(lead.h) * p.side - Math.sin(lead.h) * p.back;
      const tz = lead.z + Math.sin(lead.h) * p.side + Math.cos(lead.h) * p.back;
      const off = Math.hypot(tx - p.x, tz - p.z);
      const way = off > 1.2 ? Math.atan2(tx - p.x, -(tz - p.z)) : lead.h;
      const bad = wrap(way - p.h);
      p.v +=
        ((off > 1.2 ? Math.min(1.7, 0.5 + off * 0.4) * (Math.abs(bad) < 1.2 ? 1 : 0.35) : lead.v) - p.v) * dt * 1.5;
      p.h = wrap(p.h + clamp(bad, -0.8, 0.8) * dt);
      for (const q of g.mates)
        if (q !== p) {
          const dx = p.x - q.x;
          const dz = p.z - q.z;
          const d = Math.hypot(dx, dz) || 0.1;
          if (d < 2.1) {
            p.x += (dx / d) * (2.1 - d) * dt * 3;
            p.z += (dz / d) * (2.1 - d) * dt * 3;
          }
        }
    } else if (g.mates.some(q => q.swim > 0)) {
      p.v -= p.v * dt;
      p.rest = Math.max(p.rest || 0, 0.5);
    } // wait for whoever fell in
    else {
      if (!p.to || Math.hypot(p.to[0] - p.x, p.to[1] - p.z) < 3) {
        const a = R() * TAU;
        const r = 6 + R() * 20;
        p.to = [p.hx + Math.sin(a) * r, p.hz + Math.cos(a) * r];
        p.rest = R() * 5;
      }
      p.rest -= dt;
      const goal = p.rest > 0 ? 0 : 1.1;
      p.v += (goal - p.v) * dt;
      p.h = wrap(p.h + clamp(wrap(Math.atan2(p.to[0] - p.x, -(p.to[1] - p.z)) - p.h), -0.7, 0.7) * dt);
    }
    p.x += Math.sin(p.h) * p.v * dt;
    p.z -= Math.cos(p.h) * p.v * dt;
    if (p.cool > S.t) return;
    for (const b of S.boats) {
      if (b.finish || b.hold) continue;
      const q = Math.hypot(b.x - p.x, b.z - p.z);
      if (b.human && q < 24 && p.pals === 'raccoon' && !p.met && S.t > 3) {
        p.met = true;
        emit('sighting', { b });
      }
      if (b.human && q < T.duckWarn) {
        if (b.you) p.near = 1 - q / T.duckWarn;
      }
      if (q > T.boardScare) continue;
      if (p.pals === 'raccoon') {
        const k = Math.max(q, 0.1);
        p.wob = S.t + 3.2;
        p.cool = S.t + 7;
        p.kx = ((p.x - b.x) / k) * 6;
        p.kz = ((p.z - b.z) / k) * 6;
        b.v *= 0.5;
        emit('jimothy', { b, p });
        break;
      } // nothing knocks Jimothy off his board: he wobbles, you bounce, and nobody keeps score
      const more = g.by === b && S.t - g.at < 8;
      p.swim = 7;
      if (!more && b.owe < 360) {
        b.owe = 360;
        b.spun = 0;
      }
      if (b.human && !more) {
        b.sorry = false;
        b.victim = 'board';
        b.pals = p.pals;
      }
      emit('splash', { b, p, more });
      g.by = b;
      g.at = S.t;
      break; // one crash through a group is one penalty
    }
  }

  /** Moves a bird straight towards a spot and says how far it had to go. */
  function glide(g: Gull | Goose, x: number, y: number, z: number, step: number, v: number) {
    const dx = x - g.x;
    const dy = y - g.y;
    const dz = z - g.z;
    const d = Math.hypot(dx, dy, dz) || 0.01;
    const k = Math.min(1, step / d);
    g.x += dx * k;
    g.y += dy * k;
    g.z += dz * k;
    g.climb = (dy / d) * v;
    if (Math.hypot(dx, dz) > 0.5) g.h = Math.atan2(dx, -dz);
    return d;
  }

  // The goose does as it likes. It flies in, takes a paddle board, sits there for a while and leaves, and then the owner climbs back on.
  // It never lands beside a boat, so nobody is blamed for what it did. Sail into it and it leaves early.
  function goose(g: Goose, dt: number) {
    const leave = () => {
      g.mode = 'out';
      g.t = 11;
      g.p = null;
    };
    const free = (p: Boarder) =>
      p.pals !== 'raccoon' &&
      !p.pals.includes('parrot') && // no room for two birds
      !(p.swim > 0) &&
      !(p.cool > S.t) &&
      !S.boats.some(b => !b.finish && Math.hypot(b.x - p.x, b.z - p.z) < 16);
    // One of the three nearest to somebody, so that it gets seen
    const choose = () => {
      const who = S.boats.filter(b => b.human);
      const far = (p: Boarder) => Math.min(...who.map(b => Math.hypot(b.x - p.x, b.z - p.z)));
      const near = S.boarders.filter(free).sort((a, b) => far(a) - far(b));
      return near[Math.floor(G() * Math.min(3, near.length))] || null;
    };
    g.t -= dt;
    if (g.mode === 'away') {
      if (g.t > 0) return;
      const p = choose();
      if (!p) {
        g.t = 5;
        return;
      }
      const a = G() * TAU;
      Object.assign(g, { mode: 'in', p, x: p.x + Math.sin(a) * 110, y: 24, z: p.z - Math.cos(a) * 110 });
    } else if (g.mode === 'in') {
      if (!free(g.p!)) g.p = choose(); // somebody got there first
      const p = g.p;
      if (!p) return leave();
      const off = Math.hypot(p.x - g.x, p.z - g.z);
      if (glide(g, p.x, 0.22 + Math.min(24, off * 0.25), p.z, 15 * dt, 15) < 0.4) {
        Object.assign(g, { mode: 'sit', y: 0.22, t: 20 + G() * 8, climb: 0 });
        p.swim = 7;
        emit('evict', { p });
      }
    } else if (g.mode === 'sit') {
      const p = g.p!;
      p.swim = Math.max(p.swim, 2); // the owner stays in the water until the goose has gone
      g.x = p.x;
      g.z = p.z;
      g.h = wrap(g.h + clamp(wrap(p.h - g.h), -3 * dt, 3 * dt));
      for (const b of S.boats) {
        if (b.finish || b.hold) continue;
        const q = Math.hypot(b.x - p.x, b.z - p.z);
        if (b.you && q < T.duckWarn) p.near = 1 - q / T.duckWarn;
        if (b.human && q < 10 && !(g.honk > S.t)) {
          g.honk = S.t + 15;
          emit('honk', { b });
        }
        if (q > T.boardScare) continue;
        if (b.owe < 360) {
          b.owe = 360;
          b.spun = 0;
        }
        if (b.human) {
          b.sorry = false;
          b.victim = 'board';
          b.pals = 'goose';
        }
        emit('goose', { b });
        return leave();
      }
      if (g.t <= 0) leave();
    } else {
      glide(g, g.x + Math.sin(g.h) * 20, Math.min(30, g.y + 9), g.z - Math.cos(g.h) * 20, 14 * dt, 14);
      if (g.t <= 0) Object.assign(g, { mode: 'away', t: 22 + G() * 14 });
    }
  }

  // The seagull rides on the back of a board. Pass close with beer aboard and it helps itself to one.
  function gull(g: Gull, dt: number) {
    const p = g.p;
    const sx = p.x - Math.sin(p.h) * 1.25;
    const sz = p.z + Math.cos(p.h) * 1.25;
    g.t -= dt;
    const to = (x: number, y: number, z: number, v: number) => glide(g, x, y, z, v * dt, v);
    if (g.mode === 'sit') {
      Object.assign(g, { x: sx, y: 0.24, z: sz, h: p.h, climb: 0 });
      if (S.t > 0 && g.t <= 0) {
        const b = S.boats.find(b => b.beer > 0 && !b.finish && !(b.owe > 0) && Math.hypot(b.x - g.x, b.z - g.z) < 10);
        if (b) Object.assign(g, { mode: 'swoop', b, s: null, t: 5 });
        else {
          // it can smell lunch from much further away
          const s = S.skiffs.find(s => s.on && Math.hypot(s.x - g.x, s.z - g.z) < T.smell);
          if (s) {
            Object.assign(g, { mode: 'swoop', b: null, s, t: 7 });
            emit('spotted', { b: s.by });
          }
        }
      }
    } else if (g.mode === 'swoop' && g.s) {
      const s = g.s;
      if (!s.on || g.t < 0) g.mode = 'back';
      else if (to(s.x, 1, s.z, 9 + s.v) < 1) {
        emit('eaten', { b: s.by, owed: sink(s) });
        g.can = true;
        g.mode = 'flee';
        g.t = 8;
        g.a = s.h + 1.2;
      }
    } else if (g.mode === 'swoop') {
      const b = g.b!;
      if (to(b.x, 2, b.z, 13 + b.v) < 1) {
        if (b.beer > 0) {
          b.beer--;
          g.can = true;
          emit('gull', { b });
        }
        g.mode = 'flee';
        g.t = 8;
        g.a = b.h + 1.2;
      } else if (g.t < 0) g.mode = 'back';
    } else if (g.mode === 'flee') {
      g.a += dt * 0.45;
      to(g.x + Math.sin(g.a) * 20, 13, g.z - Math.cos(g.a) * 20, 11);
      if (g.t < 0) g.mode = 'back';
    } else if (to(sx, 0.24, sz, 14) < 0.6) {
      g.mode = 'sit';
      g.can = false;
      g.t = 40;
    }
  }

  // One float plane: lands, taxis to its dock, waits, taxis out, takes off, comes back.
  const inLane = (b: Point, extra = 0) => Math.abs(b.x - LANE.x) < LANE.half + extra && b.z > LANE.z0 && b.z < LANE.z1;
  // Fowl Play: whose boats have already been told off for this visit to the plane
  const rammed = new Set<Boat>();
  const buzzed = new Set<Boat>();
  function fly(p: Plane, dt: number) {
    const live = (b: Boat) => !!b.human && S.t > 0 && !b.finish;
    const next = (mode: Plane['mode'], t = 0) => {
      p.mode = mode;
      p.t = t;
    };
    const steer = (tx: number, tz: number, top: number) => {
      // on the water it keeps clear of everyone, so it stops for boats in front
      const blocked = [...S.boats, ...S.boarders].some(o => {
        const dx = o.x - p.x;
        const dz = o.z - p.z;
        const d = Math.hypot(dx, dz);
        return d < 24 && Math.abs(wrap(Math.atan2(dx, -dz) - p.h)) < 1;
      });
      p.v += clamp((blocked ? 0 : top) - p.v, -7 * dt, 3 * dt);
      p.h = wrap(p.h + clamp(wrap(Math.atan2(tx - p.x, -(tz - p.z)) - p.h), -0.55, 0.55) * dt * Math.min(1, p.v / 3));
      go();
      return Math.hypot(tx - p.x, tz - p.z) < 7;
    };
    const go = () => {
      p.x += Math.sin(p.h) * p.v * dt;
      p.z -= Math.cos(p.h) * p.v * dt;
    };
    p.t -= dt;
    const was = p.hot;
    switch (p.mode) {
      case 'away':
        p.v = 0;
        if (p.t < 0) {
          next('approach');
          Object.assign(p, { x: LANE.x, z: 640, y: 74, h: 0, v: 34 });
        }
        break;
      case 'approach': // about 14 seconds from lights on to touchdown
        go();
        p.y = clamp((p.z - 118) * 0.142, 0.0, 74);
        if (p.z < 265 && !p.ok) {
          p.ok = true;
          for (const b of people) if (live(b) && inLane(b)) emit('brace', { b, landing: true });
        } // too late to stop: move, or be hit
        if (p.mode === 'approach' && p.y <= 0) {
          p.ok = false;
          next('run');
          emit('touch', {});
        }
        break;
      case 'around':
        go();
        p.v = Math.min(44, p.v + 5 * dt);
        p.y += (p.z < 210 ? 13 : 4) * dt;
        if (p.z < -650) next('away', 14);
        break;
      case 'run':
        go();
        p.y = 0;
        p.v = Math.max(6, p.v - (p.v > 12 ? 3.8 : 3) * dt);
        if (p.v <= 6) next('taxi');
        break;
      case 'taxi':
        if (steer(LANE.dock[0], LANE.dock[1], 6)) next('dock', 16 + R() * 10);
        break;
      case 'dock':
        p.v = 0;
        if (p.t < 0) next('out');
        break;
      case 'out':
        {
          const a = p.x > LANE.x + 40 && p.z < 90;
          if (steer(a ? LANE.x + 50 : LANE.x, a ? 100 : 150, 7) && !a) next('wait', 9);
        }
        break;
      case 'wait':
        p.v = Math.max(0, p.v - 4 * dt);
        p.h = wrap(p.h - clamp(p.h, -0.6 * dt, 0.6 * dt)); // turns into the wind with its lights on
        if (p.t < 0) {
          const block =
            S.boats.some(b => !(live(b) && p.held > 6) && inLane(b, 3) && b.z < p.z) ||
            S.boarders.some(b => inLane(b, 3) && b.z < p.z);
          if (!block) {
            p.held = 0;
            p.told = false;
            next('takeoff');
            emit('takeoff', {});
          } else {
            p.held += dt;
            const late = people.filter(b => live(b) && inLane(b));
            if (late.length && p.held > 3 && !p.told) {
              p.told = true;
              for (const b of late) emit('brace', { b, landing: false });
            }
          }
        }
        break;
      case 'takeoff':
        go();
        p.v = Math.min(42, p.v + 7 * dt);
        if (p.v > 28) p.y += (p.v - 26) * 0.8 * dt;
        if (p.z < -760) next('away', 26 + R() * 16);
        break;
    }
    p.hot =
      p.mode === 'approach' || p.mode === 'run' || (p.mode === 'wait' && p.t < 8) || (p.mode === 'takeoff' && p.y < 25);
    if (p.hot && !was) emit('lights', { landing: p.mode === 'approach' });
    if (p.hurt > 0) p.hurt -= dt;
    const fast = p.v > 8 && (p.mode === 'run' || p.mode === 'takeoff' || p.mode === 'approach' || p.mode === 'around');
    if (p.mode !== 'away' && p.y < 9)
      for (const b of S.boats) {
        const dx = b.x - p.x;
        const dz = b.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d > 9) rammed.delete(b);
        if (d > 13) buzzed.delete(b);
        if (d > 13 || b.finish || b.struck > S.t) continue;
        const ahead = dx * Math.sin(p.h) - dz * Math.cos(p.h);
        const side = dx * Math.cos(p.h) + dz * Math.sin(p.h);
        const out = side >= 0 ? 1 : -1;
        if (!fast) {
          if (d < 5.2 && p.y < 1) {
            const n = d || 1;
            b.x += (dx / n) * (5.2 - d);
            b.z += (dz / n) * (5.2 - d);
            b.v *= 1 - 3 * dt;
            if (live(b) && (S.free ? !rammed.has(b) : b.owe <= 0 && b.cool < S.t)) {
              rammed.add(b);
              foul(b, 'ram');
            }
          }
          continue;
        } // a slow or parked plane is just a solid thing to bump into
        if (Math.abs(side) < 8.5 && Math.abs(ahead) < 5.5 && p.y < 8.5) {
          hit(p, b, out);
          continue;
        }
        if (ahead < 3) {
          b.x += Math.cos(p.h) * out * 16 * dt;
          b.z += Math.sin(p.h) * out * 16 * dt;
          b.v *= 1 - 1.5 * dt;
        } // a near miss: the wash shoves you aside
        if (live(b) && (S.free ? !buzzed.has(b) : b.owe < most(b) && b.cool < S.t) && ahead < 3) {
          buzzed.add(b);
          foul(b, 'close', most(b));
        }
      }
  }
  // The plane hits a boat: it is thrown aside and spun round, laid flat, loses its beer, tears its sail, and owes two spins.
  function hit(p: Plane, b: Boat, out: number) {
    Object.assign(b, {
      struck: S.t + 12,
      flat: 3.4,
      tip: 0,
      broke: T.mend,
      lost: b.beer,
      beer: 0,
      kiteOn: false,
      kite: 0,
      fill: 0,
      strain: 0,
      wet: 0,
      twirl: out * 7.5,
      flung: { x: Math.cos(p.h) * out * 15 + Math.sin(p.h) * 6, z: Math.sin(p.h) * out * 15 - Math.cos(p.h) * 6 },
    });
    b.v *= 0.3;
    p.y = 0;
    p.v = Math.min(p.v, 15);
    p.hurt = 5;
    p.ok = false;
    p.mode = 'run';
    p.t = 0; // the pilot gives up and taxis in
    foul(b, 'hit', most(b));
  }
  function foul(b: Boat, why: PlaneTrouble, owe = 360) {
    b.owe = Math.max(b.owe, owe);
    b.spun = 0;
    b.cool = S.t + 6;
    emit('plane', { b, why });
  }

  // Ducks swim from place to place. Those without ducklings also fly off over the hills, and come back somewhere else. Families stop now and then to play radar.
  function spot(d: Duck, near: boolean, clear: number) {
    // somewhere sensible to swim or land: away from buoys, the start, the plane's lane, other animals and boats
    for (let i = 0; i < 14; i++) {
      const a = R() * TAU;
      const r = near ? 14 + R() * 26 : 0;
      const x = near ? d.x + Math.sin(a) * r : -150 + R() * 200;
      const z = near ? d.z - Math.cos(a) * r : -115 + R() * 250;
      if (
        (z > 45 && z < 128 && Math.abs(x) < 52) ||
        Math.abs(x - LANE.x) < LANE.half + 8 ||
        Math.hypot(x, z - 10) > shore(x, z) - 30
      )
        continue;
      const far = (o: Point, m: number, u: number) =>
        Math.hypot(o.x - d.x - (x - d.x) * u, o.z - d.z - (z - d.z) * u) > m;
      if (
        COURSE.marks.some(m => !far(m, 26, 1) || (near && (!far(m, 24, 0.4) || !far(m, 24, 0.7)))) ||
        S.ducks.some(o => o !== d && !far(o, 20, 1)) ||
        S.boarders.some(o => !far(o, 16, 1)) ||
        S.boats.some(b => !b.finish && !far(b, clear, 1))
      )
        continue;
      return { x, z };
    }
    return null;
  }
  const wing = (d: Duck, mode: Duck['mode'], p: Point, y: number, speed: number) => {
    d.mode = mode;
    d.fx = d.x;
    d.fz = d.z;
    d.fy = d.y;
    d.tx = p.x;
    d.tz = p.z;
    d.ty = y;
    d.fly = d.len = Math.max(2.5, Math.hypot(p.x - d.x, p.z - d.z) / speed);
    d.h = Math.atan2(p.x - d.x, -(p.z - d.z));
  };
  const beyond = (a: number) => ({ x: Math.sin(a) * 340, z: 10 - Math.cos(a) * 340 });
  const leave = (d: Duck) => {
    d.snack = null;
    wing(d, 'leave', beyond(Math.atan2(d.x, 10 - d.z) + (R() - 0.5) * 1.6), 72, 21);
  };

  // Bread: thrown in front of the nearest boat ahead, to fill its way with ducks. They don't take sides, so whoever startles one owes the spins.
  // It can also be aimed. A slice that comes down on a boat brings the ducks there, and they slow it down. Nobody can startle those, because the boat couldn't avoid them.
  // No dice here, so throwing some doesn't change the rest of the race.
  S.armed = b =>
    b.bread > 0 &&
    !S.free &&
    b.started &&
    !b.finish &&
    !b.owe &&
    !b.part &&
    !b.flat &&
    !(b.cool > S.t) &&
    S.t > b.tossed + 2;
  S.canToss = b => S.armed(b) && !!S.prey(b); // with nobody ahead, the ducks would only be in your own way
  /** The nearest boat in front of this one that bread can reach. */
  S.prey = b => {
    const far = (o: Boat) => Math.hypot(o.x - b.x, o.z - b.z);
    const front = (o: Boat) => (o.x - b.x) * Math.sin(b.h) - (o.z - b.z) * Math.cos(b.h) > 0.6 * far(o);
    const near = S.boats.filter(o => o !== b && o.started && !o.finish && far(o) > 8 && far(o) < T.throw && front(o));
    return near.sort((p, q) => far(p) - far(q))[0] ?? null;
  };
  /** Where a slice meant for this boat comes down: on the way it is going. */
  function lob(o: Boat): Point {
    let left = T.lead;
    let { x, z } = o;
    let h = o.h;
    const m = COURSE.marks[o.leg % 3];
    const to = Math.hypot(m.x - x, m.z - z);
    if (o.leg < 3 * T.laps && to < left && Math.cos(Math.atan2(m.x - x, z - m.z) - h) > 0.5) {
      // it is about to go round a buoy, so the slice lands on the next leg
      const n = o.leg + 1 < 3 * T.laps ? COURSE.marks[(o.leg + 1) % 3] : { x: 0, z: COURSE.line.z };
      left -= to;
      h = Math.atan2(n.x - m.x, m.z - n.z);
      ({ x, z } = m);
    }
    return { x: x + Math.sin(h) * left, z: z - Math.cos(h) * left };
  }
  S.meets = o => ({ x: o.x + Math.sin(o.h) * o.v * T.toss, z: o.z - Math.cos(o.h) * o.v * T.toss });
  /** The boat that bread will land on, or has landed on. */
  const under = (s: Slice, where: (o: Boat) => Point) => {
    const far = (o: Boat) => Math.hypot(where(o).x - s.x, where(o).z - s.z);
    const near = S.boats.filter(o => o !== s.by && !o.finish && far(o) < T.deck);
    return near.sort((p, q) => far(p) - far(q))[0] ?? null;
  };
  S.toss = (b, at) => {
    const s = S.slices.find(s => !s.left);
    const prey = S.prey(b);
    if (!s || !S.armed(b) || !(at || prey)) return false;
    let { x, z } = at ?? lob(prey!);
    if (at) {
      const n = Math.hypot(x - b.x, z - b.z) || 0.01;
      const k = clamp(n, T.near, T.throw) / n;
      x = b.x + (x - b.x) * k;
      z = b.z + (z - b.z) * k;
    }
    for (const [o, r] of [[COURSE.barge, 10], ...COURSE.marks.map(m => [m, 4])] as [Point, number][]) {
      // not inside the committee boat or a buoy
      const d = Math.hypot(x - o.x, z - o.z) || 0.01;
      if (d < r) {
        x = o.x + ((x - o.x) / d) * r;
        z = o.z + ((z - o.z) / d) * r;
      }
    }
    const k = Math.min(1, (shore(x, z) - edge(x, z).out) / Math.hypot(x, z - 10)); // or up on the bank
    Object.assign(s, {
      x: x * k,
      z: 10 + (z - 10) * k,
      left: T.crumbs,
      by: b,
      at: S.t,
      down: false,
      to: null,
      on: null,
    });
    b.bread--;
    b.tossed = S.t;
    const far = (d: Duck) => Math.hypot(d.x - s.x, d.z - s.z);
    const keen = S.ducks.filter(d => !d.fly && !d.snack).sort((p, q) => far(p) - far(q));
    const near = keen.filter(d => far(d) < T.swim).slice(0, 4);
    for (const d of near) d.snack = s;
    // With nobody close by, word gets round: others fly in, so a slice is never wasted
    for (const d of keen.filter(d => !d.kids && !d.snack).slice(0, Math.max(0, 3 - near.length))) {
      const n = far(d);
      wing(d, 'hop', { x: s.x + ((d.x - s.x) / n) * 5, z: s.z + ((d.z - s.z) / n) * 5 }, 0, 24);
      d.snack = s;
    }
    for (const d of S.ducks)
      if (d.snack === s) {
        d.to = null;
        if (d.radar) {
          d.radar = 0; // no time for games
          d.play = 30;
        }
      }
    s.to = under(s, S.meets);
    emit('bread', { b, s });
    return true;
  };
  const eating = (d: Duck, s: Slice) => Math.hypot(s.x - d.x, s.z - d.z) < 4;
  function forage(d: Duck, s: Slice, dt: number) {
    if (s.on) {
      // flaps along beside the boat, as fast as it takes
      const a = s.on.h + (S.ducks.indexOf(d) * TAU) / 5;
      const dx = s.x + Math.sin(a) * 3.2 - d.x;
      const dz = s.z - Math.cos(a) * 3.2 - d.z;
      const n = Math.hypot(dx, dz) || 0.01;
      const go = Math.min(n, (s.on.v + Math.min(8, n * 3)) * dt);
      d.x += (dx / n) * go;
      d.z += (dz / n) * go;
      d.v = s.on.v;
      d.h = wrap(d.h + clamp(wrap((n > 1.5 ? Math.atan2(dx, -dz) : s.on.h) - d.h), -4 * dt, 4 * dt));
      return;
    }
    // hurries over, then sits beside it facing the bread, each duck on a side of its own
    const a = (S.ducks.indexOf(d) * TAU) / 5;
    const tx = s.x + Math.sin(a) * 2.6;
    const tz = s.z - Math.cos(a) * 2.6;
    const n = Math.hypot(tx - d.x, tz - d.z);
    const there = n < 0.6;
    const off = wrap(Math.atan2((there ? s.x : tx) - d.x, -((there ? s.z : tz) - d.z)) - d.h);
    d.turn = clamp(off * 2, -2, 2);
    d.h = wrap(d.h + d.turn * dt);
    d.v += ((there ? 0 : Math.min(3.4, 0.4 + n) * (Math.abs(off) < 1 ? 1 : 0.2)) - d.v) * Math.min(1, dt * 3);
    d.x += Math.sin(d.h) * d.v * dt;
    d.z -= Math.cos(d.h) * d.v * dt;
  }
  function crumble(dt: number) {
    for (const s of S.slices) {
      if (!s.left) continue;
      if (!s.down && S.t >= s.at + T.toss) {
        s.down = true;
        s.on = under(s, o => o);
        if (s.on) emit('crumbs', { b: s.on, s });
      }
      if (s.on) Object.assign(s, { x: s.on.x, z: s.on.z });
      const fed = S.ducks.some(d => d.snack === s && !d.fly && eating(d, s));
      s.left = Math.max(0, s.left - dt * (fed ? (s.on ? T.crumbs / T.munch : 1) : 0.4)); // nobody came: it goes soggy and sinks
      if (s.on?.finish) s.left = 0;
      if (s.left) continue;
      for (const d of S.ducks)
        if (d.snack === s && s.on) {
          // full, and off to the side and behind, where the boat can't startle it
          const { h } = s.on;
          const way = (d.x - s.x) * Math.cos(h) + (d.z - s.z) * Math.sin(h) < 0 ? -30 : 30;
          d.snack = null;
          if (!d.fly)
            wing(
              d,
              'hop',
              { x: d.x + Math.cos(h) * way - Math.sin(h) * 12, z: d.z + Math.sin(h) * way + Math.cos(h) * 12 },
              0,
              20,
            );
        } else if (d.snack === s) {
          d.snack = null;
          d.rest = 1;
          d.trip = Math.max(d.trip, 8);
        }
    }
    for (const b of S.boats) {
      const full = S.slices.some(
        s => s.left && s.on === b && S.ducks.some(d => d.snack === s && !d.fly && eating(d, s)),
      );
      b.mob = clamp(b.mob + (full ? dt : -dt) * 2, 0, 1);
    }
  }
  function paddle(d: Duck, dt: number) {
    if (d.fly > 0) {
      d.fly -= dt;
      if (d.mode === 'away') {
        if (d.fly > 0) return;
        const p = spot(d, false, 45);
        if (!p) {
          d.fly = 3;
          return;
        }
        wing(d, 'arrive', p, 0, 20);
        return;
      }
      if (
        d.mode === 'arrive' &&
        d.fly < 3 &&
        d.fly > 0.7 &&
        S.boats.some(b => !b.finish && Math.hypot(b.x - d.tx, b.z - d.tz) < 18)
      ) {
        const p = spot(d, false, 40);
        if (p) wing(d, 'arrive', p, 0, 20);
        else leave(d);
      }
      const u = clamp(1 - d.fly / (d.len || 2.6), 0, 1);
      const e = d.mode === 'arrive' ? 1 - (1 - u) ** 1.4 : d.mode === 'leave' ? u ** 1.2 : u;
      d.x = d.fx + (d.tx - d.fx) * e;
      d.z = d.fz + (d.tz - d.fz) * e;
      d.y =
        d.mode === 'arrive'
          ? d.fy * (1 - e) ** 1.2
          : d.mode === 'leave'
            ? d.fy + (d.ty - d.fy) * e
            : Math.sin(u * Math.PI) * 5;
      if (d.fly <= 0) {
        if (d.mode === 'leave') {
          d.mode = 'away';
          d.fly = 5 + R() * 14;
          return;
        }
        d.mode = '';
        d.len = 2.6;
        d.fly = 0;
        d.y = 0;
        d.cool = S.t + (d.snack ? 2 : 5);
        d.to = null;
        d.rest = 2 + R() * 4;
        d.trip = 24 + R() * 45;
        if (d.kids) {
          d.radar = 0;
          d.play = 12 + R() * 15;
        }
      }
      return;
    }
    if (d.snack) return forage(d, d.snack, dt);
    if (d.kids) {
      // a couple of turns, then a long rest
      if (d.radar > 0) {
        if ((d.radar -= dt) <= 0) {
          d.radar = 0;
          d.play = 24 + R() * 26;
        }
        d.v *= 1 - 2 * dt;
        return;
      }
      if ((d.play -= dt) < 0) {
        d.radar = 9.5;
        d.to = null;
        return;
      }
    } else if ((d.trip -= dt) < 0) {
      if (d.near || (S.t < 0 && d.trip > -8)) return;
      leave(d);
      return;
    }
    if (!d.to) {
      d.v *= 1 - 1.5 * dt;
      if ((d.rest -= dt) < 0) {
        d.to = spot(d, true, 14);
        d.rest = d.to ? 2 + R() * 5 : 1.5;
        d.till = S.t + 60;
      }
    } else {
      const off = wrap(Math.atan2(d.to.x - d.x, -(d.to.z - d.z)) - d.h);
      d.turn = clamp(off, -0.7, 0.7);
      d.v += ((d.kids ? 1 : 1.25) * (Math.abs(off) < 1 ? 1 : 0.4) - d.v) * dt;
      d.h = wrap(d.h + d.turn * dt);
      if (Math.hypot(d.to.x - d.x, d.to.z - d.z) < 2.5 || S.t > d.till) d.to = null;
    }
    d.x += Math.sin(d.h) * d.v * dt;
    d.z -= Math.cos(d.h) * d.v * dt;
  }

  // Tonight's visitor, if there is one (see nights.ts). scatter sends every duck that can fly off over the hills.
  S.guest = opt.night
    ? visit(S, opt.night, {
        R: rng((opt.seed ?? 1) + 501),
        emit,
        clamp,
        wrap,
        shore,
        COURSE,
        LANE,
        T,
        scatter: () => {
          for (const d of S.ducks) if (!d.kids && !d.fly) leave(d);
        },
      })
    : null;
  S.step = dt => {
    const before = S.t;
    S.t += dt;
    const w = S.t + 40;
    S.windDir =
      T.shift *
      D *
      (0.55 * Math.sin(w / 19 + ph[0]) + 0.3 * Math.sin(w / 47 + ph[1]) + 0.25 * Math.sin(w / 8.3 + ph[2]));
    blow(dt);
    for (const g of S.gusts)
      if (g !== puff) {
        g.x -= Math.sin(S.windDir) * 4 * dt;
        g.z += Math.cos(S.windDir) * 4 * dt;
        if (g.z > 270) {
          g.z = -250;
          g.x = (R() - 0.5) * 340;
        }
      }
    for (const s of [5, 4, 3, 2, 1]) if (before < -s && S.t >= -s) emit('tick', { s });
    if (before < 0 && S.t >= 0) emit('gun', {});
    crumble(dt);
    for (const d of S.ducks) paddle(d, dt);
    for (const p of S.boarders) board(p, dt);
    gull(S.gull, dt);
    goose(S.goose, dt);
    fly(S.plane, dt);
    S.laneFor = b => inLane(b, 8);
    for (const b of S.boats) {
      if (b.ai) defend(b);
      if (b.ai || b.robot) pilot(b);
      move(b, dt);
      drift(b, dt);
    }
    buoys();
    meet(dt);
    for (const b of S.boats) b.owe = Math.min(b.owe, most(b)); // kid help can be turned on with two spins still to do
    drinks(dt);
    for (const s of S.skiffs) {
      const b = s.by;
      if (!b.owe) b.unfed = false;
      if (b.human && !b.unfed && !b.part && !b.finish) pay(b); // computer boats make up their own minds, in pilot
      ferry(s, dt);
    }
    if (S.free) deliver(S.mail, dt);
    if (S.guest) S.guest.step(dt);
    if (S.free) {
      for (const b of S.boats)
        if (b.owe) {
          b.owe = b.spun = 0;
          b.sorry = true;
        }
      for (const b of people) b.beer = 0;
    } // the committee has gone home: nobody spins, and there is nobody to bribe
    if (S.free && S.t >= S.free)
      for (const b of people)
        if (!b.finish) {
          b.finish = S.t;
          b.owe = b.spun = 0;
          b.sorry = true;
          b.kiteOn = false;
          emit('finish', { b });
        }
  };
  S.order = () => {
    const score = (b: Boat) => {
      if (b.finish) return 1e6 - b.finish;
      const m = S.target(b);
      return (b.started ? 1 + b.leg : 0) * 1000 - Math.hypot(m.x - b.x, m.z - b.z);
    };
    return S.boats.slice().sort((a, b) => score(b) - score(a));
  };
  S.apologise = b => {
    if (!b.sorry) {
      b.sorry = true;
      emit('sorry', { b });
    }
  };
  return S;
}
export {
  helped,
  create,
  edge,
  EDGE,
  polar,
  bestBoom,
  trimPower,
  rollWorth,
  shore,
  wrap,
  clamp,
  rng,
  T,
  COURSE,
  LANE,
  FLEET,
  D,
};
