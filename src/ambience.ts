// Quiet lake sounds: breath of wind, water sliding past the hull, and small waves lapping at uneven intervals.
export function createAmbience(ac: AudioContext, out: AudioNode) {
  const bus = ac.createGain();
  bus.gain.value = 0;
  bus.connect(out);
  const pink = (sec: number) => {
    // two channels of soft noise; the ends are blended so the loop has no seam
    const n = (sec * ac.sampleRate) | 0;
    const f = (ac.sampleRate * 0.5) | 0;
    const buf = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      const t = new Float32Array(n + f);
      let a = 0;
      let b = 0;
      let e = 0;
      for (let i = 0; i < n + f; i++) {
        const w = Math.random() * 2 - 1;
        a = 0.99765 * a + w * 0.099046;
        b = 0.963 * b + w * 0.2965164;
        e = 0.57 * e + w * 1.0526913;
        t[i] = (a + b + e + w * 0.1848) * 0.11;
      }
      for (let i = 0; i < n; i++) d[i] = i < f ? t[i] * Math.sqrt(i / f) + t[n + i] * Math.sqrt(1 - i / f) : t[i];
    }
    return buf;
  };
  const airNoise = pink(7);
  const waterNoise = pink(5);
  const filt = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => {
    const b = ac.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(to);
    return b;
  };
  const loop = (buf: AudioBuffer, to: AudioNode) => {
    const s = ac.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    s.connect(to);
    s.start();
  };
  const air = ac.createGain();
  const hull = ac.createGain();
  air.gain.value = hull.gain.value = 0;
  air.connect(bus);
  hull.connect(bus);
  const airLow = filt('lowpass', 420, 0.3, air);
  loop(airNoise, filt('highpass', 140, 0.3, airLow));
  const hullBand = filt('bandpass', 750, 0.45, hull);
  loop(waterNoise, hullBand);
  let nextLap = 0;
  let nextRush = 0;
  let nextBreath = 0;
  let breath = 1;
  function lap(t: number, size: number) {
    // one small wave: swells, brightens, then drains away
    const len = 0.5 + Math.random() * 0.7;
    const g = ac.createGain();
    const s = ac.createBufferSource();
    const top = 700 + Math.random() * 700;
    const band = filt('bandpass', top * 0.55, 0.8, g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(size, t + len * 0.3);
    g.gain.setTargetAtTime(0, t + len * 0.3, len * 0.22);
    band.frequency.setValueAtTime(top * 0.55, t);
    band.frequency.linearRampToValueAtTime(top, t + len * 0.3);
    band.frequency.linearRampToValueAtTime(top * 0.5, t + len * 1.3);
    if (ac.createStereoPanner) {
      const p = ac.createStereoPanner();
      p.pan.value = Math.random() * 1.2 - 0.6;
      g.connect(p);
      p.connect(bus);
    } else g.connect(bus);
    s.buffer = waterNoise;
    s.connect(band);
    s.start(t, Math.random() * 3);
    s.stop(t + len * 1.6);
  }
  return {
    set(on: boolean) {
      bus.gain.setTargetAtTime(on ? 2 : 0, ac.currentTime, 0.25);
    },
    tick(knots: number, speed: number, at = ac.currentTime) {
      // knots of wind; boat speed in metres a second
      const gust = Math.max(0, Math.min(1, (knots - 6) / 10));
      const go = Math.min(1, speed / 7.5);
      const rush = go * go;
      if (at >= nextBreath) {
        breath = 0.65 + Math.random() * 0.7;
        nextBreath = at + 1.2 + Math.random() * 2.5;
        air.gain.setTargetAtTime((0.05 + gust * 0.09) * breath, at, 0.9);
        airLow.frequency.setTargetAtTime(320 + gust * 380 * breath, at, 0.9);
      }
      if (at >= nextRush) {
        nextRush = at + 0.25;
        hull.gain.setTargetAtTime(rush * 0.13 * (0.85 + breath * 0.15), at, 0.35);
        hullBand.frequency.setTargetAtTime(480 + rush * 800, at, 0.35);
      } // the hiss along the hull rises and brightens with speed
      if (at >= nextLap) {
        lap(at + 0.02, (0.06 + go * 0.07) * (0.5 + Math.random() * 0.7));
        nextLap = at + 0.5 + Math.random() * (1.9 - go * 0.8);
      }
    },
  };
}
export type Ambience = ReturnType<typeof createAmbience>;
