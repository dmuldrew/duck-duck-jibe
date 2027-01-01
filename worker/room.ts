// A race between friends. This holds the one true race: players send their steering, and everyone gets the same lake back.
// Nothing here is Cloudflare's own, so the tests can run it.
import { reward, witness } from '../src/awards.ts';
import { credit, deedOf } from '../src/deeds.ts';
import { isLevel } from '../src/levels.ts';
import type { Level } from '../src/levels.ts';
import { isNight } from '../src/nights.ts';
import { create } from '../src/sim.ts';
import type { Boat, NightId, Race } from '../src/types.ts';
import { DO, SEATS, WATCHERS, createWire, letGo, play } from '../src/wire.ts';
import type { Move, No, Ring, ToPlayer, ToRoom, Wire } from '../src/wire.ts';
import { BLOCK } from './door.ts';

/** One connection, from a player or a screen that watches. */
export interface Line {
  send(text: string): void;
  close(): void;
  /** The network address it comes from. */
  from?: string;
}
interface Seat {
  name: string;
  /** Proves that someone coming back is the same person. */
  key: string;
  line: Line | null;
  /** When the connection dropped. */
  left: number;
  boat: Boat | null;
  moves: Move[];
  /** What the hands last did. */
  last: Move | null;
  /** Fewest steps to spare on moves since the last update, or null when none came. */
  spare: number | null;
  heard: number;
  /** The last moves that came and when, until the next update answers them. */
  echo: [step: number, at: number] | null;
  /** How long messages take there and back, in milliseconds, as their device measured it. */
  delay: number | null;
  regret: number;
  /** The last words for the TV. */
  told: ToPlayer | null;
}

/** How often to call beat, in milliseconds: four steps of the race. */
export const BEAT = 1000 / 15;
const LET_GO = 1000; // with no word for this long, the boat sails itself
const GRACE = 20_000; // how long a seat is kept for someone whose connection dropped before the race
const IDLE = 15 * 60_000;
const LONGEST = 15 * 60; // seconds of racing
const HEARD = (SEATS * 20 * BLOCK) / 1000; // messages in one block from a full room, since the game sends up to 20 a second and Cloudflare counts them too
const FOWL = 180; // seconds of Fowl Play, before anyone finds beer
const AFTER = 60; // seconds of sailing on once every person has finished

const plain = (words: unknown, most: number) =>
  String(words ?? '')
    .replace(/[\p{C}\p{Zl}\p{Zp}<>&]/gu, '')
    .trim()
    .slice(0, most);
const ringOf = (v: unknown): Ring | null =>
  Array.isArray(v) && v.length === 2 && v.every(q => Number.isFinite(q) && Math.abs(q) < 100) ? [v[0], v[1]] : null;
const clean = (name: unknown) => plain(String(name ?? '').replaceAll('"', ''), 16) || 'Sailor';

/** take pays for the next BLOCK of time, for the network that opened the room. It answers false when that network has used up its day. */
export function createRoom(
  dice: () => number = Math.random,
  take: (from: string) => Promise<boolean> = async () => true,
) {
  let seats: Seat[] = [];
  /** Screens that only look on. They have no seat, so they can't steer, and only a screen in a hosted room can start a race. */
  let watchers: Line[] = [];
  /** Set up from the watch page. Then the room stays while someone watches, even with nobody in it. */
  let hosted = false;
  let watched = 0; // when a screen was last there
  let easy = true;
  /** For the next race. It stays until somebody picks another. */
  let night: NightId = 'classic';
  /** Kid friendly, normal or advanced, for the next race. */
  let level: Level = 'normal';
  let S: Race | null = null;
  let wire: Wire;
  let seed = 0;
  let free = 0;
  let names: string[] = [];
  let t0 = 0;
  let tick = 0;
  let sent: unknown[] = [];
  /** The delays that the screens were last told. */
  let lags = '';
  /** Race time when the last person finished, or 0. */
  let done = 0;
  let busy = 0;
  /** Who opened the room and how long it is paid for. spent = no more races, but the one being sailed can finish. */
  let bill: { from: string; until: number; heard: number; spent: boolean } | null = null;

  const say = (s: Seat, m: ToPlayer) => s.line?.send(JSON.stringify(m));
  const racing = () => !!S && !done;
  const onTv = () => hosted && watchers.length > 0;
  const show = (line: Line, m: ToPlayer) => line.send(JSON.stringify(m));
  const roomFor = (you: number): ToPlayer => ({
    k: 'room',
    crew: seats.map(q => ({ name: q.name, here: !!q.line })),
    you,
    racing: racing(),
    tv: onTv(),
    night,
    level,
  });
  const tellRoom = () => {
    seats.forEach((s, you) => say(s, roomFor(you)));
    for (const w of watchers) show(w, roomFor(-1));
  };
  /** For each player's boat, in the order they joined the race. */
  const delays = () =>
    names.map((_, i) => {
      const s = seats.find(s => s.boat && s.boat === S?.boats[i]);
      return s?.line ? s.delay : null;
    });
  const start = (line: Line | null, you: number) => {
    if (!line) return;
    show(line, { k: 'go', seed, easy, free, night: S!.night, level: S!.level, names, you });
    show(line, { k: 's', m: null, f: 1, n: tick, w: wire.diff(null, sent), ...(you < 0 ? { d: delays() } : {}) });
  };
  const startSeat = (s: Seat) => start(s.line, wire.fleet.indexOf(s.boat!));
  const pay = (b: NonNullable<typeof bill>, now: number) => {
    b.until = now + BLOCK;
    b.heard = 0;
    take(b.from).then(
      ok => (b.spent ||= !ok),
      e => console.error('Not counted:', e), // a broken counter shouldn't stop anyone playing
    );
  };
  const open = (line: Line, now: number) =>
    pay((bill = { from: line.from ?? '', until: 0, heard: 0, spent: false }), now);
  const dismiss = (why: No) => {
    for (const w of watchers) {
      show(w, { k: 'no', why });
      w.close();
    }
    watchers = [];
  };
  /** Sends everyone away and forgets the room. */
  const shut = (why: No) => {
    for (const s of seats) {
      say(s, { k: 'no', why });
      s.line?.close();
    }
    seats = [];
    S = bill = null;
    hosted = false;
    dismiss(why);
  };
  const stop = () => {
    S = null;
    for (const s of seats) {
      s.boat = null;
      say(s, { k: 'over' });
    }
    for (const w of watchers) show(w, { k: 'over' });
    tellRoom();
  };

  function go(now: number, fowl: boolean) {
    const here = seats.filter(s => s.line);
    if (racing() || here.length < (onTv() ? 1 : 2)) return;
    if (bill?.spent) return shut('much');
    seats = here;
    seed = (dice() * 1e9) | 0;
    free = fowl ? FOWL : 0;
    S = create({ seed, easy, free, night, level, friends: seats.length - 1 });
    S.boats[0].you = false; // nobody plays on this device
    names = seats.map(s => s.name);
    seats.forEach((s, i) => {
      Object.assign(s, {
        boat: S!.boats[i],
        moves: [],
        last: null,
        spare: null,
        heard: now,
        echo: null,
        regret: 0,
        told: null,
      });
      s.boat!.name = s.name;
    });
    wire = createWire(S);
    sent = wire.pack();
    t0 = now;
    tick = done = 0;
    busy = now;
    tellRoom();
    seats.forEach(startSeat);
    for (const w of watchers) start(w, -1);
  }

  const choose = (id: unknown) => {
    if (!isNight(id) || id === night) return;
    night = id;
    tellRoom();
  };

  const pitch = (to: unknown) => {
    if (!isLevel(to) || to === level) return;
    level = to;
    tellRoom();
  };

  function step(S: Race, now: number) {
    tick++;
    for (const s of seats) {
      const b = s.boat;
      if (!b) continue;
      if (now - s.heard > LET_GO) letGo(S, b);
      while (s.moves.length && s.moves[0][0] <= tick) play(S, b, (s.last = s.moves.shift()!));
      s.regret = b.robot && !b.sorry ? s.regret + 1 : 0;
      if (s.regret > 180) S.apologise(b);
    }
    for (const b of S.boats)
      if (b.human && !seats.some(s => s.boat === b)) {
        letGo(S, b); // they left, so their boat finishes without them
        if (!b.sorry && S.t > b.cool) S.apologise(b);
      }
    S.step(1 / 60);
  }

  /** Remembers what to answer in the next update, and the delay that the device measured. */
  const time = (s: Seat, n: number, d: number | undefined, now: number) => {
    s.echo = [n, now];
    if (Number.isFinite(d)) s.delay = Math.max(0, Math.min(9999, Math.round(d!)));
  };

  function hear(s: Seat, m: ToRoom, now: number) {
    if (m.k === 'name') {
      s.name = clean(m.name);
      tellRoom();
    } else if (m.k === 'night') choose(m.night);
    else if (m.k === 'level') pitch(m.level);
    else if (m.k === 'go') go(now, m.fowl === true);
    else if (m.k === 'tell' && S && s.boat) {
      s.told = {
        k: 'tell',
        b: S.boats.indexOf(s.boat),
        t: plain(m.t, 160),
        act: plain(m.act, 40),
        bad: m.bad === true,
        aim: ringOf(m.aim),
      };
      for (const w of watchers) show(w, s.told);
    } else if (m.k === 'ping' && S && s.boat && Number.isInteger(m.n))
      time(s, m.n, m.d, now); // still paused, so the boat goes on sailing itself
    else if (m.k === 'in' && S && s.boat && Number.isInteger(m.n) && Array.isArray(m.i)) {
      s.heard = now;
      time(s, m.n, m.d, now);
      // Only changes are sent, so a thumb that held still while the phone froze has to be remembered
      if (s.boat.robot && s.last) play(S, s.boat, [s.last[0], s.last[1], s.last[2], s.last[3], DO.none]);
      else if (s.boat.robot) Object.assign(s.boat, { robot: false, hold: false });
      const ok = m.i
        .slice(0, 60)
        .filter(q => Array.isArray(q) && q.length === 5 && q.every(Number.isFinite) && q[0] <= tick + 240);
      for (const [n, rudder, sheet, flags, act] of ok)
        s.moves.push([n, Math.max(-1, Math.min(1, rudder)), Math.max(0, Math.min(1, sheet)), flags & 7, act]);
      s.moves.splice(0, s.moves.length - 300);
      const early = ok.length ? ok[0][0] - tick - 1 : m.n - tick - 3;
      s.spare = Math.min(s.spare ?? 1e9, early);
    }
  }

  return {
    /** Someone has connected. They have to say hi before anything else counts. */
    join(line: Line) {
      let seat: Seat | null = null;
      const no = (why: No) => {
        line.send(JSON.stringify({ k: 'no', why } satisfies ToPlayer));
        line.close();
      };
      return {
        hear(text: string, now: number) {
          if (bill && ++bill.heard > HEARD) pay(bill, now); // a flood costs more
          if (text.length > 4000) return;
          let m: ToRoom;
          try {
            m = JSON.parse(text);
          } catch {
            return;
          }
          if (!m || typeof m !== 'object') return;
          if (seat) {
            if (seat.line !== line) return; // they have connected again since
            if (m.k === 'bye') {
              seats = seats.filter(s => s !== seat);
              seat = null;
              line.close();
              tellRoom();
            } else hear(seat, m, now);
            return;
          }
          if (watchers.includes(line)) {
            if (m.k === 'bye') {
              watchers = watchers.filter(w => w !== line);
              line.close();
              if (hosted) tellRoom();
            } else if (m.k === 'night' && hosted) choose(m.night);
            else if (m.k === 'level' && hosted) pitch(m.level);
            else if (m.k === 'go' && hosted) go(now, m.fowl === true); // somebody at the TV pressed Play again
            return;
          }
          if (m.k === 'watch') {
            if (m.make ? seats.length || hosted : !seats.length && !hosted) return no(m.make ? 'taken' : 'gone');
            if (watchers.length >= WATCHERS) return no('full');
            if (m.make) {
              hosted = true;
              night = isNight(m.night) ? m.night : 'classic';
              level = isLevel(m.level) ? m.level : 'normal';
              open(line, now);
              busy = now;
            }
            watched = now;
            watchers.push(line);
            if (hosted) tellRoom();
            else show(line, roomFor(-1));
            if (S) {
              start(line, -1);
              for (const s of seats) if (s.boat && s.told) show(line, s.told);
            } else if (m.back) show(line, { k: 'over' }); // it may still be showing a race that ended while it was away
            return;
          }
          if (m.k !== 'hi' || typeof m.key !== 'string' || m.key.length < 16) return;
          const { key } = m;
          const old = seats.find(s => s.key === key);
          if (old) {
            const was = old.line;
            old.line = line;
            old.name = clean(m.name);
            was?.close();
            seat = old;
          } else {
            if (!seats.length && !hosted && !m.make) return no('gone');
            if ((seats.length || hosted) && m.make) return no('taken');
            if (seats.length >= SEATS) return no('full');
            if (!seats.length) easy = m.easy !== false;
            if (m.make) {
              night = isNight(m.night) ? m.night : 'classic';
              level = isLevel(m.level) ? m.level : 'normal';
              open(line, now);
            }
            seat = {
              name: clean(m.name),
              key,
              line,
              left: 0,
              boat: null,
              moves: [],
              last: null,
              spare: null,
              heard: now,
              echo: null,
              delay: null,
              regret: 0,
              told: null,
            };
            seats.push(seat);
          }
          busy = now;
          tellRoom();
          if (S && seat.boat) startSeat(seat);
          else if (m.back) say(seat, { k: 'over' }); // the same for a phone that was asleep
        },
        /** True once they are in, so that connections which never say hi can be dropped. */
        met: () => !!seat || watchers.includes(line),
        gone(now: number) {
          if (watchers.includes(line)) {
            watchers = watchers.filter(w => w !== line);
            if (hosted) tellRoom();
          }
          if (!seat || seat.line !== line) return;
          seat.line = null;
          seat.left = now;
          tellRoom();
        },
      };
    },
    /** Moves the race on to now and tells everyone. Call it every BEAT. Returns false once the room is empty and can be forgotten. */
    beat(now: number): boolean {
      const kept = seats.filter(s => s.line || s.boat || now - s.left < GRACE);
      if (kept.length !== seats.length) {
        seats = kept;
        tellRoom();
      }
      if (watchers.length) watched = now;
      if (!seats.some(s => s.line || now - s.left < GRACE)) {
        const race = !!S;
        seats = [];
        if (!hosted || now - watched > GRACE) {
          shut('gone');
          return false;
        }
        if (race) {
          busy = now;
          stop(); // everyone left, so the screen goes back to waiting for players
        }
      }
      if (!S && now - busy > IDLE) {
        shut('idle');
        return false;
      }
      if (bill && now >= bill.until) pay(bill, now);
      if (!S && bill?.spent) {
        shut('much');
        return false;
      }
      if (!S) return true;
      const goal = Math.floor((now - t0) * 0.06);
      if (goal - tick > 60) t0 += ((goal - tick - 4) * 1000) / 60; // the server stalled: carry on from here instead of racing to catch up
      const upto = Math.floor((now - t0) * 0.06);
      while (tick < upto) step(S, now);
      for (const e of S.events) {
        const deed = deedOf(S, e);
        if (deed) credit(deed.b, deed.k);
        witness(S, e);
      }
      reward(S, done > 0);
      const all = wire.pack();
      const e = S.events.map(wire.tell);
      S.events.length = 0;
      const o = Math.max(0, Math.round(now - t0 - tick / 0.06));
      const rest = JSON.stringify({ n: tick, o, w: wire.diff(sent, all), ...(e.length ? { e } : {}) }).slice(1);
      sent = all;
      for (const s of seats)
        if (s.boat) {
          const echo = s.echo ? `"p":[${s.echo[0]},${Math.round(now - s.echo[1])}],` : '';
          s.line?.send(`{"k":"s","m":${s.spare},${echo}${rest}`);
          s.spare = s.echo = null;
        }
      const lag = JSON.stringify(delays());
      for (const w of watchers) w.send(`{"k":"s","m":null,${lag === lags ? '' : `"d":${lag},`}${rest}`);
      lags = lag;
      if (!done && (S.boats.every(b => !b.human || b.finish) || (S.t > LONGEST && !free))) {
        done = S.t;
        busy = now;
        tellRoom();
      }
      if (done && (S.t > done + AFTER || S.boats.every(b => b.finish))) stop();
      return true;
    },
  };
}
