// Controls, on-screen instruments, sound and the race flow.
import { createAim } from './aim.ts';
import { createAmbience } from './ambience.ts';
import { createBoard } from './board.ts';
import type { BoardKind, Run } from './board.ts';
import { findCloud } from './cloud.ts';
import { reward, witness } from './awards.ts';
import { createLevelButtons, createNightCards } from './cards.ts';
import { LATE } from './committee.ts';
import { DEEDS, boatOf, credit, deedOf, named, points, pts, sober } from './deeds.ts';
import { CREAM, DUCK, INK, TACK, WIND, badTrim, drawDial, pen, shift, shouldTack } from './dial.ts';
import { $ } from './dom.ts';
import { createEffects } from './effects.ts';
import {
  LEVEL,
  NIGHT,
  PARTY,
  list,
  findRooms,
  invited,
  linkTo,
  newCode,
  openLink,
  ownLevel,
  ownNight,
  readCode,
  remember,
  wasIn,
  watchPage,
} from './friends.ts';
import type { Link } from './friends.ts';
import { drawGuide, guideEnd } from './guide.ts';
import { DODGE, GENTLY, HOLD, MOBBED, aimWords, rolled } from './helm.ts';
import { three } from './leaders.ts';
import { LEVELS } from './levels.ts';
import type { Level } from './levels.ts';
import { speedy, steady } from './meter.ts';
import { createMusic } from './music.ts';
import type { Music } from './music.ts';
import { NIGHTS, onNow } from './nights.ts';
import { drawQR } from './qr.ts';
import { createMenuPad, createPads, jolt, silent } from './pad.ts';
import type { Pad } from './pad.ts';
import { ROBBED, ROBBING, thief, victim } from './helm.ts';
import { createPenance } from './penance.ts';
import { createQuack } from './quack.ts';
import { createScene } from './scene.ts';
import { createSchool } from './school.ts';
import { hear, unhear } from './sensor.ts';
import { COURSE, D, LANE, bestBoom, clamp, create, helped, polar, shore, wrap } from './sim.ts';
import { createStats } from './stats.ts';
import type { Stat, Stats } from './stats.ts';
import { createSync, dressCrew } from './sync.ts';
import type { Sync } from './sync.ts';
import { FEEL, FULL, createTilt } from './tilt.ts';
import type { Feel, Sense } from './tilt.ts';
import { createTuner, tuning } from './tune.ts';
import { DO, SEATS, throwAt } from './wire.ts';
import type { Act, No, Ring, ToPlayer } from './wire.ts';
import type { Bank, Boarder, Boat, Duck, NightId, PlaneTrouble, Race, RaceEvent, Rule } from './types.ts';

/** Sets a button's on or off state. */
const press = (id: string, on: boolean) => $(id).setAttribute('aria-pressed', String(on));
/** An element's first child, or its nth counting from 0. */
const part = (id: string, n = 0) => $(id).children[n] as HTMLElement;
const show = (id: string, on: boolean) => {
  if ($(id).hidden === on) $(id).hidden = !on;
};
const text = (id: string, t: string) => {
  if ($(id).textContent !== t) $(id).textContent = t;
};
const mmss = (t: number) => {
  t = Math.max(0, t);
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
};
const nth = (n: number) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const store = {
  get: (k: string) => {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  set: (k: string, v: string) => {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};
const start = () => {
  try {
    return createScene($<HTMLCanvasElement>('lake'));
  } catch (e) {
    $('why').textContent = 'This browser could not start 3D graphics.';
    throw e;
  }
};
const scene = start();

// Tonight's race: a theme night or a special event, kept between visits
let picked = NIGHTS[ownNight()];
/** What the lake is dressed for. With friends it's the night they picked together. */
let night = picked;
let raceEasy = true;
/** The level picked on the start screen. S.level says what the race being sailed has. */
let level = ownLevel();
let S: Race;
let me: Boat;
let mode: 'menu' | 'race' | 'pause' | 'end' = 'menu';
let easy = store.get('duck-fleet') !== 'keen';
let acc = 0;
/** The connection to a friend's race, and the race itself while one is on. */
let link: Link | null = null;
let sync: Sync | null = null;
let note: { t: string; until: number; bad: boolean } | null = null;
let frames = 0;
let secs = 0;
let worst = 0;
/** What the pause screen says about your race. */
let stats: Stats;
let redraw = 0; // seconds until the pause screen is brought up to date
let drops = 0; // times the connection to friends came back after it was lost
let endT = 0;
let ducksHit = 0;
let boardsHit = 0;
let goosed = false; // whether the goose has been explained this race
let tacks = 0;
let lastSide = 0;
const input = { keys: {} as Record<string, boolean>, tiller: 0, held: false, ease: false };

// ---- Sound: all made on the spot, started by the first tap ----
let ac: AudioContext | null = null;
/** Everything goes through here, so the mute button has one thing to turn down. */
let out: GainNode;
let lake: ReturnType<typeof createAmbience> | undefined;
/** The plane's engine: how loud, and the note it plays. */
let engine: GainNode;
let drone: OscillatorNode;
let music: Music | undefined;
let birds: ReturnType<typeof createQuack> | undefined;
let musicOn = store.get('duck-music') !== '0';
let muted = store.get('duck-mute') === '1';
/** The race is on a TV, which makes the noise, so this phone stays quiet. */
let onTv = false;
const loud = () => (muted || onTv ? 0 : 0.7);
// iPhones and iPads: ask for the media channel, so the silent switch doesn't mute the game. Older versions need a silent looping track instead.
let hushTrack: HTMLAudioElement | null = null;
let askedAt = 0;
const channel = () => {
  try {
    if (navigator.audioSession) {
      navigator.audioSession.type = 'playback';
      return;
    }
  } catch {
    /* fall through to the silent track */
  }
  if (!/iP(hone|ad|od)/.test(navigator.userAgent) && !(/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1))
    return;
  if (!hushTrack) {
    const n = 4000;
    const b = new Uint8Array(44 + n);
    const v = new DataView(b.buffer);
    const w = (at: number, s: string) =>
      [...s].forEach((c, i) => {
        b[at + i] = c.charCodeAt(0);
      });
    w(0, 'RIFF');
    v.setUint32(4, 36 + n, true);
    w(8, 'WAVEfmt ');
    v.setUint32(16, 16, true);
    v.setUint16(20, 1, true);
    v.setUint16(22, 1, true);
    v.setUint32(24, 8000, true);
    v.setUint32(28, 8000, true);
    v.setUint16(32, 1, true);
    v.setUint16(34, 8, true);
    w(36, 'data');
    v.setUint32(40, n, true);
    b.fill(128, 44);
    hushTrack = new Audio('data:audio/wav;base64,' + btoa(String.fromCharCode(...b)));
    hushTrack.loop = true;
  }
  hushTrack.play().catch(() => {});
};
// Sound can be suspended or interrupted (a call, another app). Nudge it back; on a tap, rebuild it if nudging has not worked.
const wake = (tap: boolean) => {
  if (!ac || ac.state === 'running') {
    askedAt = 0;
    return;
  }
  const now = performance.now();
  if (tap && askedAt && now - askedAt > 1500) {
    const old = ac;
    const was = music && music.playing;
    const lead = !!music?.lead;
    ac = null;
    askedAt = 0;
    try {
      old.close().catch(() => {});
    } catch {
      /* already gone */
    }
    master();
    if (was && music) music.start(lead);
    return;
  }
  if (!askedAt) askedAt = now;
  ac.resume().catch(() => {});
};
for (const k of ['touchend', 'pointerup', 'click', 'keydown']) addEventListener(k, () => wake(true), true);
setInterval(() => {
  if (!document.hidden) wake(false);
}, 1000);
const soundState = () =>
  !ac
    ? 'Sound starts with the race.'
    : muted
      ? 'Sound is muted.'
      : ac.state === 'running'
        ? 'Sound is running. If you hear nothing, turn up the volume and turn off silent mode.'
        : 'This device is blocking sound. Tap Music off, then on.';
const master = () => {
  if (!ac) {
    channel();
    try {
      ac = new (window.AudioContext || window.webkitAudioContext!)();
    } catch {
      return null;
    }
    out = ac.createGain();
    out.gain.value = loud();
    out.connect(ac.destination);
    lake = createAmbience(ac, out);
    birds = createQuack(ac);
    const e = ac.createOscillator();
    const f = ac.createBiquadFilter();
    e.type = 'sawtooth';
    e.frequency.value = 82;
    f.type = 'lowpass';
    f.frequency.value = 520;
    engine = ac.createGain();
    engine.gain.value = 0;
    drone = e;
    e.connect(f);
    f.connect(engine);
    engine.connect(out);
    e.start();
    music = createMusic(ac, out);
    music.setNight(night.id);
    window.duckMusic = music;
  }
  wake(false);
  return ac;
};
/** One line for the usual game and one for the kid friendly version, which has fish and chips instead of beer. */
const food = <T>(beer: T, chips: T) => (S.kids ? chips : beer);
const {
  tone,
  roll: slosh,
  gulp,
  lunch,
  wham,
  quack,
  honk,
  horn,
  firework,
  surprise,
} = createEffects(
  () => (ac ? { ac, out, birds } : null),
  () => S.kids,
);
const setMusic = (v: boolean) => {
  musicOn = v;
  store.set('duck-music', v ? '1' : '0');
  for (const i of ['tune1', 'tune2']) {
    press(i, v);
    text(i, `Music ${v ? 'on' : 'off'}`);
  }
};
$('tune1').onclick = $('tune2').onclick = () => {
  setMusic(!musicOn);
  if (musicOn && mode !== 'race' && master() && music) {
    music.start(true);
    music.finale();
  }
};
setMusic(musicOn); // turning it on plays a short sample
// The race committee: says what the other boats did wrong and what it costs them on its own card. Shown only, never spoken.
interface Call {
  head: string;
  cost: string;
  mine: boolean;
}
const calls: Call[] = [];
const turnOf: Record<string, number> = {};
let call: (Call & { until: number }) | null = null;
const pick = (k: string, list: string[]) =>
  list[(turnOf[k] = ((turnOf[k] ?? (Math.random() * list.length) | 0) + 1) % list.length)];
const tell = (head: string, cost: string, mine = false) => {
  if (S.free && /spin/i.test(cost))
    cost = pick('gone', [
      'No penalty. The committee has gone home.',
      'Nobody is keeping track tonight.',
      food('The committee is at the pub.', 'The committee is at lunch.'),
    ]);
  const c = { head, cost, mine };
  if (mine) calls.unshift(c);
  else calls.push(c);
  if (calls.length > 2) calls.length = 2;
}; // news about you goes first, and old news is dropped
const quiet = () => {
  calls.length = 0;
  call = null;
  show('call', false);
};
function committee() {
  if (camT > 0) return; // the picture of their boat is up, so the paperwork waits
  const now = performance.now();
  if (call && now > call.until) {
    call = null;
    show('call', false);
  }
  if (call || !calls.length) return;
  const c = calls.shift()!;
  call = { ...c, until: now + Math.max(4500, (c.head + c.cost).length * 62) };
  text('call1', call.head);
  text('call2', call.cost);
  $('call').classList.toggle('you', call.mine);
  show('call', true);
}
const BROKE: Record<Rule, (n: string) => string> = {
  // third person, by racing rule number: why the boat at fault was wrong
  10: (n: string) => `The wind was on their left, so ${n} had right of way.`,
  11: (n: string) => `They were upwind, so ${n} had right of way.`,
  12: () => `They came from behind, so they had to go around.`,
  13: () => `They were still turning through the wind.`,
  18: (n: string) => `They had to leave ${n} room at the buoy.`,
  21: () => `They were meant to be doing penalty spins.`,
};
const ONE = [
  'One spin.',
  'One spin, and no snacks.',
  'One spin, plus a stern look from the dock.',
  'One spin. Their crew is pretending not to know them.',
];
const TWO = [
  'Two spins, and they are buying the paint.',
  'Two spins. Their insurance company has stopped answering.',
  'Two spins and a very long apology.',
];
/** What a boat owes for something serious. Kid help makes it one. */
const spins = (b: Boat) => (b.help ? 'One spin' : 'Two spins');
const place = (b: Boat) => S.order().indexOf(b) + 1;
function report(e: RaceEvent) {
  // news about the other boats
  const b = boatOf(e);
  if (e.type === 'bump' && !b)
    return tell(`${e.a.name} and ${e.b.name} bumped at the buoy.`, 'Nobody owes a spin. Both blame the buoy.');
  if (!b) return;
  const n = b.name;
  if (
    e.type === 'bump' ||
    e.type === 'cut' ||
    e.type === 'duck' ||
    e.type === 'goose' ||
    (e.type === 'splash' && !e.more)
  ) {
    b.fouls = (b.fouls || 0) + (!b.help && ((e.type === 'bump' && e.hard) || e.type === 'duck') ? 2 : 1);
    if (b.wasAt == null) b.wasAt = place(b);
  }
  if (e.type === 'bump') {
    const o = e.a === b ? e.b : e.a;
    const on = o.you ? 'you' : o.name;
    tell(
      e.hard ? `${n} crashed into ${on}!` : `${n} bumped ${on}.`,
      `${BROKE[e.rule](on)} ${e.hard && !b.help ? pick('two', TWO) : pick('one', ONE)}`,
      o.you,
    );
  }
  if (e.type === 'cut') {
    const on = e.o.you ? 'you' : e.o.name;
    tell(`${n} cut too close to ${on}.`, `${BROKE[e.rule](on)} ${pick('one', ONE)}`, e.o.you);
  }
  if (e.type === 'duck') {
    quack(2);
    tell(
      `${n} startled a duck.`,
      e.by?.you
        ? `${spins(b)}. It was eating your bread.`
        : e.by && e.by !== b
          ? `${spins(b)}. It was eating ${e.by.name}'s bread.`
          : pick('duck', [
              `${spins(b)}. The duck wants it in writing.`,
              `${spins(b)}. The duck has hired a lawyer.`,
              `${spins(b)}, and the duck gets their sandwiches.`,
            ]),
      e.by?.you,
    );
  }
  if (e.type === 'goose') tell(`${n} upset the goose.`, 'One spin. The goose wanted more.');
  if (e.type === 'splash')
    e.more
      ? tell(`${n} knocked their friend in too.`, 'Still one spin. Nobody is inviting them to brunch.')
      : tell(
          `${n} knocked a paddle boarder in.`,
          pick('splash', [
            'One spin, and they owe someone a towel.',
            'One spin. The paddle boarder gave it a low score.',
          ]),
        );
  if (e.type === 'crumbs' && e.s.by === me) {
    quack(4);
    return say(`Right on ${n}'s deck! The ducks are slowing them down.`, 4);
  }
  if (e.type === 'bread' && e.s.to === me) {
    tone(620, 260, 0.35, 'square', 0.3);
    return say(DODGE, 2, true);
  }
  if (e.type === 'bread' && Math.hypot(b.x - me.x, b.z - me.z) < 70) {
    quack(1);
    if (!(note && note.bad && performance.now() < note.until)) say(`${n} threw some bread. Watch out for ducks.`, 4);
  }
  if (e.type === 'gull')
    tell(`A seagull stole ${food('a beer', 'lunch')} from ${n}.`, 'No penalty. The seagull is not sorry.');
  if (e.type === 'plane')
    tell(
      `${n} got hit by the plane!`,
      `${spins(b)}, a torn sail, and all their ${food('beer', 'lunch')} is in the lake.`,
    );
  if (e.type === 'flat')
    tell(
      `${n} got knocked flat by a gust.`,
      pick('flat', [
        'No penalty, but lunch is overboard.',
        'No penalty. Everything in the cabin has moved to the other side.',
        'No penalty. The crew say they meant to do that.',
      ]),
    );
  if (e.type === 'shrimp')
    tell(
      `${n} dropped a spinnaker in the lake.`,
      pick('shrimp', [
        'No penalty. They say they are fishing.',
        'No penalty. They caught two weeds and a sandal.',
        'No penalty. The ducks are inspecting it.',
      ]),
    );
  if (e.type === 'boing')
    tell(
      `${n} bounced off the flamingo.`,
      pick('boing', [
        'No penalty. The flamingo is fine.',
        'No penalty. The flamingo was on starboard.',
        'No penalty. It squeaked.',
      ]),
    );
  if (e.type === 'soaked')
    tell(
      `${n} took a cannonball.`,
      pick('soaked', [
        'No penalty. Damp crew, dented pride.',
        'No penalty. They have asked to speak to the captain.',
        'No penalty. Their sandwiches did not make it.',
      ]),
    );
  if (e.type === 'boarded')
    tell(`${n} ran into the pirate ship.`, 'No penalty. The pirates have added it to their list.');
  if (e.type === 'treasure')
    tell(
      `${n} got the treasure!`,
      food('It was beer. It was always beer.', 'It was fish and chips. Still warm, somehow.'),
    );
  if (e.type === 'blessed')
    tell(
      `Neptune favors ${n}.`,
      e.owed ? 'Their penalty has been washed away.' : food('He filled their cooler.', 'He filled their lunch box.'),
    );
  if (e.type === 'spooked') tell(`${n} sailed through a ghost.`, 'No penalty. Nobody on board will discuss it.');
  if (e.type === 'gift') tell(`${n} picked up a present.`, food('It is beer-shaped.', 'It smells of fish and chips.'));
  if (e.type === 'naughty') tell(`${n} knocked Santa in!`, 'One spin, and straight on to the naughty list.');
  if (e.type === 'aground')
    e.what === 'homes'
      ? tell(`${n} sailed into a houseboat.`, 'No spin. They have been invited in for tea.')
      : e.what
        ? tell(
            `${n} hit the ${e.what === 'dock' ? 'seaplanes' : 'marina'}.`,
            'No spin, but everyone there was watching.',
          )
        : tell(`${n} ran aground.`, 'No spin, but they are going nowhere fast.');
  if (e.type === 'wrongway') tell(`${n} went the wrong way round a buoy.`, 'They have to go back and do it properly.');
  if (e.type === 'sent') tell(`${n} sent the committee some lunch.`, 'The spin can wait until it gets there.');
  if (e.type === 'eaten')
    tell(`The seagull ate the lunch that ${n} sent.`, e.owed ? 'They have to spin after all.' : 'It left a feather.');
  if (e.type === 'spilled')
    tell(
      `${e.o.name} ran over the lunch that ${n} sent.`,
      e.owed ? 'They have to spin after all.' : 'Nobody owes a spin. Everybody is hungry.',
    );
  if (e.type === 'bribe' && S.kids) {
    b.wasAt = null;
    return tell(
      `The committee got lunch from ${n}.`,
      pick('lunch', [
        'The committee saw nothing. Its mouth is full.',
        'The spin has been postponed until after dessert.',
        'The evidence has tartar sauce on it now.',
      ]),
    );
  }
  if (e.type === 'bribe') {
    b.wasAt = null;
    tell(
      `${n} gave the committee ${e.n === 1 ? 'a beer' : 'two beers'}.`,
      pick('bribe', [
        'The committee saw nothing.',
        'New evidence has cleared them completely.',
        'The spin has been postponed until never.',
        'The committee has misplaced its glasses.',
      ]),
    );
  }
  if (e.type === 'cleared') {
    const lost = b.wasAt ? place(b) - b.wasAt : 0;
    b.wasAt = null;
    if (lost > 0 && !calls.length)
      tell(
        `${n} is done spinning.`,
        `It cost them ${lost === 1 ? 'one place' : ['', '', 'two', 'three', 'four', 'five'][lost] + ' places'}.`,
      );
  }
}
const say = (t: string, sec = 3.5, bad = false) => {
  note = { t, until: performance.now() + sec * 1000, bad };
};
// Why one boat gives way, by racing rule number. mine = the player is the one giving way.
const WHY: Record<Rule, (n: string, mine: boolean) => string> = {
  10: (n: string, mine: boolean) =>
    mine
      ? `Your wind is from the left, ${n}'s is from the right.`
      : `${n}'s wind is from the left, yours is from the right.`,
  11: (n: string, mine: boolean) => (mine ? `You're upwind of ${n}.` : `${n} is upwind of you.`),
  12: (n: string, mine: boolean) => (mine ? `You're catching ${n} from behind.` : `${n} is catching you from behind.`),
  13: (n: string, mine: boolean) =>
    mine ? `You're still turning through the wind.` : `${n} is still turning through the wind.`,
  18: (n: string, mine: boolean) =>
    mine ? `${n} got the inside of this buoy first.` : `You got the inside of this buoy first.`,
  21: (n: string, mine: boolean) => (mine ? `You're doing penalty spins.` : `${n} is doing penalty spins.`),
};
let help = store.get('duck-help') !== '0';
interface Advice {
  key: string;
  /** The player is the one who has to give way. */
  mine: boolean;
  turn?: 'left' | 'right';
  turnAt: number;
  until: number;
  head: string;
  why: string;
}
let tip: Advice | null = null;
const setHelp = (v: boolean) => {
  help = v;
  store.set('duck-help', v ? '1' : '0');
  scene.setHelp(v);
  for (const i of ['help1', 'help2']) {
    press(i, v);
    text(i, `Right-of-way help ${v ? 'on' : 'off'}`);
  }
};
$('help1').onclick = $('help2').onclick = () => setHelp(!help);
let back = 'menu';
const rules = (from: string) => {
  back = from;
  show(from, false);
  show('rules', true);
  show('roomrule', S.level === 'advanced');
  text(
    'roomsay',
    S.level === 'advanced' ? '' : 'It ignores room at the buoys, which only counts on the Advanced level.',
  );
  $('rules').scrollTop = 0;
};
$('rules1').onclick = () => rules('menu');
$('rules2').onclick = () => rules('pause');
$('gotit').onclick = () => {
  show('rules', false);
  show(back, true);
};
function advise(): Advice | null {
  // keeps each piece of advice up for a moment, so it doesn't flicker
  if (!help || S.free || S.t < -6 || me.finish || me.owe) return (tip = null);
  const w = S.lookout(me);
  const now = performance.now();
  if (!w) {
    if (tip && now > tip.until) tip = null;
    return tip;
  }
  const mine = w.give === me;
  const key = w.o.name + mine + w.rule;
  if (tip && tip.key !== key && now < tip.until && !(mine && !tip.mine)) return tip;
  const turn = tip && tip.key === key && now < tip.turnAt ? tip.turn : w.turn;
  return (tip = {
    key,
    mine,
    turn,
    turnAt: tip && tip.turn === turn && tip.key === key && now < tip.turnAt ? tip.turnAt : now + 1500,
    until: now + 1200,
    head: mine
      ? w.rule === 12
        ? `Keep clear of ${w.o.name}. Turn ${turn} to pass.`
        : w.rule === 18
          ? `Leave ${w.o.name} room at the buoy. Turn ${turn}.`
          : `Give way to ${w.o.name}. Turn ${turn}.`
      : w.rule === 18
        ? `Round the buoy. ${w.o.name} has to leave you room.`
        : `Hold your course. ${w.o.name} gives way.`,
    why: WHY[w.rule](w.o.name, mine) + (w.rule === 21 ? '' : ` Racing rule ${w.rule}.`),
  });
}
// Fowl Play calls out each thing you did and what it scored. The same thing again within a moment adds to the callout already showing.
interface Callout {
  k: string;
  el: HTMLElement;
  what: HTMLElement;
  score: HTMLElement;
  /** How many times, and when last. */
  n: number;
  at: number;
  bye?: ReturnType<typeof setTimeout>;
}
let callouts: Callout[] = [];
function shout(k: string) {
  const box = $('deeds');
  const now = performance.now();
  callouts = callouts.filter(c => c.el.isConnected);
  let c = callouts.find(q => q.k === k && now - q.at < 1800);
  if (!c) {
    c = {
      k,
      el: document.createElement('div'),
      what: document.createElement('span'),
      score: document.createElement('b'),
      n: 0,
      at: now,
    };
    callouts.push(c);
    c.el.append(c.what, c.score);
    box.append(c.el);
    while (box.children.length > 3) box.children[0].remove();
  }
  const { el, what, score } = c;
  c.n++;
  c.at = now;
  const [pts] = DEEDS[k];
  const t = (c.n > 1 ? `${c.n} ` : '') + named(k, c.n, S.kids);
  what.textContent = t[0].toUpperCase() + t.slice(1);
  score.textContent = pts < 0 ? '\u2212' + -pts * c.n : '+' + pts * c.n;
  if (pts < 0) {
    score.style.background = 'var(--red)';
    score.style.color = '#fff';
  }
  el.style.animation = 'none';
  void el.offsetWidth; // makes the browser notice, so the animation starts again
  el.style.animation = '';
  clearTimeout(c.bye);
  c.bye = setTimeout(() => el.remove(), 2400);
}
function mischief(e: RaceEvent) {
  const deed = deedOf(S, e);
  if (!deed) return;
  const { b, k } = deed;
  if (S.free && b === me) {
    const lost = DEEDS[k][0] < 0;
    shout(k);
    if (lost) tone(420, 150, 0.3, 'triangle', 0.35, 0.18);
    else tone(620, 1240, 0.16, 'triangle', 0.3, 0.18);
    $('place').animate([{ transform: 'scale(1.5)', color: lost ? '#ff6a55' : DUCK }, { transform: 'none' }], 700);
  }
  if (!sync) credit(b, k); // with friends, the room keeps the score
}
const deeds = (b: Boat) =>
  Object.entries(b.did || {})
    .filter(([k]) => DEEDS[k][0] > 0)
    .sort((p, q) => q[1] * DEEDS[q[0]][0] - p[1] * DEEDS[p[0]][0])
    .slice(0, 3)
    .map(([k, n]) => `${n} ${named(k, n, S.kids)}`)
    .join(', ');
scene.onBoom(d => {
  if (mode === 'race' || mode === 'end') firework(d);
});
function visitor(e: RaceEvent) {
  // news about whoever is visiting tonight. True when it has been dealt with.
  if ('b' in e && !e.b.you) return false;
  const g = S.guest;
  const way = (a: number) => {
    a /= D;
    return Math.abs(a) < 30 ? 'ahead' : Math.abs(a) > 150 ? 'behind you' : a > 0 ? 'your right' : 'your left';
  };
  surprise(e, g ? Math.hypot(g.x - me.x, g.z - me.z) : 0);
  const words: Partial<Record<RaceEvent['type'], [t: string, secs: number, bad?: boolean]>> = {
    pirates: ['Pirates! Turn away from the red circles before the cannonballs land.', 6, true],
    missed: ['Missed! Nice sailing.', 2],
    chest: ['The pirates dropped their treasure! Look for the golden light.', 5],
    neptune: ['Neptune has risen! Reach his golden ring first for a favor.', 5],
    sank: ['Neptune got bored and went home.', 3],
    ghost: ['A ghost boat is right behind you! Turn sharply to shake it off.', 5, true],
    show: ['Fireworks! The ducks have left until it is over.', 5],
    eve: ['Nearly midnight! All penalties are about to be forgiven.', 6],
    soaked: ['Direct hit! Everyone is soaked and you have lost your speed.', 4, true],
    boarded: ['You ran into a pirate ship. They seem more surprised than you are.', 4, true],
    treasure: [
      food(
        'Treasure! The chest was full of beer. Your cooler is full.',
        'Treasure! The chest was full of fish and chips. Your lunch box is full.',
      ),
      5,
    ],
    spooked: ['Boo! You sailed through a ghost and your crew froze.', 4, true],
    gift: [
      food(
        `A present from Santa. It's beer! That makes ${me.beer}.`,
        `A present from Santa. It's fish and chips! That makes ${me.beer}.`,
      ),
      3,
    ],
    naughty: ['You knocked Santa in! You owe one spin, and you can forget about a present.', 6, true],
  };
  const told = words[e.type];
  if (told) say(...told);
  else if (e.type === 'flamingo') {
    const w = way(g ? wrap(Math.atan2(g.x - me.x, -(g.z - me.z)) - me.h) : 0);
    say(`A giant flamingo has broken loose! It's ${w[0] === 'y' ? 'on ' + w : w}. Stay clear.`, 5);
  } else if (e.type === 'cannon') {
    if (e.at === me) say('Incoming! Turn out of the red circle.', 2.4, true);
  } else if (e.type === 'midnight')
    say(
      e.n ? 'Happy New Year! Everyone who owed a spin is forgiven.' : 'Happy New Year! Nobody owed a spin. Remarkable.',
      6,
    );
  else if (e.type === 'boing')
    say(pick('boing2', ['Boing! You bounced off the flamingo.', 'Boing! The flamingo barely noticed.']), 4);
  else if (e.type === 'blessed')
    say(
      e.owed
        ? 'Neptune has washed away your penalty.'
        : food(
            'Neptune approves. He filled your cooler with beer.',
            'Neptune filled your lunch box with fish and chips. He seems uneasy about the fish.',
          ),
      5,
    );
  else if (e.type === 'shaken')
    say(
      e.full
        ? 'You shook off the ghost. It tips its hat to you.'
        : food(
            'You shook off the ghost. It left you a beer out of respect.',
            'You shook off the ghost. It left you some fish and chips out of respect.',
          ),
      4,
    );
  else return e.type === 'present' || e.type === 'tock';
  return true;
}
/** The other people in a game with friends. */
const pals = () => S.boats.filter(b => b.human && b !== me);
function trouble(e: RaceEvent) {
  // Fowl Play: what you just did, and never a word about penalties. True when it has been dealt with.
  if (e.type === 'delivery') {
    const a = wrap(Math.atan2(e.m.x - me.x, -(e.m.z - me.z)) - me.h) / D;
    const w = Math.abs(a) < 30 ? 'ahead' : Math.abs(a) > 150 ? 'behind you' : a > 0 ? 'on your right' : 'on your left';
    for (const k of [0, 0.28, 0.52]) tone(1500, 950, 0.22, 'sawtooth', 0.16, k, 1700);
    say(`${food('Beer', 'Lunch')} delivery! A seagull is dropping ${food('one', 'fish and chips')} ${w}.`, 4);
    return true;
  }
  if (e.type === 'plop') {
    tone(300, 90, 0.25, 'sine', 0.4);
    return true;
  }
  if (e.type === 'eve') {
    say('Nearly midnight!', 6);
    return true;
  }
  if (e.type === 'midnight') {
    horn();
    quack(5);
    say('Happy New Year! Back to the mischief.', 5);
    return true;
  }
  if (e.type === 'bump' && e.fault === me) {
    const o = e.a.you ? e.b : e.a;
    tone(110, 60, 0.2, 'triangle', 0.8);
    if (e.hard) wham();
    say(
      e.hard
        ? pick('t1', [
            `You crashed into ${o.name}! Beautiful.`,
            `${o.name} has a new window.`,
            `You parked in ${o.name}.`,
          ])
        : pick('t2', [`You nudged ${o.name}. Go faster next time.`, `${o.name} felt that.`]),
      4,
    );
    return true;
  }
  if (e.type === 'bump' && e.fault && (e.a === me || e.b === me)) {
    tone(110, 60, 0.2, 'triangle', 0.8);
    if (e.hard) wham();
    const n = e.fault.name;
    say(pick('t7', [`${n} rammed you! Get them back.`, `${n} got you. Are you going to stand for that?`]), 4, true);
    return true;
  }
  if (!('b' in e) || e.b !== me) return false;
  if (e.type === 'again') {
    tone(110, 60, 0.2, 'triangle', 0.5);
    say(
      S.boats.every(b => b.human || S.got(me, b))
        ? pals().length
          ? `That is every computer boat done. ${list(pals().map(b => b.name))} still ${pals().length > 1 ? 'count' : 'counts'}.`
          : 'That is every boat done. Try the paddle boarders.'
        : `You already got ${e.o.name}. Find somebody new.`,
      3,
    );
    return true;
  }
  if (e.type === 'sighting') {
    say("It's Jimothy! Leave him alone. He's worth no points.", 4);
    return true;
  }
  if (e.type === 'duck') {
    ducksHit++;
    quack(5);
    say(
      pick('t3', [
        'Not the ducks! That costs you 3 points.',
        'Quack! The ducks are taking 3 points.',
        'That duck trusted you. 3 points gone.',
      ]),
      3.5,
    );
    return true;
  }
  if (e.type === 'goose') {
    honk();
    say('You upset the goose. That is brave.', 3.5);
    return true;
  }
  if (e.type === 'splash') {
    boardsHit++;
    tone(900, 90, 0.5, 'sine', 0.5);
    say(
      e.more
        ? pick('t4', ['And their friend!', 'And another one!'])
        : pick('t5', [
            'Splash! They needed to cool off.',
            'Splash! One soggy paddle boarder.',
            'Splash! That was not on their tour.',
          ]),
      3.5,
    );
    return true;
  }
  if (e.type === 'plane') {
    if (e.why === 'hit') {
      wham();
      quack(3);
    } else tone(180, 120, 0.5, 'square', 0.3);
    say(
      {
        hit: 'Hit by the plane! Torn sail, but what a score.',
        around: 'The pilot had to go around. They used a word.',
        waiting: 'The pilot is still waiting. Take your time.',
        close: 'Far too close to that plane! Lovely.',
        ram: 'You sailed into a parked plane. The pilot saw it all.',
      }[e.why],
      5,
    );
    return true;
  }
  if (e.type === 'naughty') {
    quack(3);
    tone(900, 90, 0.5, 'sine', 0.5);
    say('You knocked Santa in! That is the naughty list for life.', 5);
    return true;
  }
  if (e.type === 'beer') {
    gulp();
    say(
      pick(
        't6',
        food(
          ['Beer! 30 more seconds.', 'You swiped a beer. 30 more seconds!'],
          ['Fish and chips! 30 more seconds.', 'You swiped some lunch. 30 more seconds!'],
        ),
      ),
      3,
    );
    $('clock').animate([{ transform: 'scale(1.35)', color: DUCK }, { transform: 'none' }], 900);
    return true;
  }
  return false;
}
// ---- The committee boat ----
let hornDue = false;
let opened = false;
let camT = 0;
const cheers = () => {
  for (const [f, d] of [
    [300, 0],
    [370, 0.05],
    [450, 0.02],
    [240, 0.09],
  ]) {
    tone(f, f * 1.45, 0.3, 'sawtooth', 0.13, d, 900);
    tone(f * 1.45, f * 1.1, 0.5, 'sawtooth', 0.13, d + 0.28, 900);
  }
};
scene.party.caught = you => {
  if (mode === 'race' && you) cheers();
};
const filming = (sec: number) => {
  camT = sec;
  if (call) {
    calls.unshift(call);
    call = null;
    show('call', false);
  }
  show('cam', true);
};
function barge(dt: number) {
  // the late horn, and the little picture of your bribe arriving when you are too far away to see it
  if (!S.free && !opened && S.t > -4.5) {
    opened = true;
    filming(8.2);
  } // and their idea of a start
  if (hornDue && S.t >= LATE) {
    hornDue = false;
    horn();
  }
  if (camT <= 0 && !me.finish && S.skiffs.some(s => s.on && s.by === me && s.t < 1.5)) filming(6); // lunch is about to arrive
  if (camT > 0 && ((camT -= dt) <= 0 || me.finish)) {
    camT = 0;
    show('cam', false);
    scene.peek(null);
  } else if (camT > 0) scene.peek($('cam').getBoundingClientRect());
}
function deal(e: RaceEvent) {
  if (gamepad && padded && mode === 'race') pads.rumble(gamepad.index, jolt(e, me));
  if (e.type === 'bribe') {
    scene.party.bribe(e.b, e.n);
    if (e.b.you && mode === 'race') filming(5.8);
  }
  const b = 'b' in e ? e.b : null;
  if (mode === 'menu') return;
  if (e.type === 'jimothy') {
    if (e.b.you) {
      tone(140, 620, 0.28, 'sine', 0.7);
      if (!(note && note.bad && performance.now() < note.until))
        say(
          S.free
            ? pick('jim', [
                'Boing! Nothing knocks Jimothy off his board. No points.',
                'Boing! Jimothy wobbled. Jimothy did not fall. No points.',
              ])
            : 'Boing! Jimothy wobbled, but he forgives you. No penalty.',
          4,
        );
    }
    return;
  }
  if (e.type === 'evict') {
    if (Math.hypot(e.p.x - me.x, e.p.z - me.z) > 70) return;
    honk();
    tone(900, 90, 0.5, 'sine', 0.35, 0.1);
    if (!goosed && !(note && note.bad && performance.now() < note.until))
      say("The goose took a paddle board. That one wasn't you.", 4);
    goosed = true;
    return;
  }
  mischief(e);
  if (S.free && trouble(e)) return;
  if (e.type === 'tick') tone(700, 690, 0.1, 'sine', 0.4);
  if (e.type === 'gun') {
    if (S.free) horn();
    else {
      tone(700, 1050, 0.3, 'sine', 0.5);
      hornDue = true;
    }
    if (music) music.takeLead();
    say(
      S.free
        ? 'Go! No buoys, no finish line. Just trouble.'
        : 'Go! Cross the line between the flag and the committee boat.',
    );
  } // the committee sounds the real horn, late
  if (e.type === 'bump') {
    if (!e.a.you && !e.b.you) return report(e);
    tone(110, 60, 0.2, 'triangle', 0.8);
    if (e.fault && !e.fault.you) return report(e);
    const o = e.a.you ? e.b : e.a;
    say(
      !e.fault
        ? `You bumped ${o.name}. No penalty here.`
        : `${e.hard ? `You crashed into ${o.name}!` : 'Your fault:'} ${WHY[e.rule](o.name, true)} You owe ${e.hard && !me.help ? 'two spins' : 'one spin'}.`,
      6,
      !!e.fault,
    );
    return;
  }
  if (e.type === 'puff') {
    if (e.b !== me) return; // it is aimed at a friend
    const a = e.from / D;
    const w = Math.abs(a) < 25 ? 'ahead' : Math.abs(a) > 155 ? 'behind' : a > 0 ? 'the right' : 'the left';
    tone(300, 520, 0.5, 'sine', 0.25);
    return say(`Strong gust coming from ${w}. Get ready to ease the sail.`, 4);
  }
  if (e.type === 'lights')
    return say(
      e.landing
        ? 'Lights flashing. A float plane is landing in the yellow lane.'
        : 'Lights flashing. A float plane is about to take off.',
      5,
      S.laneFor(me),
    );
  if (visitor(e)) return;
  if (!b) return;
  if (e.type === 'spilled' && e.o === me) {
    lunch(e);
    return say(`You ran over the lunch ${b.name} sent! Grab it before they do.`, 4);
  }
  if (!b.you) return report(e);
  if (e.type === 'flat') {
    tone(700, 60, 0.7, 'sawtooth', 0.35, 0, 700);
    return say('Knocked flat! Next time, ease the sail as the gust arrives.', 5, true);
  }
  if (e.type === 'crumbs') {
    quack(4);
    return say(MOBBED, 5);
  }
  if (e.type === 'bread') {
    tone(260, 620, 0.25, 'sine', 0.35);
    quack(2);
    return say(
      b.bread
        ? 'Bread away! The ducks are coming. One slice left.'
        : 'Bread away! The ducks are coming. That was the last slice.',
      4,
    );
  }
  if (e.type === 'roll') {
    slosh(b);
    return say(rolled(b), 3);
  }
  if (e.type === 'hoist') {
    tone(200, 620, 0.7, 'sine', 0.3);
    return;
  }
  if (e.type === 'drop') {
    tone(520, 180, 0.5, 'sine', 0.25);
    return;
  }
  if (e.type === 'full') {
    tone(110, 70, 0.22, 'triangle', 0.7);
    quack(1);
    return say('Spinnaker full! Hold on to your hat.', 3);
  }
  if (e.type === 'shrimp') {
    tone(700, 80, 0.6, 'sine', 0.4);
    return say('The spinnaker fell in the lake. Your crew is hauling it out.', 5, true);
  }
  if (e.type === 'rode') {
    tone(520, 780, 0.2, 'triangle', 0.4);
    return say('Nicely handled. That gust is past.', 3);
  }
  if (e.type === 'duck') {
    ducksHit++;
    quack(5);
    if (e.by === me)
      say(`That duck was eating your own bread. You still owe the ${me.help ? 'spin' : 'spins'}.`, 5, true);
  }
  if (e.type === 'splash') {
    boardsHit++;
    tone(900, 90, 0.5, 'sine', 0.5);
  }
  if (e.type === 'plane' && e.why === 'hit') {
    wham();
    quack(3);
    return say(
      `Hit by the plane! Torn sail, ${spins(me).toLowerCase()}${b.lost ? `, and your ${food(b.lost === 1 ? 'beer is' : 'beers are', 'lunch is')} in the lake` : ''}.`,
      7,
      true,
    );
  }
  if (e.type === 'brace') {
    horn();
    tone(520, 500, 0.5, 'square', 0.25, 0.5);
    return say(
      e.landing
        ? 'Plane coming straight at you! Get out of the lane!'
        : 'The pilot is tired of waiting. Get out of the lane!',
      5,
      true,
    );
  }
  if (e.type === 'mended') {
    tone(500, 760, 0.2, 'triangle', 0.4);
    return say('Sail taped back together. Full speed again.', 4);
  }
  if (e.type === 'plane') {
    tone(180, 120, 0.5, 'square', 0.3);
    const said: Partial<Record<PlaneTrouble, string>> = {
      around: 'You were in the landing lane, so the pilot had to go around. You owe one spin.',
      waiting: 'The pilot is still waiting for you to clear the lane. You owe one spin.',
      close: `Far too close to that plane! You owe ${spins(me).toLowerCase()}.`,
      ram: 'You sailed into a parked plane. The pilot saw it all. You owe one spin.',
    };
    say(said[e.why]!, 6, true);
  }
  if (e.type === 'gull') {
    for (const k of [0, 0.28, 0.52]) tone(1500, 950, 0.22, 'sawtooth', 0.16, k, 1700);
    return say(
      `A seagull stole ${food('one of your beers', 'your fish and chips')}! ${me.beer ? me.beer + ' left' : 'None left'}.`,
      5,
      true,
    );
  }
  if (e.type === 'sighting') {
    if (!(note && note.bad && performance.now() < note.until))
      say("That's Jimothy, the roundest raccoon in Ballard. Give him room.", 4);
    return;
  }
  if (e.type === 'honk' || e.type === 'goose') return honk();
  if (e.type === 'sorry') {
    quack(1);
  }
  if (e.type === 'beer') {
    gulp();
    if (S.kids)
      return say(
        me.owe
          ? me.unfed
            ? 'Fish and chips aboard. Save them for next time.'
            : 'Fish and chips aboard. The committee can smell them.'
          : me.beer >= S.T.crate
            ? `Fish and chips aboard. That's ${me.beer}, and the lunch box is full.`
            : 'Fish and chips aboard. Lunch can get you out of a spin.',
        3,
      );
    return say(
      me.beer >= S.T.crate
        ? `Beer aboard. That's ${me.beer}, and the cooler is full.`
        : me.owe
          ? 'Beer aboard. The committee looks thirsty.'
          : 'Beer aboard. Save it for the race committee.',
      3,
    );
  }
  if (e.type === 'sent') {
    lunch(e);
    return say(
      e.all
        ? 'Lunch is on its way to the committee. Keep racing.'
        : 'Lunch is on its way, but it only covers one spin. Do the other one.',
      4,
    );
  }
  if (e.type === 'spotted') {
    lunch(e);
    return say('The seagull has spotted your lunch!', 3, true);
  }
  if (e.type === 'eaten') {
    lunch(e);
    return say(
      e.owed
        ? `The seagull ate your delivery. You have to spin after all.`
        : 'The seagull ate your delivery, but you were already forgiven.',
      5,
      e.owed,
    );
  }
  if (e.type === 'spilled') {
    lunch(e);
    return say(
      `${e.o.name} ran over your lunch! ${e.owed ? 'You have to spin after all.' : 'You were already forgiven.'}`,
      5,
      e.owed,
    );
  }
  if (e.type === 'bribe') {
    gulp();
    tone(700, 1050, 0.2, 'triangle', 0.4, 0.45);
    if (S.kids)
      return say(
        e.all
          ? pick('mine2', [
              'Mmf. Carry on.',
              'What spin? The committee is eating.',
              'The committee has dropped the charges, and a chip.',
              'Case closed. Please send more tartar sauce.',
            ])
          : 'The committee will forget one spin. You still owe the other.',
        4,
      );
    return say(
      e.all
        ? pick('mine', [
            'What spin? The committee saw nothing.',
            'The committee has lost your paperwork. Carry on.',
            'Case closed. The committee says cheers.',
            'On reflection, the other boat hit itself. Carry on.',
          ])
        : 'The committee will forget one spin. The other costs another beer.',
      4,
    );
  }
  if (e.type === 'early') say('Too early! Drop back below the line, then cross it again.', 6, true);
  if (e.type === 'started') say('You are racing. Zigzag up to the top buoy.', 5);
  if (e.type === 'mark') {
    tone(520, 520, 0.12, 'triangle', 0.5);
    tone(780, 780, 0.22, 'triangle', 0.5, 0.12);
    const n = S.target(me).name;
    say(
      me.leg === 3
        ? 'One lap down, one to go.'
        : n === 'finish line'
          ? 'Last bit! Sail up through the line.'
          : `Rounded. Next, the ${n}.`,
    );
  }
  if (e.type === 'wrongway') {
    say('Wrong way round. Keep the buoy on your left.', 5, true);
    offT = 4;
  }
  if (e.type === 'cleared') {
    tone(600, 900, 0.25, 'triangle', 0.5);
    say('Forgiven. Carry on.');
  }
  if (e.type === 'aground') {
    if (e.what) tone(120, 60, 0.22, 'triangle', 0.8);
    const said: Partial<Record<Bank, string>> = {
      homes: "Bonk! That's somebody's house. Turn back to the lake.",
      marina: 'Bonk! Those boats are parked. Turn back to the lake.',
      dock: 'Bonk! That space is for seaplanes. Turn back to the lake.',
    };
    say(said[e.what] || 'Too shallow. Turn back to the lake.', 4, true);
  }
  if (e.type === 'owing')
    say(
      me.owe
        ? 'You crossed, but the clock runs until you finish your spins.'
        : 'You crossed, but the clock runs until your lunch gets there.',
      6,
      true,
    );
  if (e.type === 'finish') {
    horn();
    if (music) music.finale();
    endT = 2.5;
  }
}
function tease() {
  // Fowl Play's version: all of the encouragement, none of the good advice
  if (S.t < 0) return 'Three minutes. Cause as much trouble as you can.';
  if (me.finish) return 'Time! Put the lake down.';
  const rel = Math.abs(wrap(me.h - S.windDir)) / D;
  const by = (d: Duck | Boarder) => d.near > 0.15 && Math.abs(wrap(Math.atan2(d.x - me.x, me.z - d.z) - me.h)) < 0.8;
  const left = S.free - S.t;
  if (S.plane.hot && S.laneFor(me)) return 'A plane is coming. You could move. You could also not.';
  if (S.boarders.some(p => p.pals !== 'raccoon' && !(p.swim > 0) && by(p)))
    return 'Paddle boarder ahead! They look far too dry.';
  if (S.ducks.some(by)) return 'Duck ahead! Steer clear, or lose 3 points.';
  if (me.wet) return 'Hauling the soggy spinnaker back in.';
  if (S.canRoll(me)) return S.rollNow(me) ? 'Steer hard now!' : GENTLY;
  if (rel < 33)
    return helped(me) ? 'Turning you out of the wind.' : 'Pointing into the wind. Turn until the sail fills.';
  if (!me.auto && me.power < 0.72)
    return me.boom > bestBoom(rel) ? 'Sail is flapping. Pull it in.' : 'Sail is too tight. Let it out.';
  if (left < 30)
    return `${Math.ceil(left / 5) * 5} seconds left. ${S.beers.some(m => !(m.gone > 0)) ? food('Find a beer for 30 more!', 'Find fish and chips for 30 more!') : 'Make them count.'}`;
  if (S.t > 6 && S.t < 16) return `Follow the orange ${remote ? 'pointer' : 'tag'} to the nearest victim.`;
  if (S.t > 30 && S.t < 40 && S.free === 180)
    return `Swipe ${food('a beer', 'some fish and chips')} for 30 more seconds. Seagulls bring more.`;
  if (S.t > 42 && S.t < 52) return 'Leave the ducks alone. Each one costs 3 points.';
  if (S.t > 16 && S.t < 28)
    return pals().length
      ? `Computer boats score once each. ${pals().length > 1 ? 'Friends score' : `${pals()[0].name} scores`} every time.`
      : 'Each boat scores once, so hit it hard.';
  return air();
}
/** Whose wind is being stolen, if you are in on it. */
const air = () => {
  if (S.t < 0 || me.finish) return '';
  const o = thief(me);
  const v = victim(S, me);
  return o ? ROBBED(o.name) : v ? ROBBING(v.name) : '';
};
/** The short way out of the landing lane, as seen from the boat. A TV has no map to go by. */
const laneWay = () => {
  const a = wrap((me.x < LANE.x ? -Math.PI / 2 : Math.PI / 2) - me.h);
  return Math.abs(a) < 30 * D ? 'Keep straight on' : a > 0 ? 'Turn right' : 'Turn left';
};
function coach() {
  // one line of help at a time, most urgent first
  if (S.free) return tease();
  if (S.t < -4) return 'Get moving below the line, then cross it when the clock runs out. Ignore their flag.';
  if (me.finish) return 'Finished!';
  if (me.owe) return '';
  if (aim.on) return aimWords(aim);
  const rel = Math.abs(wrap(me.h - S.windDir)) / D;
  if (S.plane.hot && S.laneFor(me)) {
    if (remote) return `Clear the yellow landing lane. ${laneWay()}.`;
    return me.x < LANE.x
      ? 'Clear the landing lane. Head left on the map.'
      : 'Clear the landing lane. Head right on the map.';
  }
  if (S.boarders.some(d => d.near > 0.1 && Math.abs(wrap(Math.atan2(d.x - me.x, me.z - d.z) - me.h)) < 0.9))
    return S.boarders.some(d => d.near > 0.1 && d.gang.size > 1)
      ? 'Paddle boarders ahead! Go round the whole group.'
      : 'Paddle boarder ahead! Give them room.';
  if (S.ducks.some(d => d.near > 0.15 && Math.abs(wrap(Math.atan2(d.x - me.x, me.z - d.z) - me.h)) < 0.8))
    return 'Duck ahead!';
  if (me.wet) return 'Hauling the soggy spinnaker back in.';
  {
    const m = COURSE.marks[me.leg % 3];
    const far = Math.hypot(m.x - me.x, m.z - me.z);
    if (me.kiteOn && ((me.leg % 3 === 2 && far < 48) || me.leg % 3 === 0))
      return me.leg % 3 ? 'Drop the spinnaker before the bottom buoy.' : 'Upwind leg next. Drop the spinnaker.';
  }
  if (me.mob > 0.3) return MOBBED;
  if (lost) return wayBack();
  if (S.canRoll(me)) return S.rollNow(me) ? 'Steer hard now!' : GENTLY;
  if (rel < 33)
    return helped(me) ? 'Turning you out of the wind.' : 'Pointing into the wind. Turn until the sail fills.';
  if (!me.auto && me.power < 0.72)
    return me.boom > bestBoom(rel) ? 'Sail is flapping. Pull it in.' : 'Sail is too tight. Let it out.';
  if (!me.started && S.t > 0)
    return me.z < COURSE.line.z ? 'Go back below the line, then cross it.' : 'Cross the start line.';
  const m = S.target(me);
  const rb = Math.abs(wrap(Math.atan2(m.x - me.x, me.z - m.z) - S.windDir)) / D;
  const off = Math.abs(wrap(Math.atan2(m.x - me.x, me.z - m.z) - me.h)) / D;
  if (m.out && Math.hypot(m.x - me.x, m.z - me.z) < 30 && off < 100)
    return `Follow the orange arrow. Keep the ${m.name} on your left.`;
  if (thief(me)) return air(); // near a buoy, getting round it comes first
  if (rb < 40 && off > 72) return 'Time to turn through the wind for the other zigzag.';
  if (shouldTack(S, me, swing)) return TACK;
  if (victim(S, me)) return air();
  if (swing > 0 && me.leg === 0) return 'The wind swung your way. Keep going along the red wedge.';
  if (rb < 40 && me.leg === 0) return 'Sail along the edge of the red wedge.';
  if (
    !me.kiteOn &&
    !me.kite &&
    off < 45 &&
    me.leg % 3 &&
    rel > 108 &&
    S.canHoist(me) &&
    Math.hypot(m.x - me.x, m.z - me.z) > 60
  )
    return 'Wind behind you. Hoist the spinnaker!';
  if (off > 60)
    return `The ${m.name} is ${wrap(Math.atan2(m.x - me.x, me.z - m.z) - me.h) > 0 ? 'to your right' : 'to your left'}.`;
  if (me.bread === S.T.bread && S.canToss(me)) return 'Somebody is just ahead. Throw some bread in their way!';
  return air();
}

// ---- Controls ----
function drag(el: HTMLElement, move: (u: number) => void, end?: () => void) {
  let id: number | null = null;
  const at = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return clamp((e.clientX - r.left) / r.width, 0, 1);
  };
  el.addEventListener('pointerdown', e => {
    id = e.pointerId;
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
    move(at(e));
    e.preventDefault();
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    if (e.pointerType === 'mouse' && !e.buttons) {
      id = null;
      if (end) end();
      return;
    }
    move(at(e));
  }); // let go somewhere we couldn't see
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    el.addEventListener(k, e => {
      if (e.pointerId === id) {
        id = null;
        if (end) end();
      }
    });
}
drag(
  $('tiller'),
  (u: number) => {
    input.held = true;
    const v = clamp((u - 0.5) * 2.5, -1, 1);
    input.tiller = Math.sign(v) * Math.pow(Math.abs(v), 1.3);
  },
  () => {
    input.held = false;
    input.tiller = 0;
  },
);
let roping = false; // a finger is on the sail slider
drag(
  $('rope'),
  (u: number) => {
    roping = true;
    me.sheet = clamp((u - 0.09) / 0.82, 0, 1);
  },
  () => (roping = false),
);
// Auto spin: once you've said sorry, the boat does its own penalty spins. Steering by hand takes over for as long as you hold on.
// What the arrow keys do: steer and trim, like W A S D, or turn the view. Only offered where there is likely to be a keyboard.
let arrowsLook = store.get('duck-arrows') === 'look';
const setArrows = (v: boolean) => {
  arrowsLook = v;
  store.set('duck-arrows', v ? 'look' : 'steer');
  for (const i of ['arrows1', 'arrows2']) {
    press(i, v);
    text(i, `Arrow keys: ${v ? 'turn the view' : 'steer'}`);
    show(i, matchMedia('(any-pointer: fine)').matches);
  }
};
$('arrows1').onclick = $('arrows2').onclick = () => setArrows(!arrowsLook);
setArrows(arrowsLook);
// What you do to your boat goes through here, because a friend's race has to be told
const act = (what: Act, here: () => unknown) => {
  if (sync) sync.act(what);
  else here();
};
const sorry = () => act(DO.sorry, () => S.apologise(me));
const bribe = () => act(DO.bribe, () => S.bribe(me));
const hoist = () => act(me.kiteOn ? DO.drop : DO.hoist, () => S.hoist(me, !me.kiteOn));
const toss = () => act(DO.bread, () => S.toss(me));
// Bread: a tap throws it in front of the boat ahead. Holding the button puts a ring on the water to aim with, and letting go throws.
// It never steers, so a thumb, the keys or the left stick can go on doing that.
const aim = createAim();
type Hold = {
  how: 'touch' | 'key' | 'pad';
  at: number;
  /** Aiming has started, so letting go is not a tap any more. */
  tried: boolean;
  /** How far a finger has gone from where it started, in pixels, and whether it has been well away. */
  x: number;
  y: number;
  out: boolean;
};
let hold: Hold | null = null;
const grip = (how: Hold['how']) => {
  if (mode === 'race' && !hold && S.armed(me))
    hold = { how, at: performance.now(), tried: false, x: 0, y: 0, out: false };
};
const startAim = () => {
  if (!hold || hold.tried) return;
  hold.tried = true;
  aim.start(S, me);
  if (remote) buzz(20);
};
/** The finger is back where it started, which calls it off. */
const returned = () => !!hold?.out && Math.hypot(hold.x, hold.y) < 30;
const nudgeAim = (dx: number, dy: number) => {
  if (!hold) return;
  hold.x += dx;
  hold.y += dy;
  if (Math.hypot(hold.x, hold.y) > 12) startAim();
  hold.out ||= Math.hypot(hold.x, hold.y) > 55;
  aim.move(S, me, dx * 0.3, -dy * 0.3, remote ? me.h : scene.look);
};
const dropBread = () => {
  hold = null;
  aim.cancel();
};
const letFly = () => {
  if (!hold) return;
  const { tried } = hold;
  const off = returned();
  hold = null;
  if (off) return aim.cancel();
  const at = aim.release(S, me);
  if (at) act(throwAt(at), () => S.toss(me, at));
  else if (!tried) tapBread();
};
const tapBread = () => {
  if (S.canToss(me)) toss();
  else if (S.armed(me)) say('Nobody is close ahead. Hold the button to aim your bread.', 3);
};
/** Lets a button throw on a tap and aim while it is held. ready = it is for bread at the moment. */
function breadButton(el: HTMLElement, ready: () => boolean) {
  let id = -1;
  let was = { x: 0, y: 0 };
  el.addEventListener('pointerdown', e => {
    if (hold || !ready()) return;
    grip('touch');
    if (!hold) return;
    id = e.pointerId;
    was = { x: e.clientX, y: e.clientY };
    el.setPointerCapture(id);
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    nudgeAim(e.clientX - was.x, e.clientY - was.y);
    was = { x: e.clientX, y: e.clientY };
  });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    el.addEventListener(k, e => {
      if (e.pointerId !== id) return;
      id = -1;
      if (k === 'pointerup') letFly();
      else dropBread();
    });
  el.addEventListener('contextmenu', e => e.preventDefault()); // a long press on a phone
}
let autoSpin = store.get('duck-spin') !== '0';
const setSpin = (v: boolean) => {
  autoSpin = v;
  store.set('duck-spin', v ? '1' : '0');
  for (const i of ['turn1', 'turn2']) {
    press(i, v);
    text(i, `Auto spin ${v ? 'on' : 'off'}`);
  }
};
$('turn1').onclick = $('turn2').onclick = () => setSpin(!autoSpin);
setSpin(autoSpin);
/** Steering help and smaller penalties. They come with the kid friendly version, and each player can turn off their own. */
let kidHelp = store.get('duck-kidhelp') !== '0';
const KIDHELP = ['kidhelp1', 'kidhelp2', 'fkidhelp'];
const setKidHelp = (v: boolean) => {
  kidHelp = v;
  store.set('duck-kidhelp', v ? '1' : '0');
  for (const i of KIDHELP) {
    press(i, v);
    text(i, `Kid help ${v ? 'on' : 'off'}`);
  }
};
for (const i of KIDHELP) $(i).onclick = () => setKidHelp(!kidHelp);
setKidHelp(kidHelp);
const markLevel = createLevelButtons('level1', v => {
  setLevel(v);
  menu(); // the boats behind the words change too
});
const setLevel = (v: Level) => {
  level = v;
  store.set(LEVEL, v);
  markLevel(v);
  text('levelsay', LEVELS[v].about);
  show('kidhelp1', v === 'kids');
};
setLevel(level);
const penance = createPenance();
const thinking = () => penance.thinking(me, autoSpin);
const spinning = () => penance.spinning(me, autoSpin);
const ponder = (dt: number) => {
  if (penance.step(me, autoSpin, dt)) sorry();
};

// ---- Game controllers ----
const pads = createPads();
const menuPad = createMenuPad();
/** The controller that was used last, and what it is doing now. */
let gamepad: Pad | null = null;
/** The last thing touched was a controller, so the words should be about that. */
let padded = false;
/** And this is for everything else: a finger, or a mouse or a key. */
let fingers = matchMedia('(pointer: coarse)').matches;
addEventListener('pointerdown', e => (fingers = e.pointerType === 'touch'), true);
addEventListener('keydown', () => (fingers = false), true);
/** The pictures of the controls stay up until this time on the race clock. */
let guideT = 0;
const padHow = () =>
  `Controller: the left stick steers. Hold a shoulder button to ease the sail. The bottom button says sorry${level === 'kids' ? '' : ', gives a beer'} or throws bread. The top one is for the spinnaker. The right stick trims, and pressing it brings back auto trim. Hold the bottom button to aim bread with the right stick.`;
const padSay = (t: string) => {
  for (const id of ['padsay1', 'padsay2']) {
    text(id, t);
    show(id, !!t);
  }
};
for (const k of ['pointerdown', 'keydown']) addEventListener(k, () => (padded = false), true);
// Nobody touches the screen while playing with a controller or steering by tilt, so ask it not to go dark
let lit = false;
let lamp: WakeLockSentinel | null = null;
const light = (on: boolean) => {
  if (on === lit) return;
  lit = on;
  lamp?.release().catch(() => {});
  lamp = null;
  if (on)
    navigator.wakeLock?.request('screen').then(
      w => {
        if (lit && !lamp) lamp = w;
        else w.release().catch(() => {});
      },
      () => {},
    );
};
function handlePads(dt: number) {
  const all = pads.poll();
  menuPad(null, dt);
  const mine = all.find(p => p.busy) ?? all.find(p => p.index === gamepad?.index) ?? null;
  if (gamepad && !mine) {
    padSay('The controller has disconnected. Press a button on it, or play without it.');
    if (padded && mode === 'race') pause(true);
    padded = false;
  }
  if (mine?.busy) {
    if (!padded || !gamepad)
      padSay(padHow() + (silent() ? ' Tap the screen or press a key once to turn the sound on.' : ''));
    if (!gamepad && mode === 'race') say('Controller connected.', 2);
    padded = true;
  }
  gamepad = mine;
  light((padded || tilt.on) && mode === 'race');
  if (!gamepad) return;
  const { hit } = gamepad;
  if (mode !== 'race') {
    if (mode === 'pause' && hit.has('pause')) {
      if (!$('pause').hidden) $('resume').click();
    } else menuPad(gamepad, dt);
    return;
  }
  if (hit.has('pause')) return pause(true);
  if (aim.on && hold?.how === 'pad') {
    if (hit.has('view')) aim.cancel();
    if (hit.has('kite')) aim.next(S, me);
    return void (gamepad.down.has('sorry') || letFly());
  }
  if (hit.has('view')) scene.setView(scene.view + 1);
  if (hit.has('auto')) setAuto(!me.auto);
  if (hit.has('kite') && canKite()) hoist();
  if (hit.has('sorry')) {
    const j = amends();
    if (j === 'sorry') sorry();
    if (j === 'bribe' && penance.settled()) bribe();
    if (!j) grip('pad');
  }
  if (hold?.how === 'pad' && !gamepad.down.has('sorry')) letFly();
}

// Tilt steering: lean the device like a steering wheel, and tip it up or down to move the sail. Only on the Cloudflare site, because itch.io's frame can block the sensor.
const TILT = !!findRooms() && 'DeviceOrientationEvent' in window && matchMedia('(any-pointer: coarse)').matches;
const tilt = {
  on: false,
  /** Chosen, now or on an earlier visit. It can't start until the next tap. */
  want: TILT && store.get('duck-tilt') === '1',
  asking: false,
  sense: (store.get('duck-sense') || 'medium') as Sense,
};
if (!(tilt.sense in FULL)) tilt.sense = 'medium';
const feel: Feel = { ...FEEL, full: FULL[tilt.sense], upIn: store.get('duck-tip') === 'in' };
/** Named for what it feels like, because aim is for bread. */
const wheel = createTilt(feel);
const tiltSay = (t: string) => {
  for (const i of ['tiltsay1', 'tiltsay2']) {
    text(i, t);
    show(i, !!t);
    if (t) $(i).scrollIntoView({ block: 'nearest' }); // it can be below the edge of a phone
  }
  if (t && mode === 'race') say(t, 6);
};
const drawTilt = () => {
  for (const i of [1, 2]) {
    show('tilt' + i, TILT);
    press('tilt' + i, tilt.want);
    text('tilt' + i, `Tilt steering ${tilt.want ? 'on' : 'off'}`);
    show('sense' + i, tilt.want);
    text('sense' + i, `Tilt sensitivity: ${feel.full === FULL[tilt.sense] ? tilt.sense : 'your own'}`);
    show('tip' + i, tilt.want);
    text('tip' + i, `Tip up: ${feel.upIn ? 'pull sail in' : 'let sail out'}`);
  }
  show('straight', tilt.on);
  part('rsteer', 1).textContent = tilt.on ? 'Hold to set straight' : 'Slide to steer';
  $('rsteer').style.setProperty('--turn', '0');
  show('tune', !!tuner && tilt.want);
};
const setTilt = (on: boolean, want = on) => {
  tilt.on = on;
  tilt.want = want;
  drawTilt();
};
const tuner = TILT && tuning() ? createTuner($('tune'), feel, wheel, () => drawTilt()) : null;
const stopTilt = (t: string, forget = true) => {
  if (forget) store.set('duck-tilt', '0');
  unhear();
  setTilt(false);
  tiltSay(t);
};
/** Call it from a tap. Says whether tilt is now steering. */
async function startTilt() {
  if (tilt.on || tilt.asking) return tilt.on;
  tilt.asking = true;
  const heard = await hear(wheel);
  tilt.asking = false;
  if (!tilt.want) {
    unhear(); // switched off again while it was asking
    return false;
  }
  if (heard === 'on') {
    setTilt(true);
    tiltSay(
      mode === 'race'
        ? ''
        : `Tilt is working. Lean left or right to steer. Raise the top of the screen to ${feel.upIn ? 'pull the sail in' : 'let the sail out'}, and lower it to ${feel.upIn ? 'let it out' : 'pull it in'}. However you hold it when you start is straight ahead. Lock your screen's rotation so the picture doesn't flip.`,
    );
  } else if (heard === 'untapped') stopTilt('To steer by tilting, pause and turn on tilt steering.', false);
  else
    stopTilt(
      heard === 'missing'
        ? "This browser isn't sharing its tilt sensor. Drag the tiller to steer instead."
        : "Motion access was refused. If tapping again doesn't ask, close the browser and reopen the game.",
    );
  return tilt.on;
}
$('tilt1').onclick = $('tilt2').onclick = () => {
  if (tilt.want) return stopTilt('');
  store.set('duck-tilt', '1');
  setTilt(false, true);
  startTilt();
};
$('sense1').onclick = $('sense2').onclick = () => {
  const all = Object.keys(FULL) as Sense[];
  if (feel.full === FULL[tilt.sense]) tilt.sense = all[(all.indexOf(tilt.sense) + 1) % all.length];
  feel.full = FULL[tilt.sense];
  store.set('duck-sense', tilt.sense);
  tuner?.draw();
  drawTilt();
};
$('tip1').onclick = $('tip2').onclick = () => {
  feel.upIn = !feel.upIn;
  store.set('duck-tip', feel.upIn ? 'in' : 'out');
  if (tilt.on) tiltSay('');
  tuner?.draw();
  drawTilt();
};
/** How fast tipping the device moves the sail now. A finger on the sail wins, and auto trim only lets go for a clear tip. */
const tipping = () => {
  if (!tilt.on || roping || easing || trimming || input.ease || aim.on || me.finish) return 0;
  const t = wheel.trim();
  if (!me.auto) return t;
  if (Math.abs(t) < 0.25) return 0;
  say('You are trimming the sail now. Auto trim is off.', 3);
  return t;
};
const straighten = () => {
  wheel.straight();
  say("Straight ahead is now how you're holding it.", 2.5);
};
$('straight').onclick = straighten;
// Chosen on an earlier visit: ask on the way into a race, while there is a tap to ask in
addEventListener(
  'click',
  e => {
    if (tilt.want && (e.target as HTMLElement).closest('.go, #friend1')) startTilt();
  },
  true,
);
drawTilt();
{
  const el = $('ease');
  const hold = (v: boolean) => {
    input.ease = v;
    el.classList.toggle('held', v);
  };
  el.addEventListener('pointerdown', e => {
    hold(true);
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
    e.preventDefault();
  });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(k, () => hold(false));
  el.addEventListener('contextmenu', e => e.preventDefault());
}
const setAuto = (on: boolean) => {
  me.auto = on;
  press('auto', on);
  text('auto', on ? 'Auto trim on' : 'Auto trim off');
  show('rope', !on);
};
$('auto').onclick = () => setAuto(!me.auto);
$('view').onclick = () => scene.setView(scene.view + 1);
// Look around: one finger (or the mouse) turns the view; two fingers slide, twist and pinch it. It stays where you leave it, relative to the boat, until reset.
{
  const el = $('stage');
  const P = new Map<number, { x: number; y: number; slide: boolean }>();
  let far = false;
  const two = () => {
    const [a, b] = [...P.values()];
    const x = b.x - a.x;
    const y = b.y - a.y;
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, Math.hypot(x, y)), a: Math.atan2(y, x) };
  };
  el.addEventListener('pointerdown', e => {
    if (mode !== 'race' || P.size > 1 || e.button === 1) return;
    if (!P.size) far = false;
    P.set(e.pointerId, { x: e.clientX, y: e.clientY, slide: e.button === 2 || e.shiftKey });
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
  });
  el.addEventListener('pointermove', e => {
    const p = P.get(e.pointerId);
    if (!p || mode !== 'race') return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    const k = 1 / Math.min(innerWidth, innerHeight);
    const was = P.size > 1 && two();
    if (P.size < 2 && !far && Math.hypot(dx, dy) < 7) return;
    p.x = e.clientX;
    p.y = e.clientY;
    if (was) {
      const n = two();
      far = true;
      scene.slide((n.x - was.x) / innerHeight, (n.y - was.y) / innerHeight);
      scene.turn(-wrap(n.a - was.a), 0);
      scene.zoom(n.d / was.d);
      return;
    }
    if (far) {
      if (p.slide) scene.slide(dx / innerHeight, dy / innerHeight);
      else scene.turn(-dx * k * 2.6, -dy * k * 2);
    }
    far = true;
  });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    el.addEventListener(k, e => P.delete(e.pointerId));
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      if (mode === 'race') scene.zoom(Math.exp(-clamp(e.deltaY, -120, 120) * 0.002));
    },
    { passive: false },
  );
  $('ahead').onclick = () => scene.ahead();
}
const hush = () => {
  press('hush', !muted);
  text('hush', `All sound ${muted ? 'off' : 'on'}`);
  if (ac) out.gain.value = loud();
};
$('hush').onclick = () => {
  muted = !muted;
  store.set('duck-mute', muted ? '1' : '0');
  hush();
  text('sound', soundState());
};
hush();
// ---- This phone as a controller, for a race on a TV ----
// Nobody looks at it, so it has four big pads that never move: steer and ease under the thumbs, sorry and spinnaker above
// them. Steering starts from wherever the thumb lands. The words go to the TV. The lake isn't drawn here, which saves the battery.
let remote = false;
let easing = false; // a thumb is holding the ease pad
let trimming = false; // or sliding on it
const REST = 0.7; // seconds of holding still on the steering pad to set tilt steering straight
let resting = 0; // how much of that is left, counted in frames so a slow phone doesn't take a tap for a hold
type Job = '' | 'sorry' | 'bribe' | 'bread' | 'ease' | 'kite';
let job: Job = ''; // the button of the full game that matters most now
let told = '';
let aimed: Ring | null = null; // what the TV was last told about the ring
let aimedAt = 0;
let awake: WakeLockSentinel | null = null;
const buzz = (...ms: number[]) => navigator.vibrate?.(ms); // iPhones can't
const setRemote = (on: boolean) => {
  if (remote && !on) link?.send({ k: 'tell', t: '', act: '', bad: false }); // the words are on this phone again
  remote = on;
  onTv = on;
  job = told = '';
  easing = trimming = input.held = input.ease = false;
  scene.app.autoRender = !on;
  show('remote', on);
  show('hud', !on && (mode === 'race' || mode === 'pause'));
  hush();
  text('pad2', on ? 'Show the lake here' : 'Use as a controller');
  stayOn();
};
const partying = () => remote || !!crew?.tv;
/** Keeps the screen on for a whole party on a TV. A phone that locks between games would miss the next one. */
function stayOn() {
  if (!partying()) {
    awake?.release().catch(() => {});
    awake = null;
  } else if ((!awake || awake.released) && !document.hidden)
    navigator.wakeLock?.request('screen').then(
      w => {
        if (partying() && (!awake || awake.released)) awake = w;
        else w.release().catch(() => {});
      },
      () => {},
    );
}
/** Leaves the controller at the end of a race. The sound stays on the TV. */
const putDown = () => {
  const was = onTv;
  if (remote) setRemote(false);
  onTv = was;
  hush();
};
const seen = (id: string) => !$(id).hidden;
// hud() has already worked out which of the full game's buttons make sense, so the pads copy those
/** What the top left pad does now: say sorry, then offer a beer. */
const amends = (): Job => (me.finish || !seen('debt') ? '' : seen('sorry') ? 'sorry' : seen('bribe') ? 'bribe' : '');
const canKite = () => !me.finish && seen('kite') && !$<HTMLButtonElement>('kite').disabled;
/** What the top left pad does now. With nothing to make up for, it throws bread. */
const topLeft = (): Job => amends() || (!me.finish && seen('bread') ? 'bread' : '');
/** What matters most now, for the TV to show. */
const chore = (): Job => {
  const owed = amends();
  if (owed === 'sorry') return owed;
  if (!me.finish && seen('ease')) return 'ease';
  if (canKite() && $('kite').classList.contains('alarm')) return 'kite';
  if (owed) return spinning() ? '' : owed;
  return canKite() && !me.owe ? 'kite' : '';
};
const face = (j: Job) => (j ? $(j).textContent!.trim() : '');
const changed: Record<string, number> = {};
const uncounted = (words: string) => words.replace(/ \(\d+\)$/, '');
const pad = (id: string, words: string, on: boolean) => {
  const label = part(id);
  if (label.textContent !== words) {
    // a countdown ticking over is still the same button
    const same = uncounted(label.textContent!) === uncounted(words);
    if (!same && !words.startsWith('Sorry') && !words.startsWith('So ')) changed[id] = performance.now();
    label.textContent = words;
  }
  $(id).classList.toggle('on', on);
};
/** Keeps the pads, the buzzing and the words on the TV up to date. */
function relay() {
  const was = job;
  job = chore();
  if (job && job !== was) buzz(40);
  if (tilt.on && !input.held) $('rsteer').style.setProperty('--turn', me.rudder.toFixed(3)); // the knob follows the lean
  input.ease = easing; // any time, because letting the sail out also slows you down
  const owed = amends();
  const late = owed === 'bribe' && spinning();
  pad('rsorry', face(topLeft()) || 'Sorry', !!owed && !late);
  $('rsorry').classList.toggle('quiet', late || topLeft() === 'bread');
  pad('rkite', canKite() ? face('kite') : 'Spinnaker', canKite());
  // under a sliding thumb the words stay put
  pad(
    'rease',
    trimming
      ? 'Up lets out, down pulls in'
      : easing
        ? 'Sail is out'
        : me.auto
          ? 'Hold to ease sail'
          : tilt.on
            ? 'Tip or slide to trim'
            : 'Slide to trim',
    job === 'ease' || easing || trimming,
  );
  $('rease').classList.toggle('hand', !me.auto);
  $('rease').style.setProperty('--sheet', me.sheet.toFixed(3));
  text('rauto', me.auto ? 'Auto trim on' : 'Auto trim off');
  text('rtrim', me.auto ? 'Slide to trim' : 'Double tap for auto trim');
  const bad = seen('say') && $('say').classList.contains('bad');
  const words =
    S.t < (S.free ? -4 : -9)
      ? `${tilt.on ? 'Lean your phone to steer, and tip it up or down to trim. Hold your left thumb down to set straight.' : 'Slide your left thumb to steer.'} Hold your right thumb down to ease the sail in a gust.`
      : seen('say')
        ? $('head').textContent!
        : seen('debt') && !seen('sorry')
          ? `${$('owe').textContent}. ${$('how').textContent}.`
          : '';
  show('rsay', !crew?.tv);
  // in Fowl Play a beer turns into time as you pick it up
  show('rbeer', !S.free);
  text(
    'rbeer',
    food(
      `${me.beer || 'No'} ${me.beer === 1 ? 'beer' : 'beers'} aboard`,
      me.beer ? `Lunch for ${me.beer === 1 ? 'one spin' : `${me.beer} spins`}` : 'No lunch aboard',
    ),
  );
  const ring = aim.ring(S, me);
  const clock = performance.now();
  if (!ring !== !aimed || clock - aimedAt > 120) {
    // a few times a second is plenty, because the TV keeps it beside the boat
    aimed = ring && [Math.round((ring.x - me.x) * 2) / 2, Math.round((ring.z - me.z) * 2) / 2];
    aimedAt = clock;
  }
  const now = JSON.stringify([words, face(job), bad, aimed]);
  if (now === told) return;
  if (bad && !told.includes(JSON.stringify(words))) buzz(90, 60, 90);
  told = now;
  link?.send({ k: 'tell', t: words, act: face(job), bad, aim: aimed });
}
{
  const el = $('rsteer');
  const REACH = 70; // pixels from straight to hard over
  let id: number | null = null;
  let from = 0;
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    resting = 0;
    id = null;
    input.held = false;
    input.tiller = 0;
    el.style.setProperty('--turn', '0');
  };
  el.addEventListener('pointerdown', e => {
    if (id !== null) return;
    id = e.pointerId;
    from = e.clientX;
    el.setPointerCapture(id);
    resting = REST;
  });
  el.addEventListener('pointermove', e => {
    if (e.pointerId !== id) return;
    let v = (e.clientX - from) / REACH;
    // a thumb that has gone too far takes the middle with it, so coming back works at once
    if (Math.abs(v) > 1) {
      from = e.clientX - Math.sign(v) * REACH;
      v = Math.sign(v);
    }
    input.held ||= Math.abs(v) > 0.08; // a resting thumb leaves auto spin and tilt alone
    if (input.held) resting = 0;
    input.tiller = Math.sign(v) * Math.pow(Math.abs(v), 1.3);
    el.style.setProperty('--turn', String(v));
  });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(k, end);
  /** A tap on one of the top pads presses the full game's button. */
  const tap = (id: string, job: () => Job) => {
    const press = () => {
      const j = job();
      // a press that was meant for what the pad did a moment ago shouldn't throw away a beer, some bread or the spinnaker
      if (!j || (j !== 'sorry' && performance.now() - (changed[id] ?? 0) < 350)) return;
      buzz(20);
      $(j).click();
    };
    $(id).addEventListener('pointerdown', press);
    $(id).addEventListener('click', e => {
      if (!e.detail) press(); // from a keyboard or a screen reader
    });
  };
  tap('rsorry', () => (topLeft() === 'bread' ? '' : topLeft()));
  breadButton($('rsorry'), () => topLeft() === 'bread' && performance.now() - (changed.rsorry ?? 0) > 350);
  $('rsorry').addEventListener('click', e => {
    if (!e.detail && topLeft() === 'bread') tapBread();
  });
  tap('rkite', () => (canKite() ? 'kite' : ''));
  const ease = $('rease');
  const HAUL = 170; // pixels from all the way in to all the way out
  let down = { id: -1, y: 0, at: 0, sheet: 0 };
  let tapped = 0; // when the last quick tap ended
  ease.addEventListener('pointerdown', e => {
    if (down.id >= 0) return;
    down = { id: e.pointerId, y: e.clientY, at: performance.now(), sheet: me.sheet };
    easing = true;
    ease.setPointerCapture(e.pointerId);
    buzz(20);
  });
  ease.addEventListener('pointermove', e => {
    if (e.pointerId !== down.id || me.finish) return;
    if (!trimming) {
      if (Math.abs(e.clientY - down.y) < 16) return;
      // holding still eases the sail, and sliding trims it from where it is now
      trimming = true;
      easing = false;
      if (me.auto) setAuto(false);
      down.y = e.clientY;
      down.sheet = me.sheet;
    }
    me.sheet = clamp(down.sheet + (down.y - e.clientY) / HAUL, 0, 1);
  });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    ease.addEventListener(k, e => {
      if (e.pointerId !== down.id) return;
      const now = performance.now();
      const quick = k === 'pointerup' && !trimming && now - down.at < 250;
      if (quick && now - tapped < 450 && !me.auto) {
        setAuto(true);
        buzz(20, 60, 20);
      }
      tapped = quick ? now : 0;
      down.id = -1;
      easing = trimming = false;
    });
  ease.addEventListener('contextmenu', e => e.preventDefault());
  // Stops an iPhone from going back a page when a thumb slides in from the edge
  for (const q of [el, ease, $('rsorry'), $('rkite')])
    q.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  $('rpause').onclick = () => pause(true);
  $('rlake').onclick = $('pad2').onclick = () => {
    const on = !remote;
    pause(false);
    setRemote(on);
    if (!on) guideT = Math.max(guideT, S.t + 10); // the lake has other controls than the pads
    store.set('duck-pad', on ? '1' : '0');
  };
}
/** Unless the player chose, a phone or tablet is a controller and a laptop is not. */
const wantsRemote = () => {
  const saved = store.get('duck-pad');
  return !!crew?.tv && (saved ? saved === '1' : matchMedia('(pointer: coarse)').matches);
};
const apologise = () => {
  if (mode === 'race') sorry();
};
$('sorry').onclick = apologise;
const pause = (on: boolean) => {
  if (mode !== 'race' && mode !== 'pause') return;
  mode = on ? 'pause' : 'race';
  dropBread();
  text('sound', soundState());
  if (music) {
    if (on) music.stop();
    else if (musicOn && !me.finish) {
      if (S.t >= 0) music.lead = true;
      music.resume();
    }
  }
  show('pause', on);
  if (lake) {
    lake.set(false);
    engine.gain.value = 0;
  }
  show('pad2', !!sync && !!(crew?.tv || remote));
  if (!on && remote) setRemote(true); // the screen may have gone to sleep
  text('paused', sync ? 'Your boat is sailing itself' : 'Paused');
  text(
    'fps',
    [
      sync &&
        (S.free
          ? solo()
            ? ''
            : `Your ${pals().length > 1 ? 'friends are' : 'friend is'} still causing trouble.`
          : solo()
            ? 'The race goes on without you.'
            : `Your ${pals().length > 1 ? 'friends are' : 'friend is'} still racing.`),
    ]
      .filter(Boolean)
      .join(' '),
  );
  show('fps', !!sync);
  if (on) drawStats();
};
const tiles = (id: string, list: Stat[]) =>
  $(id).replaceChildren(
    ...list.map(([label, value]) => {
      const box = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value.replace(/\(.*\)/, s => s.replaceAll(' ', '\u00a0')); // what is in brackets stays on one line
      box.append(dt, dd);
      return box;
    }),
  );
/** The connection and how smoothly the game runs. Racing alone has no connection to tell about. */
function details(): Stat[] {
  const list: Stat[] = [];
  if (sync) {
    const delay = sync.meter.delay();
    const jumps = sync.meter.jumps();
    const now = sync.meter.jumps(true);
    list.push(
      ['Delay', delay === null ? 'Not measured yet' : `${speedy(delay)} (${delay} ms)`],
      ['Steadiness', jumps === null ? 'Not measured yet' : `${steady(jumps)} (varies by ${jumps} ms)`],
      ['Steadiness while paused', now === null ? 'Measuring' : `Varies by ${now} ms`],
      ['Times reconnected', `${drops}`],
    );
  }
  list.push([
    'Frames per second',
    remote
      ? 'None here. The TV draws the race'
      : secs > 1 && worst
        ? `${Math.round(frames / secs)} average, ${Math.round(1 / worst)} at worst`
        : 'Not measured yet',
  ]);
  list.push(['Game version', __VERSION__]);
  return list;
}
function drawStats() {
  redraw = 0.5;
  tiles('mine', stats.list());
  if (!$('tech').hidden) tiles('techs', details());
}
$('more').onclick = () => {
  const on = !!$('tech').hidden;
  show('tech', on);
  $('more').setAttribute('aria-expanded', String(on));
  drawStats();
  if (on) $('tech').scrollIntoView({ block: 'nearest' });
};
$('copy').onclick = async () => {
  const words = ['Duck, Duck, Jibe', ...details().map(([label, value]) => `${label}: ${value}`)].join('\n');
  let ok = true;
  try {
    await navigator.clipboard.writeText(words);
  } catch {
    // some frames only allow the old way
    const box = document.createElement('textarea');
    box.value = words;
    $('tech').append(box);
    box.select();
    ok = document.execCommand('copy');
    box.remove();
  }
  text('copy', ok ? 'Copied' : 'Copying is blocked here. Take a screenshot instead.');
  setTimeout(() => text('copy', 'Copy'), ok ? 1500 : 4000);
};
/** A race on the TV with nobody else in it. */
const solo = () => !!sync && !pals().length;
/** How smoothly it has been running. */
const sailed = () =>
  [
    secs > 1 && `Average ${Math.round(frames / secs)} frames a second.`,
    sync?.stats.n && `Server gap ${sync.stats.delay} ms, biggest correction ${sync.stats.worst.toFixed(1)} m.`,
  ]
    .filter(Boolean)
    .join(' ');
$('stop').onclick = () => pause(true);
$('resume').onclick = () => {
  wheel.straight();
  pause(false);
};
$('quit').onclick = () => {
  show('pause', false);
  leave();
  menu();
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause(true);
  else stayOn();
});
const fleet = (v: boolean) => {
  easy = v;
  store.set('duck-fleet', v ? 'easy' : 'keen');
  press('easy', v);
  press('keen', !v);
};
$('easy').onclick = () => fleet(true);
$('keen').onclick = () => fleet(false);
fleet(easy);
// The game sits in a frame. A drag on the tiller doesn't hand the keyboard to it by itself, and the page around it can take the keyboard away, so ask for it on every press.
const grab = () => {
  if (!document.hasFocus()) window.focus();
};
const full = () => innerWidth >= screen.width * 0.97 && innerHeight >= screen.height * 0.95;
const mouse = matchMedia('(hover: hover) and (pointer: fine)').matches;
addEventListener('pointerdown', grab, true);
// The full screen button belongs to the page around the game, and pressing it leaves the keyboard with that page. Macs also take a moment to slide into full screen, so keep asking while the game fills the screen.
addEventListener('resize', () => {
  if (mode === 'race') for (const t of [0, 150, 500, 1200]) setTimeout(grab, t);
});
addEventListener(
  'pointermove',
  () => {
    if (full()) grab();
  },
  true,
);
setInterval(() => {
  if (mouse && full()) grab();
}, 500);
addEventListener('keydown', e => {
  if (e.key === 'Meta' || e.metaKey) {
    input.keys = {};
    return;
  } // Macs never report the release of a key pressed along with Command
  const on = e.target as HTMLElement;
  if (mode !== 'race' && on.tagName === 'INPUT') {
    if (e.key === 'Enter') on.blur();
    return;
  }
  if (on.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return;
  const k = e.key.toLowerCase();
  input.keys[k] = true;
  if (mode === 'race' && !e.repeat) {
    if (k === 'b') bribe();
    if (k === 'k') hoist();
    if (k === 'f') grip('key');
  }
  if (/^arrow| /.test(k)) e.preventDefault();
  if (e.repeat) return;
  if (k === ' ') apologise();
  if (k === 'c') $('view').click();
  if (k === 'r') scene.ahead();
  if (k === 'm') $('hush').click();
  if (k === 't' && mode === 'race') setAuto(!me.auto);
  if (k === 'escape' && aim.on) return aim.cancel();
  if (k === 'p' || k === 'escape') pause(mode === 'race');
  if (k === 'enter' && mode === 'menu' && $('friends').hidden && $('raft').hidden) race();
});
addEventListener('keyup', e => {
  input.keys[e.key.toLowerCase()] = false;
  if (e.key.toLowerCase() === 'f' && hold?.how === 'key') letFly();
});
// While F is held, the mouse can move the ring too
addEventListener('pointermove', e => {
  if (hold?.how === 'key' && e.pointerType === 'mouse' && !e.buttons)
    aim.move(S, me, e.movementX * 0.2, -e.movementY * 0.2, scene.look);
});
addEventListener('blur', () => {
  dropBread();
  input.keys = {};
  input.held = input.ease = false;
});
let typed = false;
addEventListener('keydown', () => {
  typed = true;
});
document.addEventListener('gesturestart', e => e.preventDefault());

// ---- Instruments ----
let trimOff = false;
let swing = 0;
function dial() {
  trimOff = badTrim(me, trimOff);
  swing = shift(S, me, swing);
  drawDial($<HTMLCanvasElement>('dial'), S, me, trimOff, swing);
  if (remote) drawDial($<HTMLCanvasElement>('rdial'), S, me, trimOff, swing);
}
// Boats move faster than life in this game, so the display divides that back out: 5 knots here means what a sailor expects.
const knots = (b: Boat) => b.v / 0.5144 / S.T.speedUp;
let shownW = 10;
let shownB = 0;
let wasV = 0;
let trend = 0;
let pinBox = { left: 0, right: 0, top: 0, bottom: 0 };
// Small labels over the two nearest boats: how much faster or slower than you they are going. The rest follow your friends anywhere.
const chips = Array.from({ length: 2 + SEATS - 1 }, () => {
  const d = document.createElement('div');
  d.className = 'chip';
  d.hidden = true;
  $('stage').append(d);
  return d;
});
const pace = new WeakMap<Boat, number>();
function paces(dt: number) {
  const near: { far: number; b: Boat }[] =
    mode !== 'race' || me.finish
      ? []
      : S.boats
          .slice(1)
          .filter(b => !b.finish && !b.human)
          .map(b => ({ far: Math.hypot(b.x - me.x, b.z - me.z), b }))
          .filter(q => q.far < 48)
          .sort((a, b) => a.far - b.far)
          .slice(0, 2);
  for (const b of S.boats) {
    const p = pace.get(b);
    pace.set(b, p === undefined ? knots(b) : p + (knots(b) - p) * Math.min(1, dt * 1.5));
  }
  const crowd = mode === 'race' ? pals() : [];
  chips.forEach((el, i) => {
    const pal = crowd[i - 2];
    const b = pal ?? near[i]?.b;
    const fits = (s: { x: number; y: number; z: number }) =>
      s.z > 0 &&
      s.x > 50 &&
      s.x < innerWidth - 50 &&
      s.y > 64 &&
      s.y < innerHeight * 0.8 &&
      ![...boxes, pinBox].some(
        r => s.x + 48 > r.left && s.x - 48 < r.right && s.y > r.top - 2 && s.y - 24 < r.bottom + 2,
      );
    // Over the mast. A friend's name slides down the sail when something is in the way.
    const s = b && (b === pal ? [10.4, 6, 2] : [10.4]).map(y => scene.screen(b.x, y, b.z)).find(fits);
    el.hidden = !s; // never under a panel
    if (!s) return;
    const d = pace.get(b)! - pace.get(me)!;
    const k = Math.abs(d) < 0.25 ? 'even' : d > 0 ? 'fast' : 'slow';
    const t =
      b === pal
        ? b.name
        : k === 'even'
          ? 'Same speed'
          : `${Math.abs(d).toFixed(1)} ${k === 'fast' ? 'faster' : 'slower'}`;
    if (el.textContent !== t) el.textContent = t;
    el.dataset.k = b === pal ? 'friend' : k;
    el.style.transform = `translate(${s.x.toFixed(1)}px,${s.y.toFixed(1)}px) translate(-50%,-100%)`;
  });
}
function readouts() {
  shownW += (me.wind - shownW) * 0.35;
  shownB += (knots(me) - shownB) * 0.4;
  text('wkn', String(Math.round(shownW)));
  text('bkn', shownB.toFixed(1));
  {
    const v = me.v / 1.13;
    const up = v - wasV;
    wasV = v;
    trend += (up - trend) * 0.4;
    const go = !me.finish && Math.abs(trend) > 0.045 ? (trend > 0 ? 'up' : 'down') : '';
    if ($('trend').dataset.go !== go) {
      $('trend').dataset.go = go;
      $('trend').setAttribute('aria-label', go === 'up' ? 'speeding up' : go ? 'slowing down' : '');
    }
    $('boatbox').style.setProperty('--fast', clamp((v - 2) / 5, 0, 1).toFixed(2));
  }
  const a = wrap(S.windDir - me.h) / D;
  const m = Math.abs(a);
  const side = a < 0 ? 'left' : 'right';
  text(
    'wfrom',
    m < 20
      ? 'Straight ahead'
      : m > 160
        ? 'Straight behind'
        : m < 70
          ? `Ahead, ${side}`
          : m <= 110
            ? `From the ${side}`
            : `Behind, ${side}`,
  );
  const gust = shownW > S.T.wind * 1.08;
  const lull = shownW < S.T.wind * 0.92;
  text('wnote', thief(me) ? 'Stolen' : gust ? 'Gust' : lull ? 'Lull' : 'Steady');
  $('wnote').classList.toggle('gust', gust);
  const top = Math.max(polar(Math.max(me.twa, S.T.noGo), me.wind) * (1 + S.T.kite * me.fill), 0.1);
  const u = clamp(shownB / top, 0, 1);
  part('best2').style.width = u * 100 + '%';
  $('best2').classList.toggle('slow', u < 0.75);
  text(
    'bnote',
    me.broke > 0
      ? `Torn sail, ${Math.ceil(me.broke)} s`
      : me.twa < 33
        ? 'Too close to the wind'
        : u > 0.9
          ? 'Full speed'
          : u > 0.75
            ? 'Good speed'
            : me.v < 1
              ? 'Getting going'
              : 'Below best speed',
  );
}
let coast: [x: number, z: number][] | null = null;
let shownBeer = -1;
let flapAt = 0;
let wasRipe = false;
$('bribe').onclick = bribe;
$('kite').onclick = hoist;
breadButton($('bread'), () => true);
$('bread').addEventListener('click', e => {
  if (!e.detail) tapBread(); // from a keyboard or a screen reader
});

function map() {
  const [g, w, h] = pen($<HTMLCanvasElement>('map'));
  if (!w) return;
  const k = Math.min(w / 440, h / 545);
  const X = (x: number) => w / 2 + x * k;
  const Y = (z: number) => h / 2 + (z - 10) * k;
  coast ||= Array.from({ length: 72 }, (_, i) => {
    const a = (i / 72) * Math.PI * 2;
    const r = shore(Math.cos(a) * 9, 10 + Math.sin(a) * 9);
    return [Math.cos(a) * r, 10 + Math.sin(a) * r];
  });
  g.fillStyle = '#6f8f6a';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#2b6c78';
  g.beginPath();
  coast.forEach(([x, z]) => g.lineTo(X(x), Y(z)));
  g.fill();
  g.save();
  g.clip();
  for (const q of S.gusts)
    if (q.k > 0) {
      g.fillStyle = '#12414d99';
      g.beginPath();
      g.ellipse(X(q.x), Y(q.z), q.r * k, (q.r * k) / 1.4, 0, 0, 7);
      g.fill();
    }
  g.restore();
  g.strokeStyle = CREAM;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(X(COURSE.line.x0), Y(COURSE.line.z));
  g.lineTo(X(COURSE.line.x1), Y(COURSE.line.z));
  g.stroke();
  const go = S.target(me);
  for (const m of COURSE.marks) {
    g.fillStyle = '#ff7a2f';
    g.beginPath();
    g.arc(X(m.x), Y(m.z), m === go ? 5.5 : 3, 0, 7);
    g.fill();
    if (m === go) {
      g.strokeStyle = CREAM;
      g.stroke();
    }
  }
  if (!me.finish) {
    const x = X(go.x);
    const y = Y(go.z);
    g.strokeStyle = '#ffb27a';
    g.lineWidth = 1.6;
    g.setLineDash([3, 3]);
    g.beginPath();
    g.moveTo(X(me.x), Y(me.z));
    g.lineTo(x, y);
    g.stroke();
    g.setLineDash([]);
    if (go.out) {
      const o = Math.atan2(go.out[1], go.out[0]);
      const q = 11;
      const e = o - 1.5;
      g.strokeStyle = CREAM;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, q, o + 1.5, e, true);
      g.stroke();
      g.save();
      g.translate(x + Math.cos(e) * q, y + Math.sin(e) * q);
      g.rotate(e - Math.PI / 2);
      g.fillStyle = CREAM;
      g.beginPath();
      g.moveTo(6, 0);
      g.lineTo(-1, 4.5);
      g.lineTo(-1, -4.5);
      g.fill();
      g.restore();
    }
  } // which way round
  {
    const p = S.plane;
    g.strokeStyle = DUCK;
    g.globalAlpha = p.hot ? (Math.sin(performance.now() / 110) > 0 ? 1 : 0.55) : 0.45;
    g.lineWidth = 1.5;
    g.setLineDash([4, 3]);
    g.strokeRect(X(LANE.x - LANE.half), Y(LANE.z0), LANE.half * 2 * k, (LANE.z1 - LANE.z0) * k);
    g.setLineDash([]);
    g.globalAlpha = 1;
    if (p.mode !== 'away' && Math.abs(p.z) < 330) {
      g.save();
      g.translate(X(p.x), Y(p.z));
      g.rotate(p.h);
      g.fillStyle = CREAM;
      g.fillRect(-1.2, -6, 2.4, 12);
      g.fillRect(-7, -3, 14, 2.6);
      g.fillRect(-3, 4, 6, 1.8);
      g.restore();
    }
  }
  for (const s of S.skiffs)
    if (s.on) {
      // a white sail on a hull in the colour of whoever sent it
      g.save();
      g.translate(X(s.x), Y(s.z));
      const k = s.by === me ? 1.35 : 0.9;
      g.scale(k, k);
      g.fillStyle = '#fff';
      g.strokeStyle = INK;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, -6.5);
      g.lineTo(4.5, 1);
      g.lineTo(-4.5, 1);
      g.closePath();
      g.fill();
      g.stroke();
      g.fillStyle = s.by.color;
      g.fillRect(-4.5, 1.6, 9, 2.8);
      g.restore();
    }
  for (const m of S.beers)
    if (!(m.gone > 0)) {
      if (S.kids) {
        g.fillStyle = '#ffd15c';
        g.fillRect(X(m.x) - 2, Y(m.z) - 2.5, 4, 2.5);
        g.fillStyle = '#e23d2e';
        g.fillRect(X(m.x) - 2.5, Y(m.z), 5, 2.5);
        continue;
      }
      g.fillStyle = '#ffc933';
      g.fillRect(X(m.x) - 1.5, Y(m.z) - 2.5, 3, 5);
      g.fillStyle = '#e23d2e';
      g.fillRect(X(m.x) - 1.5, Y(m.z) - 0.8, 3, 1.6);
    }
  for (const s of S.slices)
    if (s.left) {
      g.fillStyle = '#f6dfae';
      g.strokeStyle = '#9a5a22';
      g.lineWidth = 1.4;
      g.fillRect(X(s.x) - 3, Y(s.z) - 3, 6, 6);
      g.strokeRect(X(s.x) - 3, Y(s.z) - 3, 6, 6);
    }
  if (S.guest) {
    const v = S.guest;
    const dot = (x: number, z: number, r: number, c: string) => {
      g.fillStyle = c;
      g.strokeStyle = CREAM;
      g.lineWidth = 1.4;
      g.beginPath();
      g.arc(X(x), Y(z), r, 0, 7);
      g.fill();
      g.stroke();
    }; // tonight's visitor, and anything it left behind
    for (const p of v.gifts)
      if (!p.gone) {
        g.fillStyle = DUCK;
        g.strokeStyle = INK;
        g.lineWidth = 1.2;
        g.fillRect(X(p.x) - 3, Y(p.z) - 3, 6, 6);
        g.strokeRect(X(p.x) - 3, Y(p.z) - 3, 6, 6);
      }
    if (v.kind !== 'show' && v.on)
      dot(
        v.x,
        v.z,
        4.4,
        { flamingo: '#ff5f97', galleon: '#23232c', neptune: '#2fb5a5', ghost: '#bff5d8', santa: '#d62c28' }[v.kind],
      );
  }
  g.fillStyle = '#7ff0e4';
  for (const d of S.boarders) g.fillRect(X(d.x) - 1.6, Y(d.z) - 2.6, 3.2, 5.2);
  g.fillStyle = DUCK;
  for (const d of S.ducks) {
    if (d.y > 12 || d.mode === 'away') continue;
    g.beginPath();
    g.arc(X(d.x), Y(d.z), 1.9, 0, 7);
    g.fill();
    if (d.arm != null && !d.fly) {
      g.strokeStyle = DUCK;
      g.lineWidth = 1.3;
      g.beginPath();
      g.moveTo(X(d.x), Y(d.z));
      g.lineTo(X(d.x) + Math.sin(d.arm) * 6, Y(d.z) - Math.cos(d.arm) * 6);
      g.stroke();
    }
  }
  for (const b of [...S.boats].reverse()) {
    g.save();
    g.translate(X(b.x), Y(b.z));
    g.rotate(b.h);
    const s = b.you ? 1.5 : b.human ? 1.25 : 1;
    g.fillStyle = b.color;
    g.strokeStyle = CREAM;
    g.lineWidth = b.you ? 1.6 : 0.8;
    g.beginPath();
    g.moveTo(0, -5.5 * s);
    g.lineTo(3 * s, 4 * s);
    g.lineTo(-3 * s, 4 * s);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
  }
  g.save();
  g.translate(15, 17);
  g.rotate(S.windDir);
  g.fillStyle = WIND;
  g.beginPath();
  g.moveTo(0, 10);
  g.lineTo(-6, 0);
  g.lineTo(-2, 0);
  g.lineTo(-2, -9);
  g.lineTo(2, -9);
  g.lineTo(2, 0);
  g.lineTo(6, 0);
  g.fill();
  g.restore();
}
// Notices when you've been heading well away from a sensible course for a few seconds, and shows the turn arrow until you're back on it.
let offT = 0;
let lost = false;
let lostOff = 0;
function wander(dt: number) {
  const g = S.guide(me);
  const off = Math.abs(g.off) / D;
  const busy =
    me.finish ||
    me.owe ||
    S.t < 2 ||
    me.tip > 0 ||
    me.flat > 0 ||
    (input.held && Math.sign(me.rudder) === Math.sign(g.off)) ||
    (tip && tip.mine) ||
    (S.plane.hot && S.laneFor(me));
  if (me.finish || me.owe || S.t < 2) offT = 0;
  else if (off > 55) {
    if (!busy) offT = Math.min(4, offT + dt);
  } else if (off < 22) offT = 0;
  const was = lost;
  lost = offT > (lost ? 0 : 3);
  lostOff =
    was && Math.abs(g.off) > 2 && Math.sign(g.off) !== Math.sign(lostOff)
      ? g.off + Math.sign(lostOff) * Math.PI * 2
      : g.off;
  scene.setLost(lost, clamp(lostOff, -4.2, 4.2));
  return lost; // once it has said left, it sticks with left
}
// The yellow arrow is drawn on the water in the full game. On a TV, the dial points the way.
const wayBack = () => {
  const side = lostOff > 0 ? 'right' : 'left';
  return Math.abs(lostOff) > 120 * D
    ? `You're heading away from the ${S.target(me).name}. Follow the ${remote ? 'orange pointer' : 'yellow arrow'} and turn ${side}.`
    : `Off course for the ${S.target(me).name}. Turn ${side}.`;
};
// A label that floats over the next buoy, or sits at the edge of the screen pointing towards it.
let boxes: DOMRect[] = [];
let boxT = 0;
function pin(dt: number) {
  const el = $('pin');
  const m = S.target(me);
  const H = $('hud').getBoundingClientRect();
  const w = el.offsetWidth || 130;
  const h = el.offsetHeight || 28;
  if (me.finish) {
    show('pin', false);
    show('ahead', false);
    return;
  }
  show('pin', true);
  if ((boxT -= dt) <= 0) {
    boxT = 0.3;
    boxes = [
      'score',
      'map',
      'keys',
      'bread',
      'ahead',
      'call',
      'say',
      'debt',
      'windbox',
      'boatbox',
      'dial',
      'steer',
      'trim',
      'deeds',
    ]
      .map(i => $(i).getBoundingClientRect())
      .filter(r => r.width && r.height);
    const d = Math.round(Math.hypot(m.x - me.x, m.z - me.z));
    text('pname', m.name[0].toUpperCase() + m.name.slice(1));
    text('pdist', `${d} m`);
    $('pturn').style.display = m.out ? '' : 'none';
  }
  show('ahead', scene.panned);
  {
    const k = input.keys;
    const a = arrowsLook;
    const x = (k.x || (a && k.arrowright) ? 1 : 0) - (k.z || (a && k.arrowleft) ? 1 : 0);
    const y = a ? (k.arrowup ? 1 : 0) - (k.arrowdown ? 1 : 0) : 0;
    if ((x || y) && !aim.on) scene.turn(x * 1.8 * dt, y * 1.1 * dt * (scene.view === 2 ? -1 : 1));
  } // when the arrow keys look around: up lifts the camera, or your eyes when on board
  const s = scene.screen(m.x, m.out ? 6 : 2, m.z);
  const W = innerWidth;
  const off = s.z <= 0 || s.x < 12 || s.x > W - 12;
  const right = scene.right(m.x, m.z);
  let x = off ? (right ? W - w - 20 : 20) : clamp(s.x - w / 2, 8, W - w - 8);
  let y = off ? innerHeight * 0.44 : clamp(s.y - h - 10, H.top + 40, innerHeight - h - 40);
  for (let n = 0; n < 3; n++)
    for (const r of boxes)
      if (x < r.right + 4 && x + w > r.left - 4 && y < r.bottom + 4 && y + h + 9 > r.top - 4)
        y = r.top > innerHeight * 0.5 ? r.top - h - 14 : r.bottom + 6; // keep clear of the panels
  pinBox = { left: x, right: x + w, top: y, bottom: y + h };
  el.className = off ? (right ? 'r' : 'l') : '';
  el.style.setProperty('--tail', clamp(s.x - x, 14, w - 14) + 'px');
  el.style.transform = `translate(${x - H.left}px,${y - H.top}px)`;
}
let slow = 0;
// Top three during the race. In the countdown it shows the all-time boards, then the race as it stands.
let leadT = 0;
function leaders(o: Boat[]) {
  if (S.free) {
    text('lt1', !sync ? 'All time' : solo() ? 'You' : pals().length > 1 ? 'All of you' : 'You two');
    text('lt2', 'This run');
    show('beat', false);
    if (sync)
      three(
        'l1',
        S.boats
          .filter(b => b.human)
          .sort((a, b) => pts(b) - pts(a))
          .map((b, i) => [`${i + 1}`, b.name, `${pts(b)}`, b === me]),
        '',
      );
    else
      three(
        'l1',
        board
          .top('black')
          .slice(0, 3)
          .map((r, i) => [`${i + 1}`, r.name, `${r.pts}`]),
        'No winners yet',
      );
    return three(
      'l2',
      S.boats
        .filter(b => pts(b) > 0)
        .sort((a, b) => pts(b) - pts(a))
        .slice(0, 3)
        .map((b, i: number) => [`${i + 1}`, b.name, `${b.pts}`, b === me]),
      'All behaving',
    );
  }
  const fleet = raceEasy ? 'easy' : 'keen';
  const ever = S.t < 0;
  text('lt1', ever ? 'Fastest ever' : 'This race');
  text('lt2', ever ? 'Black duck ever' : 'Black duck');
  three(
    'l1',
    ever
      ? board
          .top(fleet)
          .slice(0, 3)
          .map((r, i) => [`${i + 1}`, r.name, mmss(r.time)])
      : o.slice(0, 3).map((b, i: number) => [`${i + 1}`, b.name, '', b === me]),
    'No times yet',
  );
  three(
    'l2',
    ever
      ? board
          .top('black')
          .slice(0, 3)
          .map((r, i) => [`${i + 1}`, r.name, `${r.pts}`])
      : S.boats
          .filter(b => pts(b) > 0)
          .sort((a, b) => pts(b) - pts(a))
          .slice(0, 3)
          .map((b, i: number) => [`${i + 1}`, b.name, `${b.pts}`, b === me]),
    ever ? 'No winners yet' : 'All behaving',
  );
  const best = board.top(fleet)[0];
  show('beat', !ever && !!best);
  if (best) text('beat', `Time to beat: ${mmss(best.time)}, ${best.name}`);
}
function hud(dt: number) {
  dial();
  slow -= dt;
  if (slow > 0) return;
  slow = 0.1;
  committee();
  map();
  readouts();
  const o = S.order();
  const p = me.finish ? me.place! : o.indexOf(me) + 1;
  if (S.free) {
    const n = pts(me);
    if ($('place').dataset.p !== 'f' + n) {
      $('place').dataset.p = 'f' + n;
      $('place').innerHTML = `${n < 0 ? '\u2212' + -n : n} <small>${n === 1 ? 'point' : 'points'}</small>`;
    }
  } else if ($('place').dataset.p !== String(p)) {
    $('place').dataset.p = String(p);
    $('place').innerHTML = `${nth(p)} <small>of 6</small>`;
  }
  if ((leadT -= 0.1) <= 0) {
    leadT = 0.5;
    leaders(o);
  }
  text(
    'clock',
    `${S.t < 0 ? 'Starts in ' + mmss(-S.t + 0.99) : S.free ? mmss(S.free - S.t + 0.99) + ' left' : mmss(me.finish || S.t)}`,
  );
  const lap = Math.min(S.T.laps, Math.floor(me.leg / 3) + 1);
  text('next', S.free ? 'Fowl Play' : me.finish ? 'Finished' : `Lap ${lap} of ${S.T.laps}`);
  text(
    'count',
    S.t < 0 && S.t > -5
      ? String(Math.ceil(-S.t))
      : S.t >= 0 && S.t < 1.2
        ? 'Go!'
        : S.guest?.count && S.guest.count > 0
          ? String(Math.ceil(S.guest.count))
          : '',
  );
  if (shownBeer !== me.beer) {
    shownBeer = me.beer;
    $('beer').setAttribute('aria-label', `${me.beer} of ${S.T.crate} ${food('beers', 'baskets of fish and chips')}`);
    [...$('beer').children].forEach((c, i) => c.classList.toggle('full', i < me.beer));
  }
  drawGuide(
    $('guide'),
    remote || me.finish || S.t >= guideT
      ? null
      : padded && gamepad
        ? 'pad'
        : !fingers
          ? 'keys'
          : tilt.on
            ? 'tilt'
            : 'touch',
    S.free > 0,
    !arrowsLook,
    feel.upIn,
  );
  show('bread', S.armed(me));
  const ring = mode === 'race' ? aim.ring(S, me) : null;
  scene.aim(ring ? [ring] : []);
  text(
    'bread',
    !ring
      ? `Throw bread, ${me.bread}\u00a0left`
      : returned()
        ? 'Let go to cancel'
        : hold?.out
          ? 'Back here to cancel'
          : 'Let go to throw',
  );
  $('bread').classList.toggle('aiming', !!ring);
  show('debt', me.owe > 0 || me.held > 0);
  if (me.held && !me.owe) {
    // the penalty waits while lunch is on its way
    const s = S.skiffs.find(s => s.by === me)!;
    text('owe', me.held > 400 ? 'Two spins on hold' : 'Spin on hold');
    for (const id of ['sorry', 'bribe', 'dry']) show(id, false);
    show('spin', true);
    text('how', S.gull.s === s && S.gull.mode === 'swoop' ? 'The seagull is after your lunch' : 'Lunch is on its way');
    part('bar').style.width = `${clamp(1 - Math.max(0, s.t) / 17, 0.05, 1) * 100}%`;
  }
  if (me.owe) {
    text(
      'owe',
      !me.sorry
        ? me.victim === 'board'
          ? me.pals === 'goose'
            ? 'You upset the goose'
            : 'You knocked a paddle boarder in'
          : 'You startled a duck'
        : me.owe > 400
          ? 'Now two full spins'
          : 'One full spin',
    );
    show('sorry', !me.sorry);
    text(
      'sorry',
      `${me.victim === 'board' ? 'So sorry!' : 'Sorry, duck'} (${Math.max(1, Math.ceil(penance.regret()))})`,
    );
    show('spin', me.sorry);
    {
      const c = S.price(me);
      const n = Math.min(c, me.beer);
      show('bribe', !S.kids && me.sorry && n > 0); // fish and chips set off by themselves
      text(
        'bribe',
        (n < c
          ? 'Give 1 beer to skip one spin'
          : `Give ${n} beer${n > 1 ? 's' : ''} to skip ${me.owe > 400 && n > 1 ? 'both' : 'it'}`) +
          (thinking() ? ` (${Math.ceil(penance.think())})` : ''),
      );
      // a beer still works once the spin starts, but the moment to choose has passed
      $('bribe').classList.toggle('quiet', spinning());
      show('dry', me.sorry && (S.kids ? me.unfed || !(me.beer || me.held) : !me.beer));
      text(
        'dry',
        food(
          'No beer to bribe the committee',
          me.unfed ? 'The committee never got its lunch' : 'No lunch to send the committee',
        ),
      );
    }
    text(
      'how',
      me.part
        ? 'Getting clear first'
        : thinking()
          ? `Spinning in ${Math.ceil(penance.think())}`
          : autoSpin
            ? 'Spinning for you'
            : tilt.on
              ? 'Lean to one side and hold it there'
              : padded
                ? 'Hold the stick to one side'
                : 'Hold the tiller to one side',
    );
    part('bar').style.width = Math.min(100, (Math.abs(me.spun) / me.owe) * 100) + '%';
  }
  const lane = S.plane.hot && S.laneFor(me) && !me.finish && !me.owe;
  const a = lane ? null : advise();
  const live = note && performance.now() < note.until && !((a || lane) && !note.bad);
  let n = live ? note!.t : a ? a.head : me.owe ? '' : coach();
  if (sync && sync.quiet(performance.now()) > 1.5) n = 'Bad connection. Trying to reach the race.';
  if ((typed || (mouse && full())) && !document.hasFocus() && !me.finish) n = 'Click the game to use the keys again.';
  const squall = S.puff;
  const near = squall.on && !me.dry && !me.finish && squall.gap < 55;
  const spill = me.twa > 100 ? 'turn away from the wind' : 'turn towards the wind';
  const danger = me.load > 2.2 || (me.tip > 0.25 && me.ease < 0.5);
  const strain = me.strain > 0.3 && me.kite > 0.3;
  if (danger)
    n =
      padded && me.auto
        ? 'Gust! Hold a shoulder button until it passes.'
        : me.kite > 0.5
          ? `Gust! ${me.auto ? 'Hold "ease sail"' : 'Let the sail out'} until it passes.`
          : me.auto
            ? `Gust! Hold "ease sail", or ${spill}.`
            : `Gust! Let the sail out, or ${spill}.`;
  else if (strain) n = 'Too close to the wind! Drop the spinnaker, or turn away from the wind.';
  else if (near && me.ease > 0.5 && me.puff > 0.5) n = 'Good. Keep it eased until the gust passes.';
  show('ease', near && me.auto);
  {
    const ripe = S.rollNow(me);
    if (ripe && !wasRipe && remote) buzz(60); // now!
    wasRipe = ripe;
    for (const id of ['tiller', 'rsteer']) $(id).classList.toggle('ripe', ripe);
    const k = me.kiteOn || me.kite > 0 || me.wet > 0 || (S.canHoist(me) && me.leg % 3 > 0 && me.leg < 3 * S.T.laps);
    show('kite', k);
    show('auto', !(near && me.auto) && !k);
    text('kite', me.wet ? 'Hauling it in' : me.kiteOn ? 'Drop spinnaker' : me.kite ? 'Coming down' : 'Hoist spinnaker');
    $<HTMLButtonElement>('kite').disabled = !!me.wet;
    $('kite').classList.toggle('up', me.kiteOn);
    $('kite').classList.toggle(
      'alarm',
      strain || (me.kiteOn && me.leg % 3 === 2 && Math.hypot(COURSE.marks[2].x - me.x, COURSE.marks[2].z - me.z) < 48),
    );
    $('trim').classList.toggle('two', k);
  }
  if (!near && input.ease) {
    input.ease = false;
    $('ease').classList.remove('held');
  }
  part('ease').style.width = me.tip * 100 + '%';
  {
    const t = input.ease || me.ease > 0.5 ? 'Sail is out' : 'Hold to ease sail';
    const el = part('ease', 1);
    if (el.textContent !== t) el.textContent = t;
    $('ease').classList.toggle('held', me.easing);
  }
  if (me.ease > 0.4 && me.puff > 0.3 && performance.now() > flapAt) {
    flapAt = performance.now() + 95 + Math.random() * 60;
    tone(150 + Math.random() * 60, 60, 0.06, 'sawtooth', 0.3, 0, 900);
  } // canvas flapping
  show('say', !!n);
  text('head', n);
  show('why2', !live && !!a && !danger && !strain);
  if (a && !live) text('why2', a.why);
  $('say').classList.toggle('bad', danger || strain || !!(live ? note!.bad : lane || (a && a.mine)));
  $('say').classList.toggle('good', !!(!danger && !strain && !live && a && !a.mine));
  part('tiller').style.left = 33 + me.rudder * 30 + '%';
  $('tiller').setAttribute('aria-valuenow', String(Math.round(me.rudder * 100)));
  $('rope').classList.toggle('off', trimOff);
  if (!me.auto) {
    part('rope', 1).style.left = me.sheet * 82 + '%';
    part('rope').style.left = 9 + clamp((bestBoom(me.twa) - 6) / 78, 0, 1) * 82 + '%';
    $('rope').setAttribute('aria-valuenow', String(Math.round(me.sheet * 100)));
  }
}

function drawRules() {
  // each picture: wind from the top, red gives way, green holds its course
  const boat = (x: number, y: number, deg: number, boom: number, c: string) =>
    `<g transform="translate(${x} ${y}) rotate(${deg})"><path d="M0-19C9-8 9 6 6 17H-6C-9 6-9-8 0-19z" fill="${c}" stroke="#fff4dc" stroke-width="2"/><path d="M0-7L${boom} 13" stroke="#fff4dc" stroke-width="4" stroke-linecap="round"/><path d="M0-25V-38M-4-33L0-39L4-33" fill="none" stroke="#fff4dc" stroke-width="2.5"/></g>`;
  const R = '#f0503f';
  const G = '#57d08f';
  const art: Record<string, string> = {
    r10: boat(34, 82, 45, 9, R) + boat(116, 82, -45, -9, G),
    r11: boat(104, 58, -45, -9, R) + boat(62, 84, -45, -9, G),
    r12: boat(118, 100, -45, -9, R) + boat(76, 60, -45, -9, G),
    r13: boat(56, 66, 4, 0, R) + boat(108, 90, -45, -9, G),
  };
  art.rroom =
    `<path d="M62 52C82 68 92 86 108 82S128 62 130 42" fill="none" stroke="${G}" stroke-width="3" stroke-dasharray="6 6"/><circle cx="106" cy="54" r="9" fill="#f0702c" stroke="#fff4dc" stroke-width="2.5"/>` +
    boat(56, 48, 125, 10, G) +
    boat(36, 82, 125, 10, R);
  art.r18 =
    `<path d="M96 6V114M136 6V114" stroke="#ffc933" stroke-width="3" stroke-dasharray="9 6"/><path d="M116 34L119 48L134 54V59L119 57L118 72L123 77H109L114 72L113 57L98 59V54L113 48z" fill="#fff4dc"/>` +
    boat(52, 76, -45, -9, R);
  art.rsup =
    `<rect x="98" y="38" width="12" height="42" rx="6" fill="#7ff0e4"/><circle cx="104" cy="58" r="5" fill="#17303a"/><path d="M110 50L122 74" stroke="#fff4dc" stroke-width="3"/>` +
    boat(50, 82, -20, -14, R);
  for (const [id, a] of Object.entries(art))
    $(id).innerHTML =
      `<rect width="150" height="120" rx="12" fill="#2b6c78"/><path d="M14 9V27M8 20L14 28L20 20" fill="none" stroke="#fff4dc" stroke-width="3"/><text x="26" y="22" fill="#fff4dc" font-size="13" font-weight="700">Wind</text>${a}`;
}

// ---- Race flow ----
const seed = () => (Math.random() * 1e9) | 0;
function begin(robot: boolean, free = false, shared?: Go) {
  raceEasy = shared ? shared.easy : easy;
  wear(NIGHTS[shared?.night ?? (link && crew ? crew.night : picked.id)]);
  S = create({
    seed: shared ? shared.seed : seed(),
    easy: raceEasy,
    night: night.id,
    free: free ? 180 : 0,
    level: shared ? shared.level : link && crew ? crew.level : level,
    friends: shared ? shared.names.length - 1 : 0,
  });
  sync = null;
  gone = false;
  if (shared) {
    dressCrew(S.boats, shared.names, shared.you);
    sync = createSync(S, shared.you, m => link?.send(m), shared.seed);
  }
  show('beer', !S.free);
  $('beer').classList.toggle('lunch', S.kids);
  show('kidhelp2', S.kids);
  shownBeer = -1;
  part('call').textContent = S.free ? 'Lake gossip' : 'Race committee';
  me = S.boats[0];
  stats = createStats(S, me);
  if (robot) Object.assign(me, { robot: true, tack: -1, lastTack: -99, stage: 0, corridor: 45 });
  scene.load(S);
  $('deeds').replaceChildren();
  acc = 0;
  note = null;
  goosed = false;
  frames = secs = worst = endT = ducksHit = boardsHit = tacks = lastSide = offT = 0;
  lost = false;
  scene.setLost(false);
  window.duck = { S, scene };
}
// ---- Race nights ----
/** Dresses the lake for a night, ready for the next race that is loaded. */
function wear(n: typeof night) {
  if (n === night) return;
  night = n;
  if (music) music.setNight(n.id);
  scene.setNight(n);
}
const drawNight = () => {
  text('night0', picked.name);
  text('pitch', picked.pitch);
  const hot = Object.values(NIGHTS).find(n => onNow(n) && n !== picked);
  show('hot1', !!hot);
  if (hot) {
    text('hot2', hot.hint!);
    text('hot0', `Switch to ${hot.name}`);
    $('hot1').onclick = () => {
      choose(hot.id);
      $('night1').focus(); // this button has just gone, so the keyboard needs somewhere to be
    };
  }
};
function choose(id: NightId) {
  if (NIGHTS[id] !== picked) {
    picked = NIGHTS[id];
    store.set(NIGHT, id);
    menu();
  }
  drawNight();
}
/** The sheet with the nights opens from the start screen, and from a game with friends. */
const openNights = (on: boolean) => {
  show(link ? 'friends' : 'menu', !on);
  show('nights', on);
  $('nights').scrollTop = 0;
};
const markNight = createNightCards(id => {
  if (link) link.send({ k: 'night', night: id });
  else choose(id);
  openNights(false);
});
$('night1').onclick = () => {
  markNight(picked.id);
  openNights(true);
};
$('fnight').onclick = () => {
  markNight(crew!.night);
  openNights(true);
};
const markCrewLevel = createLevelButtons('flevel', level => link?.send({ k: 'level', level }));
$('nback').onclick = () => openNights(false);
window.duckNight = choose;
/** Computer boats already under way, to sail behind the words. */
function backdrop() {
  begin(true);
  for (let i = 0; i < 60 * 24; i++) S.step(1 / 60);
  S.events.length = 0;
  scene.setView(0);
}
function menu() {
  mode = 'menu';
  setRemote(false);
  quiet();
  if (music) music.stop();
  backdrop();
  show('hud', false);
  show('end', false);
  show('menu', true);
  const b = store.get('duck-best');
  if (b) text('best', `Your best race is ${mmss(+b)}. Drag the tiller to steer, or press A and D.`);
}
function race(free = false, shared?: Go) {
  master();
  if (tilt.want) startTilt();
  wheel.straight();
  begin(false, free, shared);
  mode = 'race';
  hornDue = opened = false;
  camT = 0;
  show('cam', false);
  quiet();
  if (music) {
    if (musicOn) music.start(false);
    else music.stop();
  }
  scene.setView(0);
  setAuto(true);
  for (const i of ['menu', 'end', 'pause', 'friends', 'nights', 'board']) show(i, false);
  for (const i of ['who', 'board2']) show(i, !sync); // a friend's race has no score to save
  setRemote(!!shared && wantsRemote());
  guideT = guideEnd(S.free);
}
const sticker = (p: number | 'black') => {
  const c =
    p === 'black'
      ? ['#2a2e36', '#0f1216']
      : [
          ['#ffc933', '#e59a12'],
          ['#d5dde2', '#9fb0ba'],
          ['#d58a4e', '#a45f2c'],
        ][p - 1] || ['#fff4dc', '#cdbf9f'];
  return `<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="57" fill="#17303a"/><circle cx="60" cy="60" r="50" fill="${p === 'black' || p < 4 ? '#fff' : '#2b6c78'}"/><path d="M24 66c4 20 20 27 38 27 21 0 36-12 37-32 0-4-5-5-8-2-7 7-16 7-23 4 7-5 10-11 10-18 0-12-9-20-20-20s-20 8-20 19c0 6 2 11 5 15-7 0-20-2-19 7z" fill="${c[0]}"/><path d="M50 74c10 8 25 7 33-1-2 11-26 15-33 1z" fill="${c[1]}"/><path d="M39 45c-8-3-16-1-20 5 6 4 14 5 21 2z" fill="#f0702c"/><circle cx="51" cy="40" r="3.6" fill="#17303a"/></svg>`;
};
// ---- Leaderboards ----
let runId = '';
let shown: BoardKind = 'easy';
let from = 'menu';
const teach = createSchool(
  $('school'),
  (at, end) => {
    show('school', false);
    if (end && at === 'menu') race();
    else show(at, true);
  },
  () => S.level,
);
const school = (at: string) => {
  show(at, false);
  teach(at);
  show('school', true);
  $('school').scrollTop = 0;
};
$('school1').onclick = () => school('menu');
$('school2').onclick = () => school('pause');
const board = createBoard(
  store,
  () => {
    if (!$('board').hidden) drawBoard();
    if (!$('end').hidden) drawRank();
  },
  findCloud(store),
);
const line = (r: Run, i: number) => {
  const li = document.createElement('li');
  const n = document.createElement('b');
  const s = document.createElement('span');
  const m = document.createElement('small');
  const v = document.createElement('div');
  if (r.id === runId) li.className = 'you';
  n.textContent = String(i + 1);
  s.textContent = r.name;
  m.textContent =
    shown === 'black'
      ? sober(r.why, level === 'kids') + (r.free ? ' (Fowl Play)' : '')
      : `${nth(r.place)} place${r.at ? ', ' + new Date(r.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''}${r.night in NIGHTS && r.night !== 'classic' ? ', ' + NIGHTS[r.night as NightId].name : ''}`;
  v.textContent = shown === 'black' ? points(r.pts) : mmss(r.time);
  s.append(m);
  li.append(n, s, v);
  return li;
};
function drawBoard() {
  for (const k of ['easy', 'keen', 'black'] as const) press('b-' + k, k === shown);
  text('bname', shown === 'black' ? 'Black duck' : 'Fastest races');
  text(
    'babout',
    shown === 'black'
      ? 'For general outrageousness. Points for crashes, soaked paddle boarders and annoyed pilots. Startled ducks take points away.'
      : `The ten quickest finishes against the ${shown} fleet.`,
  );
  const rows = board.top(shown);
  $('blist').replaceChildren(...rows.map(line));
  if (!rows.length) {
    const li = document.createElement('li');
    li.textContent = shown === 'black' ? 'Nobody has misbehaved yet.' : 'No finishes yet.';
    li.style.justifyContent = 'center';
    $('blist').append(li);
  }
  text('bwhere', board.where());
}
function drawRank() {
  const a = !S.free && board.rank(raceEasy ? 'easy' : 'keen', runId);
  const b = board.rank('black', runId);
  const said: string[] = [];
  if (a) said.push(`${nth(a)} on the ${raceEasy ? 'easy' : 'keen'} fleet board`);
  if (b) said.push(`${nth(b)} on the black duck board`);
  text('rank', said.length ? said.join(', ') + '.' : 'Not on a leaderboard this time.');
}
const openBoard = (at: string) => {
  from = at;
  if (at === 'end') shown = S.free ? 'black' : raceEasy ? 'easy' : 'keen';
  show(at, false);
  show('board', true);
  $('board').scrollTop = 0;
  drawBoard();
  board.refresh();
};
$('board1').onclick = () => openBoard('menu');
$('board2').onclick = () => openBoard('end');
$('bback').onclick = () => {
  show('board', false);
  show(from, true);
};
for (const k of ['easy', 'keen', 'black'] as const)
  $('b-' + k).onclick = () => {
    shown = k;
    drawBoard();
  };
const sailor = $<HTMLInputElement>('sailor');
sailor.value = store.get('duck-name') || '';
sailor.placeholder = 'Sailor';
sailor.onchange = () => {
  const n = sailor.value.trim();
  store.set('duck-name', n);
  if (runId) board.rename(runId, n || 'Sailor');
};
const RANKS: [from: number, title: string][] = [
  [110, 'Banned from the lake!'],
  [60, 'Public nuisance!'],
  [30, 'Local menace!'],
  [10, 'Minor nuisance'],
  [1, 'Barely a ripple'],
  [0, 'Suspiciously well behaved'],
  [-1e9, 'Enemy of the ducks!'],
];
/** Kid friendly: everybody wins something. Each boat's silly award goes beside its name, and yours under the result as well. */
function prize(row: HTMLElement, b: Boat) {
  if (b === me) {
    show('award', !!b.award);
    text('award', `You also win: ${b.award}!`);
  }
  if (!b.award) return;
  const m = document.createElement('small');
  m.textContent = b.award;
  m.className = 'prize';
  row.append(' ', m);
}
function tally() {
  // the end of Fowl Play: only the mischief counts
  mode = 'end';
  ended = performance.now();
  drawAgain();
  putDown();
  if (lake) {
    lake.set(false);
    engine.gain.value = 0;
  }
  const p = me.pts || 0;
  const best = Math.max(...pals().map(pts));
  const top = pals().filter(b => pts(b) === best); // the best of the others
  const names = list(top.map(b => b.name));
  $('stick').innerHTML = sticker('black');
  text(
    'won',
    !top.length
      ? RANKS.find(r => p >= r[0])![1]
      : p === best
        ? 'A tie!'
        : p > best
          ? 'You win!'
          : top.length > 1
            ? `${names} tie!`
            : `${names} wins!`,
  );
  show('black', false);
  $('list').replaceChildren(
    ...[...S.boats]
      // with friends, the people come first, because that is the contest
      .sort(
        (a, b) => (top.length ? +!!b.human - +!!a.human : 0) || pts(b) - pts(a) || (b.you ? 1 : 0) - (a.you ? 1 : 0),
      )
      .map(b => {
        const li = document.createElement('li');
        const i = document.createElement('i');
        const s = document.createElement('span');
        if (b.you) li.className = 'you';
        i.style.background = b.color;
        s.textContent = b.name;
        prize(s, b);
        li.append(i, s, points(pts(b)));
        return li;
      }),
  );
  const good = deeds(me);
  const n = (me.did && me.did.duck) || 0;
  text(
    'stats',
    good || n
      ? [
          good && `You managed ${good}.`,
          n && `${n === 1 ? 'One startled duck' : n + ' startled ducks'} cost you ${points(-n * DEEDS.duck[0])}.`,
        ]
          .filter(Boolean)
          .join(' ')
      : 'Three whole minutes and nobody was bothered. The ducks are impressed.',
  );
  show('hud', false);
  show('end', true);
  if (sync) {
    runId = '';
    $('end').scrollTop = 0;
    return;
  }
  runId =
    p > 0
      ? board.add({
          name: sailor.value.trim() || 'Sailor',
          time: S.free,
          place: 6,
          night: night.id,
          easy: raceEasy,
          pts: p,
          why: deeds(me),
          free: true,
        })
      : '';
  drawRank();
  $('end').scrollTop = 0;
}
/** Who finished where. With a friend it fills in as the others cross the line. */
function standings() {
  $('list').replaceChildren(
    ...S.order().map(b => {
      const li = document.createElement('li');
      const i = document.createElement('i');
      const s = document.createElement('span');
      if (b.you) li.className = 'you';
      i.style.background = b.color;
      s.textContent = b.name;
      if (b.fouls) {
        const m = document.createElement('small');
        m.textContent = `${b.fouls} penalty ${b.fouls === 1 ? 'spin' : 'spins'}`;
        s.append(' ', m);
      }
      prize(s, b);
      li.append(i, s, b.finish ? mmss(b.finish) : 'Still sailing');
      return li;
    }),
  );
}
function finish() {
  if (S.free) return tally();
  show('black', true);
  mode = 'end';
  ended = performance.now();
  drawAgain();
  putDown();
  const p = me.place!;
  const best = +store.get('duck-best')! || 1e9;
  if (me.finish < best && !sync) store.set('duck-best', String(me.finish));
  if (lake) {
    lake.set(false);
    engine.gain.value = 0;
  }
  $('stick').innerHTML = sticker(p);
  text('won', ['Gold duck!', 'Silver duck!', 'Bronze duck!'][p - 1] || `${nth(p)} place`);
  standings();
  text(
    'stats',
    `${ducksHit === 0 ? 'No ducks startled.' : ducksHit === 1 ? 'One duck startled.' : ducksHit + ' ducks startled.'}${boardsHit ? ` ${boardsHit === 1 ? 'One paddle boarder' : boardsHit + ' paddle boarders'} soaked.` : ''}${me.finish < best && best < 1e9 && !sync ? ' A new best time.' : ''} ${tacks} tacks. ${sync ? sailed() : `Average ${Math.round(frames / secs)} frames a second, slowest moment ${Math.round(1 / worst)}.`}`,
  );
  show('hud', false);
  show('end', true);
  const naughty = [...S.boats].sort((a, b) => pts(b) - pts(a) || (b.you ? 1 : 0) - (a.you ? 1 : 0))[0];
  $('stick2').innerHTML = sticker('black');
  text(
    'blackwho',
    pts(naughty) > 0
      ? `${naughty.you ? 'You win' : naughty.name + ' wins'} the black duck for general outrageousness: ${points(pts(naughty))} for ${deeds(naughty)}.${naughty.you ? '' : ` You had ${me.pts ? points(me.pts) : 'none'}.`}`
      : 'No black duck this time. Everyone behaved.',
  );
  if (sync) {
    runId = '';
    $('end').scrollTop = 0;
    return;
  }
  runId = board.add({
    name: sailor.value.trim() || 'Sailor',
    time: me.finish,
    place: p,
    night: night.id,
    easy: raceEasy,
    pts: me.pts || 0,
    why: deeds(me),
  });
  drawRank();
  $('end').scrollTop = 0;
}
$('start').onclick = () => race();
$('fowl').onclick = () => race(true);
const lobby = () => {
  show('end', false);
  drawFriends();
  show('friends', true);
};
$('again').onclick = () => {
  if (!link && !invite) return race(!!S.free);
  if (!link || !crew?.tv) return lobby();
  if (performance.now() - ended < 700) return; // a thumb that was still sailing
  master();
  link.send({ k: 'go', fowl: S.free > 0 });
};
$('other').onclick = lobby;
/** The buttons under the results. On a TV, one tap starts the next game for everyone. */
function drawAgain() {
  const tv = !!link && !!crew?.tv;
  const busy = tv && (crew!.racing || cut);
  text('again', tv ? 'Play again' : !link && invite ? 'Join again' : S.free ? 'Do it again' : 'Race again');
  $<HTMLButtonElement>('again').disabled = busy;
  show('other', tv);
  if (!sync || mode !== 'end') return;
  text(
    'rank',
    busy
      ? cut
        ? 'Getting back to the TV.'
        : 'You can play again when everyone has finished.'
      : snag || (solo() ? NOBOARD : 'Games with friends are not on the leaderboards yet.'),
  );
}

// ---- Races with friends ----
const NOBOARD = 'Games on the TV are not on the leaderboards yet.';
type Go = Extract<ToPlayer, { k: 'go' }>;
let crew: Extract<ToPlayer, { k: 'room' }> | null = null;
let invite: string | null = null; // the code from a friend's link, until it is used
/** Joining with a code, from a friend or from the player's own TV. */
let typing = false;
let snag = ''; // what went wrong last, if anything
let cut = false; // the connection dropped, and is being made again
let gone = false; // the room has stopped the race
let ended = 0; // when the results came up
const rooms = findRooms();
const fname = $<HTMLInputElement>('fname');
const leave = () => {
  link?.leave();
  link = crew = null;
  invite = null;
  cut = false;
  stayOn();
  remember(null);
};
const APART: Record<Exclude<No, 'cap' | 'much'> | 'lost', string> = {
  gone: 'That race is over. Start a new one and send the link again.',
  full: `That race already has ${SEATS} sailors.`,
  taken: 'That did not work. Try again.',
  idle: 'Nobody started the race, so it was closed.',
  down: 'Races with friends are not working right now. Try again later.',
  lost: 'Lost the connection to the race. Check your internet and try again.',
};
/** When Cloudflare's daily allowance starts again: midnight UTC, in the player's own time. */
const reopens = () =>
  new Date(new Date().setUTCHours(24, 0, 0, 0)).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
function drawFriends() {
  drawAgain();
  const here = crew?.crew.filter(q => q.here).length ?? 0;
  const tv = !!crew?.tv; // set up from a TV, which has the code on it
  text('fh', tv ? 'Play on a TV' : typing ? 'Join with a code' : 'Invite friends');
  text(
    'fsay',
    crew
      ? crew.racing
        ? 'The last one is still going. You can start again when everyone has finished.'
        : tv && here < 2
          ? 'Start whenever you like, or wait for friends to join. This phone steers, and the race is on the TV.'
          : here > 1
            ? `Any of you can start a race, or three minutes of Fowl Play. ${here < SEATS ? `There is room for ${SEATS - here} more.` : 'Everyone is here.'}`
            : `Up to ${SEATS - 1} friends can scan this, or tap ${PARTY}, then Join with a code. You can start once one is here.`
      : link
        ? 'Rowing out to the start.'
        : snag ||
          (invite
            ? 'A friend wants to race you around the lake.'
            : typing
              ? 'Type the six letters from the other screen.'
              : ''),
  );
  show('fscan', !!crew && here < SEATS && !tv);
  show('ftype', typing && !link);
  show('ftv', !!crew && !tv);
  const page = watchPage();
  text('fwatch', page.replace(/^https?:\/\//, ''));
  if (link) {
    drawQR($('fqr'), linkTo(link.code));
    text('fbig', link.code);
    $<HTMLAnchorElement>('fwatch').href = `${page}?race=${link.code}`;
    text('fcode', link.code);
  }
  $('fcrew').replaceChildren(
    ...(crew?.crew ?? []).map((q, i) => {
      const li = document.createElement('li');
      li.textContent = q.name + (i === crew!.you ? ' (you)' : q.here ? '' : ' (reconnecting)');
      li.className = i === crew!.you ? 'you' : q.here ? '' : 'wait';
      return li;
    }),
  );
  text('fgo', link ? 'Start race' : invite || typing ? 'Join the race' : 'New race');
  $<HTMLButtonElement>('fgo').disabled = !!link && (cut || here < (tv ? 1 : 2) || !!crew?.racing);
  show('ffowl', !!link);
  show('fnight', !!crew);
  show('flevel', !!crew);
  if (crew) {
    text('fnight0', NIGHTS[crew.night].name);
    markCrewLevel(crew.level);
  }
  show('fkidhelp', crew?.level === 'kids');
  $<HTMLButtonElement>('ffowl').disabled = $<HTMLButtonElement>('fgo').disabled;
  text('fback', link ? 'Leave' : 'Back');
}
// With a mouse, the watch page opens in a window of its own, to drag onto a TV. On a phone or tablet it's a new tab.
$('fwatch').addEventListener('click', e => {
  if (!matchMedia('(pointer: fine)').matches || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  const size = `width=${Math.round(screen.availWidth * 0.8)},height=${Math.round(screen.availHeight * 0.8)}`;
  open($<HTMLAnchorElement>('fwatch').href, '_blank', `popup,noopener,${size}`);
});
function connect(code: string, make: boolean) {
  snag = '';
  drops = 0;
  link = openLink(rooms!, code, make ? picked.id : null, () => fname.value.trim() || 'Sailor', easy, {
    hear(m) {
      if (m.k === 'room') {
        crew = m;
        if (mode === 'menu' && (night.id !== m.night || S.level !== m.level)) backdrop();
        typing = false;
        remember(code);
        stayOn();
      }
      if (m.k === 'go') {
        if (sync && sync.seed === m.seed)
          sync.fresh(); // the same race, after the connection came back
        else race(m.free > 0, m);
      }
      if (m.k === 's') sync?.take(m, performance.now());
      if (m.k === 'over') {
        sync?.over();
        gone = true;
      }
      if (m.k !== 's') drawFriends();
    },
    back(on) {
      cut = !on;
      if (on) {
        drops++;
        sync?.fresh();
      }
      drawFriends();
    },
    over(why) {
      const sailing = mode === 'race' || mode === 'pause';
      leave();
      if (why === 'lost') {
        // the game may still be there, so one tap goes back to it
        invite = code;
        remember(code);
      }
      snag =
        why === 'cap'
          ? `The lake is full for today, so races with friends are closed until ${reopens()}. You can still race the computer boats.`
          : why === 'much'
            ? `This network has used up its races with friends for today. You can start more after ${reopens()}, or join one that a friend starts somewhere else.`
            : why === 'gone' && typing
              ? 'There is no race with that code right now. Check the letters and try again.'
              : APART[why];
      if (sailing) menu();
      if (mode === 'end') sync?.over();
      else {
        if (night !== picked || S.level !== level) backdrop(); // the room was dressed for another one
        show('menu', false);
        show('friends', true);
      }
      show('nights', false);
      drawFriends();
    },
  });
  drawFriends();
}
const openFriends = () => {
  fname.value = store.get('duck-name') || '';
  show('menu', false);
  show('raft', false);
  show('friends', true);
  drawFriends();
};
$('friend1').onclick = () => {
  master();
  snag = '';
  typing = false;
  openFriends();
  connect(newCode(), true);
};
const codeBox = $<HTMLInputElement>('fin');
$('join1').onclick = () => {
  master();
  snag = '';
  typing = true;
  codeBox.value = '';
  openFriends();
  codeBox.focus();
};
$('tv1').onclick = () => location.assign(watchPage());
$('raft1').onclick = () => {
  show('menu', false);
  show('raft', true);
};
$('rback').onclick = () => {
  show('raft', false);
  show('menu', true);
};
codeBox.onkeydown = e => {
  if (e.key === 'Enter') $('fgo').click();
};
$('fgo').onclick = () => {
  master();
  if (link) link.send({ k: 'go' });
  else if (typing) {
    const code = readCode(codeBox.value);
    if (code) return connect(code, false);
    snag = 'A race code is six letters.';
    return drawFriends();
  } else connect(invite ?? newCode(), !invite);
  invite = null;
};
$('ffowl').onclick = () => {
  master();
  link?.send({ k: 'go', fowl: true });
};
$('fback').onclick = () => {
  leave();
  typing = false;
  show('friends', false);
  menu();
};
$('fcopy').onclick = async () => {
  const url = linkTo(link!.code);
  if (!mouse && navigator.share)
    return navigator.share({ title: 'Duck, Duck, Jibe', text: 'Race me around the lake.', url }).catch(() => {});
  try {
    await navigator.clipboard.writeText(url);
    text('fcopy', 'Link copied');
    setTimeout(() => text('fcopy', 'Send link'), 1500);
  } catch {
    text('fsay', `Send your friend this link: ${url}`); // this browser won't let the game copy
  }
};
fname.placeholder = 'Sailor';
fname.onchange = () => {
  sailor.value = fname.value.trim();
  store.set('duck-name', sailor.value);
  link?.send({ k: 'name', name: sailor.value });
};
let heavy = 0.016;
let drawn = 0; // when the last frame of the race was
let felt = 0; // when tilt steering was last worked out
let settle = 4;
const key = (...k: string[]) => k.some(n => input.keys[n]);
scene.app.on('update', (raw: number) => {
  const dt = Math.min(raw, 0.1);
  // raw stops at a tenth of a second, which would hide how bad the worst moment was. A pause is not a slow frame.
  const clock = performance.now();
  const real = mode === 'race' && drawn ? (clock - drawn) / 1000 : Infinity;
  drawn = mode === 'race' ? clock : 0;
  handlePads(dt);
  if (tilt.on) {
    wheel.step(Math.min((clock - felt) / 1000, 1)); // in real time, or a slow device would take longer to set straight
    if (resting > 0 && (resting -= dt) <= 0) {
      straighten();
      buzz(20, 60, 20);
    }
    if (mode === 'pause') tuner?.show();
  }
  felt = clock;
  if (mode === 'pause' && !sync) return;
  paces(dt);
  if (mode === 'race') {
    me.help = S.kids && kidHelp;
    ponder(dt);
    const keys =
      (key('d') || (!arrowsLook && key('arrowright')) ? 1 : 0) -
      (key('a') || (!arrowsLook && key('arrowleft')) ? 1 : 0);
    const want =
      keys ||
      (input.held
        ? input.tiller
        : gamepad?.steer ||
          (me.owe && me.sorry && autoSpin && !me.finish
            ? penance.rudder(S, me, autoSpin)
            : tilt.on
              ? wheel.rudder()
              : 0));
    me.rudder += clamp(want - me.rudder, -dt * 6, dt * 6);
    me.easing = !!(input.ease || key('e') || gamepad?.ease);
    const s =
      (key('w') || (!arrowsLook && key('arrowup')) ? 1 : 0) - (key('s') || (!arrowsLook && key('arrowdown')) ? 1 : 0) ||
      gamepad?.trim ||
      tipping();
    if (aim.on && hold) {
      // the keys and the stick that trim the sail push the ring instead, and so do the ones that look left and right
      const side = (key('x') ? 1 : 0) - (key('z') ? 1 : 0) || (gamepad?.slide ?? 0);
      aim.move(S, me, side * dt * 35, s * dt * 35, scene.look);
    } else if (hold && !hold.tried && performance.now() - hold.at > HOLD * 1000) startAim();
    const s2 = aim.on ? 0 : s;
    if (s2 && me.auto) setAuto(false);
    if (s2) me.sheet = clamp(me.sheet + s2 * dt * 0.7, 0, 1);
    if (raw < 1) {
      heavy += (raw - heavy) * 0.02;
      if ((settle -= raw) < 0 && heavy > 0.027) {
        settle = 4;
        scene.soften();
      }
    } // struggling: draw a little less sharply rather than stutter
    if (S.t > 1 && real < 1) {
      frames++;
      secs += real;
      if (frames > 30) worst = Math.max(worst, real);
    }
    if (music) {
      music.speed = me.owe
        ? 1.2
        : S.free
          ? S.free - S.t < 30
            ? 1.14
            : 1
          : me.leg >= 3 * S.T.laps
            ? 1.14
            : me.leg >= 3
              ? 1.07
              : 1;
      music.turn(me.owe > 0 && !me.finish);
      music.tick();
    } // Drunken Sailor for penalty turns; faster on lap two, faster still on the last leg, frantic while spinning
    if (lake) {
      lake.set(true);
      lake.tick(me.wind, (me.v / S.T.speedUp) * 2);
      const p = S.plane;
      const d = Math.hypot(p.x - me.x, p.z - me.z, p.y);
      engine.gain.value =
        p.mode === 'away' || p.mode === 'dock'
          ? 0
          : clamp(26 / (d + 22), 0, 0.5) * (p.mode === 'taxi' || p.mode === 'out' ? 0.3 : 0.8);
      drone.frequency.value = p.mode === 'takeoff' || p.mode === 'around' ? 104 : p.v > 15 ? 80 : 52;
    }
    if (me.side !== lastSide && me.twa < 60) {
      if (lastSide) tacks++;
      lastSide = me.side;
    }
  }
  if (sync) {
    for (const e of sync.frame(performance.now(), mode === 'race')) {
      stats.hear(e);
      deal(e);
      if (e.type === 'finish' && mode === 'end' && !S.free) standings();
    }
    if (crew?.tv) {
      // this phone was locked or paused when the game ended
      if (mode === 'pause' && me.finish && !crew.racing) {
        show('pause', false);
        finish();
      } else if (gone && !me.finish && (mode === 'race' || mode === 'pause')) {
        show('pause', false);
        menu();
        show('menu', false);
        lobby();
      }
    }
  } else {
    acc += dt;
    while (acc >= 1 / 60) {
      S.step(1 / 60);
      acc -= 1 / 60;
    }
    for (const e of S.events) witness(S, e);
    reward(S);
    for (const e of S.events) {
      stats.hear(e);
      deal(e);
    }
    S.events.length = 0;
  }
  stats.watch(dt);
  if (mode === 'pause') {
    if (!$('tech').hidden) sync?.ask(performance.now()); // only while somebody is looking
    if ((redraw -= dt) <= 0) drawStats(); // friends race on, so this does too
  }
  if (mode === 'menu' && me.finish) return menu();
  if (!remote) scene.draw(dt);
  if (mode === 'race') {
    wander(dt);
    barge(dt);
    hud(dt);
    if (remote) relay();
    else pin(dt);
    if (camT > 0) {
      const a = $('pin').getBoundingClientRect();
      const b = $('cam').getBoundingClientRect();
      if (a.left < b.right + 6 && a.right > b.left && a.top < b.bottom + 6 && a.bottom > b.top) show('pin', false);
    }
    if (me.finish && (endT -= dt) <= 0) finish();
  }
});
setHelp(help);
drawRules();
scene.size();
scene.setNight(night);
drawNight();
menu();
if (rooms) {
  show('raft1', true);
  invite = invited();
  if (invite) openFriends();
  if (invite && wasIn(invite)) {
    connect(invite, false);
    invite = null;
  }
}
scene.app.start();
$('wait').remove();
