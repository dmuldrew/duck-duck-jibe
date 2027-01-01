// The page for a TV or laptop that everyone looks at: each player's view of the race, all at once. It only watches, so nothing here steers.
import { points, pts } from './deeds.ts';
import { createLevelButtons, createNightCards } from './cards.ts';
import { badTrim, drawDial, shift } from './dial.ts';
import { $ } from './dom.ts';
import {
  PARTY,
  findRooms,
  invited,
  linkTo,
  list,
  newCode,
  openLink,
  openWatch,
  ownLevel,
  ownNight,
  readCode,
} from './friends.ts';
import type { Link } from './friends.ts';
import { drawGuide, guideEnd } from './guide.ts';
import { advice, createHelm } from './helm.ts';
import { three } from './leaders.ts';
import type { Row } from './leaders.ts';
import { createMeter, speedy } from './meter.ts';
import type { Meter } from './meter.ts';
import { NIGHTS } from './nights.ts';
import { createMenuPad, createPads, isHalf, jolt, kind, silent } from './pad.ts';
import { drawQR } from './qr.ts';
import { createScene } from './scene.ts';
import { create } from './sim.ts';
import { createSpeaker } from './speaker.ts';
import { createSync, dressPeople } from './sync.ts';
import type { Sync } from './sync.ts';
import type { Boat, NightId, Race } from './types.ts';
import { SEATS } from './wire.ts';
import type { No, Ring, ToPlayer } from './wire.ts';

const show = (id: string, on: boolean) => {
  if ($(id).hidden === on) $(id).hidden = !on;
};
const put = (e: Element, t: string) => {
  if (e.textContent !== t) e.textContent = t;
};
const text = (id: string, t: string) => put($(id), t);
const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const nth = (n: number) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const start = () => {
  try {
    return createScene($<HTMLCanvasElement>('lake'));
  } catch (e) {
    text('why', 'This browser could not start 3D graphics.');
    throw e;
  }
};
const scene = start();
const rooms = findRooms();
const code = $<HTMLInputElement>('wcode');

let S: Race;
/** The race being watched, or null while the computer boats sail behind the words. */
let sync: Sync | null = null;
let link: Link | null = null;
let crew: Extract<ToPlayer, { k: 'room' }> | null = null;
let snag = '';
let ended = false; // the room has stopped the race
let acc = 0;
interface View {
  boat: Boat;
  box: HTMLElement;
  place: Element;
  name: Element;
  /** How long this player's messages take there and back. */
  lag: Element;
  now: Element;
  dial: HTMLCanvasElement;
  /** The sail is badly trimmed. */
  off: boolean;
  /** The wind is helping (1) or hurting (-1). */
  swing: number;
  /** Where its player is aiming bread from a phone, from the boat. */
  aim: Ring | null;
  /** Its player steers with a phone that leaves the lake to this screen. */
  phone: boolean;
  /** Pictures of the controls, as a game begins. */
  guide: HTMLElement;
  /** What the player should know, and what to press on their phone. */
  note: HTMLElement;
  act: HTMLElement;
}
let views: View[] = [];
const speaker = createSpeaker();
let quiet = false;
const hush = (v: boolean) => {
  quiet = v;
  speaker.mute(v);
  text('wsound', v ? 'Sound off' : 'Sound on');
  $('wsound').setAttribute('aria-pressed', String(!v));
};
$('wsound').onclick = () => hush(!quiet);
for (const k of ['pointerup', 'keydown'])
  addEventListener(k, () => {
    if (!crew?.tv) return;
    speaker.wake();
    text('wquiet', '');
  });
addEventListener('keydown', e => {
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key.toLowerCase() === 'm') hush(!quiet);
  if (e.key.toLowerCase() === 'f' && !e.repeat) full();
});

/** Fills the screen, or goes back. Some phones can't. */
const full = () => {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen().catch(() => {});
};
$('wfull').onclick = () => {
  full();
  $('wfull').blur(); // so that the space bar doesn't press it again
};
show('wfull', document.fullscreenEnabled);
document.addEventListener('fullscreenchange', () =>
  put($('wfull').lastElementChild!, document.fullscreenElement ? 'Leave full screen' : 'Full screen'),
);
// With the whole screen in use, the button and the pointer go away until the mouse moves
let rest = 0;
const stir = () => {
  document.body.classList.remove('rest');
  clearTimeout(rest);
  rest = window.setTimeout(() => document.body.classList.add('rest'), 3000);
};
for (const k of ['pointermove', 'pointerdown']) addEventListener(k, stir);
stir();
// Four views need a real graphics chip. PlayCanvas knows which one it got, but leaves that out of its types.
const { unmaskedRenderer = '' } = scene.app.graphicsDevice as { unmaskedRenderer?: string };
show('wslow', /swiftshader|llvmpipe|software|basic render/i.test(unmaskedRenderer));

/** Where each view goes, from 0 to 1. Up to three are as wide as the screen, one above the other. Four are two by two. */
function layout(n: number): [x: number, y: number, w: number, h: number][] {
  const cols = n > 3 ? 2 : 1;
  const rows = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, i) => [(i % cols) / cols, Math.floor(i / cols) / rows, 1 / cols, 1 / rows]);
}
function arrange() {
  const places = layout(views.length);
  // In a stack, the clock hangs over the middle of the top view, where the wind arrow would be
  const stacked = views.length === 2 || views.length === 3;
  const clock = stacked ? $('wclock').offsetHeight / innerHeight : 0;
  scene.split(
    views.map(({ boat }, i) => {
      const [x, y, w, h] = places[i];
      return { boat, rect: [x, 1 - y - h, w, h], hid: y ? 0 : clock / h };
    }),
  );
  views.forEach(({ box }, i) => {
    const [x, y, w, h] = places[i].map(v => `${v * 100}%`);
    Object.assign(box.style, { left: x, top: y, width: w, height: h });
    box.classList.toggle('short', places[i][3] < 1);
    box.classList.toggle('slim', views.length === 3);
    box.classList.toggle('top', !places[i][1]);
  });
}

let night = NIGHTS.classic;
/** Scenery and music for a night. The boats change when the next race is loaded. */
function dress(id: NightId) {
  if (NIGHTS[id] === night) return;
  night = NIGHTS[id];
  scene.setNight(night);
  speaker.setNight(id);
}
scene.onBoom(d => {
  if (crew?.tv) speaker.boom(d);
});
/** Opens or closes the sheet with the race nights. */
const openNights = (on: boolean) => {
  show('nights', on);
  words();
};
const markNight = createNightCards(id => {
  link?.send({ k: 'night', night: id });
  openNights(false);
});
$('wnight').onclick = () => {
  markNight(crew!.night);
  openNights(true);
  $('nights').scrollTop = 0;
};
const markLevel = createLevelButtons('wlevel', level => link?.send({ k: 'level', level }));
$('nback').onclick = () => openNights(false);

/** Computer boats, for something to look at until the race starts. */
function idle() {
  sync = null;
  speaker.stop();
  views = [];
  $('views').replaceChildren();
  dress(crew?.night ?? ownNight());
  S = create({ seed: (Math.random() * 1e9) | 0, easy: true, night: night.id, level: crew?.level ?? ownLevel() });
  Object.assign(S.boats[0], { robot: true, tack: -1, lastTack: -99, stage: 0, corridor: 45 });
  scene.load(S);
  window.duck = { S, scene };
}
function begin(m: Extract<ToPlayer, { k: 'go' }>) {
  if (sync?.seed === m.seed) return sync.fresh(); // the same race, after the connection came back
  dress(m.night);
  show('nights', false);
  S = create({ seed: m.seed, easy: m.easy, free: m.free, night: m.night, level: m.level, friends: m.names.length - 1 });
  dressPeople(S.boats, m.names);
  ended = false;
  sync = createSync(S, m.you, () => {}, m.seed);
  scene.load(S);
  views = S.boats
    .filter(b => b.human)
    .map(boat => {
      const box = document.createElement('div');
      box.className = 'pane';
      box.innerHTML =
        '<div class="tell"><p class="note" hidden></p><p class="act" hidden></p></div><div class="guide" hidden></div><div class="side"><div class="card"><span class="big"></span><section><div><b></b><small></small></div><p></p></section></div></div><canvas></canvas>';
      const [place, name, lag, now] = ['.big', 'b', 'small', 'section p'].map(q => box.querySelector(q)!);
      put(name, boat.name);
      const dial = box.querySelector('canvas')!;
      const [note, act, guide] = ['.note', '.act', '.guide'].map(q => box.querySelector<HTMLElement>(q)!);
      return {
        boat,
        box,
        place,
        name,
        lag,
        now,
        dial,
        off: false,
        swing: 0,
        aim: null,
        phone: false,
        guide,
        note,
        act,
      };
    });
  $('views').replaceChildren(...views.map(v => v.box));
  show('wclock', true);
  labels(); // the clock needs its words before it can be measured
  arrange();
  window.duck = { S, scene };
}

const APART: Record<No | 'lost', string> = {
  gone: 'There is no race with that code right now. Codes stop working when everyone leaves.',
  full: 'That race already has as many screens watching as it can take.',
  taken: 'That did not work. Try again.',
  idle: 'Nobody started the race, so it was closed.',
  cap: 'Races with friends are closed for the day.',
  much: 'This network has used up its races with friends for today. You can still watch one that a friend starts somewhere else.',
  down: 'Races with friends are not working right now. Try again later.',
  lost: 'Lost the connection to the race. Check your internet and try again.',
};
const HOW = `Scan this with a phone, or open the game there, tap ${PARTY}, then Join with a code.`;
/** Shown when a controller could join, with a word about sound once somebody has used one. */
const PLUG = ' Or press a button on a controller connected to this screen.';
function join(race: string, make = false) {
  snag = '';
  stand();
  link?.leave();
  link = openWatch(rooms!, race, make ? ownNight() : null, {
    hear(m) {
      if (m.k === 'room') {
        crew = m;
        if (!sync && (night.id !== m.night || S.level !== m.level)) idle();
        if (eager !== null && m.tv) sit(eager);
        eager = null;
        history.replaceState(null, '', `${location.pathname}?race=${race}`); // so a reload comes back to it
      }
      if (m.k === 'go') begin(m);
      if (m.k === 's') {
        sync?.take(m, performance.now());
        if (m.d && crew?.tv)
          for (const v of views) {
            const lag = m.d[S.boats.indexOf(v.boat)] ?? null;
            put(v.lag, lag === null ? '' : `${lag} ms`);
            v.lag.classList.toggle('slow', lag !== null && speedy(lag) === 'Slow');
          }
      }
      if (m.k === 'tell') {
        const v = views.find(v => v.boat === S.boats[m.b]);
        if (!v) return;
        v.aim = m.aim ?? null;
        // before the start a controller always has something to say, so silence means that the lake is on the phone now
        if (m.t || m.act || S.t < 0) v.phone = !!(m.t || m.act);
        put(v.note, m.t);
        put(v.act, m.act);
        v.note.hidden = !m.t;
        v.act.hidden = !m.act;
        v.note.classList.toggle('bad', m.bad && !!m.t); // red, and on the other side, with what to press under it
        return;
      }
      if (m.k === 'over') {
        ended = true;
        speaker.stop();
        sync?.over();
      }
      if (m.k !== 's') words();
    },
    back(on) {
      if (on) sync?.fresh();
    },
    over(why) {
      stand();
      link = crew = null;
      snag = APART[why];
      show('nights', false);
      if (sync || night.id !== ownNight() || S.level !== ownLevel()) idle();
      history.replaceState(null, '', location.pathname);
      words();
    },
  });
  words();
}
$('wform').onsubmit = e => {
  e.preventDefault();
  const race = readCode(code.value);
  if (race && rooms) return join(race);
  snag = 'A race code is six letters. Players see it on their Invite friends screen.';
  words();
};

$('wnew').onclick = () => {
  speaker.wake();
  join(newCode(), true);
};

/** Who is here, while there is still room for more. */
const waiting = (names: string[]) =>
  !names.length
    ? crew?.tv
      ? `Up to ${SEATS} people can play, with a phone or a game controller each.`
      : ''
    : names.length > 1
      ? `${list(names)} are here. Any of them can start, and there is room for ${SEATS - names.length} more.`
      : `${names[0]} is here, and ${crew?.tv ? 'can start now or wait for friends' : 'needs somebody to race'}.`;

/** A box for each player, and an empty one for each place left. */
const places = () =>
  Array.from({ length: SEATS }, (_, i) => {
    const player = crew?.crew[i];
    const li = document.createElement('li');
    li.className = !player ? 'open' : player.here ? 'in' : 'wait';
    li.textContent = !player ? 'Open' : player.name + (player.here ? '' : ' (away)');
    return li;
  });

// ---- Controllers plugged into this screen ----
// Each one takes a place in the room, just as a phone would, so the room can't tell the difference.
interface Seat {
  slot: number;
  /** Which controller, by the browser's number. */
  pad: number;
  link: Link;
  helm: ReturnType<typeof createHelm>;
  /** The boat, and the race it belongs to. */
  you: number;
  seed: number;
  /** The last step heard about. Moves for a step that has gone are done straight away. */
  step: number;
  sent: string;
  meter: Meter;
  at: number;
  /** When it joined. */
  sat: number;
  told: string;
}
let seats: Seat[] = [];
const pads = createPads((was, now) => {
  // a pair of Joy-Cons was split or joined: the first player keeps their place, and a second one has nothing left to hold
  const [first, ...rest] = seats.filter(s => was.includes(s.pad));
  if (first) first.pad = now;
  for (const s of rest) s.link.leave();
  seats = seats.filter(s => !rest.includes(s));
});
const menuPad = createMenuPad();
/** The controller that pressed New game, which joins as soon as there is a game. */
let eager: number | null = null;
const stand = () => {
  for (const s of seats) s.link.leave();
  seats = [];
};
function sit(pad: number) {
  const slot = Array.from({ length: SEATS }, (_, i) => i + 1).find(n => !seats.some(s => s.slot === n));
  if (!slot || !link) return;
  const seat: Seat = {
    slot,
    pad,
    helm: createHelm(),
    you: -1,
    seed: NaN,
    step: 0,
    sent: '',
    meter: createMeter(),
    at: 0,
    sat: performance.now(),
    told: '',
    link: openLink(
      rooms!,
      link.code,
      null,
      () => `Player ${slot}`,
      true,
      {
        hear(m) {
          if (m.k === 'go' && m.seed !== seat.seed)
            Object.assign(seat, { you: m.you, seed: m.seed, helm: createHelm(), meter: createMeter(), told: '' });
          if (m.k === 's') {
            seat.step = m.n;
            if (m.p) seat.meter.heard(m.p, performance.now());
          }
        },
        back() {
          seat.meter.fresh();
        },
        over() {
          seats = seats.filter(s => s !== seat);
          words();
        },
      },
      `-pad${slot}`,
    ),
  };
  seats.push(seat);
  words();
}
/** After a game the first button plays the same again and the second plays the other kind. Before one, they are a race and Fowl Play. */
const again = () => !!sync && S.free > 0;
$('wgo').onclick = () => link?.send({ k: 'go', fowl: again() });
$('wfowl').onclick = () => link?.send({ k: 'go', fowl: !again() });
function handlePads(dt: number) {
  const all = pads.poll(!crew?.racing);
  show('wpair', !!crew?.tv && !crew.racing && all.some(p => p.pair));
  menuPad(null, dt);
  for (const p of all) {
    const seated = seats.some(s => s.pad === p.index);
    if (!p.hit.size) {
      if (p.trim && (seated || !crew)) menuPad(p, dt);
      continue;
    }
    if (crew?.tv && !seated) {
      // a controller that comes back can have a new number, and takes the place it had
      if (p.pair === 'undecided') continue; // the panel asks whether they are sharing it
      const gone = seats.filter(s => !all.some(q => q.index === s.pad));
      const lost = gone.find(s => kind(s.pad) === kind(p.index)) ?? gone[0];
      if (lost) lost.pad = p.index;
      else if (!crew.racing && crew.crew.length < SEATS) sit(p.index);
    } else if (!seats.some(s => s.pad === p.index && performance.now() - s.sat < 700)) {
      // not the same press that joined
      if (seated || !crew) menuPad(p, dt);
      if (link && !crew && p.pair !== 'undecided') eager = p.index;
    }
  }
  if (!sync || ended) return;
  const now = performance.now();
  for (const s of seats) {
    const b = s.seed === sync.seed ? S.boats[s.you] : null;
    const p = all.find(q => q.index === s.pad);
    if (!b || !p) continue; // the room lets a boat with nobody at the helm sail itself
    const m = s.helm.move(S, b, p, dt);
    const sig = String(m);
    if (m[4] || (sig !== s.sent && now - s.at > 45) || now - s.at > 250) {
      s.link.send({ k: 'in', n: s.step, i: [[s.step, m[1], m[2], m[3], m[4]]], d: s.meter.news(now) });
      s.meter.sent(s.step, now);
      s.sent = sig;
      s.at = now;
    }
    const words = advice(S, b, isHalf(s.pad), s.helm.aim);
    const told = JSON.stringify(words);
    if (told !== s.told) {
      s.link.send({ k: 'tell', ...words });
      s.told = told;
    }
  }
}

/** The panel in the middle: a code to type in, who is here, or who won. Away while they race. */
function words() {
  const done = !!sync && (ended || views.every(v => v.boat.finish));
  show('watch', (!sync || done) && !!$('nights').hidden);
  const names = crew?.crew.filter(q => q.here).map(q => q.name) ?? [];
  const room = !!crew && names.length < SEATS; // somebody can still join
  show('wform', !link && !!rooms);
  show('wnew', !link && !!rooms);
  show('wscan', room);
  if (room && link) {
    drawQR($('wqr'), linkTo(link.code));
    text('wbig', link.code);
  }
  show('wcrew', !!crew);
  $('wcrew').replaceChildren(...places());
  show('wsound', !!crew?.tv);
  show('wstart', !!crew?.tv && !crew.racing && names.length > 0);
  show('wrow', !!crew?.tv && !crew.racing);
  if (crew) {
    text('wnight0', NIGHTS[crew.night].name);
    markLevel(crew.level);
  }
  text('wgo', done ? 'Play again' : 'Start race');
  text('wfowl', done && S.free ? 'Start race' : 'Fowl Play');
  $('watch').classList.toggle('done', done);
  show('wlist', done);
  show('wclock', !!sync);
  if (!sync || done) show('wlead', false);
  text('wquiet', seats.length && silent() ? 'Click here or press a key once to turn the sound on.' : '');
  if (done) {
    const order = S.free ? [...S.boats].sort((a, b) => +!!b.human - +!!a.human || pts(b) - pts(a)) : S.order();
    const best = order.findIndex(b => b.human);
    const { name, finish } = order[best];
    const people = order.filter(b => b.human).map(pts);
    const tied = order.filter(b => b.human && pts(b) === people[0]).map(b => b.name);
    if (S.free && people.length < 2) text('wtitle', `${name} got ${points(people[0])}`);
    else if (S.free)
      text('wtitle', tied.length === people.length ? 'A tie!' : `${list(tied)} ${tied.length > 1 ? 'tied' : 'won'}!`);
    else text('wtitle', !finish ? 'The race is over' : best ? `${name} came in ${nth(best + 1)}` : `${name} won!`);
    text(
      'wsay',
      crew?.tv
        ? names.length
          ? `Press Play again here, or on any phone or controller. Nobody has to scan again.${room ? ' New friends can scan this to join.' : ''}`
          : 'Nobody is here right now. Wake your phone to come back, or scan this to join.'
        : room
          ? `${HOW} The next one will show up here.`
          : 'The next one will show up here when somebody starts it.',
    );
    $('wlist').replaceChildren(
      ...order.map((b, i) => {
        const li = document.createElement('li');
        const who = document.createElement('span');
        if (b.human) li.className = 'you';
        who.textContent = b.name;
        if (b.award) {
          const prize = document.createElement('small');
          prize.textContent = b.award;
          who.append(' ', prize);
        }
        li.append(S.free ? '' : nth(i + 1), who, S.free ? points(pts(b)) : b.finish ? mmss(b.finish) : 'Still sailing');
        return li;
      }),
    );
    return;
  }
  text('wtitle', !crew ? 'Watch a race' : room ? 'Join the race' : 'Waiting for the start');
  text(
    'wsay',
    !rooms
      ? 'Races with friends are not part of this copy of the game.'
      : crew
        ? room
          ? `${waiting(names)} ${HOW}${crew.tv ? PLUG : ''}`.trim()
          : `${list(names)} are here. Any of them can start, and it will show up here.`
        : link
          ? 'Rowing out to the start.'
          : snag ||
            "See every player's view on one screen. Start a new game here for up to four people, who steer with phones or game controllers, or type the code of a race to watch it.",
  );
}
function doing(b: Boat) {
  const knots = `${(b.v / 0.5144 / S.T.speedUp).toFixed(1)} knots`;
  if (S.free) return `${pts(b) === 1 ? 'point' : 'points'}${b.finish ? '' : `, ${b.robot ? 'sailing itself' : knots}`}`;
  if (b.finish) return `Finished in ${mmss(b.finish)}`;
  if (S.t < 0) return knots;
  if (b.owe) return b.sorry ? (b.owe > 400 ? 'Owes two spins' : 'Owes a spin') : 'Owes an apology';
  if (b.held) return 'Lunch is on its way';
  const lap = `Lap ${Math.min(S.T.laps, Math.floor(b.leg / 3) + 1)} of ${S.T.laps}`;
  if (crew?.tv && !b.robot) {
    const m = S.target(b);
    return `${lap}. ${m.name[0].toUpperCase()}${m.name.slice(1)}: ${Math.round(Math.hypot(m.x - b.x, m.z - b.z))} m`;
  }
  return `${lap}, ${b.robot ? 'sailing itself' : knots}`;
}
/** The top three, and any player further back. */
const ahead = (order: Boat[], value: (b: Boat) => string) =>
  order.flatMap((b, i): Row[] => (i < 3 || b.human ? [[`${i + 1}`, b.name, value(b), !!b.human]] : []));
function leaders(order: Boat[]) {
  const worst = [...S.boats].sort((a, b) => pts(b) - pts(a));
  text('lt1', S.free ? 'Fowl Play' : 'This race');
  three('l1', S.free ? ahead(worst, b => `${pts(b)}`) : ahead(order, () => ''), '');
  show('lduck', !S.free);
  three(
    'l2',
    worst
      .filter(b => pts(b) > 0)
      .slice(0, 3)
      .map((b, i) => [`${i + 1}`, b.name, `${pts(b)}`, !!b.human]),
    'All behaving',
  );
}
/** Shows a player their controls until the race is about to start. Somebody who sees the lake on their own screen has them there. */
function pictures(v: View) {
  const seat = seats.find(s => s.seed === sync?.seed && S.boats[s.you] === v.boat);
  const hands = seat ? (isHalf(seat.pad) ? 'half' : 'pad') : v.phone ? 'phone' : null;
  const trouble = !v.note.hidden && v.note.classList.contains('bad'); // it goes in the same corner
  drawGuide(v.guide, S.t < guideEnd(S.free) && !trouble ? hands : null, S.free > 0);
}
function labels() {
  const order = S.order();
  show('wlead', S.t >= 0);
  leaders(order);
  for (const v of views) {
    if (S.free) put(v.place, points(pts(v.boat)).split(' ')[0]);
    else put(v.place, nth(v.boat.finish ? v.boat.place! : order.indexOf(v.boat) + 1));
    put(v.now, doing(v.boat));
    pictures(v);
  }
  const late = sync!.quiet(performance.now()) > 1.5;
  text(
    'wclock',
    late
      ? 'Reconnecting'
      : S.t < 0
        ? `Starts in ${mmss(0.99 - S.t)}`
        : mmss(S.free ? Math.max(0, S.free - S.t + 0.99) : S.t),
  );
  text(
    'wcount',
    S.t < 0 && S.t > -5
      ? String(Math.ceil(-S.t))
      : S.t >= 0 && S.t < 1.2
        ? 'Go!'
        : S.guest?.count && S.guest.count > 0
          ? String(Math.ceil(S.guest.count))
          : '',
  );
}

/** How far tonight's visitor is from the closest player. */
const away = () =>
  Math.min(...views.map(({ boat: b }) => (S.guest ? Math.hypot(S.guest.x - b.x, S.guest.z - b.z) : 0)));

let slow = 0;
let heavy = 0.016;
let settle = 4;
scene.app.on('update', (raw: number) => {
  const dt = Math.min(raw, 0.1);
  if (raw < 1) {
    heavy += (raw - heavy) * 0.02;
    if ((settle -= raw) < 0 && heavy > 0.027) {
      settle = 4;
      scene.soften();
    }
  } // struggling: draw a little less sharply rather than stutter
  handlePads(dt);
  if (sync) {
    for (const e of sync.frame(performance.now(), false)) {
      if (e.type === 'bribe') scene.party.bribe(e.b, e.n);
      if (e.type === 'finish') words();
      if (crew?.tv) speaker.hear(e, away());
      for (const s of seats) if (s.seed === sync.seed && S.boats[s.you]) pads.rumble(s.pad, jolt(e, S.boats[s.you]));
    }
    // everyone's boat makes the same sounds, so listen from the first one still sailing
    if (crew?.tv && !ended) speaker.play(S, (views.find(v => !v.boat.finish) ?? views[0]).boat);
  } else {
    for (acc += dt; acc >= 1 / 60; acc -= 1 / 60) S.step(1 / 60);
    S.events.length = 0;
    if (S.boats[0].finish) idle();
  }
  scene.aim(
    views.flatMap(v => {
      const p = seats.find(s => s.seed === sync?.seed && S.boats[s.you] === v.boat)?.helm.aim.ring(S, v.boat);
      if (p) return [p];
      return v.aim && !v.boat.finish ? [{ x: v.boat.x + v.aim[0], z: v.boat.z + v.aim[1] }] : [];
    }),
  );
  scene.draw(dt);
  for (const v of views) {
    v.dial.hidden = !crew?.tv || !!v.boat.finish;
    if (v.dial.hidden) continue;
    v.off = badTrim(v.boat, v.off);
    v.swing = shift(S, v.boat, v.swing);
    drawDial(v.dial, S, v.boat, v.off, v.swing);
  }
  if (sync && (slow -= dt) <= 0) {
    slow = 0.1;
    labels();
  }
});
addEventListener('resize', arrange);

/** Nobody touches this screen during a race, so ask it not to go dark. */
const stayOn = () => {
  if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {});
};
document.addEventListener('visibilitychange', stayOn);
stayOn();

scene.size();
scene.setNight(night);
idle();
words();
const race = invited();
if (race && rooms) join(race);
scene.app.start();
$('wait').remove();
