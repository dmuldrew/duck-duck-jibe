// Sliders for finding the right feel for tilt steering. Only on previews and at #tune, never for players.
import { FEEL } from './tilt.ts';
import type { Feel, Tilt } from './tilt.ts';

const SLIDERS = [
  ['full', 'Lean for a full turn', 8, 45, 1, '°'],
  ['slack', 'Dead zone', 0, 8, 0.5, '°'],
  ['smooth', 'Smoothing', 0, 10, 1, ''],
  ['soft', 'Softness near the middle', 1, 2.5, 0.1, ''],
  ['tip', 'Tip for full sail speed', 8, 45, 1, '°'],
  ['still', 'Tip that leaves the sail alone', 0, 15, 1, '°'],
] as const;

export const tuning = () =>
  location.hash === '#tune' || /^[^.]+-duck-duck-jibe\.[^.]+\.workers\.dev$/.test(location.hostname);

/** Fills the box with sliders that change `feel` as they move. */
export function createTuner(box: HTMLElement, feel: Feel, wheel: Tilt, changed: () => void) {
  const add = <K extends keyof HTMLElementTagNameMap>(k: K, into: HTMLElement, t = '') => {
    const e = document.createElement(k);
    e.textContent = t;
    into.append(e);
    return e;
  };
  const now = add('b', box);
  const bar = add('div', box);
  bar.className = 'lean';
  const mark = add('i', bar);
  const draws: (() => void)[] = [];
  for (const [k, name, min, max, step, unit] of SLIDERS) {
    const row = add('label', box);
    const said = add('span', row);
    const s = add('input', row);
    Object.assign(s, { type: 'range', min, max, step });
    s.oninput = () => {
      feel[k] = +s.value;
      draw();
      changed();
    };
    draws.push(() => {
      s.value = String(feel[k]);
      said.textContent = `${name}: ${feel[k]}${unit}`;
    });
  }
  const row = add('div', box);
  row.className = 'row';
  const button = (t: string, tap: () => void) => {
    const b = add('button', row, t);
    b.onclick = tap;
    return b;
  };
  const flip = button('', () => {
    feel.flip = !feel.flip;
    draw();
    changed();
  });
  draws.push(() => {
    flip.textContent = `Left and right: ${feel.flip ? 'swapped' : 'normal'}`;
  });
  button('Set straight', () => wheel.straight());
  button('Start over', () => {
    Object.assign(feel, FEEL);
    draw();
    changed();
  });
  const said = add('output', box);
  button('Copy these settings', async () => {
    try {
      await navigator.clipboard.writeText(said.textContent);
      now.textContent = 'Copied';
    } catch {
      getSelection()?.selectAllChildren(said);
    }
  });
  const draw = () => {
    for (const d of draws) d();
    said.textContent = `Tilt: lean ${feel.full}, dead zone ${feel.slack}, smoothing ${feel.smooth}, softness ${feel.soft}, ${feel.flip ? 'swapped' : 'normal'}, tip ${feel.tip}, sail still ${feel.still}, up ${feel.upIn ? 'pulls in' : 'lets out'}`;
  };
  draw();
  return {
    draw,
    /** Shows what the sensor says right now. */
    show() {
      const r = wheel.rudder();
      const t = Math.round(wheel.trim() * 100);
      now.textContent = `Lean ${Math.round(wheel.lean)}°, rudder ${Math.round(r * 100)}%. Tip ${Math.round(wheel.tip)}°, sail ${t ? `${t > 0 ? 'out' : 'in'} ${Math.abs(t)}%` : 'still'}`;
      mark.style.left = 50 + r * 45 + '%';
    },
  };
}
