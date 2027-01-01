// Keeps this device's copy of a race with friends in step with the server's, and smooth.
// Your boat answers at once: the lake here runs slightly ahead of the server, on a guess. Each time the server says how things really
// stood a moment ago, the race goes back to that moment, replays your steering since, and slides any difference away.
import { createMeter } from './meter.ts';
import { wrap } from './sim.ts';
import type { Boat, Race, RaceEvent } from './types.ts';
import { DO, createWire, letGo, play } from './wire.ts';
import type { Act, Move, ToPlayer, ToRoom } from './wire.ts';

type News = Extract<ToPlayer, { k: 's' }>;

const STEP = 1 / 60;
const AHEAD = 90; // steps to guess at most when the server goes quiet
const ASK = 5000; // milliseconds between checks of the connection while paused
const JUMP = 8; // metres: further than this is not a small slip, so don't slide
const ANGLES = new Set(['h']);

export function createSync(S: Race, you: number, send: (m: ToRoom) => void, seed = 0) {
  const wire = createWire(S);
  const watching = you < 0; // a screen that only looks on has no boat of its own, and sends nothing
  const me = wire.fleet[watching ? 0 : you];
  S.boats = [me, ...wire.fleet.filter(b => b !== me)]; // everything that draws expects you first
  const truth: unknown[] = wire.pack();
  let sure = 0; // the last step the server has told us about
  let tick = 0; // the step this copy has got to
  let clock = 0; // the same, with a fraction
  let last = 0;
  let live = false; // the server is still sending
  let heard = 0;
  let moves: Move[] = []; // one for each step since `sure`
  const acts: Act[] = [];
  const inbox: News[] = [];
  let news: RaceEvent[] = [];

  // How far ahead to run, so that moves reach the server just before it needs them
  let lead = watching ? 1 : 12;
  let starts: number[] = [];
  let spare: number[] = [];

  // Sliding: how far each thing is drawn from where it is
  const slides = [
    ...S.boats.map(o => ({ o, keys: ['x', 'z', 'h', 'heel', 'boom'] })),
    ...[...S.ducks, S.plane, S.gull, S.goose, S.mail].map(o => ({ o, keys: ['x', 'y', 'z', 'h'] })),
    ...[...S.boarders, ...S.skiffs].map(o => ({ o, keys: ['x', 'z', 'h'] })),
    ...(S.guest ? [{ o: S.guest, keys: ['x', 'z', 'h'] }] : []),
  ].map(({ o, keys }) => ({
    o: o as unknown as Record<string, number>,
    keys,
    off: keys.map(() => 0),
    real: keys.map(() => 0),
  }));
  let dressed = false;
  const dress = () => {
    for (const s of slides)
      s.keys.forEach((k, i) => {
        s.real[i] = s.o[k];
        s.o[k] += s.off[i];
      });
    dressed = true;
  };
  const undress = () => {
    if (dressed)
      for (const s of slides)
        s.keys.forEach((k, i) => {
          s.o[k] = s.real[i];
        });
    dressed = false;
  };

  const meter = createMeter();
  let idle = false; // paused, so this device sends no moves
  let asks = 0;
  let askedAt = -Infinity;
  const stats = { n: 0, sum: 0, worst: 0, others: 0, delay: 0 };

  /** One step on a guess. Only the server hands out penalties and places, so none is ever shown and then taken back. */
  function step(m: Move | undefined) {
    if (m) play(S, me, m);
    else if (!watching) letGo(S, me); // someone else is steering the boats that a watcher sees
    const { free } = S;
    const was = S.boats.map(b => [b.owe, b.spun, b.sorry, b.finish, b.struck] as const);
    S.step(STEP);
    S.boats.forEach((b, i) => {
      const [owe, spun, sorry, finish, struck] = was[i];
      if (b.owe > owe) Object.assign(b, { owe, spun });
      if (!b.sorry && sorry) b.sorry = true;
      b.struck = struck;
      if (b.finish && !finish) {
        b.finish = 0;
        b.place = undefined;
        S.results = S.results.filter(o => o !== b);
      }
    });
    S.free = free; // only the server adds time for a beer
    S.events.length = 0;
  }
  function calm() {
    // these only decide when more beer comes, what a duck does next and when a visitor turns up, which is up to the server
    S.mail.wait = 1e9;
    for (const d of S.ducks) d.trip = d.play = d.rest = 1e9;
    if (S.guest) Object.assign(S.guest, { next: 1e9, fire: 1e9 });
  }
  calm();

  function rewind() {
    const upto = Math.min(tick, Math.floor(clock));
    const shown = slides.map(s => s.keys.map((k, i) => s.o[k] + s.off[i]));
    const at = { x: me.x, z: me.z };
    const them = S.boats.slice(1).map(b => ({ x: b.x, z: b.z }));
    wire.unpack(truth);
    calm();
    moves = moves.filter(m => m[0] > sure);
    const plan = new Map(moves.map(m => [m[0], m]));
    const same = upto === tick;
    for (tick = sure; tick < upto;) step(plan.get(++tick));
    slides.forEach((s, j) => {
      const off = s.keys.map((k, i) => (ANGLES.has(k) ? wrap(shown[j][i] - s.o[k]) : shown[j][i] - s.o[k]));
      const far = Math.hypot(off[s.keys.indexOf('x')], off[s.keys.indexOf('z')]) > JUMP;
      s.off = far ? s.keys.map(() => 0) : off;
    });
    if (!same) return;
    const slip = Math.hypot(me.x - at.x, me.z - at.z);
    stats.n++;
    stats.sum += slip;
    stats.worst = Math.max(stats.worst, slip);
    S.boats.slice(1).forEach((b, i) => {
      stats.others = Math.max(stats.others, Math.hypot(b.x - them[i].x, b.z - them[i].z));
    });
  }

  // What has been sent. Steps that repeat the one before are left out.
  let sent: Move = [0, 0, 0, 0, 0];
  let sentAt = 0;
  let due: Move[] = [];
  function post(m: Move) {
    if (m[4] || m[1] !== sent[1] || m[3] !== sent[3] || (!(m[3] & 2) && m[2] !== sent[2])) {
      due.push(m);
      sent = m;
    }
    if (m[4] || tick - sentAt >= (due.length ? 3 : 15)) {
      const d = meter.news(last);
      send({ k: 'in', n: tick, i: due, ...(d === undefined ? {} : { d }) });
      meter.sent(tick, last);
      due = [];
      sentAt = tick;
    }
  }

  return {
    S,
    me,
    stats,
    meter,
    seed,
    /** News from the server. Kept until the next frame. */
    take(m: News, now: number) {
      if (m.f) inbox.length = 0;
      inbox.push(m);
      heard = now;
      meter.came(m.n, m.o ?? 0, now, idle);
      if (m.p) meter.heard(m.p, now);
      live = true;
      starts.push(m.n - now * 0.06);
      if (starts.length > 40) starts.shift();
      if (m.m !== null) spare.push(m.m);
      if (spare.length >= 12) {
        const low = Math.min(...spare);
        if (low < 1) lead = Math.min(60, lead + 1 - low);
        else if (low > 4) lead -= (low - 4) * 0.3;
        spare = [];
      }
      stats.delay = Math.round((lead * 1000) / 60);
    },
    /** The server has stopped, so carry on alone. */
    over() {
      live = false;
    },
    /** The connection dropped and came back, so old timings mean nothing. */
    fresh() {
      starts = [];
      spare = [];
      meter.fresh();
    },
    /** Checks the connection while this player is paused. Call it on every frame that somebody is looking at the numbers. */
    ask(now: number) {
      if (!live || now - askedAt < ASK) return;
      askedAt = now;
      const n = -++asks;
      const d = meter.news(now);
      send({ k: 'ping', n, ...(d === undefined ? {} : { d }) });
      meter.sent(n, now);
    },
    act(a: Act) {
      acts.push(a);
    },
    /** Seconds since the server was last heard from. */
    quiet: (now: number) => (live ? (now - heard) / 1000 : 0),
    /** Moves everything on to now. With steering false the boat sails itself. Returns what the server says happened. */
    frame(now: number, steering: boolean): RaceEvent[] {
      const hands = { rudder: me.rudder, sheet: me.sheet, easing: me.easing, auto: me.auto, help: me.help };
      idle = !steering;
      const dt = Math.min((now - (last || now)) / 1000, 0.25);
      last = now;
      undress();
      if (starts.length && live) {
        const goal = Math.max(...starts) + now * 0.06 + lead;
        const off = goal - clock;
        clock = Math.abs(off) > 30 ? goal : clock + dt * 60 * (1 + Math.max(-0.1, Math.min(0.1, off / 30)));
      } else clock += dt * 60;
      if (inbox.length) {
        for (const m of inbox) {
          wire.merge(truth, m.w);
          sure = m.n;
          for (const e of m.e ?? []) news.push(wire.hear(e));
        }
        inbox.length = 0;
        rewind();
      }
      const k = Math.exp(-7 * dt);
      for (const s of slides) s.off = s.off.map(v => (Math.abs(v) < 1e-4 ? 0 : v * k));
      let n = 0;
      while (tick < Math.floor(clock) && (!live || tick - sure < AHEAD) && n++ < 60) {
        tick++;
        if (!steering) {
          step(undefined);
          continue;
        }
        const flags = (hands.easing ? 1 : 0) + (hands.auto ? 2 : 0) + (hands.help ? 4 : 0);
        const three = (v: number) => Math.round(v * 1000) / 1000;
        const m: Move = [tick, three(hands.rudder), three(hands.sheet), flags, acts.shift() ?? DO.none];
        moves.push(m);
        step(m);
        if (live) post(m);
      }
      if (steering) {
        me.rudder = hands.rudder;
        me.easing = hands.easing;
        me.auto = hands.auto;
        me.help = hands.help;
        if (!me.auto) me.sheet = hands.sheet;
      }
      dress();
      const told = news;
      news = [];
      return told;
    },
  };
}
export type Sync = ReturnType<typeof createSync>;

/** For a screen that only watches: everyone keeps their own color and gets a player's sails, so people stand out from the computer boats. */
export function dressPeople(fleet: Boat[], names: string[]) {
  names.forEach((n, i) => {
    fleet[i].name = n;
  });
  for (const b of fleet) b.you = b.human;
}

/** Gives you the red boat, as always, and whoever had it your color instead. Names stay as they are, except that yours is "You". */
export function dressCrew(fleet: Boat[], names: string[], you: number) {
  names.forEach((n, i) => {
    fleet[i].name = n;
  });
  const mine = fleet[you];
  const red = fleet[0].color;
  fleet[0].color = mine.color;
  mine.color = red;
  mine.name = 'You';
  for (const b of fleet) b.you = b === mine;
}
