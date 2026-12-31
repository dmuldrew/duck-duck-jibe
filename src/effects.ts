// Short sounds, made on the spot. The game uses them, and so does a TV that people play on.
import type { Quack } from './quack.ts';
import type { RaceEvent } from './types.ts';

export interface Speaker {
  ac: AudioContext;
  out: AudioNode;
  birds?: Quack;
}
/** speaker is asked each time, because sound starts late and is sometimes rebuilt. */
export function createEffects(speaker: () => Speaker | null) {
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
  /** The sounds for what happens to somebody's boat, for a screen that has no words of its own to go with them. */
  function cue(e: RaceEvent) {
    if (e.type === 'tick') return tone(700, 690, 0.1, 'sine', 0.4);
    if (e.type === 'gun') return horn();
    if (e.type === 'bump' && (e.a.human || e.b.human)) {
      if (e.hard) wham();
      return tone(110, 60, 0.2, 'triangle', 0.8);
    }
    if (!('b' in e) || !e.b.human) return;
    if (e.type === 'puff') tone(300, 520, 0.5, 'sine', 0.25);
    if (e.type === 'flat') tone(700, 60, 0.7, 'sawtooth', 0.35, 0, 700);
    if (e.type === 'hoist') tone(200, 620, 0.7, 'sine', 0.3);
    if (e.type === 'drop') tone(520, 180, 0.5, 'sine', 0.25);
    if (e.type === 'full') tone(110, 70, 0.22, 'triangle', 0.7);
    if (e.type === 'shrimp') tone(700, 80, 0.6, 'sine', 0.4);
    if (e.type === 'duck') quack(5);
    if (e.type === 'splash') tone(900, 90, 0.5, 'sine', 0.5);
    if (e.type === 'goose') honk();
    if (e.type === 'sorry') quack(1);
    if (e.type === 'plane') {
      if (e.why === 'hit') wham();
      else tone(180, 120, 0.5, 'square', 0.3);
    }
    if (e.type === 'brace' || e.type === 'finish') horn();
    if (e.type === 'gull') for (const k of [0, 0.28, 0.52]) tone(1500, 950, 0.22, 'sawtooth', 0.16, k, 1700);
    if (e.type === 'beer' || e.type === 'bribe') glug();
    if (e.type === 'mark') {
      tone(520, 520, 0.12, 'triangle', 0.5);
      tone(780, 780, 0.22, 'triangle', 0.5, 0.12);
    }
    if (e.type === 'cleared') tone(600, 900, 0.25, 'triangle', 0.5);
    if (e.type === 'aground') tone(120, 60, 0.22, 'triangle', 0.8);
  }
  return { tone, glug, wham, quack, honk, horn, cue };
}
