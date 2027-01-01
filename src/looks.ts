// Shapes of the boats, sailors and paddle boarders. Still simple flat-shaded solids, with the parts that make them read as real ones.
import * as dress from './dress.ts';
import type { Solid } from './solid.ts';
import type { Colour, NightId, Vec, Vec3 } from './types.ts';

/** Who is on board: o.you is the player's boat, o.n picks faces and hats, o.night puts them in costume. */
interface CrewOptions {
  you?: boolean;
  color: Colour;
  n: number;
  night?: NightId | null;
}

/** What scene.ts needs to add arms and a paddle to whoever stands on a board. */
interface Rider {
  skin: Colour;
  sleeve: Colour;
  /** Where each hand holds the paddle: sideways from the body, and along the shaft. */
  hold?: [number, number][];
  /** Height and depth of the shoulders. */
  sh?: [number, number];
  oar?: Vec3;
}

const mix = <T extends Vec>(a: T, b: Vec, t: number) => a.map((v, i) => v + (b[i] - v) * t) as T;
const shade = (c: Colour, k: number) => c.map((v: number) => Math.min(255, v * k) | 0);
const SKIN = [
  [238, 192, 156],
  [178, 126, 90],
  [122, 84, 62],
  [246, 208, 178],
  [206, 154, 116],
];
const HAIR = [
  [70, 48, 36],
  [38, 30, 30],
  [168, 112, 60],
  [150, 62, 34],
  [196, 188, 180],
];

// Head, neck and hair, looking towards -z before turning. style: 0 cap, 1 ponytail, 2 short hair, 3 sun hat, 4 bun
function head(
  s: Solid,
  x: number,
  y: number,
  z: number,
  yaw: number,
  r: number,
  skin: Colour,
  hair: Colour,
  style: number,
  hat: Colour = hair,
) {
  const c = Math.cos(yaw);
  const q = Math.sin(yaw);
  const at = (a: number, b: number, e: number): Vec3 => [x + a * c + e * q, y + b, z - a * q + e * c];
  const P = (a: number, b: number, e: number) => at(a * r, b * r, e * r);
  const ball = (p: Vec3, k: Vec, col: Colour, n = 8) => s.ball(...P(...p), r * k[0], r * k[1], r * k[2], col, n);
  s.tube(P(0, -1.7, 0.1), P(0, -0.5, 0.05), r * 0.42, r * 0.4, 7, shade(skin, 0.92));
  ball([0, 0, 0], [0.86, 1.08, 0.92], skin, 10);
  ball([0, -0.12, -0.92], [0.14, 0.2, 0.2], shade(skin, 0.95), 5);
  for (const k of [1, -1]) {
    ball([k * 0.86, -0.02, 0.05], [0.14, 0.24, 0.16], shade(skin, 0.9), 5);
    s.box(...P(k * 0.36, 0.0, -0.86), r * 0.5, r * 0.26, r * 0.16, yaw, [28, 34, 44]);
  }
  s.box(...P(0, 0.1, -0.9), r * 0.3, r * 0.08, r * 0.1, yaw, [28, 34, 44]);
  if (style !== 0) ball([0, 0.3, 0.2], [0.96, 0.92, 0.92], hair, 9);
  if (style === 0) {
    ball([0, 0.12, 0.22], [0.92, 0.82, 0.86], hair, 8);
    ball([0, 0.42, 0.02], [0.98, 0.74, 1.0], hat, 10);
    s.quad(P(-0.66, 0.46, -0.72), P(0.66, 0.46, -0.72), P(0.5, 0.34, -1.62), P(-0.5, 0.34, -1.62), shade(hat, 0.86));
    s.quad(P(-0.5, 0.32, -1.62), P(0.5, 0.32, -1.62), P(0.66, 0.4, -0.72), P(-0.66, 0.4, -0.72), shade(hat, 0.7));
  }
  if (style === 1) s.tube(P(0, 0.3, 1.0), P(0.1, -1.25, 1.5), r * 0.3, r * 0.1, 6, hair);
  if (style === 3) {
    s.cone(...P(0, 0.42, 0), r * 1.75, r * 1.7, r * 0.1, 12, hat);
    s.cone(...P(0, 0.5, 0), r * 0.98, r * 0.8, r * 0.62, 10, hat);
    s.cone(...P(0, 0.5, 0), r * 1.0, r * 0.97, r * 0.18, 10, shade(hat, 0.6));
  }
  if (style === 4) ball([0, 1.0, 0.7], [0.42, 0.42, 0.42], hair, 7);
}
const limb = (s: Solid, pts: Vec3[], r: number[], cols: Colour[]) => {
  for (let i = 0; i < pts.length - 1; i++) {
    s.tube(pts[i], pts[i + 1], r[i], r[i + 1], 7, cols[i] || cols[0]);
    if (i) s.ball(...pts[i], r[i] * 1.03, r[i] * 1.03, r[i] * 1.03, cols[i - 1] || cols[0], 7);
  }
};

// Two sailors on the high side. +x is towards the middle of the boat; the caller mirrors them when the boat changes side.
function crew(s: Solid, o: CrewOptions) {
  // o.night puts them in costume
  const id = o.night;
  const suit = (i: number, list: Colour[]) => {
    const w = id && dress.wear(id, i, o.you, o.color);
    return w ? list.map((c, k: number) => (w[k] && !(k === 1 && o.you && id !== 'toga') ? w[k] : c)) : list;
  };
  const sit = (
    z: number,
    yaw: number,
    jacket: Colour,
    vest: Colour,
    shorts: Colour,
    skin: Colour,
    hair: Colour,
    style: number,
    hat: Colour,
    hands: Vec3[],
    i: number,
  ) => {
    [jacket, vest, shorts] = suit(i, [jacket, vest, shorts]);
    const c = Math.cos(yaw);
    const q = Math.sin(yaw);
    const P = (a: number, b: number, e: number): Vec3 => [a * c + e * q, b, z - a * q + e * c];
    const shoe = [240, 238, 230];
    for (const k of [1, -1]) {
      const hip = P(k * 0.12, 0.14, 0);
      const knee = P(k * 0.15, 0.24, -0.44);
      const foot = P(k * 0.15, -0.16, -0.56);
      limb(s, [hip, knee, foot], [0.115, 0.095, 0.06], [shorts, skin]);
      s.box(...P(k * 0.15, -0.24, -0.63), 0.12, 0.09, 0.27, yaw, shoe);
    }
    s.ball(...P(0, 0.14, 0.02), 0.21, 0.15, 0.18, shorts, 9);
    s.tube(P(0, 0.16, 0.02), P(0, 0.66, -0.04), 0.185, 0.215, 9, vest);
    s.ball(...P(0, 0.66, -0.04), 0.225, 0.11, 0.15, jacket, 9);
    s.box(...P(0, 0.3, -0.185), 0.03, 0.34, 0.05, yaw, shade(vest, 0.6));
    s.tube(P(0, 0.4, -0.01), P(0, 0.45, -0.015), 0.207, 0.211, 9, shade(vest, 0.62)); // zip and belt of the life vest
    [1, -1].forEach((k, i) => {
      const sh = P(k * 0.22, 0.64, -0.04);
      const h = hands[i];
      const el = mix(sh, h, 0.5);
      el[1] -= 0.13;
      limb(s, [sh, el, h], [0.085, 0.068, 0.05], [jacket, i || !o.you ? skin : jacket]);
      s.ball(...h, 0.06, 0.06, 0.065, skin, 6);
    });
    head(s, ...P(0, 1.0, -0.06), yaw, 0.155, skin, hair, id ? (style === 1 ? 1 : 2) : style, hat);
    if (id) {
      dress.hat(s, id, ...P(0, 1.0, -0.06), yaw, 0.155, i);
      dress.trim(s, id, ...P(0, 0.76, -0.05), yaw, 0.155, i, o.color);
    }
    return P;
  };
  const n = o.n;
  const vest = o.you ? [226, 61, 46] : shade(o.color, 0.85);
  const white = [246, 242, 232];
  sit(
    0.1,
    -0.35,
    o.you ? [255, 196, 38] : white,
    vest,
    [44, 52, 78],
    SKIN[n % 5],
    HAIR[n % 5],
    o.you ? 0 : [3, 0, 2, 0, 1][n % 5],
    o.you
      ? white
      : [
          [236, 214, 160],
          [44, 52, 78],
          [226, 61, 46],
        ][n % 3],
    [
      [0.62, 0.26, -0.02],
      [0.34, 0.34, -0.52],
    ],
    n * 2,
  ); // hand on the tiller
  sit(
    -1.25,
    -1.0,
    o.you ? [92, 188, 196] : shade(o.color, 1.15),
    o.you ? [255, 146, 48] : [255, 206, 62],
    [196, 178, 146],
    SKIN[(n + 2) % 5],
    HAIR[(n + 3) % 5],
    [1, 2, 4, 1, 3][n % 5],
    [240, 226, 190],
    [
      [0.6, 0.4, -1.62],
      [0.3, 0.3, -1.72],
    ],
    n * 2 + 1,
  );
}

// Hull, cockpit, cabin, mast and fittings. Bow towards -z.
function hull(s: Solid, color: Colour, you: boolean) {
  const c = color;
  const cream = [250, 243, 228];
  const teak = [172, 126, 84];
  const teak2 = [148, 104, 68];
  const deck = [236, 224, 200];
  const metal = [206, 210, 212];
  const N = 20;
  const half = (u: number) => 1.12 * Math.pow(Math.sin(Math.min(1, 0.015 + u * 1.0) * Math.PI * 0.57), 0.72);
  const top = (u: number) => 0.97 - 0.4 * u + 0.14 * u * u;
  const ring = (u: number) => {
    const w = half(u);
    const y = top(u);
    const z = (d: number) => -3.55 + 7.0 * u + d * 1.0 * Math.pow(1 - u, 4) - d * 0.22 * Math.pow(u, 6); // the bow rakes back below, the stern tucks under
    return [
      [w, y, z(0)],
      [w * 1.015, y - 0.11, z(0.1)],
      [w * 0.985, 0.24, z(0.45)],
      [w * 0.95, 0.13, z(0.6)],
      [w * 0.76, -0.12, z(0.85)],
      [w * 0.4, -0.36, z(1.1)],
      [0, -0.46, z(1.2)],
    ];
  };
  const cols = [cream, c, cream, shade(c, 0.5), shade(c, 0.45), shade(c, 0.4)];
  const R = Array.from({ length: N + 1 }, (_, i) => ring(i / N));
  for (let i = 0; i < N; i++)
    for (let j = 0; j < 6; j++) {
      const a = R[i][j];
      const b = R[i + 1][j];
      const d = R[i + 1][j + 1];
      const e = R[i][j + 1];
      const m = (p: Vec): Vec3 => [-p[0], p[1], p[2]];
      s.quad(a, b, d, e, cols[j]);
      s.quad(m(e), m(d), m(b), m(a), cols[j]);
    }
  {
    const T = R[N];
    for (let j = 0; j < 6; j++) {
      const a = T[j];
      const e = T[j + 1];
      s.quad([-a[0], a[1], a[2]], [-e[0], e[1], e[2]], e, a, j ? (j === 2 ? cream : shade(c, 0.82)) : cream);
    }
  }
  // Deck, cut away for the cockpit
  const C0 = 0.35;
  const C1 = 3.05;
  const w = 0.6;
  const seat = 0.52;
  const sole = 0.3;
  for (let i = 0; i < N; i++) {
    const a = R[i][0];
    const b = R[i + 1][0];
    const mid = (a[2] + b[2]) / 2;
    const open = mid > C0 && mid < C1;
    if (!open) s.quad([-a[0], a[1], a[2]], [-b[0], b[1], b[2]], b, a, deck);
    else
      for (const k of [1, -1]) {
        const A = [k * a[0], a[1], a[2]];
        const B = [k * b[0], b[1], b[2]];
        const F = [k * w, b[1], b[2]];
        const G = [k * w, a[1], a[2]];
        k > 0 ? s.quad(G, F, B, A, deck) : s.quad(A, B, F, G, deck);
        const g = [k * w, seat, a[2]];
        const f = [k * w, seat, b[2]];
        const g2 = [k * 0.3, seat, a[2]];
        const f2 = [k * 0.3, seat, b[2]];
        const g3 = [k * 0.3, sole, a[2]];
        const f3 = [k * 0.3, sole, b[2]];
        const q = (p1: Vec, p2: Vec, p3: Vec, p4: Vec, col: Colour) =>
          k > 0 ? s.quad(p1, p2, p3, p4, col) : s.quad(p4, p3, p2, p1, col);
        q(G, g, f, F, cream);
        q(g2, f2, f, g, i % 2 ? teak : teak2);
        q(g2, g3, f3, f2, cream);
        if (k > 0) s.quad([-0.3, sole, a[2]], [-0.3, sole, b[2]], f3, g3, i % 2 ? teak2 : teak);
      }
  }
  for (const z of [C0 - 0.02, C1 + 0.02]) {
    const y = top((z + 3.55) / 7);
    z < 1
      ? s.quad([-w, sole, z], [w, sole, z], [w, y, z], [-w, y, z], cream)
      : s.quad([w, sole, z], [-w, sole, z], [-w, y, z], [w, y, z], cream);
  }
  for (const k of [1, -1]) s.box(k * (w + 0.04), 0.66, (C0 + C1) / 2 - 0.1, 0.07, 0.15, C1 - C0 - 0.2, 0, teak); // coaming
  // Cabin: sloping front, dark windows, hatch, handrails
  const cab = (z: number, a: number, y0: number, b: number, y1: number, z1: number) => [
    [-a, y0, z],
    [a, y0, z],
    [b, y1, z1],
    [-b, y1, z1],
  ];
  const F = cab(-2.05, 0.36, 0.8, 0.34, 1.12, -1.55);
  const B = cab(0.34, 0.62, 0.66, 0.52, 1.2, 0.3);
  const roof = [240, 236, 224];
  s.quad(F[1], F[0], F[3], F[2], cream);
  s.quad(B[0], B[1], B[2], B[3], cream);
  s.quad(F[3], B[3], B[2], F[2], roof);
  s.quad(B[1], F[1], F[2], B[2], cream);
  s.quad(F[0], B[0], B[3], F[3], cream);
  const side = (u: number, v: number, k: number, o = 0.012): Vec3 => {
    const l = (a: number, b: number, t: number) => a + (b - a) * t;
    const lo = [l(F[1][0], B[1][0], u), l(F[1][1], B[1][1], u), l(F[1][2], B[1][2], u)];
    const hi = [l(F[2][0], B[2][0], u), l(F[2][1], B[2][1], u), l(F[2][2], B[2][2], u)];
    return [k * (l(lo[0], hi[0], v) + o), l(lo[1], hi[1], v), l(lo[2], hi[2], v)];
  };
  for (const [u0, u1] of [
    [0.2, 0.42],
    [0.5, 0.84],
  ]) {
    const q = (k: number): [Vec3, Vec3, Vec3, Vec3] => [
      side(u1, 0.34, k),
      side(u0, 0.34, k),
      side(u0 + 0.02, 0.78, k),
      side(u1, 0.78, k),
    ];
    s.quad(...q(1), [38, 58, 74]);
    const m = q(-1);
    s.quad(m[1], m[0], m[3], m[2], [38, 58, 74]);
  }
  s.box(0, 1.17, -0.15, 0.5, 0.06, 0.7, 0, [206, 200, 186]);
  s.quad([-0.2, 0.7, 0.355], [0.2, 0.7, 0.355], [0.2, 1.16, 0.33], [-0.2, 1.16, 0.33], [58, 44, 36]);
  s.box(0, 0.93, -2.35, 0.4, 0.05, 0.4, 0, [150, 172, 178]);
  for (const k of [1, -1]) s.tube([k * 0.4, 1.19, -1.2], [k * 0.46, 1.25, 0.15], 0.022, 0.022, 5, teak2);
  // Mast, crosstrees and wires, rail at the bow, winches
  s.tube([0, 0.9, -0.95], [0, 9.2, -0.95], 0.075, 0.05, 7, metal);
  for (const k of [1, -1]) {
    s.tube([0, 5.3, -0.95], [k * 0.72, 5.42, -0.8], 0.03, 0.02, 5, metal);
    if (!you) s.tube([0, 7.6, -0.95], [k * 1.02, 0.85, -0.6], 0.014, 0.014, 4, [70, 76, 84]);
    s.cone(k * 0.78, 0.74, 1.5, 0.09, 0.07, 0.15, 8, metal);
    const P = [
      [k * 0.1, 1.36, -3.5],
      [k * 0.5, 1.32, -2.7],
      [k * 0.82, 1.26, -1.9],
    ];
    s.tube(P[0], P[1], 0.018, 0.018, 5, metal);
    s.tube(P[1], P[2], 0.018, 0.018, 5, metal);
    s.tube(P[1], [k * 0.5, 0.85, -2.7], 0.018, 0.018, 5, metal);
    s.tube(P[2], [k * 0.8, 0.8, -1.9], 0.018, 0.018, 5, metal);
  }
  s.tube([-0.1, 1.36, -3.5], [0.1, 1.36, -3.5], 0.018, 0.018, 5, metal);
  s.tube([0, 9.1, -0.95], [0, top(1), 3.4], 0.012, 0.012, 4, [70, 76, 84]);
  s.tube([0, 7.9, -1.0], [0, 1.0, -3.4], 0.012, 0.012, 4, [70, 76, 84]);
  s.box(0, 0.7, 3.12, 1.2, 0.05, 0.07, 0, [70, 76, 84]); // track for the mainsheet
}
// Tiller, turning about the stern
const tiller = (s: Solid) => {
  s.tube([0, 0.0, 0], [0, 0.16, -1.25], 0.035, 0.025, 6, [150, 96, 54]);
  s.box(0, -0.75, 0.1, 0.06, 0.8, 0.3, 0, [236, 230, 214]);
};

// Paddle boarder standing up. Arms are drawn separately so they can follow the paddle.
function rider(s: Solid, i: number, id?: NightId | null): Rider {
  const skin = SKIN[[0, 1, 2, 3, 4, 1][i]];
  const hair = HAIR[[0, 1, 1, 3, 2, 4][i]];
  const suit = [
    [44, 52, 78],
    [226, 61, 46],
    [60, 120, 90],
    [250, 176, 52],
    [88, 74, 142],
    [36, 120, 136],
  ][(i + 1) % 6];
  const top = i % 2 ? skin : suit;
  const vest = i % 3 === 0;
  for (const k of [1, -1]) {
    const hip: Vec3 = [k * 0.1, 1.04, 0.1];
    const knee: Vec3 = [k * 0.16, 0.62, -0.02];
    const foot: Vec3 = [k * 0.17, 0.26, 0.12];
    limb(s, [hip, knee, foot], [0.115, 0.085, 0.05], [i % 2 ? suit : skin, skin]);
    s.tube(hip, mix(hip, knee, 0.5), 0.125, 0.115, 8, suit);
    s.ball(k * 0.17, 0.235, 0.04, 0.055, 0.045, 0.13, skin, 6);
  }
  s.ball(0, 1.08, 0.11, 0.19, 0.14, 0.15, suit, 9);
  s.tube([0, 1.08, 0.11], [0, 1.6, 0.02], 0.155, 0.2, 9, vest ? [255, 146, 48] : top);
  s.ball(0, 1.6, 0.02, 0.215, 0.1, 0.14, vest ? suit : top, 9);
  if (vest) s.tube([0, 1.32, 0.06], [0, 1.37, 0.055], 0.185, 0.19, 9, [60, 60, 66]);
  if (id) {
    dress.hat(s, id, 0, 1.96, -0.02, 0, 0.15, i);
    dress.trim(s, id, 0, 1.72, 0, 0, 0.15, i, suit);
  }
  head(
    s,
    0,
    1.96,
    -0.02,
    0,
    0.15,
    skin,
    hair,
    id !== undefined ? (i ? 2 : 1) : [1, 0, 2, 3, 4, 0][i],
    [
      [246, 242, 232],
      [226, 61, 46],
      [246, 242, 232],
      [236, 214, 160],
      [246, 242, 232],
      [72, 190, 184],
    ][i],
  );
  return { skin, sleeve: i % 2 ? skin : vest ? suit : top };
}
// A dog sitting on the front of a board. kind: 0 golden, 1 white with patches, 2 small and black, 3 brown with pointy ears
function dog(s: Solid, kind: number) {
  const coats: [fur: Colour, dark: Colour, size: number, pointy: number, vest: Colour][] = [
    [[222, 170, 98], [186, 128, 66], 1, 0, [226, 61, 46]],
    [[246, 240, 228], [120, 78, 52], 0.92, 0, [72, 190, 184]],
    [[58, 54, 60], [36, 34, 40], 0.74, 1, [250, 176, 52]],
    [[158, 104, 62], [92, 58, 40], 0.86, 1, [120, 150, 220]],
  ];
  const [fur, dark, k, pointy, coat] = coats[kind];
  const P = (x: number, y: number, z: number): Vec3 => [x * k, 0.2 + (y - 0.2) * k, -1.2 + (z + 1.2) * k];
  const B = (x: number, y: number, z: number, a: number, b: number, c: number, col: Colour, n = 8) => {
    const q = P(x, y, z);
    s.ball(q[0], q[1], q[2], a * k, b * k, c * k, col, n);
  };
  const T = (a: Vec3, b: Vec3, r0: number, r1: number, col: Colour) => s.tube(P(...a), P(...b), r0 * k, r1 * k, 7, col);
  B(0, 0.38, -0.96, 0.18, 0.17, 0.22, fur, 9);
  T([0, 0.4, -0.98], [0, 0.74, -1.24], 0.165, 0.13, fur);
  T([0, 0.47, -1.04], [0, 0.66, -1.18], 0.178, 0.16, coat);
  T([0, 0.7, -1.2], [0, 0.93, -1.35], 0.125, 0.1, fur); // body in a little life jacket
  for (const q of [1, -1]) {
    T([q * 0.085, 0.62, -1.26], [q * 0.09, 0.24, -1.36], 0.05, 0.04, fur);
    B(q * 0.09, 0.23, -1.4, 0.05, 0.035, 0.07, fur, 6);
    B(q * 0.15, 0.27, -1.06, 0.055, 0.06, 0.13, fur, 6);
    pointy
      ? s.cone(...P(q * 0.09, 1.0, -1.32), 0.055 * k, 0, 0.16 * k, 5, dark)
      : B(q * 0.145, 0.9, -1.32, 0.04, 0.12, 0.07, dark, 7);
    B(q * 0.062, 0.965, -1.475, 0.022, 0.024, 0.02, [24, 22, 26], 5);
  }
  B(0, 0.93, -1.36, 0.145, 0.135, 0.15, fur, 10);
  B(0, 0.885, -1.51, 0.075, 0.062, 0.11, kind === 2 ? [92, 84, 84] : [250, 236, 212], 7);
  B(0, 0.92, -1.615, 0.032, 0.026, 0.024, [24, 22, 26], 6);
  B(0, 0.82, -1.55, 0.03, 0.05, 0.02, [240, 110, 120], 5); // tongue out
  if (kind === 1) {
    B(0.09, 0.99, -1.36, 0.075, 0.08, 0.1, dark, 7);
    B(-0.1, 0.42, -0.9, 0.1, 0.11, 0.12, dark, 7);
  }
}
const dogTail = (s: Solid, kind: number) => {
  const c = [
    [222, 170, 98],
    [246, 240, 228],
    [58, 54, 60],
    [158, 104, 62],
  ][kind];
  const k = [1, 0.92, 0.74, 0.86][kind];
  s.tube([0, 0, 0], [0, 0.22 * k, 0.2 * k], 0.045 * k, 0.02 * k, 6, c);
};
const INKY = [24, 22, 26];
const WHITE = [250, 247, 240];
// A cat in a life jacket, bolt upright and not pleased
function cat(s: Solid) {
  const f = [232, 146, 74];
  const d = [186, 98, 44];
  const z = -1.12;
  s.ball(0, 0.36, z + 0.1, 0.16, 0.16, 0.18, f, 9);
  s.tube([0, 0.4, z + 0.08], [0, 0.78, z - 0.02], 0.15, 0.1, 8, f);
  s.tube([0, 0.44, z + 0.065], [0, 0.7, z + 0.005], 0.178, 0.14, 8, [44, 150, 170]);
  s.tube([0, 0.55, z + 0.04], [0, 0.59, z + 0.03], 0.168, 0.162, 8, [255, 226, 90]);
  s.ball(0, 0.93, z - 0.05, 0.15, 0.125, 0.135, f, 10);
  for (const k of [1, -1]) {
    s.tube([k * 0.06, 0.6, z - 0.08], [k * 0.065, 0.23, z - 0.15], 0.042, 0.036, 6, f);
    s.ball(k * 0.065, 0.23, z - 0.18, 0.04, 0.032, 0.055, WHITE, 6);
    s.cone(k * 0.09, 1.01, z - 0.03, 0.055, 0, 0.14, 4, d);
    s.ball(k * 0.058, 0.945, z - 0.165, 0.032, 0.024, 0.02, [206, 226, 92], 6);
    s.ball(k * 0.056, 0.945, z - 0.182, 0.009, 0.024, 0.008, INKY, 5);
    s.tube([k * 0.1, 0.99, z - 0.16], [k * 0.022, 0.962, z - 0.185], 0.012, 0.012, 4, INKY);
    s.ball(k * 0.035, 0.893, z - 0.17, 0.042, 0.034, 0.03, WHITE, 6);
  }
  s.ball(0, 0.91, z - 0.2, 0.016, 0.012, 0.012, [240, 130, 130], 5);
  for (const y of [1.035, 0.99]) s.ball(0, y, z - 0.06, 0.1, 0.018, 0.115, d, 7);
  s.tube([0.1, 0.27, z + 0.24], [0.24, 0.25, z + 0.02], 0.038, 0.034, 6, f);
  s.tube([0.24, 0.25, z + 0.02], [0.17, 0.25, z - 0.16], 0.036, 0.028, 6, d);
}
// A paper basket of fish and chips standing on y, about a metre wide when k is 1.
function basket(s: Solid, x: number, y: number, z: number, k: number) {
  const RED = [222, 52, 40];
  const PAPER = [255, 250, 238];
  const at = (a: number, h: number, b: number): Vec3 => [x + a * k, y + h * k, z + b * k];
  // four sides that lean out, checked like a picnic cloth
  const N = 5;
  for (let side = 0; side < 4; side++) {
    const turn = (u: number, h: number) => {
      const w = 0.36 + 0.14 * h;
      const a = (u * 2 - 1) * w;
      const [p, q] = [
        [a, w],
        [w, -a],
        [-a, -w],
        [-w, a],
      ][side];
      return at(p, h * 0.42, q);
    };
    for (let i = 0; i < N; i++)
      for (let j = 0; j < 2; j++)
        s.quad(
          turn(i / N, j / 2),
          turn((i + 1) / N, j / 2),
          turn((i + 1) / N, (j + 1) / 2),
          turn(i / N, (j + 1) / 2),
          (i + j) % 2 ? PAPER : RED,
        );
  }
  s.quad(at(-0.47, 0.34, 0.47), at(0.47, 0.34, 0.47), at(0.47, 0.34, -0.47), at(-0.47, 0.34, -0.47), [196, 130, 30]);
  const GOLD = [
    [255, 206, 74],
    [246, 184, 48],
    [255, 222, 112],
  ];
  for (let i = 0; i < 14; i++) {
    const a = i * 2.4;
    const r = 0.14 + (i % 4) * 0.09;
    const [u, v] = [Math.sin(a) * r, Math.cos(a) * r];
    s.tube(at(u, 0.3, v), at(u * 1.5, 0.72 + (i % 3) * 0.1, v * 1.5), 0.055 * k, 0.05 * k, 4, GOLD[i % 3]);
  }
  // the fish lies across the top, with its tail over the edge
  s.ball(x - 0.02 * k, y + 0.78 * k, z + 0.12 * k, 0.44 * k, 0.15 * k, 0.2 * k, [178, 94, 26], 9);
  for (const h of [1, -1])
    s.tube(at(0.36, 0.8, 0.12), at(0.64, 0.8 + h * 0.15, 0.12), 0.05 * k, 0.1 * k, 5, [152, 76, 20]);
  s.ball(x - 0.3 * k, y + 0.66 * k, z + 0.42 * k, 0.13 * k, 0.13 * k, 0.07 * k, [255, 240, 90], 7);
}
// A seagull standing at the origin, facing -z. Wings are drawn separately.
function gull(s: Solid) {
  s.ball(0, 0.3, 0, 0.13, 0.13, 0.27, WHITE, 10);
  s.ball(0, 0.35, 0.06, 0.135, 0.09, 0.24, [150, 160, 172], 9);
  s.ball(0, 0.34, 0.32, 0.06, 0.028, 0.12, [44, 46, 52], 7);
  s.tube([0, 0.36, -0.16], [0, 0.54, -0.22], 0.075, 0.065, 7, WHITE);
  s.ball(0, 0.57, -0.23, 0.085, 0.08, 0.095, WHITE, 9);
  s.ball(0, 0.55, -0.355, 0.024, 0.026, 0.085, [250, 196, 50], 6);
  s.ball(0, 0.535, -0.4, 0.014, 0.014, 0.02, [226, 61, 46], 5);
  for (const k of [1, -1]) {
    s.ball(k * 0.062, 0.59, -0.275, 0.014, 0.016, 0.014, INKY, 5);
    s.tube([k * 0.05, 0.2, 0.02], [k * 0.05, 0, 0.02], 0.012, 0.012, 5, [244, 160, 60]);
    s.ball(k * 0.05, 0.01, -0.02, 0.035, 0.01, 0.05, [244, 160, 60], 5);
  }
}
// A Canada goose, standing at the origin, or in the air with its neck out and its feet tucked up
function goose(s: Solid, flying = false) {
  s.ball(0, 0.56, 0.08, 0.25, 0.24, 0.46, [142, 116, 92], 11);
  s.ball(0, 0.5, -0.2, 0.2, 0.19, 0.24, [214, 198, 176], 9);
  s.ball(0, 0.56, 0.52, 0.13, 0.09, 0.16, WHITE, 7);
  s.ball(0, 0.6, 0.62, 0.09, 0.035, 0.14, INKY, 6);
  if (flying) {
    s.tube([0, 0.6, -0.28], [0, 0.68, -0.95], 0.1, 0.062, 8, INKY);
    s.ball(0, 0.69, -1.02, 0.085, 0.08, 0.125, INKY, 9);
    s.ball(0, 0.67, -1.17, 0.04, 0.03, 0.09, [40, 38, 42], 6);
    for (const k of [1, -1]) {
      s.ball(k * 0.055, 0.655, -1, 0.042, 0.06, 0.055, WHITE, 7);
      s.ball(k * 0.068, 0.72, -1.08, 0.013, 0.015, 0.013, WHITE, 5);
      s.tube([k * 0.09, 0.4, 0.2], [k * 0.09, 0.42, 0.62], 0.024, 0.022, 5, [60, 54, 52]);
    }
    return;
  }
  s.tube([0, 0.6, -0.28], [0, 0.95, -0.42], 0.1, 0.068, 8, INKY);
  s.tube([0, 0.95, -0.42], [0, 1.24, -0.4], 0.068, 0.062, 8, INKY);
  s.ball(0, 1.27, -0.44, 0.085, 0.08, 0.125, INKY, 9);
  s.ball(0, 1.25, -0.59, 0.04, 0.03, 0.09, [40, 38, 42], 6);
  for (const k of [1, -1]) {
    s.ball(k * 0.055, 1.235, -0.42, 0.042, 0.06, 0.055, WHITE, 7);
    s.ball(k * 0.068, 1.3, -0.5, 0.013, 0.015, 0.013, WHITE, 5);
    s.tube([k * 0.09, 0.36, 0.06], [k * 0.1, 0.02, 0.04], 0.024, 0.022, 5, [60, 54, 52]);
    s.ball(k * 0.1, 0.02, -0.03, 0.06, 0.018, 0.1, [60, 54, 52], 6);
  }
}
// A parrot, standing at the origin
function parrot(s: Solid) {
  const r = [226, 54, 44];
  const b = [40, 120, 214];
  s.ball(0, 0.15, 0.01, 0.075, 0.13, 0.08, r, 8);
  s.ball(0, 0.31, -0.02, 0.068, 0.068, 0.072, r, 8);
  s.tube([0, 0.1, 0.06], [0, -0.16, 0.15], 0.035, 0.012, 5, b);
  for (const k of [1, -1]) {
    s.ball(k * 0.066, 0.15, 0.03, 0.025, 0.1, 0.065, b, 7);
    s.ball(k * 0.066, 0.13, 0.055, 0.02, 0.05, 0.04, [250, 204, 52], 6);
    s.ball(k * 0.045, 0.315, -0.06, 0.025, 0.032, 0.026, WHITE, 6);
    s.ball(k * 0.062, 0.325, -0.07, 0.01, 0.011, 0.01, INKY, 5);
  }
  s.ball(0, 0.3, -0.095, 0.022, 0.036, 0.03, [246, 236, 208], 6);
  s.ball(0, 0.275, -0.105, 0.012, 0.02, 0.014, INKY, 5);
}
// An otter floating through life on its back, on somebody else's board
function otter(s: Solid) {
  const f = [122, 84, 58];
  const l = [214, 184, 146];
  const z = -1.05;
  s.ball(0, 0.32, z, 0.17, 0.13, 0.44, f, 10);
  s.ball(0, 0.375, z, 0.125, 0.09, 0.34, l, 9);
  s.ball(0, 0.4, z - 0.5, 0.13, 0.115, 0.13, f, 10);
  s.ball(0, 0.47, z - 0.51, 0.085, 0.06, 0.08, l, 8);
  s.ball(0, 0.53, z - 0.5, 0.024, 0.016, 0.02, INKY, 5);
  s.tube([0, 0.3, z + 0.36], [0.05, 0.27, z + 0.78], 0.075, 0.025, 7, f);
  for (const k of [1, -1]) {
    s.ball(k * 0.058, 0.5, z - 0.56, 0.015, 0.015, 0.015, INKY, 5);
    s.ball(k * 0.115, 0.42, z - 0.54, 0.025, 0.03, 0.025, f, 5);
    s.tube([k * 0.13, 0.4, z - 0.24], [k * 0.04, 0.49, z - 0.13], 0.04, 0.032, 6, f);
    s.ball(k * 0.1, 0.43, z + 0.38, 0.045, 0.07, 0.03, f, 6);
  }
  const r = [214, 74, 44];
  const q = z - 0.15; // lunch: a crayfish
  s.ball(0, 0.54, q, 0.045, 0.04, 0.1, r, 7);
  s.ball(0, 0.53, q + 0.13, 0.035, 0.025, 0.06, [186, 58, 36], 6);
  s.ball(0, 0.52, q + 0.2, 0.055, 0.012, 0.035, r, 5);
  for (const k of [1, -1]) {
    s.tube([k * 0.03, 0.55, q - 0.07], [k * 0.1, 0.59, q - 0.13], 0.014, 0.014, 5, r);
    s.ball(k * 0.115, 0.6, q - 0.17, 0.032, 0.022, 0.05, r, 6);
    s.tube([k * 0.015, 0.56, q - 0.09], [k * 0.05, 0.66, q - 0.2], 0.006, 0.004, 4, r);
  }
}
// Jimothy, Seattle's round raccoon: a ball with a bandit mask, no neck, very little leg and hardly any tail. id is tonight's costume.
function raccoon(s: Solid, id?: NightId | null): Rider {
  const g = [146, 142, 146];
  const d = [50, 46, 52];
  const l = [204, 198, 192];
  const y = 0.9;
  const face = -0.36;
  s.ball(0, y, 0, 0.55, 0.53, 0.52, g, 16);
  s.ball(0, y - 0.1, -0.09, 0.43, 0.4, 0.46, l, 13);
  s.ball(0, y + 0.1, 0.1, 0.5, 0.46, 0.47, [122, 118, 124], 13); // fur, belly, darker back
  for (const k of [1, -1]) {
    s.tube([k * 0.2, 0.5, 0.02], [k * 0.22, 0.24, 0], 0.12, 0.085, 7, g);
    s.ball(k * 0.22, 0.24, -0.07, 0.09, 0.055, 0.16, d, 7); // stubby legs, dark feet
    s.ball(k * 0.24, y + 0.5, -0.12, 0.105, 0.12, 0.05, d, 8);
    s.ball(k * 0.24, y + 0.49, -0.155, 0.065, 0.078, 0.035, l, 7); // round ears straight on the body
    s.ball(k * 0.15, y + 0.3, face - 0.035, 0.13, 0.042, 0.06, WHITE, 7);
    s.ball(k * 0.155, y + 0.2, face - 0.06, 0.145, 0.085, 0.075, d, 9);
    s.ball(k * 0.125, y + 0.21, face - 0.125, 0.036, 0.038, 0.024, WHITE, 6);
    s.ball(k * 0.122, y + 0.21, face - 0.145, 0.022, 0.025, 0.014, INKY, 5);
    s.ball(k * 0.2, y + 0.09, face - 0.05, 0.1, 0.055, 0.07, WHITE, 7);
  }
  s.ball(0, y + 0.3, face - 0.03, 0.035, 0.1, 0.07, d, 6);
  s.ball(0, y + 0.12, face - 0.13, 0.095, 0.075, 0.12, WHITE, 9);
  s.ball(0, y + 0.16, face - 0.25, 0.042, 0.034, 0.03, INKY, 7); // stripe, snout, nose
  s.ball(0, y - 0.12, 0.55, 0.13, 0.13, 0.12, d, 8);
  s.ball(0, y - 0.1, 0.63, 0.1, 0.1, 0.09, l, 8);
  s.ball(0, y - 0.08, 0.7, 0.075, 0.075, 0.07, d, 7); // what there is of a tail
  if (id) dress.hat(s, id, 0, y + 0.42, -0.08, 0, 0.2, 1);
  return {
    skin: d,
    sleeve: g,
    hold: [
      [-0.45, 0.16],
      [0.45, -0.2],
    ],
    sh: [y + 0.02, -0.2],
    oar: [0.6, 0.88, -0.52],
  };
}
// One flat wing reaching out to +x. The other side is mirrored.
function wing(s: Solid, len: number, wide: number, col: Colour, tipCol: Colour) {
  const q = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, k: Colour) => {
    s.quad(a, b, c, d, k);
    s.quad(d, c, b, a, k);
  };
  q([0, 0, -wide * 0.4], [0, 0, wide * 0.6], [len * 0.6, 0.02, wide * 0.5], [len * 0.6, 0.02, -wide * 0.45], col);
  q([len * 0.6, 0.02, -wide * 0.45], [len * 0.6, 0.02, wide * 0.5], [len, 0, wide * 0.4], [len, 0, wide * 0.1], tipCol);
}
function board(s: Solid, col: Colour, bag = true) {
  // a real board outline: pointed, lifted nose and square-ish tail
  const N = 14;
  const st = (i: number) => {
    const u = i / N;
    const w = 0.42 * Math.pow(Math.sin(Math.PI * Math.min(0.94, 0.02 + u * 0.92)), 0.55);
    const y = 0.1 + 0.2 * Math.pow(Math.max(0, 0.35 - u) / 0.35, 2);
    return { w, y, z: -2.1 + 4.1 * u };
  };
  const light = mix(col, [255, 255, 255], 0.55);
  for (let i = 0; i < N; i++) {
    const a = st(i);
    const b = st(i + 1);
    const t = 0.07;
    const on = i > 4 && i < 12;
    s.quad(
      [-a.w * 0.8, a.y + t, a.z],
      [-b.w * 0.8, b.y + t, b.z],
      [b.w * 0.8, b.y + t, b.z],
      [a.w * 0.8, a.y + t, a.z],
      on ? [74, 80, 90] : i === 2 || i === 3 ? light : col,
    );
    for (const k of [1, -1]) {
      const q = (p1: Vec, p2: Vec, p3: Vec, p4: Vec, c: Colour) =>
        k > 0 ? s.quad(p1, p2, p3, p4, c) : s.quad(p4, p3, p2, p1, c);
      q([a.w * 0.8, a.y + t, a.z], [b.w * 0.8, b.y + t, b.z], [b.w, b.y, b.z], [a.w, a.y, a.z], light);
      q([a.w, a.y, a.z], [b.w, b.y, b.z], [b.w * 0.8, b.y - 0.1, b.z], [a.w * 0.8, a.y - 0.1, a.z], shade(col, 0.8));
    }
  }
  const e = st(N);
  s.quad(
    [-e.w, e.y - 0.08, e.z],
    [e.w, e.y - 0.08, e.z],
    [e.w * 0.8, e.y + 0.07, e.z],
    [-e.w * 0.8, e.y + 0.07, e.z],
    light,
  );
  if (bag) s.ball(0, 0.24, -1.35, 0.16, 0.07, 0.2, [226, 61, 46], 7); // dry bag
}
export {
  head,
  limb,
  crew,
  hull,
  tiller,
  rider,
  board,
  basket,
  dog,
  dogTail,
  cat,
  gull,
  goose,
  parrot,
  otter,
  raccoon,
  wing,
};
