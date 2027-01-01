// Race nights: theme nights and special events. The colours and words for each, and the one surprise each brings to the lake.
// No drawing here, so it can run in Node for tests. dress.ts draws all of it.
import type { LANE } from './sim.ts';
import type {
  Boat,
  Course,
  Emit,
  Flamingo,
  Galleon,
  Ghost,
  Gift,
  Guest,
  Neptune,
  Night,
  NightId,
  NightInfo,
  NightLook,
  Point,
  Race,
  Santa,
  Show,
  Tuning,
} from './types.ts';

/** What sim.ts lends a visitor, including dice of its own. */
interface VisitTools {
  R: () => number;
  emit: Emit;
  clamp: (v: number, low: number, high: number) => number;
  wrap: (angle: number) => number;
  shore: (x: number, z: number) => number;
  COURSE: Course;
  LANE: typeof LANE;
  T: Tuning;
  /** Sends every duck that can fly off over the hills. */
  scatter: () => void;
}

const SETTINGS: Record<NightId, NightInfo & Partial<NightLook>> = {
  classic: {
    name: 'Classic sunset',
    group: 'theme',
    line: 'Just you, the lake and the usual trouble.',
    pitch: "Sunset on Seattle's Lake Union. Six boats, two laps of glory, and a lot of ducks who were here first.",
  },
  tropical: {
    name: 'Tropical night',
    group: 'theme',
    line: 'Palm trees, loud shirts, and a giant flamingo on the loose.',
    pitch: 'Palm trees, loud shirts and steel drums. Somebody forgot to tie down the giant flamingo.',
    sky: [
      [1, 0.88, 0.56],
      [1, 0.62, 0.48],
      [0.88, 0.52, 0.66],
      [0.26, 0.44, 0.74],
    ],
    cloud: [
      [0.9, 0.5, 0.62],
      [1, 0.84, 0.58],
    ],
    deep: [
      [0.02, 0.4, 0.46],
      [0.05, 0.55, 0.56],
    ],
    haze: [1, 0.76, 0.62],
  },
  pirate: {
    name: 'Pirate night',
    group: 'theme',
    line: 'A pirate ship fires at the fleet, then drops its treasure.',
    pitch: 'A pirate ship is loose on the lake. Dodge the cannonballs, then grab the treasure.',
    sky: [
      [0.44, 0.54, 0.66],
      [0.29, 0.4, 0.57],
      [0.14, 0.22, 0.4],
      [0.05, 0.09, 0.22],
    ],
    cloud: [
      [0.16, 0.22, 0.36],
      [0.5, 0.58, 0.7],
    ],
    deep: [
      [0.03, 0.13, 0.21],
      [0.05, 0.2, 0.29],
    ],
    haze: [0.35, 0.44, 0.57],
    sun: [-0.8, 0.36, -0.42],
    light: [0.72, 0.84, 1],
    power: 1.35,
    ambient: [0.4, 0.45, 0.6],
    disc: [1, 1, 0.9],
    orb: 0.9986,
    glow: [0.35, 0.45, 0.6],
    stars: 1,
    dark: 0.85,
    more: 0.1,
  },
  toga: {
    name: 'Toga night',
    group: 'theme',
    line: 'Bedsheets on. Find Neptune and he may do you a favor.',
    pitch: 'Put on a bedsheet and race. Neptune comes up now and then, and he likes visitors.',
    sky: [
      [1, 0.92, 0.72],
      [0.97, 0.84, 0.7],
      [0.56, 0.76, 0.88],
      [0.22, 0.48, 0.78],
    ],
    cloud: [
      [0.94, 0.84, 0.8],
      [1, 0.96, 0.86],
    ],
    deep: [
      [0.03, 0.27, 0.45],
      [0.06, 0.4, 0.57],
    ],
    haze: [0.96, 0.87, 0.76],
    sun: [-0.8, 0.34, -0.35],
    light: [1, 0.9, 0.72],
    power: 2,
    ambient: [0.56, 0.58, 0.66],
  },
  july4: {
    name: 'Fourth of July',
    group: 'event',
    when: [
      [7, 1],
      [7, 7],
    ],
    hint: "It's Fourth of July week!",
    line: 'Fireworks over the lake. The ducks leave until it is over.',
    pitch: 'Fireworks over Lake Union. The ducks have strong opinions about them.',
    sky: [
      [0.96, 0.58, 0.44],
      [0.64, 0.38, 0.5],
      [0.23, 0.22, 0.46],
      [0.07, 0.09, 0.26],
    ],
    cloud: [
      [0.3, 0.22, 0.42],
      [0.92, 0.52, 0.48],
    ],
    deep: [
      [0.03, 0.13, 0.23],
      [0.06, 0.2, 0.32],
    ],
    haze: [0.55, 0.37, 0.48],
    light: [1, 0.74, 0.66],
    power: 1.3,
    ambient: [0.46, 0.42, 0.6],
    glow: [0.8, 0.36, 0.2],
    stars: 0.7,
    dark: 0.7,
    more: 0.1,
  },
  halloween: {
    name: 'Halloween',
    group: 'event',
    when: [
      [10, 18],
      [11, 1],
    ],
    hint: "It's Halloween season!",
    line: 'Pumpkin buoys, and a ghost boat that wants a word.',
    pitch: 'The buoys are pumpkins and there is a ghost boat about. Turn sharply to shake it off.',
    sky: [
      [0.96, 0.48, 0.18],
      [0.6, 0.27, 0.24],
      [0.25, 0.14, 0.32],
      [0.08, 0.05, 0.17],
    ],
    cloud: [
      [0.16, 0.09, 0.2],
      [0.7, 0.32, 0.22],
    ],
    deep: [
      [0.05, 0.13, 0.16],
      [0.08, 0.21, 0.21],
    ],
    haze: [0.52, 0.28, 0.25],
    sun: [-0.8, 0.3, -0.42],
    light: [1, 0.72, 0.46],
    power: 1.35,
    ambient: [0.44, 0.38, 0.54],
    disc: [1, 0.74, 0.34],
    orb: 0.9972,
    glow: [0.7, 0.32, 0.1],
    stars: 0.5,
    dark: 0.75,
    more: 0.02,
  },
  holiday: {
    name: 'Holiday lights',
    group: 'event',
    when: [
      [12, 1],
      [12, 28],
    ],
    hint: "It's the holidays!",
    line: 'Snow, lit-up boats, and Santa on a paddle board.',
    pitch: 'Snow is falling and every boat is lit up. Collect the presents, and do not knock Santa in.',
    sky: [
      [0.66, 0.7, 0.82],
      [0.47, 0.54, 0.72],
      [0.24, 0.31, 0.52],
      [0.1, 0.15, 0.33],
    ],
    cloud: [
      [0.34, 0.4, 0.56],
      [0.74, 0.76, 0.86],
    ],
    deep: [
      [0.05, 0.16, 0.26],
      [0.08, 0.24, 0.35],
    ],
    haze: [0.56, 0.62, 0.76],
    sun: [-0.8, 0.34, -0.4],
    light: [0.84, 0.9, 1],
    power: 1.3,
    ambient: [0.5, 0.54, 0.68],
    disc: [1, 1, 0.94],
    orb: 0.999,
    glow: [0.3, 0.34, 0.4],
    stars: 0.5,
    dark: 0.7,
    more: 0.12,
    snow: 1,
  },
  newyear: {
    name: "New Year's Eve",
    group: 'event',
    when: [
      [12, 29],
      [1, 2],
    ],
    hint: "It's New Year's!",
    line: 'Midnight strikes on lap two, and all penalties are forgiven.',
    pitch: 'Midnight strikes when you start lap two. Fireworks, and a clean slate for everyone who owes a spin.',
    sky: [
      [0.42, 0.36, 0.56],
      [0.24, 0.25, 0.48],
      [0.1, 0.13, 0.33],
      [0.03, 0.05, 0.17],
    ],
    cloud: [
      [0.15, 0.15, 0.3],
      [0.42, 0.34, 0.54],
    ],
    deep: [
      [0.03, 0.1, 0.2],
      [0.05, 0.16, 0.29],
    ],
    haze: [0.27, 0.27, 0.44],
    sun: [-0.8, 0.42, -0.35],
    light: [0.8, 0.82, 1],
    power: 1.25,
    ambient: [0.42, 0.42, 0.62],
    disc: [1, 1, 0.92],
    orb: 0.999,
    glow: [0.25, 0.25, 0.4],
    stars: 1,
    dark: 0.9,
    more: 0.24,
  },
};
const BASE: NightLook = {
  sky: [
    [1, 0.8, 0.58],
    [0.98, 0.66, 0.56],
    [0.55, 0.56, 0.72],
    [0.22, 0.33, 0.55],
  ],
  cloud: [
    [0.8, 0.58, 0.64],
    [1, 0.8, 0.6],
  ],
  deep: [
    [0.07, 0.27, 0.33],
    [0.1, 0.36, 0.4],
  ],
  haze: [0.96, 0.72, 0.6],
  sun: [-0.8, 0.2, -0.35],
  light: [1, 0.8, 0.58],
  power: 1.9,
  ambient: [0.5, 0.48, 0.6],
  disc: [1, 0.85, 0.55],
  orb: 0.999,
  glow: [1, 0.62, 0.25],
  stars: 0,
  dark: 0,
  more: 0,
  snow: 0,
};
const NIGHTS = Object.fromEntries(Object.entries(SETTINGS).map(([id, n]) => [id, { id, ...BASE, ...n }])) as Record<
  NightId,
  Night
>;
/** True for something that names a night. It may come from a browser, so it could be anything. */
const isNight = (v: unknown): v is NightId => typeof v === 'string' && Object.hasOwn(NIGHTS, v);
// Is this event on today? Ranges are [month, day] and may run over the new year.
const onNow = (n: NightInfo, d = new Date()) => {
  if (!n.when) return false;
  const v = (d.getMonth() + 1) * 100 + d.getDate();
  const [a, b] = n.when.map(([m, q]) => m * 100 + q);
  return a <= b ? v >= a && v <= b : v >= a || v <= b;
};

// ---- The surprises. S.guest is whatever is visiting the lake; it has its own dice, so a race is otherwise the same on every night. ----
function visit(S: Race, id: NightId, k: VisitTools): Guest | null {
  const { R, emit, clamp, wrap, shore, COURSE, LANE, T, scatter } = k;
  const people = S.boats.filter(b => b.human);
  /** Who the visitor comes for next: with friends, everybody gets a turn. Null when nobody it could visit is racing. */
  const turn = (last: Boat | null | undefined, ok: (b: Boat) => boolean = () => true) => {
    const from = last ? people.indexOf(last) + 1 : 0;
    const line = [...people.slice(from), ...people.slice(0, from)];
    return line.find(b => S.t > 0 && b.started && !b.finish && ok(b)) ?? null;
  };
  const push = (b: Point, x: number, z: number, r: number) => {
    const dx = b.x - x;
    const dz = b.z - z;
    const d = Math.hypot(dx, dz) || 0.01;
    if (d >= r) return false;
    b.x += (dx / d) * (r - d);
    b.z += (dz / d) * (r - d);
    return true;
  };
  const free = (x: number, z: number, gap: number) =>
    Math.hypot(x, z - 10) < shore(x, z) - 30 &&
    Math.abs(x - LANE.x) > LANE.half + 10 &&
    !(z > 45 && z < 125 && Math.abs(x) < 50) &&
    COURSE.marks.every(m => Math.hypot(m.x - x, m.z - z) > 26) &&
    [...S.ducks, ...S.boarders].every(o => Math.hypot(o.x - x, o.z - z) > 14) &&
    S.boats.every(b => Math.hypot(b.x - x, b.z - z) > gap);
  const racing = () => !!turn(null);
  const gifts: Gift[] = []; // in a game with friends this list is replaced by the server's, so read it from the visitor
  const idle = () => {}; // each visitor sets its own step, below
  const pick = (gifts: Gift[], what: 'treasure' | 'gift', r: number, fill = false) => {
    for (const p of gifts)
      if (!p.gone)
        for (const b of S.boats)
          if (!b.finish && Math.hypot(b.x - p.x, b.z - p.z) < r && b.beer < T.crate) {
            p.gone = true;
            b.beer = fill ? T.crate : b.beer + 1;
            emit(what, { b });
            break;
          }
  };

  if (id === 'tropical') {
    // a giant inflatable flamingo rolls down the wind and bounces off everybody
    const g: Flamingo = {
      kind: 'flamingo',
      step: idle,
      on: false,
      x: 0,
      z: 900,
      h: 0,
      spin: 0,
      next: 30 + R() * 10,
      sx: 0,
      sz: 0,
      t: 0,
      gifts,
      reach: 22,
      who: null,
    };
    g.step = dt => {
      const ux = Math.sin(S.windDir);
      const uz = -Math.cos(S.windDir);
      if (!g.on) {
        const me = S.t > g.next ? turn(g.who, b => !b.owe && !b.flat) : null;
        if (me) {
          const x = me.x + ux * 85;
          const z = me.z + uz * 85;
          const r = Math.hypot(x, z - 10);
          const q = Math.min(1, (shore(x, z) - 16) / r);
          Object.assign(g, { on: true, who: me, x: x * q, z: 10 + (z - 10) * q, sx: 0, sz: 0, t: 0 });
          emit('flamingo', {});
        }
        return;
      }
      const me = g.who ?? people[0];
      g.t += dt;
      const dx = me.x - g.x;
      const dz = me.z - g.z;
      const side = clamp(dx * uz - dz * ux, -4, 4);
      const gone = dx * ux + dz * uz;
      const e = Math.exp(-0.8 * dt);
      g.x += (-ux * 5.4 + uz * (gone < 0 ? side * 0.32 : 0) + g.sx) * dt;
      g.z += (-uz * 5.4 - ux * (gone < 0 ? side * 0.32 : 0) + g.sz) * dt;
      g.sx *= e;
      g.sz *= e;
      g.spin *= e;
      g.h = wrap(g.h + (0.25 + g.spin) * dt);
      for (const m of COURSE.marks) push(g, m.x, m.z, 5.5);
      for (const b of S.boats)
        if (!b.finish && push(b, g.x, g.z, 6)) {
          const d = Math.hypot(b.x - g.x, b.z - g.z) || 1;
          const nx = (b.x - g.x) / d;
          const nz = (b.z - g.z) / d;
          if (!(b.bounced > S.t)) {
            b.bounced = S.t + 5;
            b.v *= 0.55;
            b.flung = { x: nx * 7, z: nz * 7 };
            b.twirl = (nx * Math.cos(b.h) + nz * Math.sin(b.h) < 0 ? -1 : 1) * 1.2; // not by dice, so a friend's device can work it out too
            g.sx = -nx * 6;
            g.sz = -nz * 6;
            g.spin = 3;
            emit('boing', { b });
          }
        }
      const r = Math.hypot(g.x, g.z - 10);
      if ((r > shore(g.x, g.z) - 10 && g.t > 4) || gone > 95 || g.t > 45) {
        g.on = false;
        g.z = 900;
        g.next = S.t + 40 + R() * 20;
      }
    };
    return g;
  }

  if (id === 'pirate') {
    // waits by one shore, crosses the lake firing at boats, drops its chest half way
    const X = -52;
    const g: Galleon = {
      kind: 'galleon',
      step: idle,
      on: true,
      x: X,
      z: -196,
      h: Math.PI,
      v: 0,
      way: 1,
      sail: false,
      next: 32 + R() * 8,
      fire: 0,
      shots: [],
      gifts,
      reach: 34,
      dropped: false,
      near: () => [1e9, 0, 0],
    };
    const hull = () =>
      [-7, 0, 7].map((o): [x: number, z: number] => [g.x + Math.sin(g.h) * o, g.z - Math.cos(g.h) * o]);
    g.near = b =>
      hull().reduce<[d: number, x: number, z: number]>(
        (a, p) => {
          const d = Math.hypot(p[0] - b.x, p[1] - b.z);
          return d < a[0] ? [d, ...p] : a;
        },
        [1e9, 0, 0],
      );
    g.step = dt => {
      if (!g.sail) {
        g.v = Math.max(0, g.v - 1.5 * dt);
        if (Math.abs(wrap((g.way > 0 ? Math.PI : 0) - g.h)) > 0.02) g.h = wrap(g.h + 0.25 * dt);
        else if (racing() && S.t > g.next) {
          g.sail = true;
          g.fire = S.t + 5;
          g.dropped = false;
          emit('pirates', {});
        }
      } else {
        g.v = Math.min(6, g.v + dt);
        if (g.way * g.z > 182) {
          g.sail = false;
          g.way *= -1;
          g.next = S.t + 25;
        }
        if (!g.dropped && g.way * (g.z - 40) > 0) {
          g.dropped = true;
          const x = X - 13;
          g.gifts = [{ x, z: g.z - g.way * 8 }];
          emit('chest', {});
        }
        if (S.t > g.fire && racing()) {
          // aims where a boat will be, and not very well
          const seen = S.boats.filter(b => {
            const d = Math.hypot(b.x - g.x, b.z - g.z);
            return !b.finish && d > 22 && d < 125 && !(b.soaked > S.t);
          });
          const mine = seen.filter(b => b.human);
          const from = mine.length && R() < 0.65 ? mine : seen;
          const b = from[(R() * from.length) | 0];
          if (b) {
            g.fire = S.t + 7 + R() * 2.5;
            const a = R() * 6.283;
            const e = Math.sqrt(R()) * 8.5;
            g.shots.push({
              x0: g.x,
              z0: g.z,
              x: b.x + Math.sin(b.h) * b.v * 2.6 + Math.sin(a) * e,
              z: b.z - Math.cos(b.h) * b.v * 2.6 + Math.cos(a) * e,
              t: 0,
              len: 2.6,
              at: b,
            });
            emit('cannon', { at: b });
          }
        }
      }
      g.x += Math.sin(g.h) * g.v * dt * (g.sail ? 0 : 0.3);
      g.z -= Math.cos(g.h) * g.v * dt;
      g.x += (X - g.x) * Math.min(1, dt);
      for (const s of g.shots) {
        s.t += dt;
        if (s.t >= s.len && !s.done) {
          s.done = true;
          let hit = false;
          for (const b of S.boats)
            if (!b.finish && Math.hypot(b.x - s.x, b.z - s.z) < 5) {
              b.v *= 0.3;
              b.soaked = S.t + 12;
              hit = true;
              emit('soaked', { b });
            }
          if (!hit && s.at.human && Math.hypot(s.at.x - s.x, s.at.z - s.z) < 30) emit('missed', { b: s.at });
        }
      }
      g.shots = g.shots.filter(s => s.t < s.len + 1.4);
      for (const b of S.boats) {
        const [d, x, z] = g.near(b);
        if (d < 6 && push(b, x, z, 6)) {
          b.v *= 1 - 1.6 * dt;
          if (!(b.rammed > S.t) && !b.finish && S.t > 0) {
            b.rammed = S.t + 9;
            emit('boarded', { b });
          }
        }
      }
      pick(g.gifts, 'treasure', 5, true);
    };
    return g;
  }

  if (id === 'toga') {
    // Neptune rises beside somebody's next leg and helps the first boat to reach him
    const g: Neptune = {
      kind: 'neptune',
      step: idle,
      on: false,
      up: 0,
      x: 0,
      z: 900,
      h: 0,
      next: 26 + R() * 8,
      t: 0,
      gifts,
      reach: 0,
      who: null,
    };
    g.step = dt => {
      if (!g.on) {
        g.up = Math.max(0, g.up - dt * 0.8);
        if (g.up > 0 || S.t < g.next) return;
        const far = (b: Boat) => Math.hypot(S.target(b).x - b.x, S.target(b).z - b.z);
        const me = turn(g.who, b => far(b) >= 60);
        if (!me) return;
        const m = S.target(me);
        const d = far(me);
        for (let i = 0; i < 12; i++) {
          const u = 0.45 + R() * 0.25;
          const o = (R() < 0.5 ? -1 : 1) * (6 + R() * 12);
          const x = me.x + (m.x - me.x) * u - ((m.z - me.z) / d) * o;
          const z = me.z + (m.z - me.z) * u + ((m.x - me.x) / d) * o;
          if (!free(x, z, 22)) continue;
          Object.assign(g, { on: true, who: me, x, z, t: 32 });
          emit('neptune', {});
          return;
        }
        g.next = S.t + 2;
        return;
      }
      const me = g.who ?? people[0];
      g.up = Math.min(1, g.up + dt * 0.5);
      g.t -= dt;
      g.h = wrap(g.h + clamp(wrap(Math.atan2(me.x - g.x, -(me.z - g.z)) - g.h), -1, 1) * dt * 2);
      for (const b of S.boats)
        if (g.up > 0.5 && !b.finish && Math.hypot(b.x - g.x, b.z - g.z) < 9) {
          const owed = b.owe > 0 || b.held > 0;
          if (owed) {
            b.owe = b.held = 0;
            b.spun = 0;
            b.sorry = true;
            b.cool = S.t + 4;
          } else b.beer = T.crate;
          emit('blessed', { b, owed });
          g.on = false;
          g.next = S.t + 38 + R() * 15;
          return;
        }
      if (g.t <= 0) {
        g.on = false;
        g.next = S.t + 25 + R() * 15;
        emit('sank', {});
      }
    };
    return g;
  }

  if (id === 'halloween') {
    // a ghost boat comes up from behind. It is fast but turns badly.
    const g: Ghost = {
      kind: 'ghost',
      step: idle,
      on: false,
      fade: 0,
      x: 0,
      z: 900,
      h: 0,
      v: 0,
      next: 34 + R() * 10,
      t: 0,
      gifts,
      reach: 0,
      who: null,
    };
    g.step = dt => {
      if (!g.on) {
        g.fade = Math.max(0, g.fade - dt);
        if (g.fade > 0) {
          g.x += Math.sin(g.h) * g.v * dt;
          g.z -= Math.cos(g.h) * g.v * dt;
          return;
        }
        const me = S.t > g.next ? turn(g.who, b => !b.owe && !b.flat && b.v > 1.5) : null;
        if (me) {
          Object.assign(g, {
            on: true,
            who: me,
            x: me.x - Math.sin(me.h) * 48,
            z: me.z + Math.cos(me.h) * 48,
            h: me.h,
            v: me.v,
            t: 20,
          });
          emit('ghost', { b: me });
        }
        return;
      }
      const me = g.who ?? people[0];
      g.fade = Math.min(1, g.fade + dt * 0.7);
      g.t -= dt;
      const want = Math.atan2(me.x - g.x, -(me.z - g.z));
      g.h = wrap(g.h + clamp(wrap(want - g.h), -0.36, 0.36) * dt);
      g.v += (Math.max(6, me.v + 2.8) - g.v) * dt;
      g.x += Math.sin(g.h) * g.v * dt;
      g.z -= Math.cos(g.h) * g.v * dt;
      const past = Math.abs(wrap(want - g.h)) > 1.75 && Math.hypot(me.x - g.x, me.z - g.z) > 6;
      for (const b of S.boats)
        if (!b.finish && !(b.spooked > S.t) && Math.hypot(b.x - g.x, b.z - g.z) < 4.5) {
          b.v *= 0.35;
          b.spooked = S.t + 10;
          emit('spooked', { b });
          if (b === me) {
            g.on = false;
            g.next = S.t + 45 + R() * 15;
            return;
          }
        }
      if ((g.fade >= 1 && past) || g.t <= 0 || me.finish) {
        g.on = false;
        g.next = S.t + 40 + R() * 15;
        if (!me.finish) {
          const full = me.beer >= T.crate;
          if (!full) me.beer++;
          emit('shaken', { b: me, full });
        }
      }
    };
    return g;
  }

  if (id === 'holiday') {
    // Santa does his rounds by paddle board and leaves a present at each stop
    const W = [
      [-60, -36],
      [-28, 6],
      [-66, 58],
      [-112, 74],
      [-138, -14],
      [-104, -58],
    ];
    const g: Santa = {
      kind: 'santa',
      step: idle,
      on: true,
      x: -128,
      z: -40,
      h: 1,
      v: 0,
      i: 0,
      gifts,
      reach: 20,
      cool: 0,
      wet: 0,
    };
    g.step = dt => {
      const [tx, tz] = W[g.i];
      const bad = wrap(Math.atan2(tx - g.x, -(tz - g.z)) - g.h);
      g.v += ((Math.abs(bad) < 1 ? 2.6 : 0.8) - g.v) * dt;
      g.h = wrap(g.h + clamp(bad, -0.8, 0.8) * dt);
      g.x += Math.sin(g.h) * g.v * dt;
      g.z -= Math.cos(g.h) * g.v * dt;
      g.wet = Math.max(0, g.wet - dt);
      if (Math.hypot(tx - g.x, tz - g.z) < 4) {
        g.i = (g.i + 1) % W.length;
        if (S.t > 0) {
          g.gifts = g.gifts.filter(p => !p.gone);
          if (g.gifts.length < 4 && g.gifts.every(p => Math.hypot(p.x - g.x, p.z - g.z) > 12)) {
            g.gifts.push({ x: g.x - Math.sin(g.h) * 3, z: g.z + Math.cos(g.h) * 3, c: g.i % 3 });
            if (racing()) emit('present', {});
          }
        }
      }
      for (const b of S.boats)
        if (S.t > 0 && !b.finish && S.t > g.cool && Math.hypot(b.x - g.x, b.z - g.z) < 4.2) {
          g.cool = S.t + 9;
          g.wet = 6;
          b.owe = Math.max(b.owe, 360);
          b.spun = 0;
          b.cool = S.t + 6;
          emit('naughty', { b });
        }
      pick(g.gifts, 'gift', 4.5);
    };
    return g;
  }

  if (id === 'july4') {
    // fireworks, and every duck that can fly leaves
    const g: Show & { next: number } = {
      kind: 'show',
      step: idle,
      on: true,
      x: 0,
      z: 900,
      h: 0,
      show: 0,
      next: 24 + R() * 6,
      gifts,
      reach: 0,
    };
    g.step = dt => {
      if (g.show > 0) g.show -= dt;
      else if (racing() && S.t > g.next) {
        g.show = 24;
        g.next = S.t + 72;
        scatter();
        emit('show', {});
      }
    };
    return g;
  }

  if (id === 'newyear') {
    // the clock runs down as the first person starts lap two
    const g: Show & { count: number } = {
      kind: 'show',
      step: idle,
      on: true,
      x: 0,
      z: 900,
      h: 0,
      show: 0,
      count: 0,
      done: false,
      gifts,
      reach: 0,
    };
    g.step = dt => {
      if (g.show > 0) g.show -= dt;
      if (g.count > 0) {
        const was = Math.ceil(g.count);
        g.count -= dt;
        if (g.count <= 0) {
          let n = 0;
          for (const b of S.boats)
            if (b.owe > 0 || b.held > 0) {
              n++;
              b.owe = b.held = 0;
              b.spun = 0;
              b.sorry = true;
              b.cool = S.t + 4;
            }
          g.show = 45;
          g.year = true;
          scatter();
          emit('midnight', { n });
        } else if (Math.ceil(g.count) !== was) emit('tock', {});
      } else if (!g.done && (people.some(b => b.leg >= 3) || (S.free && S.t > S.free / 2 - 10))) {
        g.done = true;
        g.count = 10;
        emit('eve', {});
      }
    };
    return g;
  }
  return null;
}
export { NIGHTS, isNight, visit, onNow };
