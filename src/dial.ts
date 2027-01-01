// The wind dial, on your own screen and on a TV that everyone looks at.
import { D, bestBoom, clamp, trimPower, wrap } from './sim.ts';
import type { Boat, Race } from './types.ts';

/** Gets a canvas ready to draw on, as sharp as the screen allows. */
export function pen(c: HTMLCanvasElement): [g: CanvasRenderingContext2D, w: number, h: number] {
  const r = c.getBoundingClientRect();
  const k = Math.min(devicePixelRatio || 1, 2);
  const w = Math.round(r.width * k);
  const h = Math.round(r.height * k);
  if (c.width !== w || c.height !== h) {
    c.width = w;
    c.height = h;
  }
  const g = c.getContext('2d')!;
  g.setTransform(k, 0, 0, k, 0, 0);
  g.clearRect(0, 0, r.width, r.height);
  return [g, r.width, r.height];
}
export const INK = '#17303a';
export const CREAM = '#fff4dc';
export const DUCK = '#ffc933';
export const RED = '#e23d2e';
export const WIND = '#6fdcf5';
const GREEN = '#57d08f';
/** When a boat is trimmed by hand: is the sail costing it more speed than auto trim would? Letting it out in a gust is on purpose, so that doesn't count. was = the last answer, so it doesn't flicker. */
export const badTrim = (b: Boat, was: boolean) =>
  !b.auto &&
  !b.finish &&
  !(b.flat > 0) &&
  b.twa > 33 &&
  !(b.puff > 0.3 && b.boom > bestBoom(b.twa)) &&
  trimPower(b.boom, b.twa) < (was ? 0.965 : 0.95);

/** Zigzagging upwind: has the wind swung to let this boat point nearer to the buoy (1), or to push it further away (-1)? 0 when there is little in it, or on any other leg. was = the last answer, so it doesn't flicker. */
export function shift(S: Race, b: Boat, was: number): number {
  if (S.level !== 'advanced' || S.free || !b.started || b.finish || b.owe || b.twa < 33 || b.twa > 65) return 0;
  const m = S.target(b);
  if (Math.abs(wrap(Math.atan2(m.x - b.x, b.z - m.z) - S.windDir)) > 52 * D) return 0;
  // The wind swings evenly either side of north. Further round to the side it's coming from is a help.
  const help = (S.windDir / D) * Math.sign(wrap(S.windDir - b.h));
  return Math.abs(help) > (was ? 2.5 : 4) ? Math.sign(help) : 0;
}
/** The wind is hurting, and this boat is far enough to one side that it needs to turn soon anyway. A turn costs about 3 seconds, so an extra one just for the wind wouldn't pay. */
export function shouldTack(S: Race, b: Boat, now: number): boolean {
  const m = S.target(b);
  const out = (m.x - b.x) * Math.sign(wrap(S.windDir - b.h));
  return now < 0 && out > 22 && Math.hypot(m.x - b.x, m.z - b.z) > 45;
}
export const TACK = 'The wind swung against you. Good time to turn through it.';

export function drawDial(canvas: HTMLCanvasElement, S: Race, me: Boat, trimOff: boolean, swing: number) {
  // your boat points up; blue arrow = wind, red = where you can't sail, orange pointer on the rim = next buoy
  const [g, w] = pen(canvas);
  if (!w) return;
  const c = w / 2;
  const r = c - 1;
  const rel = wrap(S.windDir - me.h);
  const up = (a: number) => a - Math.PI / 2;
  const ng = S.T.noGo * D;
  const q = r * 0.8;
  g.fillStyle = INK + 'f0';
  g.beginPath();
  g.arc(c, c, r, 0, 7);
  g.fill();
  g.fillStyle = '#24505d';
  g.beginPath();
  g.arc(c, c, q, 0, 7);
  g.fill();
  g.fillStyle = RED + 'cc';
  g.beginPath();
  g.moveTo(c, c);
  g.arc(c, c, q, up(rel - ng), up(rel + ng));
  g.fill();
  g.fillStyle = CREAM;
  g.beginPath();
  g.moveTo(c, c - r * 0.36);
  g.quadraticCurveTo(c + r * 0.2, c, c + r * 0.12, c + r * 0.4);
  g.lineTo(c - r * 0.12, c + r * 0.4);
  g.quadraticCurveTo(c - r * 0.2, c, c, c - r * 0.36);
  g.fill();
  const s =
    Math.min(88, me.boom + (me.auto ? 48 * me.ease : 0)) * D * me.side +
    (me.ease > 0.3 ? Math.sin(performance.now() / 40) * 0.12 : 0);
  g.lineCap = 'round';
  const sail = (a: number, len: number, w: number, col: string) => {
    g.strokeStyle = col;
    g.lineWidth = r * w;
    g.beginPath();
    g.moveTo(c, c - r * 0.1);
    g.lineTo(c + Math.sin(a) * r * len, c - r * 0.1 + Math.cos(a) * r * len);
    g.stroke();
  };
  if (trimOff) {
    const t = bestBoom(me.twa) * D * me.side;
    sail(t, 0.84, 0.15, INK);
    sail(t, 0.84, 0.08, DUCK);
    sail(s, 0.58, 0.2, CREAM);
    sail(s, 0.58, 0.13, RED);
  } else sail(s, 0.46, 0.06, INK); // off: a thick red sail, and a yellow line where it should be
  const f = clamp(me.wind / 10, 0.7, 1.45);
  const t = r * 0.07 * f;
  const n = r * 0.17 * f;
  g.save();
  g.translate(c, c);
  g.rotate(rel);
  g.fillStyle = WIND;
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.beginPath(); // thicker arrow = stronger wind
  g.moveTo(0, -r * 0.4);
  g.lineTo(-n, -r * 0.66);
  g.lineTo(-t, -r * 0.66);
  g.lineTo(-t, -r * 0.97);
  g.lineTo(t, -r * 0.97);
  g.lineTo(t, -r * 0.66);
  g.lineTo(n, -r * 0.66);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  const m = S.target(me);
  const a = wrap(Math.atan2(m.x - me.x, me.z - m.z) - me.h);
  g.fillStyle = '#ff7a2f';
  g.strokeStyle = CREAM;
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.save();
  g.translate(c, c);
  g.rotate(a);
  g.beginPath();
  g.moveTo(0, -r * 0.99);
  g.lineTo(r * 0.17, -r * 0.7);
  g.lineTo(-r * 0.17, -r * 0.7);
  g.closePath();
  g.fill();
  g.stroke();
  g.restore();
  if (!swing) return;
  // a word at the bottom, where the buoy's pointer never is on the way upwind
  g.fillStyle = swing > 0 ? GREEN : RED;
  g.strokeStyle = INK;
  g.beginPath();
  g.roundRect(c - r * 0.5, c + r * 0.5, r, r * 0.35, r * 0.12);
  g.fill();
  g.stroke();
  g.fillStyle = swing > 0 ? INK : '#fff';
  g.font = `800 ${r * 0.28}px 'Nunito Sans', sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(swing > 0 ? 'Helps' : 'Hurts', c, c + r * 0.685);
}
