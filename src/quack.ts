// The ducks' voices: real recorded quacks (ducks.ts), stretched and retuned so they can also carry a tune.
import { CLIPS } from './ducks.ts';

const SR = 22050;
/** A recorded quack: its samples, their buzz length, where each buzz starts, its pitch and how many samples. */
interface Bird {
  d: Float32Array;
  p: number;
  marks: number[];
  f: number;
  n: number;
}
let birds: Bird[] | null = null;
// Unpack the recordings and mark the start of every buzz in each quack.
const load = (): Bird[] =>
  birds ||
  (birds = CLIPS.map(([f, s]) => {
    const raw = atob(s);
    const n = raw.length >> 1;
    const d = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8);
      d[i] = (v > 32767 ? v - 65536 : v) / 32768;
    }
    const p = SR / f;
    const marks: number[] = [];
    const peak = (a: number, b: number) => {
      let m = a;
      for (let i = Math.max(0, a | 0); i < Math.min(n, b); i++) if (d[i] > (d[m | 0] || -9)) m = i;
      return m | 0;
    };
    let m = peak(n * 0.35, n * 0.35 + p);
    for (let k = m; k > 0; k = peak(k - p * 1.15, k - p * 0.85)) {
      marks.unshift(k);
      if (k < p * 1.2) break;
    }
    for (let k = peak(m + p * 0.85, m + p * 1.15); k < n - p; k = peak(k + p * 0.85, k + p * 1.15)) marks.push(k);
    return { d, p, marks, f, n };
  }));
// One quack as samples: f = pitch, len = seconds, v = which quack. The buzzes are laid down closer together or further apart, which changes the pitch but keeps the duck's own tone.
function voice(f: number, len: number, v = 0) {
  const all = load();
  const b = all[v % all.length];
  const N = Math.ceil(SR * len);
  const out = new Float32Array(N + 64);
  const step = SR / f;
  const own = b.n / SR;
  const head = Math.min(0.045, len * 0.35);
  const tail = Math.min(0.05, len * 0.35);
  const w = Math.min(b.p, 1.3 * step) | 0;
  const from = (t: number) =>
    t < head
      ? t * (0.045 / head)
      : t > len - tail
        ? own - (len - t) * (0.05 / tail)
        : 0.045 + ((t - head) / (len - tail - head || 1)) * (own - 0.095); // the attack and the ending keep their natural length
  for (let at = 0; at < N; at += step) {
    const src = from(at / SR) * SR;
    let m = b.marks[0];
    for (const k of b.marks) if (Math.abs(k - src) < Math.abs(m - src)) m = k;
    for (let i = -w; i <= w; i++) {
      const o = (at | 0) + i;
      const s = m + i;
      if (o >= 0 && o < N && s >= 0 && s < b.n) out[o] += b.d[s] * (0.5 + 0.5 * Math.cos((Math.PI * i) / w));
    }
  }
  const inn = (SR * 0.005) | 0;
  const end = (SR * 0.02) | 0;
  let top = 0;
  for (let i = 0; i < N; i++) {
    if (i < inn) out[i] *= i / inn;
    if (N - i < end) out[i] *= (N - i) / end;
    top = Math.max(top, Math.abs(out[i]));
  }
  for (let i = 0; i < N; i++) out[i] *= 0.92 / top;
  return out.subarray(0, N);
}
export { voice };
export function createQuack(ac: AudioContext) {
  const kept = new Map<string, AudioBuffer>();
  const sr = SR;
  const get = (f: number, len: number, v: number) => {
    const F = Math.round(f / 4) * 4;
    const L = Math.round(len * 50) / 50 || 0.02;
    const k = F + ' ' + L + ' ' + v;
    if (!kept.has(k)) {
      if (kept.size > 160) kept.delete(kept.keys().next().value!);
      const d = voice(F, L, v);
      const b = ac.createBuffer(1, d.length, sr);
      b.getChannelData(0).set(d);
      kept.set(k, b);
    }
    return kept.get(k)!;
  };
  const one = (to: AudioNode, t: number, f: number, len: number, vol: number, v = 0) => {
    const s = ac.createBufferSource();
    const g = ac.createGain();
    s.buffer = get(f, len, v);
    g.gain.value = vol;
    s.connect(g);
    g.connect(to);
    s.start(t);
    return s;
  };
  // A run of quacks from one bird: each a little lower, softer and shorter, at close to the length and pitch they were recorded.
  const call = (to: AudioNode, t: number, n: number, vol = 0.8, v = 0) => {
    for (let i = 0; i < n; i++) {
      const w = n < 2 ? 0 : i / (n - 1);
      const len = 0.19 - 0.05 * w;
      one(to, t, 322 - 40 * w, len, vol * (1 - 0.5 * w), v + i);
      t += len + 0.055 + 0.03 * w;
    }
    return t;
  };
  return { one, call };
}
export type Quack = ReturnType<typeof createQuack>;
