// The shore of Lake Union, simplified: each landmark sits in its true direction from the lake, but closer and taller than life so it reads from a boat.
// real = shoreData from lakeunion.ts: hills, buildings and trees from city data. Without it, the invented hillsides are drawn.
import * as pc from 'playcanvas';
import { rainierData } from './lakeunion.ts';
import { EDGE, clamp, rng, shore, wrap } from './sim.ts';
import type { Stage } from './solid.ts';
import type { Colour, Night, ShoreData, Tint, Vec, Vec3 } from './types.ts';

/** What scene.ts hands over, on top of the usual tools. */
interface ShoreStage extends Omit<Stage, 'paint'> {
  /** Direction of the sun. */
  sun: pc.Vec3;
  real: ShoreData | null;
}

export function createSeattle({ dev, add, bright, Solid, shader, sun, real }: ShoreStage) {
  const hex = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
  const TAU = Math.PI * 2;
  // One material for everything: warm evening sun, haze with distance, and windows. A colour's 4th value picks the windows: 200 office glass, 150 homes.
  const mat = shader(
    'duck-city',
    `attribute vec3 aPosition; attribute vec3 aNormal; attribute vec4 aColor; uniform mat4 matrix_model; uniform mat4 matrix_viewProjection; varying vec3 vP; varying vec3 vN; varying vec4 vC;
      void main() { vec4 p = matrix_model * vec4(aPosition, 1.0); vP = p.xyz; vN = aNormal; vC = aColor; gl_Position = matrix_viewProjection * p; }`,
    `precision highp float; varying vec3 vP; varying vec3 vN; varying vec4 vC; uniform vec3 uEye; uniform vec3 uSun; uniform vec3 uHaze; uniform vec3 uAmb; uniform vec3 uLit; uniform vec4 uNight; uniform vec3 uFlash; // uNight: how dark, how many more windows are lit, snow
      float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main() {
        vec3 n = normalize(vN), c = pow(vC.rgb, vec3(2.2)); float sunny = max(dot(n, normalize(vec3(uSun.x, uSun.y + .25, uSun.z))), 0.0), dist = length(uEye - vP);
        c = mix(c, vec3(.80, .85, .95), smoothstep(.25, .6, n.y) * uNight.z * step(.5, vC.a));
        vec3 light = uAmb + vec3(.10, .09, .08) * n.y + uLit * sunny + uFlash * 1.2, glow = vec3(0.0);
        if (vC.a < .5) { glow = c * 1.15; light *= .25; } // lamps
        else if (vC.a < .9 && abs(n.y) < .5) {
          float office = step(.7, vC.a); vec2 cell = mix(vec2(2.6, 3.0), vec2(5.0, 5.2), office), uv = vec2(dot(vP, normalize(vec3(-n.z, 0.0, n.x))), vP.y) / cell, f = fract(uv), id = floor(uv) + floor(n.xz * 7.0);
          vec2 w = max(fwidth(uv), vec2(.001)), e = mix(vec2(.27, .28), vec2(.10, .20), office); float in1 = smoothstep(e.x - w.x, e.x + w.x, f.x) * smoothstep(e.x - w.x, e.x + w.x, 1.0 - f.x) * smoothstep(e.y - w.y, e.y + w.y, f.y) * smoothstep(e.y - w.y, e.y + w.y, 1.0 - f.y);
          float far = smoothstep(.45, 1.1, max(w.x, w.y)), lit = step(mix(.62, .66, office) - uNight.y, hash(id)); in1 = mix(in1, .42, far); lit = mix(lit, .36 + uNight.y, far);
          vec3 pane = mix(c * .35, mix(vec3(.13, .20, .30), vec3(.95, .55, .36) * (1.0 - uNight.x * .75), sunny * .75), .75); c = mix(c, pane, in1); glow = vec3(1.0, .66, .28) * in1 * lit * mix(.95, .7, office);
        }
        vec3 col = c * light + glow; col = pow(col, vec3(1.0 / 2.2)); gl_FragColor = vec4(mix(col, uHaze, smoothstep(140.0, 1500.0, dist) * .85), 1.0);
      }`,
    { cull: pc.CULLFACE_NONE },
    { aPosition: pc.SEMANTIC_POSITION, aNormal: pc.SEMANTIC_NORMAL, aColor: pc.SEMANTIC_COLOR },
  );
  const far = bright.clone();
  far.update(); // the mountain, which has its light painted on
  mat.setParameter('uEye', [0, 5, 0]);

  const s = Solid();
  const R = rng(7);
  const pick = <T>(a: T[]) => a[(R() * a.length) | 0];
  const n = 144;
  const win = (c: Colour) => [...c.slice(0, 3), 150];
  const glass = (c: Colour) => [...c.slice(0, 3), 200];
  const at = (a: number, out: number): [x: number, z: number] => {
    const x = Math.cos(a);
    const z = Math.sin(a);
    const r = shore(x * 100, 10 + z * 100) + out;
    return [x * r, 10 + z * r];
  };
  const face = (a: number) => -a + Math.PI / 2;
  const bump = (a: number, c: number, w: number) => Math.exp(-((wrap(a - c) / w) ** 2));
  const GAP = [-2.36, -0.8]; // where the ship canal leaves: north-west to Fremont, north-east to Portage Bay
  const gap = (a: number) => Math.max(bump(a, GAP[0], 0.1), bump(a, GAP[1], 0.1));
  const E = 0;
  const S = Math.PI / 2;
  const W = Math.PI;
  const N = -Math.PI / 2;
  const bytes = (t: string) => {
    const b = atob(t);
    const u = new Uint8Array(b.length);
    for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i);
    return new Int16Array(u.buffer);
  };
  const scan = (a: number, o: number) => {
    const { na, no, step, off, hill: H } = real!;
    const u = ((a / TAU + 0.5) * na - 0.5 + na) % na;
    const v = clamp((o - off) / step - 0.5, 0, no - 1.001);
    const i = u | 0;
    const j = v | 0;
    const f = u - i;
    const g = v - j;
    const h = (p: number, q: number) => H[(p % na) * no + q] / 10;
    return (h(i, j) * (1 - f) + h(i + 1, j) * f) * (1 - g) + (h(i, j + 1) * (1 - f) + h(i + 1, j + 1) * f) * g;
  }; // scanned height above the lake
  const hill = (a: number) =>
    7 + 60 * bump(a, W + 0.12, 0.62) + 46 * bump(a, E + 0.12, 0.62) + 17 * bump(a, N, 0.55) + 3 * Math.sin(a * 7);
  const land = (a: number, o: number) => {
    if (real) {
      const k = 1 - Math.min(1, gap(a) * 1.4);
      return (
        (o < 24 ? 1.6 + o * 0.05 : 2.8 + Math.max(0, scan(a, o) - 1) * clamp((o - 24) / 14, 0, 1)) * k - 2 * (1 - k)
      );
    }
    const h = hill(a);
    const k = 1 - Math.min(1, gap(a) * 1.4);
    return (o < 24 ? 1.6 + o * 0.05 : 2.8 + h * clamp((o - 24) / 230, 0, 1) ** 0.85) * k - 2 * (1 - k);
  };
  // Ground
  const ring = (o0: number, o1: number, col: Colour[]) => {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const b = ((i + 1) / n) * TAU;
      const p = (t: number, o: number): Vec3 => {
        const q = at(t, o);
        return [q[0], o < 0 ? -1 : land(t, o), q[1]];
      };
      s.quad(p(a, o0), p(b, o0), p(b, o1), p(a, o1), col[i % col.length]);
    }
  };
  ring(-3, 1, [[112, 104, 98]]);
  ring(1, 24, [
    [104, 112, 84],
    [98, 106, 80],
    [110, 110, 90],
  ]);
  if (real)
    for (let o = 24, i = 0; o < 420; o += i++ < 13 ? 18 : 81)
      ring(
        o,
        o + (i < 13 ? 18 : 81),
        [
          [
            [72, 96, 66],
            [66, 90, 62],
          ],
          [
            [62, 88, 62],
            [70, 92, 64],
          ],
          [
            [60, 84, 64],
            [56, 80, 62],
          ],
        ][Math.min(2, (i / 4) | 0)],
      ); // fine enough to follow the scanned ground
  else {
    ring(24, 80, [
      [72, 96, 66],
      [66, 90, 62],
    ]);
    ring(80, 150, [
      [62, 88, 62],
      [70, 92, 64],
    ]);
    ring(150, 260, [
      [60, 84, 64],
      [56, 80, 62],
    ]);
    ring(260, 420, [[62, 82, 72]]);
  }

  const walls = [
    '#d9cdb8',
    '#b9c4c6',
    '#8fa3a8',
    '#c9b08a',
    '#a8653f',
    '#7d8f7a',
    '#e8dfcc',
    '#6b7f92',
    '#94514a',
    '#cfd3cf',
    '#a89878',
  ].map(hex);
  const roofs = ['#4b4a57', '#5d4a44', '#3d4a55', '#6a5a50', '#4d5a50'].map(hex);
  const tree = (x: number, y: number, z: number, k = 1) => {
    if (R() < 0.62) {
      const t = (9 + R() * 10) * k;
      const g = [38 + R() * 16, 66 + R() * 16, 50];
      s.cone(x, y - 1, z, t * 0.035, t * 0.03, t * 0.2, 5, [84, 62, 48]);
      for (let j = 0; j < 4; j++)
        s.cone(
          x,
          y - 1 + t * (0.12 + j * 0.2),
          z,
          t * (0.25 - j * 0.05),
          t * (j < 3 ? 0.05 : 0),
          t * 0.3,
          7,
          g.map(v => v * (0.92 + j * 0.09)),
        );
    } else {
      const r = (2.6 + R() * 2.4) * k;
      s.ball(x, y + r * 1.1, z, r, r * 1.1, r, [92 + R() * 40, 104 + R() * 14, 52], 6);
    }
  };

  // A house: walls, roof with eaves, chimney, porch, sometimes a dormer
  const house = (x: number, y: number, z: number, w: number, h: number, d: number, f: number, up = 0) => {
    const c = win(pick(walls));
    const rc = pick(roofs);
    const cf = Math.cos(f);
    const sf = Math.sin(f);
    const p = (a: number, b: number, e: number): Vec3 => [x + a * cf + e * sf, y + b, z - a * sf + e * cf];
    const rise = 2 + R() * 1.6;
    const W = w / 2 + 0.7;
    const E = d / 2 + 0.8;
    const trim = [238, 232, 218];
    s.box(x, y - 4, z, w, h + 4, d, f, c);
    s.tri(p(-w / 2, h, d / 2), p(w / 2, h, d / 2), p(0, h + rise, d / 2), c);
    s.tri(p(w / 2, h, -d / 2), p(-w / 2, h, -d / 2), p(0, h + rise, -d / 2), c);
    for (const k of [1, -1]) {
      const lo = h - 0.35;
      const A = p(k * W, lo, E);
      const B = p(k * W, lo, -E);
      const C = p(0, h + rise + 0.15, -E);
      const G = p(0, h + rise + 0.15, E);
      k > 0 ? s.quad(A, B, C, G, rc) : s.quad(B, A, G, C, rc);
      s.quad(A, G, p(0, h + rise - 0.25, E), p(k * W, lo - 0.4, E), trim);
    }
    {
      const q = p(w * 0.25, h + rise * 0.2, -d * 0.15);
      s.box(q[0], q[1], q[2], 0.9, rise + 1, 0.9, f, [150, 92, 76]);
    }
    if (R() < 0.5) {
      const q = p(0, 0, -d / 2 - 1.1);
      const t = p(0, 2.5, -d / 2 - 1.1);
      s.box(q[0], q[1] - 3, q[2], w * 0.7, 3.2, 2.2, f, trim);
      s.box(t[0], t[1], t[2], w * 0.8, 0.35, 2.8, f, rc);
    }
    if (R() < 0.35) {
      const q = p(w * 0.22, h + 0.2, -d * 0.1);
      s.box(q[0], q[1], q[2], 2.6, 1.7, 3, f + Math.PI / 2, c, 1, rc);
    }
  };
  const block = (x: number, y: number, z: number, w: number, h: number, d: number, f: number) => {
    const c = pick(walls);
    const cf = Math.cos(f);
    const sf = Math.sin(f);
    s.box(x, y - 4, z, w, h + 4, d, f, win(c));
    s.box(x, y + h, z, w + 0.8, 0.7, d + 0.8, f, [226, 220, 206]);
    s.box(x + 2 * cf, y + h + 0.7, z - 2 * sf, 4, 2.2, 3.6, f, [120, 118, 120]);
    for (let k = 3; k < h - 1; k += 3)
      for (const e of [-1, 1])
        s.box(
          x + w * 0.3 * e * cf - (d / 2 + 0.6) * sf,
          y + k,
          z - w * 0.3 * e * sf - (d / 2 + 0.6) * cf,
          3.4,
          0.9,
          1.2,
          f,
          [214, 210, 200],
        );
  }; // flats with balconies
  const office = (x: number, z: number, w: number, h: number, d: number, f: number, c: Colour) => {
    s.box(x, 0, z, w, h, d, f, glass(c));
    s.box(
      x,
      h,
      z,
      w + 0.6,
      0.7,
      d + 0.6,
      f,
      c.map((v: number) => v * 0.7),
    );
    s.box(x + (R() - 0.5) * w * 0.4, h + 0.7, z, w * 0.3, 1.6 + R() * 1.5, d * 0.35, f, [128, 130, 134]);
    if (R() < 0.4) s.box(x, h * 0.55, z, w + 1.6, 0.6, d + 1.6, f, [226, 222, 210]);
    if (R() < 0.3)
      for (let i = -1; i < 2; i++) s.ball(x + i * w * 0.25, h + 1.2, z + d * 0.3, 1.2, 1.1, 1.2, [78, 108, 62], 5);
  }; // roof plant, ledges, roof gardens
  const lamp = (x: number, y: number, z: number, h = 4.4) => {
    s.tube([x, y, z], [x, y + h, z], 0.11, 0.08, 4, [70, 72, 78]);
    s.ball(x, y + h + 0.2, z, 0.42, 0.36, 0.42, [255, 214, 140, 100], 6);
  };
  // The road that rings the lake, with street lamps and parked cars, and a second one up the hill
  for (const [o, wd] of real
    ? [[25, 5]]
    : [
        [25, 5],
        [92, 4.4],
      ])
    for (let i = 0; i < 180; i++) {
      const a = (i / 180) * TAU;
      const b = ((i + 1) / 180) * TAU;
      if (gap(a) > 0.06 || gap(b) > 0.06) continue;
      const P = (t: number, q: number): Vec3 => {
        const m = at(t, q);
        return [m[0], land(t, q) + 0.35, m[1]];
      };
      s.quad(P(a, o), P(b, o), P(b, o + wd), P(a, o + wd), [84, 84, 92]);
      if (i % 2 === 0) {
        const m = at(a, o - 0.8);
        lamp(m[0], land(a, o - 0.8), m[1]);
      }
      if (R() < 0.55) {
        const t = a + 0.012;
        const m = at(t, o + 1.1);
        const y = land(t, o + 1.1) + 0.4;
        const c = pick([
          [196, 60, 50],
          [230, 230, 226],
          [60, 84, 120],
          [44, 48, 56],
          [150, 156, 160],
          [226, 178, 60],
        ]);
        const f = face(t);
        s.box(m[0], y + 0.3, m[1], 4.2, 0.8, 1.8, f, c);
        s.box(m[0], y + 1.1, m[1], 2.2, 0.7, 1.6, f, [52, 64, 78]);
      }
    }

  // Hillsides: Queen Anne to the west, Capitol Hill to the east, Wallingford to the north. Terraced rows of homes with apartments mixed in.
  for (let i = 0; i < (real ? 0 : 860); i++) {
    const a = R() * TAU;
    const south = bump(a, S, 0.55);
    const o = 30 + Math.pow(R(), 0.9) * 225;
    if (gap(a) > 0.12 || south > 0.45) continue;
    const [x, z] = at(a, o);
    const y = land(a, o);
    if (i % 20 < 8) {
      const big = R() < 0.09;
      const w = big ? 14 + R() * 14 : 7 + R() * 5;
      const h = big ? 10 + R() * 9 : 5 + R() * 4;
      big
        ? block(x, y, z, w, h, 12, face(a) + (R() - 0.5) * 0.25)
        : house(x, y, z, w, h, 8 + R() * 3, face(a) + (R() - 0.5) * 0.25);
    } else tree(x, y, z);
  }
  for (let i = 0; i < 130; i++) {
    const a = R() * TAU;
    if (gap(a) < 0.1) {
      const o = 9 + R() * 14;
      const [x, z] = at(a, o);
      tree(x, land(a, o), z, 0.6);
    }
  }

  // The real buildings, each on the scanned ground where it belongs: walls and roof coloured by size, windows from the shared material.
  if (real) {
    const B = bytes(real.b);
    const offices = [
      [120, 146, 160],
      [164, 172, 170],
      [150, 110, 88],
      [98, 122, 142],
      [190, 184, 170],
    ];
    const flat = [
      [176, 170, 164],
      [150, 148, 152],
      [196, 184, 166],
    ];
    for (let p = 0; p < B.length;) {
      const gx = B[p] / 8;
      const gz = B[p + 1] / 8;
      const a = B[p + 2] / 1000;
      const o = B[p + 3] / 8;
      const area = B[p + 4];
      const nv = B[p + 5];
      const nt = B[p + 6];
      const V = p + 7;
      const F = V + nv * 3;
      const y = land(a, o);
      p = F + nt * 3;
      let top = 0;
      for (let i = 0; i < nv; i++) top = Math.max(top, B[V + i * 3 + 1] / 8);
      const big = area > 900;
      const wall = big && (top > 9 || area > 2500) ? glass(pick(offices)) : win(pick(walls));
      const roof = big ? pick(flat) : pick(roofs);
      const P = (i: number): Vec3 => {
        const k = V + B[F + i] * 3;
        const h = B[k + 1];
        return [gx + B[k] / 8, y + (h < 2 ? -6 : h / 8), gz + B[k + 2] / 8];
      };
      for (let t = 0; t < nt; t++) {
        const q = P(t * 3);
        const u = P(t * 3 + 1);
        const w = P(t * 3 + 2);
        const e = [0, 1, 2].map(i => u[i] - q[i]);
        const g = [0, 1, 2].map(i => w[i] - q[i]);
        const nx = e[1] * g[2] - e[2] * g[1];
        const ny = e[2] * g[0] - e[0] * g[2];
        const nz = e[0] * g[1] - e[1] * g[0];
        s.tri(q, u, w, Math.abs(ny) > 0.3 * Math.hypot(nx, ny, nz) ? roof : wall);
      }
    }
    const K = bytes(real.t);
    for (let i = 0; i < K.length; i += 5)
      tree(K[i] / 4, land(K[i + 2] / 1000, K[i + 3] / 8), K[i + 1] / 4, clamp(K[i + 4] / 8 / 20, 0.55, 1.25));
  }

  // Houseboats: two rows along docks, on the Eastlake and Westlake shores
  const hull = (x: number, z: number, yaw: number, l: number, c: Colour, mast: number) => {
    s.box(x, 0.1, z, 2.2, 0.9, l, yaw, c);
    s.box(x, 1, z, 1.3, 0.6, l * 0.4, yaw, [240, 238, 228]);
    if (mast) {
      s.cone(x, 1, z, 0.1, 0.06, mast, 4, [226, 222, 212]);
      const c = Math.cos(yaw);
      const q = Math.sin(yaw);
      const e = l * 0.42;
      s.tube(
        [x, 2.5, z],
        [x + q * e, 2.5, z + c * e],
        0.22,
        0.16,
        5,
        pick([
          [60, 90, 130],
          [226, 220, 206],
          [150, 54, 48],
        ]),
      );
      for (const k of [-1, 1])
        s.tube(
          [x, 1 + mast * 0.94, z],
          [x + q * l * 0.48 * k, 1, z + c * l * 0.48 * k],
          0.025,
          0.025,
          3,
          [120, 124, 130],
        );
    }
  };
  const homes = [
    '#b5483a',
    '#2f6f7e',
    '#e2b04a',
    '#5b7d5a',
    '#ece2cc',
    '#7b4b3a',
    '#3d5a80',
    '#c9743f',
    '#8d9b9e',
    '#a63d4f',
  ].map(hex);
  for (const [c, w] of EDGE.filter(q => q[3] === 'homes'))
    for (let a = c - w; a < c + w; a += 0.047) {
      if (Math.abs(wrap(a + 0.27)) < 0.1) continue; // the seaplane dock
      for (const o of [-13, -2]) {
        const [x, z] = at(a, o + R() * 1.5);
        const h = 3 + R() * 3.4;
        const f = face(a);
        const kind = R();
        s.box(x, 0, z, 8.4, 0.7, 9.6, f, [112, 92, 74]);
        s.box(x, 0.7, z, 6 + R() * 1.6, h, 7.4, f, win(pick(homes)), kind < 0.6 ? 1.6 + R() * 1.6 : 0, pick(roofs));
        if (kind > 0.8) s.box(x, 0.7 + h, z, 4, 2.4, 4.4, f, win(pick(homes)), 0);
        const c = Math.cos(f);
        const q = Math.sin(f);
        const P = (l: number, y: number, m: number): Vec3 => [x + l * c + m * q, y, z - l * q + m * c];
        for (const k of [-4, 4]) s.tube(P(k, 0.7, -4.7), P(k, 1.7, -4.7), 0.07, 0.07, 4, [236, 230, 214]);
        s.tube(P(-4, 1.7, -4.7), P(4, 1.7, -4.7), 0.06, 0.06, 4, [236, 230, 214]); // deck rail
        if (R() < 0.6)
          for (let i = 0; i < 6; i++) {
            const u = i / 5;
            const m = P(-3.6 + 7.2 * u, 3.1 - 1.1 * Math.sin(u * Math.PI), -4.8);
            s.ball(...m, 0.16, 0.16, 0.16, [255, 210, 120, 100], 4);
          } // string lights
        {
          const m = P(-3.2 + R() * 6, 0.7, -4.1);
          s.box(...m, 0.9, 0.5, 0.6, f, [150, 90, 60]);
          s.ball(m[0], 1.5, m[2], 0.55, 0.5, 0.5, [86, 126, 66], 5);
        }
        if (R() < 0.4) {
          const m = P(-2 + R() * 4, 0.15, -5.9);
          s.ball(
            ...m,
            1.9,
            0.25,
            0.36,
            pick([
              [232, 90, 50],
              [250, 200, 60],
              [60, 150, 170],
            ]),
            7,
          );
        }
      } // planters, and a kayak tied up in front
      const [x, z] = at(a + 0.0235, -9);
      s.box(x, 0.1, z, 1.6, 0.5, 24, face(a), [146, 122, 96]);
      lamp(x, 0.6, z, 2.6);
    }
  // Marinas: a fence of masts on the Westlake side and at the south end
  for (const [m, [c, w]] of EDGE.filter(q => q[3] === 'marina').entries())
    for (let i = 0, k = [16, 18, 12][m]; i < k; i++) {
      const a = c - w + (2 * w * i) / k;
      for (const o of [-10, -21])
        if (R() < 0.85) {
          const [x, z] = at(a, o);
          hull(
            x,
            z,
            face(a),
            6 + R() * 4,
            pick([
              [240, 238, 230],
              [44, 70, 100],
              [160, 52, 44],
              [230, 226, 214],
            ]),
            8 + R() * 7,
          );
        }
    }

  // South Lake Union: the old armory that holds the history museum, a park, then glass offices and cranes
  {
    const a = S + 0.16;
    const [x, z] = at(a, 20);
    const c = [234, 226, 206];
    s.box(x, 0, z, 46, 11, 22, face(a), win(c));
    s.box(x, 0, z, 24, 17, 24, face(a), win(c));
    s.box(x, 17, z, 25, 1, 25, face(a), [206, 198, 180]);
    s.box(x, 18, z, 0.5, 9, 0.5, 0, [220, 214, 204]);
    s.box(x + 2, 24, z, 4, 2.4, 0.2, 0, [196, 52, 44]);
  }
  for (let i = 0; i < (real ? 0 : 34); i++) {
    const a = S + (R() - 0.5) * 1.35;
    const o = 56 + R() * 120;
    const [x, z] = at(a, o);
    const h = (Math.abs(a - 2.02) < 0.1 ? 4 : 8) + R() * R() * (Math.abs(a - 2.02) < 0.1 ? 3 : 17);
    office(
      x,
      z,
      18 + R() * 16,
      h,
      16 + R() * 10,
      (R() - 0.5) * 0.16,
      pick([
        [120, 146, 160],
        [164, 172, 170],
        [150, 110, 88],
        [98, 122, 142],
        [190, 184, 170],
      ]),
    );
  }
  for (const [x, z, h, yaw] of [
    [-78, 372, 33, 0.5],
    [142, 384, 37, -0.7],
  ]) {
    const c = [236, 140, 40];
    s.box(x, 0, z, 1.3, h, 1.3, 0, c);
    s.box(x + 9 * Math.cos(yaw), h, z - 9 * Math.sin(yaw), 40, 1.2, 1, yaw, c);
    s.box(x, h, z, 1, 6, 1, 0, c);
  }

  // Downtown: heights are to scale with each other. Set back far enough for the tops to stay in view.
  {
    const s = Solid();
    const T = 0.15;
    const tower = (x: number, z: number, w: number, d: number, ft: number, c: Colour, yaw = 0.1) =>
      s.box(x, 0, z, w, ft * T, d, yaw, glass(c));
    for (let i = 0; i < 58; i++) {
      const x = -120 + R() * 370;
      const z = 600 + R() * 190;
      const w = 17 + R() * 14;
      const d = 17 + R() * 12;
      const ft = 170 + R() * 270 * (1 - Math.abs(i / 58 - 0.5));
      const c = pick([
        [132, 136, 156],
        [170, 158, 150],
        [110, 122, 146],
        [150, 162, 172],
        [186, 176, 162],
      ]);
      const k = R();
      tower(x, z, w, d, ft, c);
      s.box(
        x,
        ft * T,
        z,
        w + 0.8,
        1,
        d + 0.8,
        0.1,
        c.map((v: number) => v * 0.72),
      );
      if (k < 0.4) tower(x, z, w * 0.7, d * 0.7, ft + 45, c);
      else s.box(x + 2, ft * T, z, w * 0.4, 4.5, d * 0.4, 0.1, [120, 122, 130]);
      if (k > 0.82) {
        s.cone(x, ft * T + 4, z, 0.5, 0.2, 14, 5, [200, 200, 204]);
        s.ball(x, ft * T + 18, z, 1, 1, 1, [255, 70, 50, 100], 5);
      }
    }
    {
      const k = [46, 48, 60];
      const x = 128;
      const z = 760;
      tower(x, z, 34, 24, 943, k);
      tower(x - 17, z - 5, 20, 26, 800, k);
      tower(x + 18, z - 6, 18, 26, 660, k);
      for (const m of [4, -6]) {
        s.box(x + m, 943 * T, z, 0.8, 12, 0.8, 0, k);
        s.ball(x + m, 943 * T + 12, z, 1.1, 1.1, 1.1, [255, 70, 50, 100], 5);
      }
    } // Columbia Center: black, three steps
    {
      const x = 48;
      const z = 730;
      const c = [196, 160, 146];
      tower(x, z, 27, 27, 640, c);
      tower(x, z, 22, 22, 715, c);
      s.cone(x, 715 * T, z, 11, 5, 8.6, 10, [120, 146, 160]);
    } // 1201 Third Avenue: stepped, with a rounded crown
    for (let i = 0; i < 6; i++) tower(76 + i * 2.6, 700, 32 - i * 5.2, 24, 420 + i * 86, [142, 170, 186]); // Rainier Square: the stepped slope
    {
      const x = 6;
      const z = 742;
      const c = [206, 214, 214];
      tower(x, z, 27, 22, 740, c);
      tower(x + 9, z - 7, 16, 22, 690, c);
    } // Two Union Square: pale and curved
    {
      const x = 172;
      const z = 745;
      const c = [150, 172, 164];
      tower(x, z, 26, 22, 640, c);
      s.box(x, 640 * T, z, 20, 7, 18, 0.1, c, 7, [110, 140, 136]);
    } // Municipal Tower: green-grey with a peaked top
    {
      tower(98, 742, 24, 24, 630, [92, 70, 62]);
      tower(20, 700, 24, 22, 606, [176, 150, 132]);
      tower(-34, 690, 24, 24, 524, [118, 160, 178]);
      tower(-62, 676, 24, 24, 520, [136, 170, 180]);
      tower(148, 716, 22, 22, 573, [120, 78, 66]);
    }
    {
      const x = 206;
      const z = 770;
      const c = [236, 230, 214];
      s.box(x, 0, z, 13, 380 * T, 13, 0.1, win(c));
      s.cone(x, 380 * T, z, 7.5, 0, 14, 4, c);
    } // Smith Tower: white with a pyramid
    const e = add(new pc.MeshInstance(s.mesh(dev), mat));
    e.setLocalScale(0.72, 0.72, 0.72);
    e.setLocalPosition(38, 0, 215);
  }

  // Space Needle, south-west. Built in feet, so its real heights hold: 605 to the tip, narrowest at 373, saucer at 500, first deck at 100. Drawn stouter than life so it reads at this distance.
  {
    const s = Solid();
    const w = [250, 246, 236];
    const w2 = [226, 220, 208];
    const gold = [240, 150, 44];
    const glow = (c: Colour) => [...c, 100];
    const fat = 1.32;
    const disc = (y: number, r0: number, r1: number, h: number, col: Colour, n = 36) =>
      s.cone(0, y, 0, r0 * fat, r1 * fat, h, n, col);
    const r = (h: number) => (h < 373 ? 15 + 47 * (1 - h / 373) ** 1.9 : 15 + 24 * ((h - 373) / 127) ** 1.7) * fat;
    for (let k = 0; k < 3; k++) {
      const a = (k * TAU) / 3 + 0.62;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const f = (h: number, o: number, m = 0): Vec3 => [sa * (r(h) + m) + ca * o, h, ca * (r(h) + m) - sa * o];
      const gap = (h: number) => 8 + 5 * Math.max(0, 1 - h / 373) + (6 * Math.max(0, h - 373)) / 127;
      for (const o of [-1, 1])
        for (let i = 0; i < 20; i++) {
          const h0 = i * 25;
          const h1 = h0 + 25;
          const b = 4.4;
          const C = [
            [-b, 6.5],
            [b, 6.5],
            [b, -6.5],
            [-b, -6.5],
          ];
          const P = (h: number, q: Vec) => f(h, o * gap(h) + q[0], q[1]);
          for (let q = 0; q < 4; q++)
            s.quad(P(h0, C[q]), P(h0, C[(q + 1) % 4]), P(h1, C[(q + 1) % 4]), P(h1, C[q]), q === 0 ? w : w2);
        }
      for (let h = 40; h < 490; h += 45) s.tube(f(h, -gap(h)), f(h, gap(h)), 3.2, 3.2, 5, w2); // plates that tie each pair of legs together
      s.box(sa * 13 * fat, 0, ca * 13 * fat, 7, 495, 7, a, [150, 140, 128]);
      s.box(sa * 19 * fat, [250, 330, 150][k], ca * 19 * fat, 11, 17, 9, a, glow([255, 190, 70]));
    } // lift shafts and the three lifts
    s.cone(0, 0, 0, 9, 9, 495, 6, [168, 158, 144]);
    disc(0, 74, 70, 9, [186, 176, 160]);
    disc(96, 34, 40, 5, w);
    disc(101, 38, 38, 9, glow([255, 214, 140]));
    disc(110, 41, 36, 4, w);
    disc(478, 17, 40, 14, w2);
    disc(492, 40, 52, 9, w);
    disc(501, 50, 51, 10, glow([255, 206, 120]));
    disc(511, 53, 53, 3, w); // restaurant, lit from inside
    {
      const R0 = 53 * fat;
      const R1 = 71 * fat;
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TAU;
        const b = a + (TAU / 48) * 0.5;
        for (const y of [512, 515])
          s.quad(
            [Math.sin(a) * R0, y, Math.cos(a) * R0],
            [Math.sin(b) * R0, y, Math.cos(b) * R0],
            [Math.sin(b) * R1, y, Math.cos(b) * R1],
            [Math.sin(a) * R1, y, Math.cos(a) * R1],
            w,
          );
      }
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * TAU;
        const b = ((i + 1) / 48) * TAU;
        const q = (t: number, r: number, y: number): Vec3 => [Math.sin(t) * r, y, Math.cos(t) * r];
        s.quad(q(a, R1, 509), q(b, R1, 509), q(b, R1, 517), q(a, R1, 517), w);
        s.quad(q(a, R1 - 7, 509), q(b, R1 - 7, 509), q(b, R1, 509), q(a, R1, 509), w2);
        s.quad(q(a, R1, 517), q(b, R1, 517), q(b, R1 - 7, 517), q(a, R1 - 7, 517), w);
      }
    } // the halo, on its ring of spokes
    disc(514, 49, 47, 13, glow([214, 170, 120]));
    disc(527, 51, 50, 4, w);
    disc(531, 49, 30, 9, gold);
    disc(540, 30, 14, 8, gold);
    disc(548, 14, 11, 7, w);
    disc(555, 7, 5, 8, w2);
    s.cone(0, 562, 0, 4.4, 1.2, 43, 6, w);
    s.ball(0, 606, 0, 4, 4, 4, glow([255, 70, 50]), 7);
    const K = 0.152;
    const e = add(new pc.MeshInstance(s.mesh(dev), mat));
    e.setLocalScale(K, K, K);
    e.setLocalPosition(-285, 0, 640);
  }
  // Three broadcast masts on Queen Anne
  for (const [a, o] of [
    [W - 0.22, 232],
    [W - 0.1, 246],
    [W - 0.34, 238],
  ]) {
    const [x, z] = at(a, o);
    const y = land(a, o);
    for (let i = 0; i < 7; i++)
      s.box(x, y + i * 5, z, 2 - i * 0.2, 5, 2 - i * 0.2, 0, i % 2 ? [238, 232, 222] : [204, 62, 46]);
    s.ball(x, y + 36, z, 0.9, 0.9, 0.9, [255, 70, 50, 100], 5);
  }
  // The old steam plant on the south-east shore, with its row of stacks
  {
    const a = 0.82;
    const [x, z] = at(a, 26);
    const f = face(a);
    const c = [206, 196, 176];
    const u = [Math.cos(f), -Math.sin(f)];
    s.box(x, 0, z, 62, 14, 20, f, glass(c));
    s.box(x, 14, z, 63, 1.4, 21, f, [176, 166, 150]);
    for (let i = 0; i < 6; i++) {
      const k = -25 + i * 10;
      s.cone(x + u[0] * k, 15, z + u[1] * k, 1.5, 1.3, 13, 8, [58, 58, 64]);
      s.cone(x + u[0] * k, 27.7, z + u[1] * k, 1.7, 1.7, 0.8, 8, [90, 90, 96]);
    }
  }
  // St Mark's on the brow of Capitol Hill
  {
    const a = -0.12;
    const [x, z] = at(a, 236);
    const y = land(a, 236);
    s.box(x, y - 4, z, 30, 27, 26, face(a), win([206, 190, 170]));
    s.box(x, y + 23, z, 2, 6, 2, 0, [206, 190, 170]);
  }

  // A steel truss bridge between two points: deck, curved or straight lower edge, uprights and diagonals
  const beam = (p: Vec, q: Vec, w: number, c: Colour) => {
    const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const l = Math.hypot(d[0], d[2]) || 1;
    const nx = (-d[2] / l) * w;
    const nz = (d[0] / l) * w;
    const y = w;
    const v = (m: Vec, k: number, j: number): Vec3 => [m[0] + nx * k, m[1] + y * j, m[2] + nz * k];
    if (l < 0.5) return s.box(p[0], Math.min(p[1], q[1]), p[2], w * 2, Math.abs(d[1]), w * 2, 0, c);
    s.quad(v(p, 1, -1), v(q, 1, -1), v(q, 1, 1), v(p, 1, 1), c);
    s.quad(v(p, -1, -1), v(q, -1, -1), v(q, -1, 1), v(p, -1, 1), c);
    s.quad(v(p, -1, 1), v(q, -1, 1), v(q, 1, 1), v(p, 1, 1), c);
  };
  const truss = (
    A: Vec,
    Z: Vec,
    top: number,
    m: number,
    depth: (t: number) => number,
    wide: number,
    c: Colour,
    deck: Colour,
  ) => {
    const f = (t: number, y: number, k: number): Vec3 => {
      const dx = Z[0] - A[0];
      const dz = Z[1] - A[1];
      const l = Math.hypot(dx, dz);
      return [A[0] + dx * t - (dz / l) * k, y, A[1] + dz * t + (dx / l) * k];
    };
    beam(f(0, top, 0), f(1, top, 0), 1.6, deck);
    const yaw = -Math.atan2(Z[1] - A[1], Z[0] - A[0]);
    s.box(
      (A[0] + Z[0]) / 2,
      top + 1,
      (A[1] + Z[1]) / 2,
      Math.hypot(Z[0] - A[0], Z[1] - A[1]),
      1.6,
      wide * 2 + 2,
      yaw,
      deck,
    );
    for (const k of [-wide, wide])
      for (let i = 0; i < m; i++) {
        const t = i / m;
        const u = (i + 1) / m;
        const a0 = top - depth(t);
        const a1 = top - depth(u);
        beam(f(t, a0, k), f(u, a1, k), 0.75, c);
        beam(f(t, a0, k), f(t, top, k), 0.5, c);
        if (i % 2) beam(f(t, a0, k), f(u, top, k), 0.45, c);
        else beam(f(t, top, k), f(u, a1, k), 0.45, c);
      }
    return f;
  };
  // The road beyond a bridge's end: a plain viaduct that curves inland and sinks behind the hills, so no end shows from the lake.
  const onward = (A: Vec, Z: Vec, out: number, top: number, wide: number, c: Colour, cars: number) => {
    let x = Z[0];
    let z = Z[1];
    const h0 = Math.atan2(Z[1] - A[1], Z[0] - A[0]);
    const turn = wrap(out - h0);
    const n = 22;
    const L = 52;
    for (let i = 0; i < n; i++) {
      const h1 = h0 + turn * 0.85 * Math.min(1, (i + 1) / 5);
      const X = x + Math.cos(h1) * L;
      const Y = z + Math.sin(h1) * L;
      const y = top - Math.max(0, i - 2) * 2.2;
      const yaw = -h1;
      const mx = (x + X) / 2;
      const mz = (z + Y) / 2;
      s.box(mx, y - 2.6, mz, L + 3, 5.2, wide * 2 + 2, yaw, c);
      if (i < 12)
        for (const k of [-0.7, 0.7])
          s.box(X - Math.sin(h1) * wide * k, -2, Y + Math.cos(h1) * wide * k, 3, y, 3, yaw, [170, 166, 154]);
      if (i < cars) traffic([x, z], [X, Y], y + 2.6, 4, wide);
      x = X;
      z = Y;
    }
  };
  const traffic = (A: Vec, Z: Vec, y: number, m: number, off: number) => {
    const dx = Z[0] - A[0];
    const dz = Z[1] - A[1];
    const l = Math.hypot(dx, dz);
    const f = -Math.atan2(dz, dx);
    for (const k of [-off, off])
      s.box(
        (A[0] + Z[0]) / 2 - (dz / l) * (k * 1.25),
        y,
        (A[1] + Z[1]) / 2 + (dx / l) * (k * 1.25),
        l,
        1.3,
        0.25,
        f,
        [196, 196, 188],
      );
    for (let i = 0; i < m; i++) {
      const t = (i + R() * 0.7) / m;
      const k = i % 2 ? off * 0.55 : -off * 0.55;
      const x = A[0] + dx * t - (dz / l) * k;
      const z = A[1] + dz * t + (dx / l) * k;
      const bus = R() < 0.12;
      const L = bus ? 11 : 4.4;
      const c = bus
        ? [240, 190, 60]
        : pick([
            [196, 60, 50],
            [236, 236, 230],
            [60, 84, 120],
            [60, 64, 72],
            [170, 174, 178],
          ]);
      const w = i % 2 ? 1 : -1;
      s.box(x, y + 0.2, z, L, bus ? 2.8 : 1.5, 2, f, bus ? win(c) : c);
      s.ball(x + (dx / l) * L * 0.5 * w, y + 0.9, z + (dz / l) * L * 0.5 * w, 0.35, 0.3, 0.35, [255, 240, 190, 100], 4);
      s.ball(x - (dx / l) * L * 0.5 * w, y + 0.9, z - (dz / l) * L * 0.5 * w, 0.3, 0.25, 0.3, [255, 60, 40, 100], 4);
    }
    for (let i = 0; i < m; i += 2) {
      const t = (i + 0.5) / m;
      const k = off * 1.2 * (i % 4 ? 1 : -1);
      lamp(A[0] + dx * t - (dz / l) * k, y, A[1] + dz * t + (dx / l) * k, 6);
    }
  };
  {
    const [cx, cz] = at(GAP[0], 74);
    const t = GAP[0];
    const L = 215;
    const d = [-Math.sin(t) * L, Math.cos(t) * L];
    const P = [0.3, 0.7];
    const steel = [106, 124, 118]; // Aurora Bridge: two V-shaped cantilevers over the canal
    const f = truss(
      [cx - d[0], cz - d[1]],
      [cx + d[0], cz + d[1]],
      42,
      39,
      (u: number) => 5 + 27 * Math.max(0, 1 - Math.min(Math.abs(u - P[0]), Math.abs(u - P[1])) / 0.155) ** 1.35,
      5,
      steel,
      [150, 148, 140],
    );
    for (const p of P)
      for (const k of [-5, 5]) {
        const q = f(p, 0, k);
        s.box(q[0], -2, q[2], 7, 18, 7, 0, [176, 170, 158]);
      }
    for (const p of [0.03, 0.09, 0.15, 0.85, 0.91, 0.97])
      for (const k of [-5, 5]) {
        const q = f(p, 0, k);
        s.box(q[0], 0, q[2], 2.4, 42, 2.4, 0, [160, 156, 146]);
      }
    traffic([cx - d[0], cz - d[1]], [cx + d[0], cz + d[1]], 44.6, 26, 5);
    for (const k of [-1, 1]) onward([cx, cz], [cx + d[0] * k, cz + d[1] * k], t, 42, 5, [150, 148, 140], 5);
  }
  {
    const [cx, cz] = at(GAP[0], 130);
    const t = GAP[0];
    const u = [-Math.sin(t), Math.cos(t)];
    const yaw = -Math.atan2(u[1], u[0]);
    const blue = [52, 98, 160];
    const or = [232, 116, 44];
    s.box(cx, 9, cz, 96, 2.4, 8, yaw, blue);
    s.box(cx, 11.4, cz, 96, 0.8, 8.6, yaw, or);
    for (const k of [-20, 20])
      for (const j of [-5, 5])
        s.box(cx + u[0] * k + u[1] * j, 0, cz + u[1] * k - u[0] * j, 5, 20, 5, yaw, [214, 200, 176], 3, blue);
  } // the blue and orange Fremont Bridge
  {
    const [cx, cz] = at(GAP[1], 150);
    const t = GAP[1];
    const L = 240;
    const d = [-Math.sin(t) * L, Math.cos(t) * L];
    const f = truss(
      [cx - d[0], cz - d[1]],
      [cx + d[0], cz + d[1]],
      45,
      33,
      (u: number) => 9 + 6 * bump(u * 1, 0.5, 0.16),
      8,
      [124, 134, 136],
      [160, 158, 152],
    );
    s.box(cx, 36, cz, 2 * L, 1.2, 14, -Math.atan2(d[1], d[0]), [150, 148, 142]);
    for (let i = 0; i < 9; i++)
      if (i !== 4)
        for (const k of [-7, 7]) {
          const q = f(0.04 + i * 0.115, 0, k);
          s.box(q[0], -2, q[2], 4, 46, 4, 0, [178, 174, 164]);
        }
    traffic([cx - d[0], cz - d[1]], [cx + d[0], cz + d[1]], 47.6, 34, 8);
    for (const k of [-1, 1]) onward([cx, cz], [cx + d[0] * k, cz + d[1] * k], t, 45, 8, [160, 158, 152], 5);
  } // I-5 on the double-deck Ship Canal Bridge

  // Gas Works Park: a green mound beside the rusting towers of the old gas plant
  {
    const a0 = N + 0.02;
    const [gx, gz] = at(a0, 22);
    const rust = [116, 74, 52];
    const dark = [84, 58, 48];
    const pale = [150, 104, 70];
    const [mx, mz] = at(N - 0.16, 34);
    s.ball(mx, 0, mz, 40, 15, 24, [88, 122, 66], 18);
    for (let i = 0; i < 12; i++) {
      const x = mx - 18 + i * 3.1 + R();
      const z = mz - 2 + R() * 4;
      const y = 15 * Math.sqrt(Math.max(0, 1 - ((x - mx) / 40) ** 2)) - 0.4;
      s.cone(x, y, z, 0.3, 0.4, 1.3, 6, pick(homes));
      s.ball(x, y + 1.6, z, 0.26, 0.3, 0.26, [214, 164, 128], 5);
    } // the kite-flying hill
    for (const [x, y, c] of [
      [-20, 36, [232, 74, 60]],
      [6, 42, [80, 180, 200]],
      [24, 33, [250, 196, 60]],
    ] as [number, number, Colour][]) {
      const X = mx + x;
      const Z = mz + 4;
      s.quad([X, y - 3, Z], [X + 1.8, y, Z], [X, y + 1.6, Z], [X - 1.8, y, Z], [...c, 100]);
      for (let i = 0; i < 4; i++) s.box(X + 0.5 + i * 0.5, y - 4 - i * 1.1, Z, 0.7, 0.3, 0.1, 0, [...c, 100]);
      s.tube([X, y - 1, Z], [mx + x * 0.5, 15, mz], 0.05, 0.05, 3, [230, 226, 220]);
    }
    s.box(gx, 0.5, gz, 74, 1.6, 26, 0, [96, 122, 70]);
    for (const [x, z, r, h, c] of [
      [-20, 0, 4.4, 25, rust],
      [-9, 3, 4.4, 25, rust],
      [3, -1, 5.2, 30, dark],
      [15, 2, 5.2, 30, dark],
      [26, -2, 3, 18, pale],
      [32, 3, 2.4, 15, rust],
      [-29, 3, 2.6, 16, pale],
    ] as [number, number, number, number, Colour][]) {
      s.cone(gx + x, 1, gz + z, r, r, h * 0.72, 12, c);
      s.cone(gx + x, 1 + h * 0.72, gz + z, r * 1.08, r * 1.08, 1, 12, pale);
      s.cone(gx + x, 2 + h * 0.72, gz + z, r * 0.72, r * 0.66, h * 0.2, 10, c);
      s.cone(gx + x, 2 + h * 0.92, gz + z, r * 0.66, r * 0.2, h * 0.1, 10, dark);
      s.cone(gx + x + r * 0.5, 1 + h, gz + z, 0.5, 0.5, h * 0.18, 6, dark);
      for (const k of [0.24, 0.48]) s.cone(gx + x, 1 + h * k, gz + z, r * 1.1, r * 1.1, 0.5, 12, pale);
      s.box(gx + x + r, 1, gz + z + 1, 0.5, h * 0.74, 0.5, 0, pale);
    }
    for (const [x0, x1, y] of [
      [-20, -9, 17],
      [-9, 3, 20],
      [3, 15, 24],
      [15, 26, 14],
      [-29, -20, 11],
      [26, 32, 9],
    ]) {
      beam([gx + x0, y, gz + 1], [gx + x1, y, gz + 1], 0.7, pale);
      beam([gx + x0, y - 6, gz + 2], [gx + x1, y - 3, gz + 2], 0.45, rust);
    }
    for (const x of [-36, 40]) s.box(gx + x, 1, gz + 4, 9, 6, 8, 0, [156, 78, 60], 2.6, [92, 74, 66]);
  }
  // Floatplanes tied up on the Westlake shore
  for (let i = 0; i < 3; i++) {
    const a = 2.42 + i * 0.075;
    const [x, z] = at(a, -14);
    const f = face(a);
    const y = [255, 206, 62];
    const w = [248, 244, 234];
    s.box(x, 2, z, 1.5, 1.6, 9, f, w);
    s.box(x, 3.7, z, 13, 0.4, 1.9, f, y);
    for (const k of [-1.7, 1.7]) s.box(x + Math.cos(f) * k, 0.1, z - Math.sin(f) * k, 0.8, 0.8, 7, f, w);
    s.box(x - Math.sin(f) * 4, 3, z - Math.cos(f) * 4, 0.3, 2.4, 1.4, f, y);
  }
  for (const m of s.slices(dev, 12)) add(new pc.MeshInstance(m, mat));

  // Mount Rainier in its measured shape, turned the way Seattle sees it and drawn a little taller than life. Snow, bare rock on the steep faces, dusky foothills.
  {
    const m = Solid();
    const { n: K, r: Q, top, h } = rainierData;
    const X = 585;
    const Z = 1262;
    const U = 41;
    const V = 0.052;
    const ray = (i: number, j: number) => {
      const a = (((i % K) + 0.5 * (j % 2)) / K) * TAU;
      const e = j ? h[(j - 1) * K + (i % K)] : top;
      return [X + Math.sin(a) * Q[j] * U, (e - 1000) * V - 4, Z + Math.cos(a) * Q[j] * U, e];
    };
    const mixc = (p: Vec, q: Vec, k: number) => p.map((v: number, i: number) => v + (q[i] - v) * clamp(k, 0, 1));
    const sl = Math.hypot(sun.x, sun.y, sun.z);
    const face3 = (A: Vec, B: Vec, C: Vec) => {
      const u = [0, 1, 2].map(i => B[i] - A[i]);
      const w = [0, 1, 2].map(i => C[i] - A[i]);
      let q = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...q) * (q[1] < 0 ? -1 : 1) || 1;
      q = q.map(v => v / l);
      const lit = clamp(0.08 + (1.05 * (q[0] * sun.x + q[1] * sun.y + q[2] * sun.z)) / sl, 0, 1);
      const e = (A[3] + B[3] + C[3]) / 3;
      const snow = mixc([150, 122, 158], [255, 222, 190], lit);
      const stone = mixc([112, 88, 122], [186, 128, 120], lit);
      const low = mixc([158, 116, 134], [206, 146, 134], lit);
      m.tri(
        A.slice(0, 3),
        B.slice(0, 3),
        C.slice(0, 3),
        mixc(low, q[1] < 0.6 && e < 4200 ? stone : snow, (e - 1500) / 450),
      );
    };
    for (let i = 0; i < K; i++)
      for (let j = 0; j < Q.length - 1; j++) {
        const a = ray(i, j);
        const b = ray(i + 1, j);
        const c = ray(i, j + 1);
        const d = ray(i + 1, j + 1);
        if (!j) face3(a, c, d);
        else if (j % 2) {
          face3(a, c, d);
          face3(a, d, b);
        } else {
          face3(a, c, b);
          face3(b, c, d);
        }
      }
    add(new pc.MeshInstance(m.mesh(dev), far));
  }
  return {
    look: (eye: pc.Vec3) => mat.setParameter('uEye', [eye.x, eye.y, eye.z]),
    flash: (f: Tint) => mat.setParameter('uFlash', f),
    tone(N: Night, sunA: number[], hz: number[]) {
      const k = N.dark;
      mat.setParameter('uSun', sunA);
      mat.setParameter('uHaze', hz);
      mat.setParameter('uFlash', [0, 0, 0]);
      mat.setParameter('uNight', [k, N.more, N.snow, 0]);
      mat.setParameter(
        'uAmb',
        k ? N.ambient.map((v: number, i: number) => v * [0.4, 0.4, 0.56][i] * 1.55 * (1 - k * 0.35)) : [0.4, 0.4, 0.56],
      );
      mat.setParameter(
        'uLit',
        k ? N.light.map((v: number) => v * (0.95 - k * 0.55)) : N.id === 'toga' ? [1.35, 1.1, 0.8] : [1.35, 0.92, 0.6],
      );
      const h = N.haze;
      const d = [0.96, 0.72, 0.6];
      const [er, eg, eb] = k ? h.map((v, i) => Math.min(1, (v / d[i]) * 1.12)) : [1, 1, 1];
      far.emissive.set(er, eg, eb);
      far.update();
    },
  };
}
