// Short sounds, made on the spot. The game uses them, and so does a TV that people play on.
import type { Quack } from './quack.ts';
import { rollWorth } from './sim.ts';
import type { Boat, RaceEvent } from './types.ts';

export interface Speaker {
  ac: AudioContext;
  out: AudioNode;
  birds?: Quack;
}
/** speaker is asked each time, because sound starts late and is sometimes rebuilt. */
export function createEffects(speaker: () => Speaker | null, kids: () => boolean) {
  const tone = (f0: number, f1: number, len: number, type: OscillatorType, vol: number, at = 0, band = 0) => {
    const to = speaker();
    if (!to) return;
    const { ac, out } = to;
    const t = ac.currentTime + at;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + len);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + len);
    let n: AudioNode = o;
    if (band) {
      const b = ac.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.value = band;
      b.Q.value = 3;
      o.connect(b);
      n = b;
    }
    n.connect(g);
    g.connect(out);
    o.start(t);
    o.stop(t + len + 0.05);
  };
  const glug = () => {
    for (let i = 0; i < 4; i++) tone(170 + i * 45, 330 + i * 55, 0.1, 'sine', 0.5, i * 0.11);
  };
  const munch = () => {
    for (let i = 0; i < 4; i++) tone(1500 - i * 130, 420, 0.07, 'sawtooth', 0.4, i * 0.15, 1900);
  };
  /** Something has been picked up or handed over: a glug of beer, or a mouthful of chips. */
  const gulp = () => (kids() ? munch() : glug());
  const cry = () => {
    for (const k of [0, 0.28, 0.52]) tone(1500, 950, 0.22, 'sawtooth', 0.16, k, 1700);
  };
  /** What happens to lunch on its way to the committee. */
  const lunch = (e: RaceEvent) => {
    if (e.type === 'sent') for (const k of [0, 0.16]) tone(1180, 1170, 0.3, 'triangle', 0.3, k);
    if (e.type === 'spotted' || e.type === 'eaten') cry();
    if (e.type === 'eaten') munch();
    if (e.type === 'spilled') tone(900, 90, 0.5, 'sine', 0.5);
  };
  const wham = () => {
    tone(150, 32, 0.9, 'triangle', 1);
    tone(900, 70, 0.6, 'sawtooth', 0.5, 0, 1400);
    tone(260, 90, 0.35, 'square', 0.4, 0.08, 700);
    tone(520, 60, 1.1, 'sine', 0.4, 0.35);
  };
  const quack = (n = 3) => {
    const to = speaker();
    to?.birds?.call(to.out, to.ac.currentTime + 0.01, n, 0.75, (Math.random() * 6) | 0);
  };
  const honk = () => {
    const to = speaker();
    for (const k of [0, 0.34]) to?.birds?.one(to.out, to.ac.currentTime + k, 205, 0.27, 0.8, 4);
  };
  const horn = () => {
    tone(233, 230, 0.9, 'square', 0.16);
    tone(294, 290, 0.9, 'square', 0.12);
  };
  /** A distant bang, d metres away. */
  const thud = (d: number, k = 1) => {
    const at = Math.min(1.2, d / 340);
    const v = k * Math.max(0.15, Math.min(1, 150 / (d + 90)));
    tone(95, 30, 0.9, 'triangle', 0.9 * v, at);
    tone(420, 60, 0.35, 'sawtooth', 0.22 * v, at, 600);
  };
  const firework = (d: number) => {
    thud(d, 0.7);
    tone(2600, 900, 0.5, 'sawtooth', 0.05, Math.min(1.2, d / 340) + 0.12, 2400);
  };
  /** Notes one after another, as [pitch, when]. */
  const notes = (len: number, vol: number, list: [f: number, at: number][]) => {
    for (const [f, at] of list) tone(f, f, len, 'triangle', vol, at);
  };
  /** Whoever is visiting on a race night, d metres away. */
  function surprise(e: RaceEvent, d: number) {
    if (e.type === 'flamingo') tone(200, 520, 0.5, 'sine', 0.3);
    if (e.type === 'pirates') {
      horn();
      tone(98, 96, 1.2, 'sawtooth', 0.3, 0.1, 500);
    }
    if (e.type === 'cannon') thud(d);
    if (e.type === 'missed') tone(900, 200, 0.5, 'sine', 0.3);
    if (e.type === 'neptune')
      notes(0.5, 0.3, [
        [196, 0],
        [262, 0.18],
        [330, 0.36],
        [392, 0.54],
      ]);
    if (e.type === 'ghost') {
      tone(320, 210, 1.6, 'sine', 0.35);
      tone(480, 330, 1.8, 'sine', 0.22, 0.15);
    }
    if (e.type === 'present') for (const k of [0, 0.12, 0.24]) tone(1560, 1540, 0.12, 'triangle', 0.16, k);
    if (e.type === 'tock') tone(660, 650, 0.1, 'sine', 0.35);
    if (e.type === 'midnight') {
      horn();
      quack(5);
    }
    if (e.type === 'boing') {
      tone(140, 620, 0.28, 'sine', 0.7);
      tone(620, 240, 0.3, 'sine', 0.4, 0.24);
    }
    if (e.type === 'soaked') {
      wham();
      tone(900, 90, 0.6, 'sine', 0.5, 0.1);
    }
    if (e.type === 'boarded') tone(110, 60, 0.3, 'triangle', 0.9);
    if (e.type === 'treasure') {
      gulp();
      notes(0.25, 0.35, [
        [523, 0.1],
        [659, 0.22],
        [784, 0.34],
        [1047, 0.46],
      ]);
    }
    if (e.type === 'blessed')
      notes(0.5, 0.35, [
        [392, 0],
        [523, 0.14],
        [659, 0.28],
        [784, 0.42],
      ]);
    if (e.type === 'spooked') {
      tone(520, 90, 1.1, 'sawtooth', 0.3, 0, 700);
      tone(300, 120, 1.4, 'sine', 0.4);
    }
    if (e.type === 'shaken') {
      tone(500, 800, 0.25, 'triangle', 0.4);
      if (!e.full) gulp();
    }
    if (e.type === 'gift') gulp();
    if (e.type === 'naughty') {
      quack(3);
      tone(900, 90, 0.5, 'sine', 0.5);
    }
  }
  /** A roll tack: a slosh, and a chime if it was timed well. */
  function roll(b: Boat) {
    tone(240, 90, 0.35, 'sine', 0.4);
    if (rollWorth(b.rollAt) === 1) tone(620, 930, 0.22, 'triangle', 0.45, 0.12);
  }
  /** A flying start. */
  const flying = () => {
    tone(520, 780, 0.18, 'triangle', 0.45);
    tone(780, 1170, 0.3, 'triangle', 0.45, 0.14);
  };
  /** The sounds for what happens to somebody's boat, for a screen that has no words of its own to go with them. d = how far off a visitor is. */
  function cue(e: RaceEvent, d: number) {
    if (e.type === 'tick') return tone(700, 690, 0.1, 'sine', 0.4);
    if (e.type === 'gun') return horn();
    if (e.type === 'bump' && (e.a.human || e.b.human)) {
      if (e.hard) wham();
      return tone(110, 60, 0.2, 'triangle', 0.8);
    }
    if ('b' in e && !e.b.human) return;
    surprise(e, d);
    if (!('b' in e)) return;
    if (e.type === 'puff') tone(300, 520, 0.5, 'sine', 0.25);
    if (e.type === 'flat') tone(700, 60, 0.7, 'sawtooth', 0.35, 0, 700);
    if (e.type === 'roll') roll(e.b);
    if (e.type === 'started' && e.b.jump > e.b.begun) flying();
    if (e.type === 'hoist') tone(200, 620, 0.7, 'sine', 0.3);
    if (e.type === 'drop') tone(520, 180, 0.5, 'sine', 0.25);
    if (e.type === 'full') tone(110, 70, 0.22, 'triangle', 0.7);
    if (e.type === 'shrimp') tone(700, 80, 0.6, 'sine', 0.4);
    if (e.type === 'duck') quack(5);
    if (e.type === 'bread') {
      tone(260, 620, 0.25, 'sine', 0.35);
      quack(2);
    }
    if (e.type === 'splash') tone(900, 90, 0.5, 'sine', 0.5);
    if (e.type === 'goose') honk();
    if (e.type === 'sorry') quack(1);
    if (e.type === 'plane') {
      if (e.why === 'hit') wham();
      else tone(180, 120, 0.5, 'square', 0.3);
    }
    if (e.type === 'brace' || e.type === 'finish') horn();
    if (e.type === 'gull') cry();
    if (e.type === 'beer' || e.type === 'bribe') gulp();
    lunch(e);
    if (e.type === 'mark') {
      tone(520, 520, 0.12, 'triangle', 0.5);
      tone(780, 780, 0.22, 'triangle', 0.5, 0.12);
    }
    if (e.type === 'cleared') tone(600, 900, 0.25, 'triangle', 0.5);
    if (e.type === 'aground') tone(120, 60, 0.22, 'triangle', 0.8);
  }
  return { tone, roll, gulp, lunch, wham, quack, honk, horn, thud, firework, surprise, flying, cue };
}
