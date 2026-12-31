// An original comedy chase tune and four old sailors' tunes, played live by small synth instruments and ducks.
// Numbers are MIDI notes, one slot per eighth note, eight slots to a bar. 0 = rest, 'q' = quack, '-' = hold the last note.
import { createQuack } from './quack.ts';
import type { NightId } from './types.ts';
/** The chord's bass note, then its other notes. */
type Chord = [bass: number, notes: number[]];
/** 0 = rest, 'q' = quack, '-' = hold the last note. */
type Slot = number | 'q' | '-';
/** One bar: its chord, eight slots, a second chord for the last half, and whether the band stops. */
type Bar = [chord: Chord, slots: Slot[], second?: Chord | null, stop?: boolean];
type Key = 'D' | 'F' | 'Bb' | 'Dm';
type Lead = 'steel' | 'sax' | 'box' | 'whistle' | 'fiddle' | 'crew' | 'ducks';
type Under = Exclude<Lead, 'steel' | 'crew'>;
type Groove = 'oompah' | 'light' | 'train' | 'half' | 'stomp' | 'island';
/** Plays one note. */
type Player = (m: number, t: number, len: number) => void;
interface Part {
  bars: Bar[];
  lead: Lead;
  groove: Groove;
  /** Plays along below the lead. */
  under?: Under;
  /** Plays an octave lower. */
  down?: boolean;
}
type Song = [abc: string, chords: string];

export interface Music {
  playing: boolean;
  step: number;
  next: number;
  speed: number;
  lead: boolean;
  bpm: number;
  bars: number;
  order: string[];
  night: NightId;
  turning: boolean;
  arrange(): void;
  setNight(id: NightId): void;
  start(lead: boolean): void;
  stop(): void;
  resume(): void;
  /** Penalty turns: switches to Drunken Sailor and back. */
  turn(on: boolean): void;
  takeLead(): void;
  /** Queues the notes for the next moment. Call it often. */
  tick(ahead?: number): void;
  finale(): void;
}

const F: Chord = [41, [57, 60, 65]];
const D: Chord = [38, [57, 60, 66]];
const G: Chord = [43, [59, 62, 65]];
const C: Chord = [36, [58, 60, 64]];
const A: Chord = [45, [55, 61, 64]];
const partA: Bar[] = [
  [F, [72, 0, 69, 72, 74, 72, 69, 65]],
  [D, [66, 0, 69, 0, 72, '-', 0, 'q']],
  [G, [71, 0, 67, 71, 74, 71, 67, 65]],
  [C, [64, 0, 67, 0, 70, '-', 0, 'q']],
  [F, [77, 76, 77, 72, 69, 72, 65, 0]],
  [D, [74, 73, 74, 69, 66, 69, 62, 0]],
  [G, [67, 68, 69, 71, 70, 67, 64, 60], C],
  [F, [65, 0, 72, 0, 65, 'q', 'q', 0]],
];
const partB: Bar[] = [
  [A, [73, '-', 0, 76, 0, 73, 69, 0]],
  [A, [73, 0, 76, 0, 79, '-', 'q', 'q']],
  [D, [72, '-', 0, 74, 0, 72, 66, 0]],
  [D, [72, 0, 74, 0, 78, '-', 'q', 'q']],
  [G, [71, '-', 0, 74, 0, 71, 67, 0]],
  [G, [71, 74, 77, 74, 71, 67, 65, 62]],
  [C, [64, 0, 67, 0, 70, 0, 72, 0]],
  [C, [73, 72, 70, 67, 64, 'q', 'q', 'q'], null, true],
];
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

// Old sailors' tunes, all traditional and out of copyright, written in ABC, the usual shorthand for folk tunes. Eight eighth notes to a bar.
// Jack's the Lad (the Sailor's Hornpipe, in print by the 1790s) follows O'Neill 1737; Fisher's Hornpipe follows Ryan's Mammoth Collection (1883); Bobby Shafto follows Northumbrian Minstrelsy (1882); Drunken Sailor is the shanty heard aboard ship in 1839.
const chord = (root: number, minor = false): Chord => {
  const r = 36 + ((root - 36 + 120) % 12);
  const t = [0, minor ? 3 : 4, 7].map(v => {
    let m = r + v + 12;
    while (m < 55) m += 12;
    while (m > 66) m -= 12;
    return m;
  });
  return [r < 41 ? r : r, t.sort((a, b) => a - b)];
};
const CH = {
  D: chord(38),
  Dm: chord(38, true),
  G: chord(43),
  Gm: chord(43, true),
  A: chord(45),
  E: chord(40),
  Em: chord(40, true),
  F: chord(41),
  C: chord(36),
  Bb: chord(46),
};
const SEMITONES: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
type ChordName = keyof typeof CH;
const SHARP: Record<Key, Record<string, number>> = { D: { f: 1, c: 1 }, F: { b: -1 }, Bb: { b: -1, e: -1 }, Dm: {} };
const read = (key: Key, abc: string, chords: string): Bar[] => {
  // one bar of ABC per '|' becomes eight slots; chords: one or two per bar
  const names = chords.split('|').map(c => c.trim().split(' ') as ChordName[]);
  return abc.split('|').map((bar, i: number) => {
    const out: Slot[] = [];
    const re = /([a-gz~])([',]*)(\d*)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(bar))) {
      const n = +m[3] || 1;
      const l = m[1].toLowerCase();
      let v: Slot = 0;
      if (m[1] === '~') v = 'q';
      else if (l !== 'z')
        v =
          60 +
          SEMITONES[l] +
          (m[1] === l ? 12 : 0) +
          (SHARP[key][l] || 0) +
          12 * (m[2].split("'").length - 1) -
          12 * (m[2].split(',').length - 1);
      out.push(v);
      for (let k = 1; k < n; k++) out.push(v && v !== 'q' ? '-' : 0);
    }
    if (out.length !== 8) throw new Error(`bar ${i + 1} of ${abc.slice(0, 12)} has ${out.length} slots`);
    const c = names[i];
    return [CH[c[0]], out, c[1] ? CH[c[1]] : null];
  });
};
const hornA = 'd2D2D2AG|FAdcdefd|e2E2E2ed|ceaga2f2|gfgabagf|gfecdcBA|Bdcedfeg|f2d2d2';
const hornB = 'FAdAFAdA|B2G2G2GF|GBeBGBed|c2A2A2ef|gfgabagf|gfecdcBA|Bdcedfeg|f2d2d2';
const hA = 'D|D|Em|A|G|A D|G A|D';
const hB = 'D|G|Em|A|G|A D|G A|D';
const HORN = {
  a: read('D', hornA + 'AG', hA),
  a2: read('D', hornA + '~~', hA),
  b: read('D', hornB + 'AG', hB),
  b2: read('D', hornB + '~z', hB),
};
const sailor = 'Dm|Dm|C|C|Dm|Dm|C Dm|Dm';
const SAIL = {
  verse: read('Dm', 'A2AAA2AA|A2D2F2A2|G2GGG2GG|G2C2E2G2|A2AAA2AA|A2B2c2d2|c2A2G2E2|D4D2z2', sailor),
  chorus: read('Dm', 'A4A4|A2D2F2A2|G4G4|G2C2E2G2|A4A4|A2B2c2d2|c2A2G2E2|D4D2~~', sailor),
};
const fA = 'fcAcBdcB|AcAcBdcB|AFAFBGBG|AFAFG2c2|fcAcBdcB|AcAcBdcB|ABcdefge|f2f2f2';
const fB = 'gecegebg|afcfafba|gecegebg|gfedc2Bc|dBFBdBfd|cAFAcAfc|dgfedBAG|F2F2F2';
const cA = 'F Bb|F Bb|F C|F C|F Bb|F Bb|F C|F';
const cB = 'C|F|C|C|Bb|F|Gm C|F';
const FISH = {
  a: read('F', fA + 'c2', cA),
  a2: read('F', fA + 'ef', cA),
  b: read('F', fB + 'ef', cB),
  b2: read('F', fB + '~~', cB),
};
const BOB = {
  a: read('Bb', 'B2B2B2e2|d2f2d2B2|F2F2F2B2|A2c2A2F2|B2A2B2e2|d2f2d2B2|c2e2c2A2|B4B2~~', 'Bb|Bb|F|F|Bb|Bb|F|Bb'),
  b: read('Bb', 'd2f2d2B2|d2f2d2zz|c2e2c2A2|c2e2c2~~|d2f2d2B2|d2f2d2zz|c2e2c2A2|B4B2zz', 'Bb|Bb|F|F|Bb|Bb|F|Bb'),
};

// The running order. Each block: bars, who leads, the groove, and extras. The chase theme keeps coming home between the sea tunes.
const part = (bars: Bar[], lead: Lead, groove: Groove, more?: Partial<Part>): Part => ({ bars, lead, groove, ...more });
const HOME = [part(partA, 'sax', 'oompah'), part(partA, 'ducks', 'oompah')];
const BACK = [part(partB, 'sax', 'oompah'), part(partA, 'sax', 'oompah', { under: 'whistle' })];
const SEA = {
  hornpipe: [
    part(HORN.a, 'box', 'light'),
    part(HORN.a2, 'whistle', 'oompah', { under: 'box' }),
    part(HORN.b, 'box', 'oompah'),
    part(HORN.b2, 'fiddle', 'train', { under: 'whistle' }),
  ],
  fisher: [
    part(FISH.a, 'fiddle', 'light'),
    part(FISH.a2, 'fiddle', 'train', { under: 'box' }),
    part(FISH.b, 'whistle', 'oompah'),
    part(FISH.b2, 'fiddle', 'train', { under: 'whistle' }),
  ],
  bobby: [
    part(BOB.a, 'whistle', 'half'),
    part(BOB.b, 'box', 'half', { under: 'whistle' }),
    part(BOB.a, 'ducks', 'oompah'),
    part(BOB.b, 'box', 'oompah', { under: 'fiddle' }),
  ],
};
const TURNS = [
  part(SAIL.verse, 'sax', 'stomp', { under: 'box' }),
  part(SAIL.chorus, 'crew', 'train', { under: 'ducks' }),
  part(SAIL.verse, 'fiddle', 'train', { under: 'whistle' }),
  part(SAIL.chorus, 'crew', 'stomp', { under: 'ducks' }),
]; // Drunken Sailor, kept for penalty turns

// Tunes for race nights. The old ones are out of copyright: Jingle Bells (1857), Yankee Doodle (1700s), Auld Lang Syne (tune in print by 1799) and In the Hall of the Mountain King (Grieg, 1875). The pirate, tropical and toga tunes are original.
const AM = chord(45, true);
const JB: Song = ['A2A2A4|A2A2A4|A2c2F3G|A8|B2B2B3B|B2A2A2AA|A2G2G2A2|G4c4', 'F|F|F|F|Bb|F|G|C'];
const JB2: Song = ['A2A2A4|A2A2A4|A2c2F3G|A8|B2B2B3B|B2A2A2AA|c2c2B2G2|F4~2~2', 'F|F|F|F|Bb|F|C|F'];
const YD: Song = ['d2d2e2f2|d2f2e2A2|d2d2e2f2|d4c2A2|d2d2e2f2|g2f2e2d2|c2A2B2c2|d4d2z2', 'D|D A|D|D A|D|G|A|D'];
const YD2: Song = ['B3cB2A2|B2c2d4|A3BA2G2|F4A4|B3cB2A2|B2c2d2B2|A2d2c2e2|d4~2~2', 'G|G|D|D|G|G|A|D'];
const LS: Song = ['F3FF2A2|G3FG2A2|F3FA2c2|d6d2|c3AA2F2|G3FG2A2|F3DD2C2|F6d2', 'F|C|F|Bb|F|C|Bb C|F'];
const LS2: Song = ['c3AA2F2|G3FG2d2|c3AA2c2|d6d2|c3AA2F2|G3FG2A2|F3DD2C2|F4~2~2', 'F|C|F|Bb|F|C|Bb C|F'];
const PJ: Song = ['D2DEF2A2|G2GFE2C2|D2DEF2A2|d4A4|B2BAG2B2|A2AGF2A2|G2F2E2C2|D4D2z2', 'Dm|C|Dm|Dm|Gm|Dm|C|Dm'];
const PJ2: Song = ['d2dcA2F2|c2cBG2E2|d2dcA2F2|A4~2~2|B2BAG2B2|A2AGF2D2|G2A2G2E2|D4D4', 'Dm|C|Dm|A|Gm|Dm|C|Dm'];
const TR: Song = ['c2zAz2F2|A2zGz2F2|B2zBz2d2|c4z4|c2zAz2F2|A2zGz2F2|G2zAz2E2|F4z4', 'F|F|Bb|F|F|F|C|F'];
const TR2: Song = ['d2zdz2B2|c2zcz2A2|B2zBz2G2|A4z2~2|d2zdz2B2|c2zcz2A2|G2zBz2E2|F4~2~2', 'Bb|F|C|F|Bb|F|C|F'];
const TG: Song = ['F4c4|c2B2A2B2|c4f4|e4c4|d2d2c2B2|A2c2F2A2|G2A2B2G2|F4F4', 'F|F|F|C|Bb|F|C|F'];
const TG2: Song = ['f2f2e2d2|c4A4|B2d2c2B2|A4F4|G2G2A2B2|c2A2F2A2|G2c2B2G2|F4~2~2', 'Bb|F|Bb|F|C|F|C|F'];
const MK: Bar[] = [
  [CH.Dm, [62, 64, 65, 67, 69, 65, 69, '-']],
  [CH.A, [68, 64, 68, '-', 67, 63, 67, '-']],
  [CH.Dm, [62, 64, 65, 67, 69, 65, 69, 74]],
  [CH.F, [72, 69, 65, 69, 72, '-', 0, 0]],
];
const MK2: Bar[] = [
  [AM, [69, 71, 72, 74, 76, 72, 76, '-']],
  [CH.E, [75, 71, 75, '-', 74, 70, 74, '-']],
  [AM, [69, 71, 72, 74, 76, 72, 76, 81]],
  [CH.C, [79, 76, 72, 76, 79, '-', 'q', 'q']],
];
const two = (key: Key, a: Song, b: Song, x: [Lead, Groove, Lead, Under], y: [Lead, Under]) => [
  part(read(key, ...a), x[0], x[1]),
  part(read(key, ...b), x[2], 'oompah', { under: x[3] }),
  part(read(key, ...a), y[0], 'train', { under: y[1] }),
  part(read(key, ...b), 'ducks', 'oompah'),
];
const NIGHT: Partial<Record<NightId, Part[]>> = {
  holiday: two('F', JB, JB2, ['whistle', 'light', 'box', 'whistle'], ['fiddle', 'whistle']),
  july4: two('D', YD, YD2, ['whistle', 'stomp', 'fiddle', 'whistle'], ['sax', 'whistle']),
  newyear: two('F', LS, LS2, ['box', 'half', 'fiddle', 'box'], ['whistle', 'box']),
  pirate: two('Dm', PJ, PJ2, ['box', 'stomp', 'crew', 'fiddle'], ['fiddle', 'box']),
  tropical: two('F', TR, TR2, ['steel', 'island', 'steel', 'whistle'], ['steel', 'box']).map(p => ({
    ...p,
    groove: 'island',
  })),
  toga: two('F', TG, TG2, ['sax', 'stomp', 'sax', 'whistle'], ['whistle', 'sax']),
  halloween: [
    part([...MK, ...MK], 'box', 'light'),
    part([...MK2, ...MK2], 'fiddle', 'oompah'),
    part([...MK, ...MK], 'sax', 'stomp', { under: 'box' }),
    part([...MK2, ...MK2], 'fiddle', 'train', { under: 'whistle' }),
  ],
};

export function createMusic(ac: AudioContext, out: AudioNode) {
  const bus = ac.createGain();
  const squash = ac.createDynamicsCompressor();
  bus.gain.value = 0;
  squash.threshold.value = -16;
  squash.ratio.value = 5;
  bus.connect(squash);
  squash.connect(out);
  const noise = ac.createBuffer(1, (ac.sampleRate * 0.4) | 0, ac.sampleRate);
  const nd = noise.getChannelData(0);
  for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => {
    const b = ac.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(to);
    return b;
  };
  const env = (t: number, vol: number, len: number, attack = 0.006) => {
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.setValueAtTime(vol, t + Math.max(attack, len * 0.55));
    g.gain.exponentialRampToValueAtTime(0.0008, t + len);
    g.connect(bus);
    return g;
  };
  const osc = (type: OscillatorType, t: number, len: number, f: number, to: AudioNode, detune = 0) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    o.detune.value = detune;
    o.connect(to);
    o.start(t);
    o.stop(t + len + 0.03);
    return o;
  };
  const hit = (t: number, len: number, vol: number, type: BiquadFilterType, f: number) => {
    const g = env(t, vol, len, 0.002);
    const s = ac.createBufferSource();
    s.buffer = noise;
    s.connect(filter(type, f, 0.8, g));
    s.start(t);
    s.stop(t + len + 0.02);
  };

  function sax(m: number, t: number, len: number) {
    // scoops up into each note, with a reedy honk
    const g = env(t, 0.3, len, 0.012);
    const body = filter('lowpass', 2600, 1, g);
    const nose = filter('peaking', 1150, 2.2, body);
    nose.gain.value = 11;
    for (const [type, d] of [
      ['sawtooth', -5],
      ['square', 6],
    ] as const) {
      const o = osc(type, t, len, hz(m) * 0.945, nose, d);
      o.frequency.exponentialRampToValueAtTime(hz(m), t + 0.035);
    }
  }
  const birds = createQuack(ac);
  const quack = (m: number, t: number, len = 0.15, vol = 0.8, v = 0) =>
    birds.one(bus, t, hz(m > 72 ? m - 12 : m), Math.max(0.13, len), vol * 0.62, v);
  const vib = (o: OscillatorNode, t: number, len: number, hzRate: number, cents: number) => {
    if (len < 0.2) return;
    const l = ac.createOscillator();
    const g = ac.createGain();
    l.frequency.value = hzRate;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(cents, t + Math.min(0.18, len * 0.6));
    l.connect(g);
    g.connect(o.detune);
    l.start(t);
    l.stop(t + len + 0.03);
  };
  const box = (m: number, t: number, len: number, vol = 1) => {
    const g = env(t, 0.15 * vol, len, 0.018);
    const f = filter('lowpass', 3400, 0.7, g);
    for (const d of [-9, 8]) osc('sawtooth', t, len, hz(m), f, d);
    osc('square', t, len, hz(m - 12), filter('lowpass', 900, 0.7, g), 2);
  }; // concertina: two reeds slightly out of tune
  const whistle = (m: number, t: number, len: number, vol = 1) => {
    const g = env(t, 0.24 * vol, len, 0.014);
    const o = osc('sine', t, len, hz(m + 12) * 0.985, g);
    o.frequency.exponentialRampToValueAtTime(hz(m + 12), t + 0.03);
    vib(o, t, len, 5.6, 16);
    const h = ac.createGain();
    h.gain.value = 0.16;
    h.connect(g);
    osc('triangle', t, len, hz(m + 24), h);
    hit(t, 0.035, 0.05 * vol, 'bandpass', 4200);
  }; // tin whistle
  const fiddle = (m: number, t: number, len: number, vol = 1) => {
    const g = env(t, 0.21 * vol, len * 1.05, 0.022);
    const f = filter('peaking', 2700, 1.4, filter('lowpass', 4600, 0.8, g));
    f.gain.value = 7;
    const o = osc('sawtooth', t, len * 1.05, hz(m), f);
    vib(o, t, len, 5.9, 20);
  };
  const crew = (m: number, t: number, len: number) =>
    [0, -12, -5].forEach((k, i) => {
      const g = env(t + i * 0.008, i ? 0.1 : 0.15, len, 0.03);
      const a = filter('bandpass', 620, 2.4, g);
      const b = filter('bandpass', 1120, 3, g);
      const o = osc('sawtooth', t + i * 0.008, len, hz(m + k), a, i * 7 - 6);
      o.connect(b);
      vib(o, t, len, 5, 14);
      const l = filter('lowpass', 420, 0.8, g);
      o.connect(l);
    }); // sailors bellowing "oh"
  const steel = (m: number, t: number, len: number, vol = 1) => {
    const l = Math.max(0.34, len * 1.3);
    for (const [k, v, q] of [
      [1, 0.26, 1],
      [2, 0.15, 0.75],
      [3, 0.05, 0.4],
      [4.02, 0.035, 0.3],
    ]) {
      const g = env(t, v * vol, l * q, 0.004);
      const o = osc('sine', t, l * q, hz(m) * k * 1.006, g);
      o.frequency.exponentialRampToValueAtTime(hz(m) * k, t + 0.05);
    }
    hit(t, 0.02, 0.05 * vol, 'bandpass', 2400);
  }; // steel drum
  const LEAD: Record<Lead, Player> = {
    steel,
    sax,
    box: (m: number, t: number, l: number) => box(m, t, l),
    whistle: (m: number, t: number, l: number) => whistle(m, t, l),
    fiddle: (m: number, t: number, l: number) => fiddle(m, t, l),
    crew,
    ducks: (m: number, t: number, l: number) => quack(m, t, Math.max(0.13, l), 0.95, 0),
  };
  const soft = (m: number, t: number, len: number) => {
    const g = env(t, 0.11, len, 0.014);
    const f = filter('lowpass', 1800, 1, g);
    osc('sawtooth', t, len, hz(m), f, -5);
    osc('square', t, len, hz(m), f, 6);
  }; // a sax keeping its voice down
  const UNDER: Record<Under, Player> = {
    sax: soft,
    box: (m: number, t: number, l: number) => box(m, t, l, 0.6),
    whistle: (m: number, t: number, l: number) => whistle(m, t, l, 0.5),
    fiddle: (m: number, t: number, l: number) => fiddle(m, t, l, 0.55),
    ducks: (m: number, t: number, l: number) => quack(m, t, Math.max(0.13, l), 0.55, 2),
  };
  const bass = (m: number, t: number, len: number) => {
    const g = env(t, 0.55, len);
    osc('triangle', t, len, hz(m), g);
    osc('square', t, len, hz(m), filter('lowpass', 380, 1, g));
  };
  const pluck = (ms: number[], t: number) =>
    ms.forEach((m: number, i: number) => {
      const g = env(t + i * 0.004, 0.085, 0.09, 0.003);
      osc('sawtooth', t, 0.1, hz(m), filter('lowpass', 3000, 2, g));
    });
  const kick = (t: number) => {
    const g = env(t, 0.7, 0.12, 0.003);
    osc('sine', t, 0.12, 130, g).frequency.exponentialRampToValueAtTime(45, t + 0.1);
  };

  const clap = (t: number, v = 1) => {
    for (const k of [0, 0.011, 0.021]) hit(t + k, 0.05, 0.2 * v, 'bandpass', 1300);
  };
  const boot = (t: number) => {
    kick(t);
    hit(t, 0.07, 0.25, 'lowpass', 320);
  };
  // A fresh running order for every race: home first, then the sea tunes shuffled, with the chase theme between them.
  let show: Part[] = [];
  let ends: number[] = [];
  let total = 0;
  const arrange = () => {
    const own = NIGHT[M.night];
    const k = Object.keys(SEA) as (keyof typeof SEA)[];
    for (let i = k.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [k[i], k[j]] = [k[j], k[i]];
    }
    show = own
      ? [...own, ...SEA[k[0]], ...own, ...SEA[k[1]]]
      : [...HOME, ...SEA[k[0]], ...SEA[k[1]], ...BACK, ...SEA[k[2]], ...BACK];
    if (M.night === 'tropical')
      show = show.map(p =>
        own!.includes(p)
          ? p
          : { ...p, lead: p.lead === 'box' || p.lead === 'fiddle' ? 'steel' : p.lead, groove: 'island' },
      );
    total = 0;
    ends = show.map(p => (total += p.bars.length));
    M.order = own ? [M.night, k[0], k[1]] : k;
    M.bars = total;
  };
  const M = {
    playing: false,
    step: 0,
    next: 0,
    speed: 1,
    lead: true,
    bpm: 226,
    bars: 0,
    order: [],
    arrange,
    night: 'classic',
    turning: false,
    setNight(id: NightId) {
      M.night = id;
      arrange();
      M.step = 0;
    },
  } as unknown as Music; // the rest is filled in below
  arrange();
  const third = (m: number, tones: number[]) => {
    for (let k = 3; k < 10; k++) if (tones.some(c => (m - k - c) % 12 === 0)) return m - k;
    return m - 12;
  }; // the nearest note of the chord below the tune
  function play(step: number, t: number, d: number) {
    const spin = M.turning;
    const at = Math.floor(step / 8) % (spin ? 32 : total);
    const n0 = spin ? at >> 3 : ends.findIndex(e => at < e);
    const P = spin ? TURNS[n0] : show[n0];
    const bar = spin ? at & 7 : at - (ends[n0] - P.bars.length);
    const k = step % 8;
    const [chord, notes, second, stop] = P.bars[bar];
    const ch = second && k >= 4 ? second : chord;
    const last = bar === P.bars.length - 1;
    const groove = M.lead ? P.groove : 'oompah';
    if (stop)
      hit(t, 0.06, 0.22, 'bandpass', 1500 + k * 180); // the band drops out for the last bar of the middle section
    else {
      const low = ch[0] + (k === 4 && !second ? 7 : 0);
      if (groove === 'half') {
        if (k === 0) {
          bass(ch[0], t, d * 3);
          kick(t);
        }
        if (k === 4) {
          pluck(ch[1], t);
          hit(t, 0.1, 0.22, 'bandpass', 1700);
        }
        if (k === 6) bass(ch[0] + 7, t, d * 1.2);
      } else if (groove === 'island') {
        if (k === 0 || k === 3 || k === 6) bass(k === 3 ? ch[0] + 7 : low, t, d * 1.3);
        if (k === 0 || k === 5) kick(t);
        if (k % 2) pluck(ch[1], t);
        if (k === 2 || k === 6) hit(t, 0.05, 0.16, 'bandpass', 2100);
        hit(t, 0.035, k % 2 ? 0.1 : 0.05, 'highpass', 6500);
      } else if (groove === 'stomp') {
        if (k % 4 === 0) {
          bass(low, t, d * 1.8);
          boot(t);
        }
        if (k % 4 === 2) {
          clap(t);
          pluck(ch[1], t);
        }
      } else if (groove === 'light') {
        if (k === 0 || k === 4) bass(low, t, d * 0.9);
        if (k % 4 === 2) {
          pluck(ch[1], t);
          hit(t, 0.04, 0.1, 'highpass', 5200);
        }
      } else {
        if (k % 4 === 0) {
          bass(low, t, d * 1.5);
          kick(t);
        }
        if (k % 4 === 2) {
          pluck(ch[1], t);
          hit(t, 0.09, 0.2, 'bandpass', 1900);
        }
        if (groove === 'train') hit(t, 0.045, k % 2 ? 0.07 : 0.13, 'bandpass', 2600);
      }
      if (groove !== 'light') hit(t, 0.03, k % 2 ? 0.05 : 0.09, 'highpass', 7500);
      if (last && k > 4 && M.lead) hit(t, 0.07, 0.12 + 0.05 * (k - 5), 'bandpass', 900 + 260 * (k - 5)); // a little drum fill into the next section
    }
    if (!M.lead) {
      if (step % 16 === 14) quack(65, t, 0.2, 0.8, (step >> 4) & 3);
      return;
    }
    const n = notes[k];
    if (!n || n === '-') return;
    if (n === 'q') return quack(66 - (k % 2) * 3, t, 0.19, 1, bar & 3);
    let long = 1;
    while (k + long < 8 && notes[k + long] === '-') long++;
    const len = d * (long > 1 ? long - 0.12 : 0.86);
    const note = n - (P.down ? 12 : 0);
    if (long > 1 && P.lead !== 'crew' && P.lead !== 'ducks' && P.lead !== 'sax' && Math.random() < 0.22)
      LEAD[P.lead](note + 2, t - 0.001, 0.045); // the odd grace note
    LEAD[P.lead](note, t, len);
    if (P.lead === 'ducks' && k % 4 === 0) sax(n - 12, t, len);
    if (P.under && (k % 2 === 0 || long > 1)) UNDER[P.under](third(n, ch[1]), t, len);
  }
  M.start = lead => {
    arrange();
    M.turning = false;
    M.lead = lead;
    M.step = 0;
    M.next = ac.currentTime + 0.06;
    M.playing = true;
    bus.gain.cancelScheduledValues(ac.currentTime);
    bus.gain.setTargetAtTime(0.5, ac.currentTime, 0.03);
  };
  M.stop = () => {
    M.playing = false;
    bus.gain.cancelScheduledValues(ac.currentTime);
    bus.gain.setTargetAtTime(0, ac.currentTime, 0.04);
  };
  M.resume = () => {
    M.playing = true;
    M.next = ac.currentTime + 0.06;
    bus.gain.setTargetAtTime(0.5, ac.currentTime, 0.03);
  };
  let kept = 0;
  M.turning = false;
  M.turn = on => {
    on = !!on && M.lead;
    if (on === M.turning) return;
    M.turning = on;
    if (on) {
      kept = M.step - (M.step % 8);
      M.step = 0;
    } else M.step = kept;
  }; // penalty turns: Drunken Sailor, then back to the bar we left
  M.takeLead = () => {
    M.lead = true;
    M.step = 0;
  }; // the tune comes in on the start signal
  M.tick = (ahead = 0.25) => {
    if (!M.playing) return;
    const now = ac.currentTime;
    if (M.next < now) M.next = now + 0.03;
    while (M.next < now + ahead) {
      const d = 30 / (M.bpm * M.speed);
      const swing = M.step % 2 ? 0.92 : 1.08;
      play(M.step, M.next, d);
      M.next += d * swing;
      M.step++;
    }
  };
  M.finale = () => {
    // shave and a haircut, with ducks for the last two
    if (!M.playing) return;
    M.playing = false;
    let t = Math.max(M.next, ac.currentTime + 0.05);
    const d = 30 / M.bpm;
    const shave: [note: number, at: number, len: number][] = [
      [65, 0, 2],
      [60, 2, 1],
      [60, 3, 1],
      [62, 4, 2],
      [60, 6, 2],
    ];
    shave.forEach(([m, at, l]) => {
      sax(m + 12, t + at * d, l * d * 0.9);
      bass(m - 24, t + at * d, l * d * 0.8);
    });
    [
      [69, 10],
      [72, 12],
    ].forEach(([m, at]) => {
      quack(m, t + at * d, 0.2, 1);
      quack(m - 5, t + at * d + 0.02, 0.2, 0.7);
      kick(t + at * d);
      pluck(F[1], t + at * d);
    });
    bus.gain.setTargetAtTime(0, t + 16 * d, 0.1);
  };
  return M;
}
