// Costumes and scenery for race nights: hats, sails, shoreline dressing, visitors, snow and fireworks. nights.ts decides what happens; this only draws it.
import * as pc from 'playcanvas';
import * as looks from './looks.ts';
import { COURSE, D, clamp, rng, shore, wrap } from './sim.ts';
import type { Solid, Stage, Model } from './solid.ts';
import type {
  Colour,
  Flamingo,
  Galleon,
  Ghost,
  Neptune,
  Night,
  NightId,
  Race,
  Santa,
  Tint,
  Vec,
  Vec3,
} from './types.ts';

const TAU = Math.PI * 2;
const GOLD = [246, 190, 52];
const WHITE = [250, 247, 240];
const INK = [28, 30, 40];
const RED = [214, 44, 40];
const shade = (c: Colour, k: number) => c.map((v: number) => Math.min(255, v * k) | 0);
const pickOf = <T>(a: T[], i: number) => a[((i % a.length) + a.length) % a.length];
const LEI = [
  [255, 92, 138],
  [255, 214, 70],
  [255, 255, 250],
  [255, 140, 50],
  [186, 110, 230],
];
const LIGHTS: Partial<Record<NightId, Colour[]>> = {
  holiday: [
    [255, 70, 60],
    [80, 230, 110],
    [255, 214, 80],
    [90, 170, 255],
  ],
  newyear: [
    [255, 224, 150],
    [255, 244, 220],
  ],
  july4: [
    [255, 80, 70],
    [255, 250, 240],
    [110, 160, 255],
  ],
  tropical: [
    [255, 190, 80],
    [255, 110, 140],
    [90, 230, 200],
  ],
};

// A hat on a head of radius r at x, y, z, looking towards -z before turning. Used for people, ducks, Santa and Neptune.
function hat(s: Solid, id: NightId, x: number, y: number, z: number, yaw: number, r: number, i = 0) {
  const c = Math.cos(yaw);
  const q = Math.sin(yaw);
  const P = (a: number, b: number, e: number): Vec3 => [x + (a * c + e * q) * r, y + b * r, z + (-a * q + e * c) * r];
  const ball = (p: Vec3, k: Vec, col: Colour, n = 7) => s.ball(...P(...p), r * k[0], r * k[1], r * k[2], col, n);
  const two = (a: Vec, b: Vec, e: Vec, col: Colour) => {
    s.tri(a, b, e, col);
    s.tri(e, b, a, col);
  };
  if (id === 'tropical') {
    if (i % 2) {
      s.cone(...P(0, 0.5, 0), r * 1.8, r * 1.7, r * 0.1, 12, [240, 214, 140]);
      s.cone(...P(0, 0.56, 0), r * 0.98, r * 0.8, r * 0.62, 10, [240, 214, 140]);
      s.cone(...P(0, 0.56, 0), r * 1.01, r * 0.98, r * 0.2, 10, pickOf(LEI, i));
    }
    const f = [0.82, i % 2 ? 0.75 : 0.55, -0.35];
    const col = pickOf(LEI, i + 1);
    for (let k = 0; k < 5; k++)
      ball(
        [f[0], f[1] + Math.cos((k * TAU) / 5) * 0.26, f[2] + Math.sin((k * TAU) / 5) * 0.26],
        [0.13, 0.2, 0.2],
        col,
        6,
      );
    ball([f[0] + 0.12, f[1], f[2]], [0.1, 0.11, 0.11], GOLD, 5);
  } else if (id === 'pirate') {
    if (i % 2) {
      ball([0, 0.38, 0.05], [1.0, 0.78, 1.02], RED, 9);
      for (let k = 0; k < 6; k++)
        ball([Math.sin(k * 1.05) * 0.86, 0.62, Math.cos(k * 1.05) * 0.88], [0.1, 0.1, 0.1], WHITE, 4);
      ball([0.95, 0.25, 0.3], [0.2, 0.2, 0.2], RED, 5);
      s.tube(P(1, 0.2, 0.35), P(1.35, -0.4, 0.6), r * 0.16, r * 0.06, 5, RED);
    } else {
      const bl = [34, 34, 44];
      const e = [
        [0, 0.62, -1.75],
        [1.62, 0.62, 0.95],
        [-1.62, 0.62, 0.95],
      ].map(([a, b, c]) => P(a, b, c));
      const t = [
        [0, 1.55, -1.0],
        [1.05, 1.5, 0.62],
        [-1.05, 1.5, 0.62],
      ].map(([a, b, c]) => P(a, b, c));
      s.cone(...P(0, 0.4, 0), r * 0.98, r * 0.8, r * 0.9, 10, bl); // three-cornered hat, gold along the edges
      for (let k = 0; k < 3; k++) {
        const a = e[k];
        const b = e[(k + 1) % 3];
        const m = t[k];
        const n = t[(k + 1) % 3];
        two(a, b, n, bl);
        two(a, n, m, shade(bl, 1.5));
        s.tube(m, n, r * 0.07, r * 0.07, 4, GOLD);
        s.tube(a, b, r * 0.06, r * 0.06, 4, GOLD);
      }
      ball([0, 1.12, -1.28], [0.22, 0.24, 0.1], WHITE, 6);
    }
    ball([-0.36, 0.0, -0.92], [0.27, 0.26, 0.12], INK, 7);
    s.tube(P(-0.5, 0.15, -0.9), P(0.8, 0.62, -0.45), r * 0.05, r * 0.05, 4, INK); // eyepatch
  } else if (id === 'toga') {
    for (let k = 0; k < 11; k++)
      for (const u of [0, 1]) {
        const a = 0.35 + k * 0.56;
        const b = P(Math.sin(a) * -1.0, 0.42 + u * 0.05, Math.cos(a + Math.PI) * 1.0);
        const t = P(Math.sin(a + 0.34) * -1.2, 0.42 + (u ? 0.42 : -0.1), Math.cos(a + 0.34 + Math.PI) * 1.2);
        s.tube(b, t, r * 0.13, r * 0.03, 4, k % 3 ? [122, 168, 70] : [226, 186, 66]);
      }
  } else if (id === 'july4') {
    s.cone(...P(0, 0.5, 0), r * 1.6, r * 1.6, r * 0.1, 12, WHITE);
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * TAU;
      const b = ((k + 1) / 12) * TAU;
      const f = (t: number, h: number, w: number) => P(Math.sin(t) * w, h, Math.cos(t) * w);
      s.quad(f(a, 0.58, 0.95), f(b, 0.58, 0.95), f(b, 1.02, 0.97), f(a, 1.02, 0.97), [44, 74, 160]);
      s.quad(f(a, 1.02, 0.97), f(b, 1.02, 0.97), f(b, 2.05, 1.08), f(a, 2.05, 1.08), k % 2 ? RED : WHITE);
      s.tri(f(a, 2.05, 1.08), f(b, 2.05, 1.08), P(0, 2.05, 0), WHITE);
      if (k % 2) ball([Math.sin(a) * 0.98, 0.8, Math.cos(a) * 0.98], [0.11, 0.11, 0.11], WHITE, 4);
    }
  } else if (id === 'halloween') {
    if (i % 3 === 1) {
      const o = [240, 124, 30];
      for (let k = 0; k < 8; k++)
        ball(
          [Math.sin((k * TAU) / 8) * 0.45, 0.12, Math.cos((k * TAU) / 8) * 0.45],
          [0.85, 1.12, 0.85],
          k % 2 ? o : shade(o, 0.9),
          8,
        );
      s.tube(P(0, 1.1, 0), P(0.15, 1.6, 0.1), r * 0.16, r * 0.1, 5, [96, 120, 50]);
      for (const k of [1, -1])
        (s.tri(P(k * 0.2, 0.08, -1.36), P(k * 0.62, 0.08, -1.24), P(k * 0.4, 0.5, -1.32), [255, 236, 120]),
          s.tri(P(k * 0.4, 0.5, -1.32), P(k * 0.62, 0.08, -1.24), P(k * 0.2, 0.08, -1.36), [255, 236, 120]));
      two(P(-0.55, -0.32, -1.28), P(0.55, -0.32, -1.28), P(0, -0.66, -1.3), [255, 236, 120]);
    } else {
      const v = i % 2 ? [92, 56, 140] : [40, 36, 52];
      s.cone(...P(0, 0.46, 0), r * 1.85, r * 1.7, r * 0.1, 12, v);
      s.cone(...P(0, 0.54, 0), r * 0.98, r * 0.5, r * 1.1, 9, v);
      s.tube(P(0, 1.6, 0), P(0.35, 2.5, 0.3), r * 0.5, r * 0.04, 7, v);
      s.cone(...P(0, 0.56, 0), r * 1.01, r * 0.93, r * 0.24, 9, [244, 130, 34]);
      ball([0, 0.7, -0.98], [0.18, 0.15, 0.06], GOLD, 5);
    }
  } else if (id === 'holiday') {
    ball([0, 0.42, 0.02], [1.0, 0.55, 1.0], RED, 9);
    s.tube(P(0, 0.6, 0.05), P(0.25, 1.55, 0.3), r * 0.85, r * 0.4, 8, RED);
    s.tube(P(0.25, 1.5, 0.3), P(0.95, 1.3, 0.7), r * 0.4, r * 0.16, 7, RED);
    ball([1.05, 1.15, 0.75], [0.3, 0.3, 0.3], WHITE, 7);
    for (let k = 0; k < 9; k++)
      ball([Math.sin((k * TAU) / 9) * 0.92, 0.36, Math.cos((k * TAU) / 9) * 0.95], [0.34, 0.22, 0.34], WHITE, 5);
  } else if (id === 'newyear') {
    const col = pickOf(
      [
        [232, 70, 130],
        [60, 190, 210],
        [246, 190, 52],
        [130, 100, 230],
      ],
      i,
    );
    for (let k = 0; k < 4; k++)
      s.cone(...P(0, 0.62 + k * 0.42, 0), r * (0.82 - k * 0.2), r * (0.62 - k * 0.2), r * 0.42, 9, k % 2 ? WHITE : col);
    ball([0, 2.35, 0], [0.26, 0.26, 0.26], GOLD, 6);
  }
}
// Clothes for a crew member: [jacket, vest, shorts], or null to keep their own.
const wear = (id: NightId, i: number, you: boolean | undefined, color: Colour) =>
  (
    ({
      tropical: [
        pickOf(
          [
            [255, 120, 90],
            [40, 180, 190],
            [250, 196, 60],
            [236, 90, 150],
            [120, 200, 90],
          ],
          i,
        ),
        null,
        pickOf(
          [
            [250, 226, 160],
            [60, 120, 170],
          ],
          i,
        ),
      ],
      pirate: [i % 2 ? WHITE : [120, 40, 44], i % 2 ? [90, 52, 40] : [46, 44, 58], [88, 66, 50]],
      toga: [WHITE, [246, 240, 224], WHITE],
      july4: [i % 2 ? WHITE : [48, 80, 170], i % 2 ? RED : WHITE, [48, 80, 170]],
      halloween: [i % 2 ? [244, 130, 34] : [60, 48, 84], i % 2 ? [50, 44, 62] : [128, 78, 180], [40, 38, 50]],
      holiday: [i % 2 ? [36, 130, 74] : RED, i % 2 ? [36, 130, 74] : RED, i % 2 ? RED : [40, 40, 48]],
      newyear: [[40, 42, 58], i % 2 ? [246, 240, 230] : GOLD, [40, 42, 58]],
    }) as Partial<Record<NightId, (Colour | null)[]>>
  )[id] || null;
// Extras worn round the neck or over the shoulder, on a seated or standing body whose neck is at x, y, z
function trim(
  s: Solid,
  id: NightId,
  x: number,
  y: number,
  z: number,
  yaw: number,
  r: number,
  i: number,
  color: Colour,
) {
  const c = Math.cos(yaw);
  const q = Math.sin(yaw);
  const P = (a: number, b: number, e: number): Vec3 => [x + (a * c + e * q) * r, y + b * r, z + (-a * q + e * c) * r];
  if (id === 'tropical')
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU;
      const f = Math.max(0, -Math.cos(a));
      s.ball(
        ...P(Math.sin(a) * 1.25, -0.1 - f * 1.5, Math.cos(a) * 1.15 - f * 0.35),
        r * 0.26,
        r * 0.24,
        r * 0.26,
        pickOf(LEI, k % 2 ? i : i + 2),
        5,
      );
    }
  if (id === 'toga') {
    s.tube(P(1.4, 0.1, -0.1), P(-1.0, -3.2, -0.55), r * 0.75, r * 0.95, 7, [255, 252, 244]);
    s.tube(P(1.55, 0.3, -0.2), P(-0.85, -3.0, -1.05), r * 0.18, r * 0.18, 5, shade(color, 0.9));
  }
  if (id === 'newyear' && i % 2) {
    for (const k of [1, -1])
      (s.tri(P(0, -0.25, -1.45), P(k * 0.55, 0, -1.4), P(k * 0.55, -0.5, -1.4), RED),
        s.tri(P(k * 0.55, -0.5, -1.4), P(k * 0.55, 0, -1.4), P(0, -0.25, -1.45), RED));
  }
  if (id === 'holiday')
    for (let k = 0; k < 8; k++)
      s.ball(
        ...P(Math.sin((k * TAU) / 8) * 1.1, -0.25, Math.cos((k * TAU) / 8) * 1.1),
        r * 0.32,
        r * 0.28,
        r * 0.32,
        i % 2 ? RED : WHITE,
        5,
      );
}

// Sail art. The canvas is one sail wide and high: the mast is the left edge, the boom is the bottom.
const css = (c: Colour) => `rgb(${c.map((v: number) => v | 0).join()})`;
function skull(g: CanvasRenderingContext2D, x: number, y: number, k: number, col: string, eye: string) {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.strokeStyle = col;
  g.lineWidth = 13;
  g.lineCap = 'round';
  for (const m of [1, -1]) {
    g.beginPath();
    g.moveTo(-62 * m, 34);
    g.lineTo(62 * m, 92);
    g.stroke();
    g.fillStyle = col;
    for (const [a, b] of [
      [-66 * m, 27],
      [-69 * m, 40],
      [66 * m, 86],
      [69 * m, 98],
    ]) {
      g.beginPath();
      g.arc(a, b, 10, 0, 7);
      g.fill();
    }
  }
  g.fillStyle = col;
  g.beginPath();
  g.ellipse(0, -8, 50, 47, 0, 0, 7);
  g.fill();
  g.beginPath();
  g.roundRect(-28, 18, 56, 36, 9);
  g.fill();
  g.fillStyle = eye;
  for (const m of [1, -1]) {
    g.beginPath();
    g.ellipse(m * 20, -4, 13, 15, 0, 0, 7);
    g.fill();
  }
  g.beginPath();
  g.moveTo(0, 10);
  g.lineTo(-7, 24);
  g.lineTo(7, 24);
  g.fill();
  for (const m of [-10, 0, 10]) g.fillRect(m - 1.5, 36, 3, 18);
  g.restore();
}
const star = (g: CanvasRenderingContext2D, x: number, y: number, r: number, n = 5, k = 0.42) => {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (i * Math.PI) / n - Math.PI / 2;
    const q = i % 2 ? r * k : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.fill();
};
function sailArt(id: NightId, color: Colour, jib: boolean, i: number) {
  const c = document.createElement('canvas');
  const W = 256;
  const H = 512;
  const C = css(color);
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const fill = (v: string, x = 0, y = 0, w = W, h = H) => {
    g.fillStyle = v;
    g.fillRect(x, y, w, h);
  };
  const band = (y: number) => fill(C, 0, y, W, 46);
  const R = rng(i * 77 + 5);
  if (id === 'pirate') {
    fill('#26262f');
    if (!jib) {
      band(118);
      skull(g, 92, 316, 1.12, '#f4efe2', '#26262f');
    } else fill(C, 0, 380, W, 40);
  }
  if (id === 'tropical') {
    const s = g.createLinearGradient(0, 0, 0, H);
    s.addColorStop(0, '#ff8f6b');
    s.addColorStop(0.5, '#ffc163');
    s.addColorStop(1, '#ffe9a8');
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    if (!jib) {
      g.fillStyle = '#ff5f6d';
      g.beginPath();
      g.arc(104, 330, 62, 0, 7);
      g.fill();
      for (const y of [330, 346, 362, 378]) fill('#ffd584', 30, y, 160, 5 + (y - 330) / 8);
      fill('#1fa6a8', 0, 396, W, H);
      g.fillStyle = '#eafff6';
      for (let x = -20; x < W; x += 44) {
        g.beginPath();
        g.arc(x + 22, 400, 22, Math.PI, 0);
        g.lineWidth = 7;
        g.strokeStyle = '#eafff6';
        g.stroke();
      }
      band(118);
      g.strokeStyle = '#1d4a45';
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(44, 420);
      g.quadraticCurveTo(40, 330, 66, 262);
      g.stroke();
      for (let a = 0; a < 6; a++) {
        g.lineWidth = 9;
        g.beginPath();
        g.moveTo(66, 262);
        const t = -2.9 + a * 0.58;
        g.quadraticCurveTo(
          66 + Math.cos(t) * 44,
          262 + Math.sin(t) * 44 - 8,
          66 + Math.cos(t) * 74,
          262 + Math.sin(t) * 40 + 22,
        );
        g.stroke();
      }
    } else
      for (const [x, y] of [
        [80, 400],
        [150, 470],
        [50, 300],
        [30, 470],
        [40, 200],
      ]) {
        g.fillStyle = '#ff4f86';
        for (let a = 0; a < 5; a++) {
          g.beginPath();
          g.ellipse(x + Math.cos(a * 1.257) * 16, y + Math.sin(a * 1.257) * 16, 15, 11, a * 1.257, 0, 7);
          g.fill();
        }
        g.fillStyle = '#ffe36b';
        g.beginPath();
        g.arc(x, y, 7, 0, 7);
        g.fill();
      }
  }
  if (id === 'toga') {
    fill('#fbf6e8');
    const key = (y: number) => {
      g.strokeStyle = C;
      g.lineWidth = 9;
      for (let x = -10; x < W; x += 54) {
        g.beginPath();
        g.moveTo(x, y + 40);
        g.lineTo(x, y);
        g.lineTo(x + 40, y);
        g.lineTo(x + 40, y + 28);
        g.lineTo(x + 20, y + 28);
        g.lineTo(x + 20, y + 15);
        g.stroke();
      }
      fill(C, 0, y - 16, W, 7);
      fill(C, 0, y + 46, W, 7);
    };
    key(jib ? 430 : 440);
    if (!jib) {
      band(118);
      g.strokeStyle = '#c99a2e';
      g.fillStyle = '#c99a2e';
      g.lineWidth = 6;
      g.beginPath();
      g.arc(100, 310, 58, -1.1, 4.25);
      g.stroke();
      for (let a = -1; a < 4.2; a += 0.33)
        for (const k of [44, 73]) {
          g.beginPath();
          g.ellipse(100 + Math.cos(a) * k, 310 + Math.sin(a) * k, 14, 6, a + (k > 60 ? 0.6 : 2.4), 0, 7);
          g.fill();
        }
    }
  }
  if (id === 'july4') {
    for (let y = 0, k = 0; y < H; y += 40, k++) fill(k % 2 ? '#fdf8ee' : '#d63a3a', 0, y, W, 40);
    if (!jib) {
      fill('#2b4a9c', 0, 270, 150, 242);
      g.fillStyle = '#fff';
      for (let a = 0; a < 5; a++) for (let b = 0; b < 3; b++) star(g, 28 + b * 47, 300 + a * 46, 15);
      fill('#fdf8ee', 0, 108, W, 66);
      band(118);
    } else {
      fill('#2b4a9c', 0, 400, W, 112);
      g.fillStyle = '#fff';
      for (let b = 0; b < 5; b++) star(g, 26 + b * 50, 456, 18);
    }
  }
  if (id === 'halloween') {
    fill(i % 2 ? '#2c2438' : '#ee7f26');
    const f = i % 2 ? '#ee7f26' : '#241c2e';
    if (!jib) {
      band(118);
      g.fillStyle = f;
      for (const m of [50, 140]) {
        g.beginPath();
        g.moveTo(m - 28, 320);
        g.lineTo(m + 28, 320);
        g.lineTo(m, 268);
        g.fill();
      }
      g.beginPath();
      g.moveTo(16, 356);
      g.quadraticCurveTo(96, 400, 184, 356);
      g.quadraticCurveTo(160, 452, 96, 452);
      g.quadraticCurveTo(30, 452, 16, 356);
      g.fill();
      fill(i % 2 ? '#2c2438' : '#ee7f26', 62, 366, 24, 28);
      fill(i % 2 ? '#2c2438' : '#ee7f26', 112, 424, 24, 30);
    } else fill(C, 0, 380, W, 40);
  }
  if (id === 'holiday') {
    fill('#fbfaf4');
    g.save();
    g.lineWidth = 34;
    g.strokeStyle = i % 2 ? '#2f8f57' : '#d23b38';
    for (let y = -200; y < 800; y += 92) {
      g.beginPath();
      g.moveTo(-10, y);
      g.lineTo(W + 10, y - 150);
      g.stroke();
    }
    g.restore();
    if (!jib) {
      fill('#fbfaf4', 0, 108, W, 66);
      band(118);
      g.fillStyle = '#fbfaf4';
      g.beginPath();
      g.arc(98, 330, 74, 0, 7);
      g.fill();
      g.strokeStyle = '#4a93c9';
      g.lineWidth = 9;
      g.lineCap = 'round';
      for (let a = 0; a < 6; a++) {
        g.save();
        g.translate(98, 330);
        g.rotate((a * Math.PI) / 3);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -58);
        g.moveTo(-16, -52);
        g.lineTo(0, -36);
        g.lineTo(16, -52);
        g.stroke();
        g.restore();
      }
    }
  }
  if (id === 'newyear') {
    const s = g.createLinearGradient(0, 0, 0, H);
    s.addColorStop(0, '#10142e');
    s.addColorStop(1, '#3a2f6e');
    g.fillStyle = s;
    g.fillRect(0, 0, W, H);
    for (let k = 0; k < 90; k++) {
      g.fillStyle = ['#ffd45c', '#ff7fae', '#7fe3f0', '#fff'][k % 4];
      g.save();
      g.translate(R() * W, R() * H);
      g.rotate(R() * 6);
      g.fillRect(-4, -2.5, 8, 5);
      g.restore();
    }
    if (!jib) {
      band(118);
      g.strokeStyle = '#ffd45c';
      g.lineCap = 'round';
      g.lineWidth = 6;
      for (let a = 0; a < 16; a++) {
        const t = (a * TAU) / 16;
        const u = a % 2 ? 46 : 74;
        g.beginPath();
        g.moveTo(98 + Math.cos(t) * 18, 320 + Math.sin(t) * 18);
        g.lineTo(98 + Math.cos(t) * u, 320 + Math.sin(t) * u);
        g.stroke();
      }
    }
  }
  return c;
}
// The top of your duck spinnaker gets a hat too. u runs -1 to 1 across, v runs 0 to 1 down. Returns a colour, or null to leave the duck as it is.
const crest = (id: NightId, u: number, v: number): Colour | null => {
  if (id === 'pirate') {
    if (Math.hypot((u + 0.36) / 0.23, (v - 0.36) / 0.115) < 1) return [34, 32, 40];
    if (Math.abs(v - 0.29 - (u + 0.36) * -0.1) < 0.014) return [34, 32, 40];
    if (v < 0.215)
      return Math.hypot(((u * 5.01 + 9) % 1) - 0.5, ((v * 13) % 1) - 0.5) < 0.27 ? [255, 246, 236] : [216, 44, 38];
  }
  if (v > 0.235) return null;
  const w = v > 0.195;
  const k = Math.floor((u + 1) * 7);
  const colours: Partial<Record<NightId, Colour | null>> = {
    tropical: w ? pickOf(LEI, k) : null,
    toga: v > 0.15 ? (k % 2 ? [122, 168, 70] : [214, 178, 62]) : null,
    july4:
      v > 0.15
        ? Math.hypot(((u * 4 + 8) % 1) - 0.5, (v - 0.19) * 11) < 0.3
          ? WHITE
          : [44, 74, 160]
        : k % 2
          ? RED
          : WHITE,
    halloween: w ? [244, 130, 34] : [52, 40, 72],
    holiday: w ? WHITE : RED,
    newyear: Math.floor(v * 26) % 2 ? GOLD : [80, 60, 170],
  };
  return colours[id] || null;
};

/** What scene.ts hands over, on top of the usual tools. */
interface WorldTools extends Stage {
  root: pc.Entity;
  /** Lit from both sides: sails, wings. */
  cloth: pc.StandardMaterial;
  /** Rings under Neptune, and the beam over treasure and presents. */
  haloMat: pc.Material;
  /** Where a cannonball will land. */
  ringMat: pc.Material;
  gleam: pc.Material;
  water: pc.Material;
  /** The visitor asked for less movement. */
  calm: boolean;
  /** Where the camera is. */
  /** A firework went off this far away. */
  boom: (metres: number) => void;
  /** Lights up the sky and the shore. */
  flash: (colour: Tint, k: number) => void;
}
interface VisitorTools extends WorldTools {
  home: pc.Entity;
  put: (solid: Solid, m: pc.Material, parent?: pc.Entity) => Model;
  glow: (x: number, y: number, z: number, r: number, col: Colour, n?: number) => void;
  /** Called with each camera's place before it draws, for things that look different from each. */
  views: ((eye: number[]) => void)[];
}
interface Burst {
  e: Model;
  /** Seconds since it went off. Negative while the rocket climbs. */
  t: number;
  x: number;
  y: number;
  z: number;
  col: Tint;
  big: number;
  bang: boolean;
}

// Everything that lives in the world for one night. ctx comes from scene.ts. Returns { draw, end }.
function world(night: Night, ctx: WorldTools) {
  const { dev, add, root: top, Solid, paint, bright, cloth, shader, water, calm, boom } = ctx;
  const id = night.id;
  const home = new pc.Entity();
  top.addChild(home);
  const R = rng(41);
  const extra: { destroy(): void }[] = [];
  const at = (a: number, out: number) => {
    const x = Math.cos(a);
    const z = Math.sin(a);
    const r = shore(x * 100, 10 + z * 100) + out;
    return [x * r, 10 + z * r];
  };
  const GAP = [-2.36, -0.8, -0.27];
  const open = (a: number) => GAP.some(g => Math.abs(wrap(a - g)) < 0.13);
  const face = (a: number) => -a + Math.PI / 2;
  const put = (solid: Solid, m: pc.Material, parent = home) => add(new pc.MeshInstance(solid.mesh(dev), m), parent);
  const s = Solid();
  const lit = Solid();
  let anyLit = false;
  const glow = (x: number, y: number, z: number, r: number, col: Colour, n = 6) => {
    anyLit = true;
    lit.ball(x, y, z, r, r, r, col, n);
  };
  const each = (n: number, f: (angle: number, i: number) => void) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + R() * 0.6) / n) * TAU;
      if (!open(a)) f(a, i);
    }
  };

  if (id === 'tropical') {
    each(96, (a, i) => {
      const [x, z] = at(a, 3 + R() * 16);
      const h = 10 + R() * 9;
      const lean = R() * TAU;
      const dx = Math.sin(lean) * h * 0.22;
      const dz = Math.cos(lean) * h * 0.22;
      let p = [x, 1, z];
      for (let k = 1; k < 6; k++) {
        const u = k / 5;
        const q = [x + dx * u * u, 1 + h * u, z + dz * u * u];
        s.tube(p, q, 0.55 - u * 0.22, 0.5 - u * 0.22, 6, k % 2 ? [158, 116, 78] : [138, 98, 66]);
        p = q;
      }
      for (let k = 0; k < 9; k++) {
        const t = (k / 9) * TAU + a;
        const l = 5 + R() * 1.6;
        const up = 1.1 + R() * 1.1;
        const col = k % 2 ? [58, 142, 78] : [42, 118, 72];
        const f = (u: number, w: number): Vec3 => {
          const o = l * u;
          const y = p[1] + up * Math.sin(u * 2.2) - u * u * 3.4;
          return [
            p[0] + Math.sin(t) * o + Math.cos(t) * w,
            y - Math.abs(w) * 0.5,
            p[2] + Math.cos(t) * o - Math.sin(t) * w,
          ];
        };
        for (let j = 0; j < 4; j++) {
          const u = j / 4;
          const v = (j + 1) / 4;
          const w0 = 0.95 * Math.sin((u * 0.85 + 0.12) * Math.PI);
          const w1 = 0.95 * Math.sin((v * 0.85 + 0.12) * Math.PI);
          for (const m of [1, -1]) {
            s.quad(f(u, 0), f(v, 0), f(v, w1 * m), f(u, w0 * m), col);
            s.quad(f(u, w0 * m), f(v, w1 * m), f(v, 0), f(u, 0), col);
          }
        }
      }
      for (let k = 0; k < 3; k++)
        s.ball(
          p[0] + Math.sin(k * 2.1) * 0.55,
          p[1] - 0.4,
          p[2] + Math.cos(k * 2.1) * 0.55,
          0.38,
          0.42,
          0.38,
          [116, 78, 48],
          6,
        );
    });
    each(60, (a: number) => {
      const [x, z] = at(a, 1.4);
      s.cone(x, 0.5, z, 0.12, 0.2, 3.6, 5, [130, 92, 56]);
      s.cone(x, 4, z, 0.22, 0.42, 0.7, 6, [96, 66, 42]);
      glow(x, 5.1, z, 0.5, [255, 170, 60]);
      glow(x, 5.7, z, 0.28, [255, 226, 120]);
    });
  }
  if (id === 'pirate') {
    {
      const b = [214, 206, 186];
      const d = [30, 30, 42];
      const a = 3.0;
      const [x, z] = at(a, -3);
      const k = 1.15;
      const f = Math.atan2(-x, -(z - 10));
      const c = Math.cos(f);
      const q = Math.sin(f);
      const P = (u: number, y: number, w: number): Vec3 => [x + (u * c + w * q) * k, y * k, z + (-u * q + w * c) * k];
      const B = (p: Vec3, r: Vec, col: Colour, n = 10) => s.ball(...P(...p), r[0] * k, r[1] * k, r[2] * k, col, n); // Skull Rock, looking at the lake
      B([0, 13, 0], [12, 11.5, 11], b, 14);
      B([0, 4.2, 5], [8, 5.5, 6], shade(b, 0.92), 12);
      for (const m of [1, -1]) {
        B([m * 4.5, 12, 9], [3.2, 3.6, 2.6], d, 10);
        B([m * 8.4, 7.2, 5], [3, 3, 3.6], b, 8);
        const e = P(m * 4.5, 11.8, 11.1);
        glow(...e, 1.0, [255, 150, 50], 8);
      }
      B([0, 8.4, 10.6], [1.4, 2, 1.4], d, 7);
      for (let i = -3; i < 4; i++) {
        const p = P(i * 1.9, 1.6, 10.4 - i * i * 0.28);
        s.box(p[0], p[1], p[2], 1.6 * k, 3.2 * k, 1 * k, f, shade(b, 1.08));
      }
      for (let i = 0; i < 16; i++) {
        const t = (i / 16) * TAU;
        const r = 12 + R() * 6;
        B(
          [Math.sin(t) * r, 0, Math.cos(t) * r * 0.9],
          [3 + R() * 2.4, 2 + R() * 2.6, 3 + R() * 2],
          [92 + R() * 16, 92, 98],
          7,
        );
      }
    }
    each(84, (a, i) => {
      const [x, z] = at(a, 1.4);
      s.cone(x, 0.5, z, 0.09, 0.09, 3.4, 5, [70, 56, 46]);
      glow(x, 4.1, z, 0.42, [255, 186, 90]);
      if (i % 7 === 0) {
        const [X, Z] = at(a, 5);
        s.cone(X, 1, Z, 0.16, 0.12, 13, 5, [92, 72, 56]);
        const f = face(a);
        const c = Math.cos(f);
        const q = Math.sin(f);
        s.box(X + 2.5 * c, 10.4, Z - 2.5 * q, 5, 3.4, 0.12, f, [30, 30, 38]);
        for (const m of [-0.12, 0.12]) {
          const o = m * 1;
          s.ball(X + 2.5 * c + q * o, 12.4, Z - 2.5 * q + c * o, 0.75, 0.7, 0.12, WHITE, 7);
        }
      }
    });
  }
  if (id === 'toga') {
    const marble = [244, 236, 220];
    const col = (x: number, z: number, h: number, r: number) => {
      s.box(x, 0.8, z, r * 2.9, 0.7, r * 2.9, 0, marble);
      s.cone(x, 1.5, z, r, r * 0.84, h, 10, marble);
      s.box(x, 1.5 + h, z, r * 2.7, 0.7, r * 2.7, 0, marble);
    };
    for (const [a, k] of [
      [3.02, 1.15],
      [0.35, 1],
      [1.95, 0.9],
    ]) {
      const [x, z] = at(a, 10);
      const f = face(a);
      const c = Math.cos(f);
      const q = Math.sin(f);
      const P = (u: number, w: number) => [x + (u * c + w * q) * k, z + (-u * q + w * c) * k];
      s.box(x, 0.5, z, 34 * k, 1.4, 20 * k, f, shade(marble, 0.94));
      s.box(x, 1.9, z, 31 * k, 1, 17 * k, f, marble);
      s.box(x, 2.9, z, 18 * k, 11 * k, 8 * k, f, [214, 170, 120]);
      for (let i = 0; i < 8; i++)
        for (const w of [-7, 7]) {
          const p = P(-13.3 + i * 3.8, w);
          s.cone(p[0], 2.9, p[1], 1.0 * k, 0.84 * k, 11 * k, 10, marble);
        }
      s.box(x, 2.9 + 11 * k, z, 31 * k, 2 * k, 17 * k, f, marble, 5 * k, [226, 214, 194]);
    }
    each(44, (a, i) => {
      const [x, z] = at(a, 3);
      if (i % 3 === 0) {
        col(x, z, 7 + R() * 2, 0.8);
        s.ball(x, 10.6, z, 1, 1.1, 1, i % 2 ? GOLD : marble, 8);
      } else if (i % 3 === 1) {
        const t = 8 + R() * 6;
        s.cone(x, 1, z, 0.3, 0.3, 1.4, 5, [96, 74, 54]);
        s.ball(x, 1.5 + t * 0.5, z, t * 0.14, t * 0.55, t * 0.14, [58, 96, 62], 8);
      } else {
        s.cone(x, 1, z, 0.5, 0.9, 2.4, 8, marble);
        glow(x, 3.9, z, 0.7, [255, 170, 60]);
      }
    });
  }
  if (id === 'july4') {
    each(72, (a, i) => {
      const [x, z] = at(a, 1.8);
      const b = a + TAU / 72;
      const [X, Z] = at(b, 1.8);
      s.cone(x, 0.5, z, 0.1, 0.08, 5.4, 5, WHITE);
      glow(x, 6.1, z, 0.28, [255, 240, 200]);
      if (!open(b))
        for (let k = 0; k < 6; k++) {
          const u = (k + 0.5) / 6;
          const y = 5.6 - Math.sin(u * Math.PI) * 1.6;
          const p = [x + (X - x) * u, y, z + (Z - z) * u];
          const dx = (X - x) / 14;
          const dz = (Z - z) / 14;
          const cc = [RED, WHITE, [52, 88, 190]][k % 3];
          s.tri([p[0] - dx, y, p[2] - dz], [p[0] + dx, y, p[2] + dz], [p[0], y - 1.5, p[2]], cc);
          s.tri([p[0], y - 1.5, p[2]], [p[0] + dx, y, p[2] + dz], [p[0] - dx, y, p[2] - dz], cc);
        }
    });
    {
      const x = -34;
      const z = -226;
      s.box(x, 0, z, 30, 1.6, 12, 0, [70, 74, 84]);
      for (let i = 0; i < 8; i++)
        for (const k of [-2.5, 2.5]) s.cone(x - 11 + i * 3.1, 1.6, z + k, 0.7, 0.7, 2.2, 7, [44, 46, 56]);
      s.box(x + 11, 1.6, z, 4, 4, 5, 0, WHITE);
      glow(x - 14, 2.6, z + 5, 0.4, [255, 80, 60]);
      glow(x + 14, 2.6, z + 5, 0.4, [255, 80, 60]);
    }
  }
  if (id === 'halloween') {
    const pumpkin = (x: number, y: number, z: number, r: number, yaw: number, open2: number) => {
      const o = [240, 122, 28];
      for (let k = 0; k < 10; k++) {
        const t = (k / 10) * TAU;
        s.ball(
          x + Math.sin(t) * r * 0.42,
          y + r * 0.8,
          z + Math.cos(t) * r * 0.42,
          r * 0.62,
          r * 0.82,
          r * 0.62,
          k % 2 ? o : shade(o, 0.88),
          8,
        );
      }
      s.tube([x, y + r * 1.5, z], [x + r * 0.2, y + r * 2.05, z], r * 0.16, r * 0.1, 5, [92, 116, 50]);
      for (let m = 0; m < open2; m++) {
        const f = yaw + (m * TAU) / open2;
        const F = (u: number, v: number, d = 1.05): Vec3 => {
          const w = Math.sqrt(Math.max(0.1, 1 - u * u * 0.55 - (v - 0.8) ** 2 * 0.6)) * r * d;
          return [x + Math.cos(f) * u * r + Math.sin(f) * w, y + v * r, z - Math.sin(f) * u * r + Math.cos(f) * w];
        };
        const t = (a: [u: number, v: number], b: [u: number, v: number], c: [u: number, v: number]) => {
          anyLit = true;
          const col = [255, 214, 84];
          lit.tri(F(...a), F(...b), F(...c), col);
        };
        for (const k of [1, -1]) t([k * 0.14, 0.92], [k * 0.5, 0.92], [k * 0.32, 1.26]);
        t([-0.08, 0.72], [0.08, 0.72], [0, 0.86]);
        for (let i = 0; i < 4; i++) {
          const u = -0.48 + i * 0.24;
          t(
            [u, 0.62 - (i % 3 ? 0.08 : 0)],
            [u + 0.24, 0.62 - (i % 3 === 2 || i === 3 ? 0 : 0.08)],
            [u + 0.12, 0.34 + (i % 3 ? 0 : 0.1)],
          );
          t([u + 0.02, 0.5], [u + 0.12, 0.36], [u + 0.22, 0.5]);
        }
      }
    };
    for (const m of COURSE.marks) pumpkin(m.x, -0.3, m.z, 2.1, 0.3, 3);
    each(64, (a, i) => {
      const [x, z] = at(a, 2 + R() * 3);
      if (i % 2) pumpkin(x, 1.2, z, 1.3 + R() * 1.7, Math.atan2(-x, 10 - z), 1);
      else if (i % 4) {
        const [X, Z] = at(a, 7 + R() * 6);
        const tr = (p: Vec, d: Vec, l: number, w: number, n: number) => {
          const q = p.map((v: number, k: number) => v + d[k] * l);
          s.tube(p, q, w, w * 0.6, 5, [66, 54, 62]);
          if (n)
            for (let k = 0; k < 3; k++) {
              const t = k * 2.1 + R() * 2;
              tr(q, [Math.sin(t) * 0.75, 0.6 + R() * 0.3, Math.cos(t) * 0.75], l * 0.68, w * 0.55, n - 1);
            }
        };
        tr([X, 1, Z], [0, 1, 0], 5 + R() * 2, 0.55, 3);
      } else {
        const f = face(a);
        s.box(x, 1, z, 2, 2.6, 0.5, f, [122, 126, 136]);
        s.ball(x, 3.6, z, 1, 0.9, 0.3, [122, 126, 136], 8);
      }
    });
  }
  if (id === 'holiday') {
    each(110, (a, i) => {
      const [x, z] = at(a, 4 + R() * 15);
      if (i % 9 === 4) {
        const f = Math.atan2(-x, 10 - z);
        const n = [Math.sin(f), Math.cos(f)];
        for (const [y, r] of [
          [2, 1.5],
          [4.2, 1.1],
          [5.8, 0.8],
        ])
          s.ball(x, y, z, r, r, r, WHITE, 9);
        s.cone(x + n[0] * 0.7, 5.8, z + n[1] * 0.7, 0.2, 0, 0.2, 5, [244, 130, 34]);
        s.tube(
          [x + n[0] * 0.7, 5.8, z + n[1] * 0.7],
          [x + n[0] * 1.7, 5.7, z + n[1] * 1.7],
          0.16,
          0.03,
          5,
          [244, 130, 34],
        );
        s.cone(x, 6.3, z, 1.1, 1.1, 0.15, 9, INK);
        s.cone(x, 6.4, z, 0.7, 0.7, 1.1, 9, INK);
        s.cone(x, 4.9, z, 1.0, 0.9, 0.4, 9, RED);
        return;
      }
      const h = 9 + R() * 8;
      for (let k = 0; k < 4; k++) {
        const y = 1.6 + h * k * 0.2;
        const r = h * (0.3 - k * 0.06);
        s.cone(x, y, z, r, r * 0.25, h * 0.32, 8, [44, 100 + k * 8, 70]);
        s.cone(x, y + h * 0.17, z, r * 0.62, r * 0.25, h * 0.155, 8, [236, 242, 250]);
        for (let j = 0; j < 6; j++) {
          const t = (j / 6) * TAU + k;
          glow(
            x + Math.sin(t) * r * 0.96,
            y + 0.25,
            z + Math.cos(t) * r * 0.96,
            0.27,
            pickOf(LIGHTS.holiday!, j + k),
            4,
          );
        }
      }
      glow(x, 1.8 + h * 0.93, z, 0.62, [255, 226, 110], 5);
    });
  }
  if (id === 'newyear') {
    each(120, (a, i) => {
      const [x, z] = at(a, 1.6);
      s.cone(x, 0.5, z, 0.07, 0.07, 3, 4, [60, 62, 76]);
      glow(
        x,
        3.8,
        z,
        0.34,
        pickOf(
          [
            [255, 226, 150],
            [255, 150, 190],
            [140, 226, 255],
          ],
          i,
        ),
        5,
      );
    });
  }

  // Something on top of each buoy, so it matches the night. The buoys stay orange on every night.
  if (id !== 'halloween')
    for (const m of COURSE.marks) {
      const [x, z, y] = [m.x, m.z, 3.4];
      if (id === 'tropical')
        for (let k = 0; k < 9; k++) {
          const t = (k / 9) * TAU;
          const o = k % 2 ? 0.9 : 1.5;
          const a = [x + Math.sin(t) * 0.3, y - 0.5, z + Math.cos(t) * 0.3];
          const b = [x + Math.sin(t) * o, y + 1.9 - o * 0.5, z + Math.cos(t) * o];
          s.tube(a, b, 0.28, 0.03, 5, k % 2 ? [64, 156, 84] : [44, 122, 72]);
        }
      if (id === 'pirate') {
        s.cone(x, y - 0.3, z, 0.08, 0.06, 4, 5, [90, 74, 60]);
        s.box(x + 1.1, y + 2.1, z, 2.2, 1.5, 0.06, 0, [28, 28, 36]);
        for (const k of [-0.06, 0.06]) {
          s.ball(x + 1.1, y + 2.95, z + k, 0.4, 0.38, 0.05, WHITE, 7);
          s.box(x + 1.1, y + 2.35, z + k, 1.1, 0.14, 0.05, 0, WHITE);
        }
      }
      if (id === 'toga') hat(s, 'toga', x, y - 0.7, z, 0, 1.0);
      if (id === 'july4') hat(s, 'july4', x, y - 0.6, z, 0, 0.8);
      if (id === 'holiday') hat(s, 'holiday', x, y - 0.5, z, 0, 1.0);
      if (id === 'newyear') hat(s, 'newyear', x, y - 0.6, z, 0, 0.9);
    }
  put(s, paint);
  if (anyLit) put(lit, bright);

  // Particles that fall around the camera: snow, or confetti while the fireworks last
  let fall: { e: Model; m: pc.ShaderMaterial; kind: number; k: number } | null = null;
  const falls = ({ holiday: [900, 0], newyear: [420, 1] } as Partial<Record<NightId, [number, number]>>)[id];
  if (falls) {
    const [n, kind] = falls;
    const P: number[] = [];
    const N: number[] = [];
    const I: number[] = [];
    for (let i = 0; i < n; i++) {
      const b = [R(), R(), R()];
      const sd = R();
      [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ].forEach(c => {
        P.push(...b);
        N.push(c[0], c[1], sd);
      });
      I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    }
    const m = new pc.Mesh(dev);
    m.setPositions(P);
    m.setNormals(N);
    m.setIndices(I);
    m.update();
    const fm = shader(
      'duck-fall',
      `attribute vec3 aPosition; attribute vec3 aNormal; uniform mat4 matrix_viewProjection; uniform mat4 matrix_view; uniform vec4 uAt; uniform vec4 uFall; varying vec2 vC; varying float vS; varying float vD;
        void main() { vec3 B = vec3(70.0, 34.0, 70.0), q = aPosition * B; q.y -= uAt.w * (uFall.x + aNormal.z * 1.2); q.xz += vec2(sin(uAt.w * .8 + aNormal.z * 40.0), cos(uAt.w * .6 + aNormal.z * 70.0)) * 1.1 + uFall.yz * uAt.w; vec3 e = uAt.xyz; q = mod(q - e + B * .5, B) - B * .5 + e;
          vec3 r = vec3(matrix_view[0][0], matrix_view[1][0], matrix_view[2][0]), u = vec3(matrix_view[0][1], matrix_view[1][1], matrix_view[2][1]); float spin = uFall.w > .5 ? cos(uAt.w * 5.0 + aNormal.z * 90.0) : 1.0, k = uFall.w > .5 ? .13 : .075 + .06 * aNormal.z; vD = distance(q, e); q += (r * aNormal.x + u * aNormal.y * spin * (uFall.w > .5 ? .6 : 1.0)) * k; vC = aNormal.xy; vS = aNormal.z; gl_Position = matrix_viewProjection * vec4(q, 1.0); }`,
      `precision highp float; varying vec2 vC; varying float vS; varying float vD; uniform vec4 uFall; uniform float uShow; void main() { float a = uFall.w > .5 ? 1.0 : smoothstep(1.0, .35, length(vC)); vec3 c = uFall.w > .5 ? (vS < .25 ? vec3(1.0, .82, .32) : vS < .5 ? vec3(1.0, .45, .65) : vS < .75 ? vec3(.45, .88, .95) : vec3(1.0)) : vec3(1.0); gl_FragColor = vec4(c, a * uShow * smoothstep(36.0, 24.0, vD) * smoothstep(3.0, 7.0, vD) * .92); }`,
      { cull: pc.CULLFACE_NONE, depthWrite: false, blendType: pc.BLEND_NORMAL },
      { aPosition: pc.SEMANTIC_POSITION, aNormal: pc.SEMANTIC_NORMAL },
    );
    const e = add(new pc.MeshInstance(m, fm), home);
    e.render.meshInstances[0].cull = false;
    fall = { e, m: fm, kind, k: kind ? 0 : 1 };
    extra.push(fm);
  }

  // Fireworks: each burst is one small mesh whose sparks fly out, slow down and fall
  const bursts: Burst[] = [];
  let wait = 0;
  let flash = 0;
  const flashC = [1, 1, 1];
  if (id === 'july4' || id === 'newyear') {
    const P: number[] = [];
    const N: number[] = [];
    const I: number[] = [];
    let n = 0;
    for (let i = 0; i < 130; i++) {
      const y = 1 - (2 * (i + 0.5)) / 130;
      const r = Math.sqrt(1 - y * y);
      const t = i * 2.39996;
      const k = 0.86 + R() * 0.14;
      const sd = R();
      for (let j = 0; j < 4; j++, n++) {
        [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ].forEach(c => {
          P.push(Math.cos(t) * r * k, y * k, Math.sin(t) * r * k);
          N.push(c[0], c[1], sd * 0.999 + j);
        });
        I.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3);
      }
    }
    const m = new pc.Mesh(dev);
    m.setPositions(P);
    m.setNormals(N);
    m.setIndices(I);
    m.update();
    m.incRefCount();
    extra.push({
      destroy() {
        m.decRefCount();
        if (m.refCount < 1) m.destroy();
      },
    });
    const bm = shader(
      'duck-burst',
      `attribute vec3 aPosition; attribute vec3 aNormal; uniform mat4 matrix_viewProjection; uniform mat4 matrix_view; uniform vec4 uAt; uniform vec4 uKind; varying vec2 vC; varying vec3 vK;
        void main() { float lag = floor(aNormal.z), sd = fract(aNormal.z), t = uAt.w - lag * .07; vec3 p; float size;
          if (uAt.w < 0.0) { p = uAt.xyz - vec3(0.0, uAt.y * (-uAt.w) * (1.0 + lag * .02 * -uAt.w), 0.0); size = .9 - lag * .15; vK = vec3(.7, step(sd, .02), 0.0); }
          else { t = max(t, 0.0); vec3 d = aPosition; if (uKind.y > .5) d.y *= .16; if (uKind.y > 1.5) d = normalize(aPosition) * (.45 + .55 * abs(sin(sd * 60.0))); p = uAt.xyz + d * uKind.x * (1.0 - exp(-2.1 * t)) - vec3(0.0, 2.4 * t * t, 0.0); size = (1.7 - lag * .34) * (1.0 - t * .22) * uKind.x / 38.0; vK = vec3(smoothstep(2.9, 1.3, t + sd * .7) * (1.0 - lag * .2) * (t > 1.2 ? .55 + .45 * sin(t * 40.0 + sd * 90.0) : 1.0), 1.0, sd); }
          vec3 r = vec3(matrix_view[0][0], matrix_view[1][0], matrix_view[2][0]), u = vec3(matrix_view[0][1], matrix_view[1][1], matrix_view[2][1]); p += (r * aNormal.x + u * aNormal.y) * size; vC = aNormal.xy; gl_Position = matrix_viewProjection * vec4(p, 1.0); }`,
      `precision highp float; varying vec2 vC; varying vec3 vK; uniform vec3 uCa; uniform vec3 uCb; void main() { float d = length(vC), a = smoothstep(1.0, .1, d) * vK.x * vK.y; vec3 c = mix(uCa, uCb, step(.6, vK.z)); gl_FragColor = vec4((c * .85 + vec3(.35) * smoothstep(.3, .0, d)) * a, a); }`,
      { cull: pc.CULLFACE_NONE, depthWrite: false, blendType: pc.BLEND_ADDITIVE },
      { aPosition: pc.SEMANTIC_POSITION, aNormal: pc.SEMANTIC_NORMAL },
    );
    extra.push(bm);
    for (let i = 0; i < 9; i++) {
      const e = add(new pc.MeshInstance(m, bm), home);
      e.render.meshInstances[0].cull = false;
      e.enabled = false;
      bursts.push({ e, t: 9, x: 0, y: 0, z: 0, col: [1, 1, 1], big: 0, bang: false });
    }
  }
  const FIRE = [
    [
      [1, 0.35, 0.25],
      [1, 0.8, 0.4],
    ],
    [
      [0.4, 0.65, 1],
      [1, 1, 1],
    ],
    [
      [1, 0.8, 0.3],
      [1, 0.95, 0.7],
    ],
    [
      [0.4, 1, 0.55],
      [1, 1, 0.6],
    ],
    [
      [1, 0.45, 0.8],
      [0.7, 0.5, 1],
    ],
    [
      [1, 1, 1],
      [1, 0.3, 0.3],
    ],
  ];
  /** A split screen shows more than one player's boat, and celebrates as soon as one is home. */
  const won = (S: Race) => S.boats.some(b => b.you && b.finish);
  function fireworks(dt: number, S: Race, eye: pc.Vec3, yaw: number) {
    const g = S.guest;
    const on = (g?.kind === 'show' && g.show > 0) || won(S);
    wait -= dt;
    flash = Math.max(0, flash - dt * 1.4);
    if (on && wait < 0) {
      const b = bursts.find(b => b.t > 3.2);
      wait = (calm ? 1.1 : 0.3) + Math.random() * 0.55;
      if (b) {
        const f = pickOf(FIRE, (Math.random() * 6) | 0);
        const ahead = Math.random() < 0.72;
        const a = ahead ? yaw + (Math.random() - 0.5) * 1.5 : Math.random() * TAU;
        const r = 190 + Math.random() * 130;
        let x = eye.x + Math.sin(a) * r;
        let z = eye.z - Math.cos(a) * r;
        let y = 62 + Math.random() * 62;
        if (id === 'newyear' && Math.random() < 0.3) {
          x = -285 + (Math.random() - 0.5) * 60;
          z = 640;
          y = 130 + Math.random() * 50;
        }
        Object.assign(b, { t: -1, x, y, z, col: f[0], big: 34 + Math.random() * 22, bang: false });
        const m = b.e.render.meshInstances[0];
        m.setParameter('uCa', f[0]);
        m.setParameter('uCb', f[1]);
        m.setParameter('uKind', [b.big, Math.random() < 0.2 ? 1 : Math.random() < 0.3 ? 2 : 0, 0, 0]);
      }
    }
    for (const b of bursts) {
      b.t += dt;
      b.e.enabled = b.t < 3.2;
      if (!b.e.enabled) continue;
      if (b.t >= 0 && !b.bang) {
        b.bang = true;
        if (!calm) {
          flash = 1;
          b.col.forEach((v: number, i: number) => {
            flashC[i] = v;
          });
        }
        boom(Math.hypot(b.x - eye.x, b.z - eye.z));
      }
      b.e.render.meshInstances[0].setParameter('uAt', [b.x, b.y, b.z, b.t]);
    }
    const k = flash * 0.07; // a faint glow only: a bright flash across the whole screen could harm people who are sensitive to flashing
    water.setParameter(
      'uFlash',
      flashC.map(v => v * k),
    );
    ctx.flash(flashC, k);
  }
  if (!bursts.length) {
    water.setParameter('uFlash', [0, 0, 0]);
  }

  // Bats over the lake
  const bats =
    id === 'halloween'
      ? Array.from({ length: 12 }, (_, i) => {
          const e = new pc.Entity();
          const b = Solid();
          home.addChild(e);
          b.ball(0, 0, 0, 0.22, 0.2, 0.42, [44, 36, 54], 6);
          put(b, paint, e);
          const w = [1, -1].map(k => {
            const m = Solid();
            const c = [52, 42, 66];
            m.quad([0, 0, -0.3], [0, 0, 0.35], [0.8, 0.1, 0.5], [0.9, 0.15, -0.35], c);
            m.quad([0.9, 0.15, -0.35], [0.8, 0.1, 0.5], [1.4, 0, 0.45], [1.7, 0, -0.1], c);
            const v = put(m, cloth, e);
            v.setLocalScale(k, 1, 1);
            return v;
          });
          return { e, w, a: i * 2.4, r: 22 + i * 7, y: 9 + ((i * 5) % 14), k: i % 2 ? 1 : -1 };
        })
      : [];

  let fallT = 0;
  const views: VisitorTools['views'] = [];
  if (fall) views.push(eye => fall!.m.setParameter('uAt', [...eye, fallT]));
  const guest = visitor(id, { ...ctx, home, put, glow, views });
  return {
    draw(dt: number, time: number, S: Race, eye: pc.Vec3, yaw: number) {
      if (fall) {
        if (fall.kind) {
          const g = S.guest;
          const want = (g?.kind === 'show' && g.show > 0 && g.year) || won(S) ? 1 : 0;
          fall.k = clamp(fall.k + (want ? dt : -dt) * 0.8, 0, 1);
        }
        fall.e.enabled = fall.k > 0;
        fallT = calm ? 3 : time % 900;
        fall.m.setParameter('uFall', [
          fall.kind ? 2.2 : 1.9,
          -Math.sin(S.windDir) * 1.4,
          Math.cos(S.windDir) * 1.4,
          fall.kind,
        ]);
        fall.m.setParameter('uShow', fall.k);
      }
      if (bursts.length) fireworks(dt, S, eye, yaw);
      const yours = S.boats.filter(b => b.you);
      for (const [i, b] of bats.entries()) {
        const y = yours[i % yours.length] ?? S.boats[0];
        const a = b.a + (calm ? 0 : time * 0.32 * b.k);
        const x = y.x + Math.sin(a) * b.r;
        const z = y.z - Math.cos(a) * b.r;
        b.e.setPosition(x, b.y + Math.sin(time * 1.3 + b.a) * 1.5, z);
        b.e.setEulerAngles(0, -(a + (Math.PI / 2) * b.k) / D, 0);
        b.w.forEach((w, k) => w.setLocalEulerAngles(0, 0, (k ? -1 : 1) * Math.sin((calm ? 0 : time * 17) + b.a) * 40));
      }
      if (guest && S.guest && S.night === id) guest(dt, time, S); // the race may be over, and dressed for the next one
    },
    /** Call it before each camera draws. */
    look(eye: number[]) {
      for (const f of views) f(eye);
    },
    end() {
      home.destroy();
      for (const m of extra) m.destroy();
      water.setParameter('uFlash', [0, 0, 0]);
    },
  };
}

// The visitors themselves
function visitor(id: NightId, ctx: VisitorTools) {
  const { dev, add, home, put, Solid, paint, bright, shader, calm } = ctx;
  const node = (p?: pc.Entity) => {
    const e = new pc.Entity();
    (p || home).addChild(e);
    return e;
  };
  // Things left on the water: a treasure chest or presents, bobbing and easy to spot
  const boxes = (n: number) => {
    const L = Array.from({ length: n }, (_, i) => {
      const e = node();
      const s = Solid();
      const g = Solid();
      if (id === 'pirate') {
        const w = [150, 94, 50];
        const m = [246, 190, 52];
        s.box(0, -0.3, 0, 3.4, 1.7, 2.1, 0, w);
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI;
          const b = ((k + 1) / 6) * Math.PI;
          const f = (t: number, x: number): Vec3 => [x, 1.5 + Math.sin(t) * 0.95 + 0.7, -0.55 - Math.cos(t) * 1.05];
          s.quad(f(a, -1.7), f(b, -1.7), f(b, 1.7), f(a, 1.7), shade(w, 1.1));
          s.quad(f(a, 1.7), f(b, 1.7), f(b, -1.7), f(a, -1.7), shade(w, 0.8));
        }
        for (const x of [-1.2, 0, 1.2]) s.box(x, -0.3, 0, 0.28, 1.72, 2.16, 0, m);
        for (let k = 0; k < 22; k++)
          g.ball(
            -1.4 + ((k * 0.618) % 1) * 2.8,
            1.5 + ((k * 0.37) % 1) * 0.35,
            -0.8 + ((k * 0.29) % 1) * 1.6,
            0.26,
            0.16,
            0.26,
            k % 5 ? [255, 206, 70] : [255, 110, 120],
            5,
          );
      } else {
        const c = [RED, [44, 150, 84], [70, 130, 220]][i % 3];
        const b = i % 3 === 1 ? RED : GOLD;
        g.box(0, -0.3, 0, 2, 2, 2, 0, c);
        g.box(0, -0.31, 0, 0.4, 2.04, 2.04, 0, b);
        g.box(0, -0.31, 0, 2.04, 2.04, 0.4, 0, b);
        for (const k of [1, -1]) {
          g.ball(k * 0.45, 2.0, 0, 0.45, 0.3, 0.2, b, 7);
        }
        g.ball(0, 1.95, 0, 0.2, 0.2, 0.2, b, 6);
      }
      if (id === 'pirate') put(s, paint, e);
      put(g, bright, e);
      const beam = Solid();
      beam.cone(0, 3, 0, 0.32, 0.55, 15, 8, [255, 255, 255]);
      add(new pc.MeshInstance(beam.mesh(dev), ctx.gleam), e);
      return e;
    });
    return (S: Race, time: number) =>
      L.forEach((e, i) => {
        const p = S.guest!.gifts[i];
        e.enabled = !!p && !p.gone;
        if (e.enabled) {
          e.setPosition(p.x, calm ? 0 : Math.sin(time * 1.6 + i) * 0.14, p.z);
          e.setEulerAngles(calm ? 0 : Math.sin(time * 1.2 + i) * 5, (time * 14) % 360, 5);
        }
      });
  };

  if (id === 'tropical') {
    // a pool toy the size of a house
    const e = node();
    const s = Solid();
    const p = [255, 112, 158];
    const d = [240, 84, 136];
    for (let k = 0; k < 18; k++) {
      const a = (k / 18) * TAU;
      const b = ((k + 1) / 18) * TAU;
      const f = (t: number): Vec3 => [Math.sin(t) * 3.1, 1, Math.cos(t) * 3.7];
      s.tube(f(a), f(b), 1.45, 1.45, 10, k % 2 ? p : d);
    }
    s.ball(0, 0.7, 0, 2.6, 0.5, 3.2, [255, 150, 184], 10);
    const N = [
      [0, 1.6, -4],
      [0, 4, -5.3],
      [0, 6.4, -4.7],
      [0, 8.2, -3.7],
      [0, 9.5, -4.3],
    ];
    for (let k = 0; k < 4; k++) {
      s.tube(N[k], N[k + 1], 0.95 - k * 0.1, 0.88 - k * 0.1, 9, k % 2 ? p : d);
      s.ball(N[k + 1][0], N[k + 1][1], N[k + 1][2], 0.9 - k * 0.1, 0.9 - k * 0.1, 0.9 - k * 0.1, p, 9);
    }
    s.ball(0, 9.6, -4.7, 1.05, 0.95, 1.25, p, 10);
    s.tube([0, 9.5, -5.6], [0, 9.1, -6.9], 0.55, 0.42, 8, WHITE);
    s.tube([0, 9.1, -6.9], [0, 8.0, -7.4], 0.44, 0.08, 7, INK);
    for (const k of [1, -1]) {
      s.ball(k * 0.9, 9.9, -5.0, 0.25, 0.3, 0.3, WHITE, 7);
      s.ball(k * 1.05, 9.9, -5.1, 0.14, 0.18, 0.17, INK, 6);
      s.ball(k * 3.9, 2.7, 0.8, 0.8, 1.6, 2.4, [255, 150, 184], 9);
      s.ball(k * 3.9, 3.3, 2.6, 0.5, 1.0, 1.4, p, 8);
    }
    s.ball(0, 2.7, 4.6, 1, 1.5, 0.9, d, 8);
    hat(s, 'tropical', 0, 9.8, -4.6, 0, 1.0, 1);
    put(s, paint, e);
    return (dt: number, time: number, S: Race) => {
      const g = S.guest as Flamingo;
      e.enabled = g.on;
      if (!g.on) return;
      const k = Math.min(1, g.t * 1.2);
      e.setLocalScale(k, k, k);
      e.setPosition(g.x, calm ? 0 : Math.sin(time * 1.9) * 0.25, g.z);
      e.setEulerAngles(
        calm ? 0 : Math.sin(time * 1.6) * 5,
        -g.h / D,
        calm ? 0 : Math.sin(time * 1.25) * 7 + g.spin * 4,
      );
    };
  }
  if (id === 'pirate') {
    const e = node();
    const s = Solid();
    const lamps = Solid();
    const W = [122, 78, 50];
    const W2 = [92, 58, 42];
    const T = [232, 180, 60];
    const n = 16;
    const ring = (i: number) => {
      const u = i / n;
      const z = -11 + 22 * u;
      const w = 3.3 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + u * 0.78)), 0.6);
      const y = 3.1 + 1.6 * Math.pow(Math.abs(u - 0.45) * 1.8, 2.2) + (u > 0.7 ? 1.7 : 0);
      return [
        [w, y, z],
        [w * 1.08, y - 0.7, z],
        [w * 1.05, 1.4, z + (u < 0.2 ? 0.5 : 0)],
        [w * 0.7, -0.4, z + (1 - u) * 1.2],
      ];
    };
    for (let i = 0; i < n; i++) {
      const a = ring(i);
      const b = ring(i + 1);
      for (let j = 0; j < 3; j++)
        for (const k of [1, -1]) {
          const m = (p: Vec): Vec3 => [p[0] * k, p[1], p[2]];
          const c = j === 0 ? T : j === 1 ? (i % 2 ? W : shade(W, 0.92)) : W2;
          k > 0
            ? s.quad(m(a[j]), m(b[j]), m(b[j + 1]), m(a[j + 1]), c)
            : s.quad(m(a[j + 1]), m(b[j + 1]), m(b[j]), m(a[j]), c);
        }
      s.quad(
        [-a[0][0], a[0][1] - 0.6, a[0][2]],
        [-b[0][0], b[0][1] - 0.6, b[0][2]],
        [b[0][0], b[0][1] - 0.6, b[0][2]],
        [a[0][0], a[0][1] - 0.6, a[0][2]],
        [178, 130, 86],
      );
    }
    {
      const t = ring(n);
      for (let j = 0; j < 3; j++)
        s.quad([-t[j][0], t[j][1], t[j][2]], [-t[j + 1][0], t[j + 1][1], t[j + 1][2]], t[j + 1], t[j], j ? W2 : T);
      for (const x of [-1.4, 0, 1.4]) {
        lamps.box(x, 3.2, 11.1, 0.9, 1.1, 0.12, 0, [255, 206, 100]);
      }
    }
    for (const z of [-5, -1.5, 2])
      for (const k of [1, -1]) {
        s.tube([k * 2.6, 2.3, z], [k * 4.3, 2.4, z], 0.34, 0.3, 8, INK);
        s.box(k * 3.35, 1.9, z, 0.12, 0.9, 1, 0, [54, 36, 30]);
      }
    s.tube([0, 4, -10.4], [0, 6.6, -16], 0.28, 0.14, 6, W);
    for (const [z, h] of [
      [-5.5, 15],
      [1.6, 18],
      [7.6, 13],
    ]) {
      s.tube([0, 2, z], [0, h, z], 0.34, 0.2, 7, W);
      s.tube([-4.6, h - 1.8, z - 0.3], [4.6, h - 1.8, z - 0.3], 0.16, 0.16, 5, W);
      s.tube([-5, h * 0.36, z - 0.3], [5, h * 0.36, z - 0.3], 0.16, 0.16, 5, W);
      for (const k of [1, -1]) s.tube([k * 3.1, 3.4, z + 1], [0, h * 0.8, z], 0.06, 0.05, 4, [70, 60, 54]);
    }
    s.cone(0, 14.4, 1.6, 0.8, 1.1, 1.1, 9, W2);
    s.box(0, 18, 1.6 + 1.5, 0.06, 2, 3, 0, [26, 26, 34]);
    for (const k of [-0.06, 0.06]) s.ball(k, 19.1, 3.1, 0.05, 0.5, 0.5, WHITE, 7);
    for (const [x, z, i] of [
      [1.2, 5, 0],
      [-1.4, 3.4, 1],
      [1.3, -2, 3],
    ]) {
      s.tube([x, 3, z], [x, 4.9, z], 0.42, 0.5, 8, i % 2 ? RED : [60, 60, 90]);
      s.ball(x, 5.45, z, 0.42, 0.46, 0.42, [226, 176, 138], 8);
      hat(s, 'pirate', x, 5.45, z, x > 0 ? -1.4 : 1.4, 0.44, i);
      s.tube([x, 4.7, z], [x + Math.sign(x) * 1.0, 5.8, z], 0.16, 0.12, 5, [226, 176, 138]);
    }
    for (const [x, y, z] of [
      [-1.6, 6.6, 10.8],
      [1.6, 6.6, 10.8],
      [0, 7.4, -16],
    ]) {
      lamps.ball(x, y, z, 0.45, 0.5, 0.45, [255, 196, 90], 7);
    }
    put(s, paint, e);
    put(lamps, bright, e);
    // Square sails with the skull painted on the biggest
    const tex = canvasTexture(
      dev,
      (() => {
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        const g = c.getContext('2d')!;
        g.fillStyle = '#1f1f29';
        g.fillRect(0, 0, 256, 256);
        g.fillStyle = '#7c2229';
        for (const x of [0, 224]) g.fillRect(x, 0, 32, 256);
        skull(g, 128, 108, 1.15, '#f4efe2', '#1f1f29');
        return c;
      })(),
    );
    const sm = clothMap(tex);
    for (const [z, h] of [
      [-5.5, 15],
      [1.6, 18],
      [7.6, 13],
    ]) {
      const P = [];
      const N = [];
      const U = [];
      const I = [];
      const K = 8;
      const y0 = h * 0.36;
      const y1 = h - 1.8;
      for (let i = 0; i <= K; i++)
        for (let j = 0; j <= K; j++) {
          const u = i / K;
          const v = j / K;
          P.push(
            (u - 0.5) * (10 - v * 1.4),
            y0 + (y1 - y0) * v,
            z - 0.5 - 1.9 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI),
          );
          N.push((u - 0.5) * 0.8, (v - 0.5) * 0.5, -1);
          U.push(u, v);
          if (i < K && j < K) {
            const q = i * (K + 1) + j;
            I.push(q, q + K + 1, q + K + 2, q, q + K + 2, q + 1);
          }
        }
      const m = new pc.Mesh(dev);
      m.setPositions(P);
      m.setNormals(N);
      m.setUvs(0, U);
      m.setIndices(I);
      m.update();
      add(new pc.MeshInstance(m, sm), e);
    }
    const ball = Array.from({ length: 5 }, () => {
      const b = Solid();
      b.ball(0, 0, 0, 0.75, 0.75, 0.75, INK, 9);
      return put(b, paint);
    });
    const aim = ball.map(() => {
      const q = Solid();
      q.quad([-6, 0.1, 6], [6, 0.1, 6], [6, 0.1, -6], [-6, 0.1, -6], [255, 255, 255]);
      return add(new pc.MeshInstance(q.mesh(dev), ctx.ringMat), home);
    });
    const plume = ball.map(() => {
      const q = Solid();
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4;
        const r = 0.4 + (i % 4) * 0.5;
        const h = 3 + ((i * 0.618) % 1) * 6;
        q.cone(Math.sin(a) * r, 0, Math.cos(a) * r, 0.55, 0, h, 5, [236, 246, 248]);
      }
      return put(q, bright);
    });
    const smoke = Solid();
    for (let i = 0; i < 7; i++)
      smoke.ball(Math.sin(i * 2) * 0.9, (i % 3) * 0.5, Math.cos(i * 2) * 0.9, 0.9, 0.8, 0.9, [220, 220, 226], 7);
    const puff = put(smoke, paint);
    let puffT = 9;
    let pAt = [0, 0, 0];
    const gifts = boxes(1);
    const quit = home.destroy.bind(home);
    home.destroy = () => {
      quit();
      tex.destroy();
      sm.destroy();
    };
    return (dt: number, time: number, S: Race) => {
      const g = S.guest as Galleon;
      e.setPosition(g.x, calm ? 0 : Math.sin(time * 0.9) * 0.22, g.z);
      e.setEulerAngles(calm ? 0 : Math.sin(time * 0.8) * 1.4, -g.h / D, calm ? 0 : Math.sin(time * 0.65) * 3.2);
      gifts(S, time);
      ball.forEach((b, i) => {
        const s = g.shots[i];
        const fly = s && s.t < s.len;
        const u = s ? s.t / s.len : 0;
        b.enabled = !!fly;
        aim[i].enabled = !!fly;
        plume[i].enabled = !!s && !fly;
        if (fly) {
          if (s.t < 0.06) {
            puffT = 0;
            const d = Math.hypot(s.x - s.x0, s.z - s.z0) || 1;
            pAt = [s.x0 + ((s.x - s.x0) / d) * 5, 2.8, s.z0 + ((s.z - s.z0) / d) * 5];
          }
          b.setPosition(s.x0 + (s.x - s.x0) * u, 2.6 * (1 - u) + Math.sin(u * Math.PI) * 17, s.z0 + (s.z - s.z0) * u);
          aim[i].setPosition(s.x, 0, s.z);
          aim[i].render.meshInstances[0].setParameter('uDuck', [
            s.x,
            s.z,
            (0.45 + 0.55 * u) * (0.75 + 0.25 * Math.sin(time * 14)),
            0,
          ]);
        } else if (s) {
          const q = (s.t - s.len) / 1.4;
          plume[i].setPosition(s.x, -0.4, s.z);
          plume[i].setLocalScale(
            0.6 + q * 0.9,
            Math.max(0.01, Math.sin(Math.min(1, q * 1.05) * Math.PI)),
            0.6 + q * 0.9,
          );
        }
      });
      puffT += dt;
      puff.enabled = puffT < 1.3;
      if (puff.enabled) {
        const k = 0.5 + puffT * 1.3;
        puff.setPosition(pAt[0], pAt[1] + puffT * 2, pAt[2]);
        puff.setLocalScale(k, k * (1.3 - puffT) + 0.01, k);
      }
    };
  }
  if (id === 'toga') {
    const e = node();
    const s = Solid();
    const skin = [96, 178, 170];
    const b = [240, 246, 244];
    s.ball(0, 0.2, 0.1, 1.9, 2.2, 1.3, skin, 11);
    s.ball(0, 2.1, 0.1, 2.2, 1.2, 1.2, skin, 11);
    s.tube([0, 2.6, 0], [0, 3.6, -0.1], 0.7, 0.6, 8, skin);
    s.ball(0, 4.4, -0.1, 1.0, 1.2, 1.05, skin, 11);
    s.ball(0, 3.5, -0.8, 0.95, 1.3, 0.6, b, 9);
    s.tube([0, 3, -1], [0, 1.4, -1.5], 0.75, 0.12, 7, b);
    for (const k of [1, -1]) {
      s.ball(k * 0.9, 3.6, 0.1, 0.45, 1.4, 0.8, b, 8);
      s.ball(k * 0.36, 4.55, -1.0, 0.2, 0.2, 0.14, WHITE, 6);
      s.ball(k * 0.36, 4.55, -1.12, 0.09, 0.11, 0.07, INK, 5);
      s.box(k * 0.38, 4.8, -1.08, 0.5, 0.15, 0.2, 0, b);
    }
    s.ball(0, 4.25, -1.15, 0.2, 0.3, 0.25, shade(skin, 0.9), 6);
    s.ball(0, 3.95, -1.15, 0.7, 0.2, 0.25, b, 7);
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * TAU;
      s.tube(
        [Math.sin(a) * 0.95, 5.1, Math.cos(a) * 0.95 - 0.1],
        [Math.sin(a) * 1.15, k % 2 ? 5.9 : 6.5, Math.cos(a) * 1.15 - 0.1],
        0.2,
        0.04,
        5,
        GOLD,
      );
    }
    s.cone(0, 5.0, -0.1, 1.02, 1.05, 0.3, 12, GOLD);
    s.tube([1.9, 2.4, 0], [3.2, 1.6, -0.9], 0.6, 0.42, 7, skin);
    s.tube([3.2, 1.6, -0.9], [3.4, 3.2, -1.6], 0.42, 0.32, 7, skin);
    s.tube([3.4, -1.4, -1.7], [3.4, 8, -1.7], 0.16, 0.16, 6, GOLD);
    s.tube([2.3, 8, -1.7], [4.5, 8, -1.7], 0.16, 0.16, 6, GOLD);
    for (const x of [2.3, 3.4, 4.5]) s.cone(x, 8, -1.7, 0.2, 0, 2, 5, GOLD);
    const w = Solid();
    w.tube([0, 0, 0], [-1.6, 1.8, 0], 0.55, 0.4, 7, skin);
    w.tube([-1.6, 1.8, 0], [-1.7, 3.8, -0.3], 0.4, 0.3, 7, skin);
    w.ball(-1.7, 4.2, -0.35, 0.45, 0.5, 0.3, skin, 7);
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * TAU;
      s.ball(Math.sin(a) * 2.6, 0, Math.cos(a) * 2.2, 0.7, 0.35, 0.7, [236, 246, 248], 6);
    }
    put(s, paint, e);
    const arm = put(w, paint, e);
    arm.setLocalPosition(-1.8, 2.4, 0);
    const q = Solid();
    q.quad([-10, 0.1, 10], [10, 0.1, 10], [10, 0.1, -10], [-10, 0.1, -10], [255, 255, 255]);
    const halo = add(new pc.MeshInstance(q.mesh(dev), ctx.haloMat), home);
    return (dt: number, time: number, S: Race) => {
      const g = S.guest as Neptune;
      const on = g.up > 0;
      e.enabled = halo.enabled = on;
      if (!on) return;
      const u = g.up * g.up * (3 - 2 * g.up);
      e.setPosition(g.x, -9.5 + 9.5 * u + (calm ? 0 : Math.sin(time * 1.4) * 0.15), g.z);
      e.setEulerAngles(0, -g.h / D, 0);
      arm.setLocalEulerAngles(0, 0, calm ? 0 : Math.sin(time * 5) * 18);
      halo.setPosition(g.x, 0, g.z);
      halo.render.meshInstances[0].setParameter('uHalo', [g.x, g.z, g.on ? u : 0, time]);
    };
  }
  if (id === 'halloween') {
    const e = node();
    const s = Solid();
    looks.hull(s, [150, 230, 190], false);
    const c = [214, 255, 232];
    {
      let y0 = 1.9;
      for (const [h, w, x] of [
        [1.5, 0.95, 0.3],
        [1.1, 0.6, -0.3],
        [1.4, 0.9, 0.3],
        [1.2, 0.5, -0.2],
        [1.6, 0.8, 0.2],
      ]) {
        const L = (y: number) => 3.4 * (1 - (y - 1.9) / 7.2);
        const a = L(y0) * w;
        const b = L(y0 + h) * w * 0.8;
        const y1 = y0 + h - 0.12;
        s.quad([0, y0, -0.9], [x, y0, -0.9 + a], [x, y1, -0.9 + b], [0, y1, -0.9], c);
        s.tri([0, y1, -0.9], [x, y0, -0.9 + a], [x * 1.5, y0 - 0.4, -0.6 + a], c);
        y0 += h;
      }
    }
    s.ball(-0.4, 1.9, 2, 0.5, 0.9, 0.5, c, 9);
    s.ball(-0.4, 2.8, 1.95, 0.42, 0.45, 0.42, c, 9);
    s.tube([-0.4, 2.1, 1.7], [-1.0, 2.7, 0.7], 0.16, 0.1, 6, c);
    s.tube([-0.4, 2.1, 1.7], [0.4, 2.7, 0.7], 0.16, 0.1, 6, c);
    const m = shader(
      'duck-ghost',
      `attribute vec3 aPosition; attribute vec3 aNormal; attribute vec4 aColor; uniform mat4 matrix_model; uniform mat4 matrix_viewProjection; uniform vec4 uGhost; varying vec3 vN; varying vec3 vP; varying vec3 vC; void main() { vec4 p = matrix_model * vec4(aPosition, 1.0); p.xz += sin(p.y * 1.3 + uGhost.y * 3.0) * .12; vP = p.xyz; vN = normalize(mat3(matrix_model) * aNormal); vC = aColor.rgb; gl_Position = matrix_viewProjection * p; }`,
      `precision highp float; varying vec3 vN; varying vec3 vP; varying vec3 vC; uniform vec4 uGhost; uniform vec3 uEye; void main() { vec3 V = normalize(uEye - vP); float rim = pow(1.0 - abs(dot(normalize(vN), V)), 1.6); gl_FragColor = vec4(mix(vC, vec3(.62, 1.0, .82), .55) * (.62 + .7 * rim), uGhost.x * (.40 + .5 * rim)); }`,
      { cull: pc.CULLFACE_NONE, blendType: pc.BLEND_NORMAL, depthWrite: true },
      { aPosition: pc.SEMANTIC_POSITION, aNormal: pc.SEMANTIC_NORMAL, aColor: pc.SEMANTIC_COLOR },
    );
    put(s, m, e);
    const eyes = Solid();
    for (const k of [-0.16, 0.16]) eyes.ball(-0.4 + k, 2.88, 1.56, 0.1, 0.14, 0.08, [20, 40, 36], 6);
    eyes.ball(-0.4, 2.64, 1.55, 0.1, 0.13, 0.08, [20, 40, 36], 6);
    const ey = put(eyes, bright, e);
    e.setLocalScale(1.15, 1.15, 1.15);
    ctx.views.push(eye => m.setParameter('uEye', eye));
    const quit = home.destroy.bind(home);
    home.destroy = () => {
      quit();
      m.destroy();
    };
    return (dt: number, time: number, S: Race) => {
      const g = S.guest as Ghost;
      e.enabled = g.fade > 0;
      if (!e.enabled) return;
      ey.enabled = g.fade > 0.6;
      e.setPosition(g.x, 0.4 + (calm ? 0 : Math.sin(time * 1.7) * 0.3), g.z);
      e.setEulerAngles(0, -g.h / D, calm ? 0 : Math.sin(time * 1.1) * 7);
      m.setParameter('uGhost', [g.fade, calm ? 0 : time, 0, 0]);
    };
  }
  if (id === 'holiday') {
    const e = node();
    const s = Solid();
    const up = node(e);
    const p = Solid();
    looks.rider(p, 0);
    const t = Solid();
    looks.board(s, [44, 150, 84], false); // Santa, a sack, and a duck with antlers
    s.ball(0, 0.75, 1.25, 0.5, 0.6, 0.5, [150, 100, 60], 9);
    s.tube([0, 1.2, 1.25], [0, 1.5, 1.25], 0.16, 0.28, 7, [150, 100, 60]);
    s.box(0.15, 1.2, 1.1, 0.3, 0.4, 0.3, 0.4, [70, 130, 220]);
    s.ball(0, 0.42, -1.2, 0.26, 0.2, 0.36, [152, 112, 76], 9);
    s.ball(0, 0.8, -1.42, 0.16, 0.16, 0.17, [128, 92, 62], 9);
    s.tube([0, 0.5, -1.4], [0, 0.75, -1.42], 0.1, 0.09, 6, [128, 92, 62]);
    s.box(0, 0.74, -1.63, 0.13, 0.06, 0.16, 0, [226, 142, 50]);
    s.ball(0, 0.8, -1.68, 0.055, 0.055, 0.055, [255, 50, 40], 6);
    for (const k of [1, -1]) {
      s.tube([k * 0.07, 0.92, -1.4], [k * 0.2, 1.22, -1.36], 0.025, 0.02, 4, [120, 84, 56]);
      s.tube([k * 0.14, 1.08, -1.38], [k * 0.28, 1.12, -1.44], 0.02, 0.015, 4, [120, 84, 56]);
      s.ball(k * 0.1, 0.85, -1.52, 0.03, 0.03, 0.03, INK, 4);
    }
    t.ball(0, 1.32, 0.02, 0.34, 0.42, 0.32, RED, 10);
    t.cone(0, 1.12, 0.02, 0.35, 0.35, 0.1, 10, INK);
    t.box(0, 1.1, -0.31, 0.14, 0.13, 0.05, 0, GOLD);
    t.cone(0, 0.9, 0.02, 0.32, 0.34, 0.1, 10, WHITE);
    t.ball(0, 1.83, -0.12, 0.17, 0.2, 0.1, WHITE, 8);
    t.ball(0, 1.93, -0.17, 0.1, 0.04, 0.05, WHITE, 6);
    hat(t, 'holiday', 0, 1.97, -0.02, 0, 0.165, 0);
    for (const k of [1, -1]) t.tube([k * 0.24, 1.6, 0], [k * 0.42, 1.25, -0.3], 0.11, 0.09, 7, RED);
    const o = Solid();
    o.tube([0, -1.1, 0], [0, 0.62, 0], 0.03, 0.03, 6, WHITE);
    for (let k = 0; k < 6; k++) o.tube([0, -0.9 + k * 0.28, 0], [0, -0.78 + k * 0.28, 0], 0.036, 0.036, 6, RED);
    o.ball(0, -1.22, -0.02, 0.13, 0.27, 0.035, GOLD, 8);
    put(s, paint, e);
    put(p, paint, up);
    put(t, paint, up);
    const oar = put(o, paint, up);
    oar.setLocalPosition(0.42, 1.3, -0.3);
    e.setLocalScale(1.75, 1.75, 1.75);
    const gl = Solid();
    gl.ball(0, 0.8, -1.7, 0.075, 0.075, 0.075, [255, 60, 50], 6);
    for (let k = 0; k < 14; k++)
      gl.ball((k % 2 ? 1 : -1) * 0.42, 0.22, -1.2 + (k >> 1) * 0.45, 0.05, 0.05, 0.05, pickOf(LIGHTS.holiday!, k), 4);
    put(gl, bright, e);
    const gifts = boxes(6);
    return (dt: number, time: number, S: Race) => {
      const g = S.guest as Santa;
      const wet = g.wet > 0 ? Math.min(1, g.wet, (6 - g.wet) * 3) : 0;
      e.setPosition(g.x, calm ? 0 : Math.sin(time * 1.7) * 0.08, g.z);
      e.setEulerAngles(0, -g.h / D, calm ? 0 : Math.sin(time * 2) * 2);
      up.setLocalPosition(wet * 1.1, -wet * 1.2, 0);
      up.setLocalEulerAngles(0, 0, -wet * 20);
      oar.setLocalEulerAngles(calm ? 0 : Math.sin(time * 2.6) * 26, 0, 8 + wet * 60);
      gifts(S, time);
    };
  }
  return null;
}

const canvasTexture = (dev: pc.GraphicsDevice, c: HTMLCanvasElement) => {
  const t = new pc.Texture(dev, {
    width: c.width,
    height: c.height,
    format: pc.PIXELFORMAT_SRGBA8,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    flipY: true,
    anisotropy: 4,
  });
  t.setSource(c);
  return t;
};
const clothMap = (tex: pc.Texture) => {
  const m = new pc.StandardMaterial();
  Object.assign(m, {
    diffuseMap: tex,
    emissiveMap: tex,
    emissive: new pc.Color(0.13, 0.12, 0.13),
    useMetalness: false,
    specular: new pc.Color(0.03, 0.03, 0.03),
    gloss: 0.3,
    cull: pc.CULLFACE_NONE,
    twoSidedLighting: true,
  });
  m.update();
  return m;
};
// String lights along the wires fore and aft
function lights(s: Solid, id: NightId, i: number) {
  const L = LIGHTS[id];
  if (!L) return false;
  const wires: [Vec3, Vec3, number][] = [
    [[0, 9.1, -0.95], [0, 1.2, 3.4], 17],
    [[0, 7.9, -1], [0, 1.2, -3.4], 14],
  ];
  for (const [a, b, n] of wires)
    for (let k = 0; k < n; k++) {
      const u = (k + 0.5) / n;
      const y = a[1] + (b[1] - a[1]) * u - Math.sin(u * Math.PI) * 0.25;
      s.ball(0, y, a[2] + (b[2] - a[2]) * u, 0.1, 0.12, 0.1, pickOf(L, k + i), 4);
    }
  return true;
}
export { hat, wear, trim, sailArt, crest, world, lights, canvasTexture, clothMap };
