// The race committee's boat: an old party barge anchored at the right-hand end of the start line, and the three officials on it.
// scene.ts makes one and calls draw() every frame. It reads the race from sim.ts and never changes it.
import * as pc from 'playcanvas';
import * as dress from './dress.ts';
import * as looks from './looks.ts';
import { COURSE, D, clamp, wrap } from './sim.ts';
import type { Solid, Stage } from './solid.ts';
import type { Boat, Colour, NightId, Point, Race, Vec3 } from './types.ts';

const BARGE = COURSE.barge;
const DECK = 1.02;
const WOOD = [168, 112, 66];
const WOOD2 = [146, 94, 54];
const DARK = [92, 60, 38];
const CREAM = [250, 243, 228];
const NAVY = [36, 48, 82];
const GOLD = [255, 201, 51];
const RED = [226, 61, 46];
const INK = [28, 34, 44];
const WHITE = [250, 249, 244];
const METAL = [198, 204, 208];
export const LATE = 0.9; // how long after the real start they remember the horn, in seconds

/** What scene.ts hands over, on top of the usual tools. */
interface CommitteeStage extends Stage {
  duckMesh: (body: Colour, head: Colour, beak: Colour, k: number, night?: NightId | null) => pc.Mesh;
  /** The visitor asked for less movement. */
  calm: boolean;
  /** Leaves a ring on the water. */
  foam?: (at: pc.Vec3) => void;
}
interface SignOptions {
  /** Colour of a painted border. */
  edge?: string;
  /** Tilts the lines a little, in radians. */
  wonky?: number;
  /** How far the middle hangs down, in metres. */
  sag?: number;
}
/** Upper and lower arm. */
type Arm = pc.Entity[];
/** A paid beer on its way over. T = how long it takes, t = how long it has been going. */
interface Thrown extends Point {
  e: pc.Entity;
  t: number;
  T: number;
  you?: boolean;
}

export function createCommittee({ dev, add, Solid, paint, bright, duckMesh, calm, foam }: CommitteeStage) {
  const L = looks;
  const root = new pc.Entity();
  let night: NightId | null = null;
  /** Fish and chips instead of beer. Then the barge is a chip shop. */
  let kids = false;
  const vec = (x: number, y: number, z: number) => new pc.Vec3(x, y, z);
  const part = (f: (s: Solid) => void, to: pc.Entity, m: pc.Material = paint) => {
    const s = Solid();
    f(s);
    return add(new pc.MeshInstance(s.mesh(dev), m), to);
  };
  const group = (to: pc.Entity) => {
    const e = new pc.Entity();
    to.addChild(e);
    return e;
  };
  // Painted words on a board or a cloth, w by h metres, facing the way its entity faces (+z)
  function words(w: number, h: number, lines: string[], bg: string, ink: string, to: pc.Entity, o: SignOptions = {}) {
    const c = document.createElement('canvas');
    const k = 512 / w;
    c.width = 512;
    c.height = Math.round(h * k);
    const g = c.getContext('2d')!;
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, c.height);
    if (o.edge) {
      g.strokeStyle = o.edge;
      g.lineWidth = 12;
      g.strokeRect(6, 6, 500, c.height - 12);
    }
    g.fillStyle = ink;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const step = (c.height - 24) / lines.length;
    lines.forEach((t, i) => {
      let px = step * (t.length < 3 ? 1.05 : 0.84);
      do g.font = `${px}px "Lilita One", "Arial Black", sans-serif`;
      while (g.measureText(t).width > 470 && (px *= 0.95));
      g.save();
      g.translate(256, 12 + step * (i + 0.54));
      g.rotate((o.wonky || 0) * (i % 2 ? -1 : 1));
      g.fillText(t, 0, 0);
      g.restore();
    });
    const m = new pc.Mesh(dev);
    const W = w / 2;
    const sag = o.sag || 0;
    const N = 12;
    const P: number[] = [];
    const U: number[] = [];
    const V: number[] = [];
    const I: number[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const y = -sag * 4 * u * (1 - u);
      P.push(-W + w * u, y - h / 2, 0, -W + w * u, y + h / 2, 0);
      U.push(u, 0, u, 1);
      V.push(0, 0, 1, 0, 0, 1);
      if (i < N) {
        const q = i * 2;
        I.push(q, q + 2, q + 3, q, q + 3, q + 1);
      }
    }
    m.setPositions(P);
    m.setNormals(V);
    m.setUvs(0, U);
    m.setIndices(I);
    m.update();
    return add(new pc.MeshInstance(m, dress.clothMap(dress.canvasTexture(dev, c))), to);
  }
  const can = (s: Solid, x: number, y: number, z: number, k = 1) => {
    s.cone(x, y, z, 0.1 * k, 0.1 * k, 0.28 * k, 9, GOLD);
    s.cone(x, y + 0.07 * k, z, 0.104 * k, 0.104 * k, 0.14 * k, 9, RED);
  };

  /** What they are paid in. */
  const treat = (s: Solid, x: number, y: number, z: number, k = 1) =>
    kids ? L.basket(s, x, y, z, 0.34 * k) : can(s, x, y, z, k);

  // ---- The barge. Bow towards -z; the start line is on its left, -x. ----
  const hull = (s: Solid) => {
    const w = 2.5;
    const z0 = -5.4;
    const z1 = 5.4;
    const side = (y: number, h: number, o: number, col: Colour) => {
      s.quad([-w - o, y, z1], [-w - o, y + h, z1], [-w - o, y + h, z0 + 1.1], [-w - o, y, z0 + 1.1], col);
      s.quad([w + o, y, z0 + 1.1], [w + o, y + h, z0 + 1.1], [w + o, y + h, z1], [w + o, y, z1], col);
      s.quad([-w - o, y, z1 + o], [w + o, y, z1 + o], [w + o, y + h, z1 + o], [-w - o, y + h, z1 + o], col);
      s.quad(
        [-w - o, y, z0 + 1.1],
        [-w - o, y + h, z0 + 1.1],
        [-w * 0.55, y + h, z0 - o],
        [-w * 0.55, y, z0 + 0.3 - o],
        col,
      );
      s.quad(
        [w * 0.55, y, z0 + 0.3 - o],
        [w * 0.55, y + h, z0 - o],
        [w + o, y + h, z0 + 1.1],
        [w + o, y, z0 + 1.1],
        col,
      );
      s.quad(
        [w * 0.55, y, z0 + 0.3 - o],
        [-w * 0.55, y, z0 + 0.3 - o],
        [-w * 0.55, y + h, z0 - o],
        [w * 0.55, y + h, z0 - o],
        col,
      );
    };
    side(-0.4, 0.55, 0, [58, 74, 66]);
    side(0.15, 0.22, 0, WOOD2);
    side(0.37, 0.22, 0, WOOD);
    side(0.59, 0.22, 0, WOOD2);
    side(0.81, 0.21, 0.05, CREAM); // weedy waterline, then planks
    for (let i = 0; i < 12; i++) {
      const a = z0 + ((z1 - z0) * i) / 12;
      const b = z0 + ((z1 - z0) * (i + 1)) / 12;
      const h = (z: number) => Math.min(w, w * 0.55 + ((z - z0) / 1.1) * w * 0.45);
      s.quad([-h(a), DECK, a], [-h(b), DECK, b], [h(b), DECK, b], [h(a), DECK, a], i % 2 ? WOOD : [180, 126, 78]);
    }
    for (const z of [-2.6, 4.7])
      for (const k of [1, -1]) {
        s.tube([k * 2.5, 0.5, z], [k * 2.78, 0.5, z], 0.4, 0.4, 12, [44, 44, 48]);
        s.tube([k * 2.7, 0.5, z], [k * 2.8, 0.5, z], 0.2, 0.2, 10, WOOD2);
      } // old tyres
    s.box(1.0, 0.5, -5.55, 0.16, 0.5, 0.1, 0, METAL);
    s.tube([1, 0.7, -5.5], [2.2, -0.6, -8.6], 0.03, 0.03, 5, [214, 200, 170]); // anchor rope
    // Cabin with a flat roof, a leaning stove pipe and a lifebuoy
    s.box(0.35, DECK, -2.95, 3.2, 1.75, 2.6, 0, [92, 158, 160]);
    s.box(0.35, DECK + 1.75, -2.95, 3.7, 0.14, 3.1, 0, CREAM);
    s.box(0.35, DECK, -2.95, 3.24, 0.3, 2.64, 0, [64, 118, 122]);
    for (const z of [-2.2]) s.box(-1.27, DECK + 0.72, z, 0.06, 0.62, 0.8, 0, [255, 224, 150]);
    s.box(0.75, DECK, -1.63, 0.8, 1.5, 0.06, 0, DARK);
    s.box(-0.45, DECK + 0.75, -1.63, 0.75, 0.6, 0.06, 0, [255, 224, 150]);
    s.tube([1.4, DECK + 1.8, -3.6], [1.62, DECK + 2.75, -3.7], 0.13, 0.13, 8, INK);
    s.cone(1.62, DECK + 2.75, -3.7, 0.26, 0.02, 0.2, 8, INK);
    // Posts for the lights, and a rail that has seen better days
    for (const [x, z, l] of [
      [-2.35, -3.9, 0],
      [2.35, -3.9, 0],
      [-2.35, 5.2, 0.14],
      [2.35, 5.2, -0.1],
    ])
      s.tube([x, DECK, z], [x + l, 4.35, z], 0.055, 0.045, 6, CREAM);
    for (const [a, b] of [
      [
        [2.35, -3.9],
        [2.35, 5.2],
      ],
      [
        [-2.35, 5.2],
        [2.35, 5.2],
      ],
    ])
      for (const y of [0.42, 0.8])
        s.tube([a[0], DECK + y, a[1]], [b[0], DECK + y - (y > 0.5 ? 0.08 : 0), b[1]], 0.03, 0.03, 5, CREAM);
    for (const z of [-1, 2]) s.tube([2.35, DECK, z], [2.35, DECK + 0.8, z], 0.035, 0.035, 5, CREAM);
    // Grill, coolers, a tray of buns
    for (const a of [0.4, 2.5, 4.6])
      s.tube(
        [1.35 + Math.sin(a) * 0.34, DECK, 2.7 + Math.cos(a) * 0.34],
        [1.35, DECK + 0.75, 2.7],
        0.025,
        0.03,
        5,
        INK,
      );
    if (kids) {
      // a deep fryer, with the next basket ready
      s.box(1.35, DECK + 0.45, 2.7, 1.0, 0.45, 0.8, 0, METAL);
      s.box(1.35, DECK + 0.9, 2.7, 0.84, 0.03, 0.64, 0, [240, 180, 50]);
      L.basket(s, 1.35, DECK + 0.88, 2.7, 0.5);
      // the counter, and a striped awning over it
      s.box(-1.5, DECK + 0.62, -2.95, 0.5, 0.08, 2.5, 0, WOOD);
      L.basket(s, -1.52, DECK + 0.7, -2.1, 0.32);
      for (let i = 0; i < 8; i++) {
        const z = -4.25 + i * 0.325;
        const col = i % 2 ? WHITE : RED;
        const [a, b] = [z, z + 0.325];
        const [top, low] = [DECK + 1.86, DECK + 1.5];
        for (const y of [0, -0.02])
          y
            ? s.quad([-1.25, top + y, a], [-1.25, top + y, b], [-2.3, low + y, b], [-2.3, low + y, a], col)
            : s.quad([-1.25, top, b], [-1.25, top, a], [-2.3, low, a], [-2.3, low, b], col);
        s.box(-2.3, low - 0.2, z + 0.1625, 0.03, 0.2, 0.325, 0, col);
      }
    } else {
      s.ball(1.35, DECK + 0.82, 2.7, 0.46, 0.3, 0.46, RED, 12);
      s.cone(1.35, DECK + 0.84, 2.7, 0.47, 0.47, 0.05, 14, INK);
      for (let i = 0; i < 4; i++)
        s.box(1.12 + i * 0.15, DECK + 0.89, 2.7, 0.08, 0.07, 0.44, 0, i % 2 ? [150, 66, 40] : [186, 88, 50]);
    }
    s.box(1.5, DECK, 0.7, 1.05, 0.55, 0.66, 0.12, [52, 120, 190]);
    s.box(1.5, DECK + 0.55, 0.7, 1.1, 0.12, 0.7, 0.12, WHITE);
    s.box(-1.35, DECK, -0.72, 1.0, 0.5, 0.62, 0, RED);
    s.box(-1.35, DECK + 0.5, -0.72, 1.06, 0.12, 0.68, 0, WHITE); // the scorekeeper's perch
  };
  let body: pc.Entity;
  let crew: pc.Entity;
  let away: pc.Entity;
  let com: pc.Entity;
  let comHead: pc.Entity;
  let arms: Arm[];
  let glasses: pc.Entity;
  let horn: pc.Entity;
  let flag: pc.Entity;
  let prize: pc.Entity;
  let tk: pc.Entity; // the timekeeper, the part that breathes, and the beer
  let nap: pc.Entity;
  let beer: pc.Entity;
  let duck: pc.Entity;
  let zs: pc.Entity[];
  let drops: pc.Entity[];
  let papers: { e: pc.Entity; wet: boolean }[];
  let smoke: pc.Entity[];
  let sheets: pc.Entity;
  let tins: { e: pc.Entity; pop?: number }[] = [];
  let shown = 0;
  let S: Race | null = null;
  let thrown: Thrown[] = [];
  let spill = -1;
  let cheer = 0;
  let toss = -1;
  let yaw = 0;
  let watch = 0;
  let wrong = 1;
  let tooted = true;
  const hands = [vec(0, 0, 0), vec(0, 0, 0)];
  const tmp = vec(0, 0, 0);
  const PILE: Vec3[] = [];
  for (let k = 0; k < 4; k++)
    for (let i = 0; i < 4 - k; i++)
      for (let j = 0; j < 4 - k; j++)
        PILE.push([(i - (3 - k) / 2) * 0.235 + (j % 2) * 0.02, k * 0.29, (j - (3 - k) / 2) * 0.235]);
  const START = 19;

  function build(id: NightId | null) {
    night = id;
    if (body) body.destroy();
    body = group(root);
    part(hull, body);
    // String lights, sagging from post to post. They are lit on every night.
    part(
      (s: Solid) => {
        const T = [
          [-2.35, 4.3, -3.9],
          [2.35, 4.3, -3.9],
          [2.25, 4.3, 5.2],
          [-2.21, 4.3, 5.2],
        ];
        const cols = [
          [255, 214, 110],
          [255, 120, 90],
          [130, 226, 190],
          [255, 240, 200],
        ];
        for (let e = 0; e < 5; e++) {
          const a = e < 4 ? T[e] : T[0];
          const b = e < 4 ? T[(e + 1) % 4] : T[2];
          const n = 12;
          const p = (u: number): Vec3 => [
            a[0] + (b[0] - a[0]) * u,
            a[1] - Math.sin(u * Math.PI) * 0.5,
            a[2] + (b[2] - a[2]) * u,
          ];
          for (let i = 0; i < n; i++) s.tube(p(i / n), p((i + 1) / n), 0.014, 0.014, 4, [60, 56, 60]);
          for (let i = 0; i < n; i++) {
            const q = p((i + 0.5) / n);
            s.ball(q[0], q[1] - 0.1, q[2], 0.085, 0.11, 0.085, cols[(i + e) % 4], 6);
          }
        }
      },
      body,
      bright,
    );
    // The banner: one corner has come down
    const ban = words(5.2, 0.95, ['RACE COMMITTEE'], '#e23d2e', '#fff4dc', body, { sag: 0.1, wonky: 0.012 });
    ban.setLocalPosition(-2.66, DECK - 0.28, 1.1);
    ban.setLocalEulerAngles(0, -90, 0);
    ban.rotateLocal(0, 0, -4);
    const chalk = words(
      1.25,
      1.0,
      ['DAYS SINCE', kids ? 'A QUIET LUNCH' : 'A SOBER RACE', '0'],
      '#25443c',
      '#f6f3e6',
      body,
      {
        edge: '#a06a3c',
        wonky: 0.02,
      },
    );
    chalk.setLocalPosition(kids ? -1.85 : -1.3, DECK + (kids ? 0.5 : 1.05), -3.4); // the awning would hide it
    chalk.setLocalEulerAngles(0, -90, 0);
    const name = words(3.4, 0.5, [kids ? 'S.S. SMALL FRY' : 'S.S. LAST CALL'], '#fff4dc', '#24304e', body);
    name.setLocalPosition(0, 0.55, 5.44);
    smoke = [0, 1, 2, 3].map(() => part((s: Solid) => s.ball(0, 0, 0, 0.2, 0.2, 0.2, [214, 206, 204], 7), body));
    crew = group(body);
    away = group(body);

    // ---- Gone home, for Fowl Play ----
    const sign = words(2.5, 1.35, ['GONE TO', kids ? 'LUNCH' : 'THE PUB'], '#fff4dc', '#24304e', away, {
      edge: '#a06a3c',
      wonky: 0.03,
    });
    sign.setLocalPosition(-1.5, DECK + 1.15, 1.6);
    sign.setLocalEulerAngles(0, -78, 0);
    sign.rotateLocal(0, 0, 5);
    part((s: Solid) => {
      for (const z of [0.7, 2.5])
        s.tube([-1.4 + (z - 1.6) * 0.21, DECK, z], [-1.4 + (z - 1.6) * 0.21, DECK + 1.7, z], 0.05, 0.05, 5, DARK);
    }, away);

    // ---- The commodore: all hat, moustache and stomach ----
    com = group(crew);
    com.setLocalPosition(-1.45, DECK, 1.0);
    com.setLocalScale(1.28, 1.28, 1.28);
    const skin = [238, 176, 142];
    const shoe = [246, 242, 232];
    part((s: Solid) => {
      for (const k of [1, -1]) {
        L.limb(
          s,
          [
            [k * 0.13, 0.84, 0],
            [k * 0.17, 0.44, -0.02],
            [k * 0.18, 0.06, 0.02],
          ],
          [0.13, 0.09, 0.06],
          [[232, 214, 180], skin],
        );
        s.tube([k * 0.175, 0.06, 0.02], [k * 0.175, 0.26, 0], 0.07, 0.068, 7, WHITE);
        s.box(k * 0.18, 0, -0.05, 0.14, 0.1, 0.3, 0, shoe);
      }
      s.ball(0, 0.86, 0.01, 0.25, 0.17, 0.2, [232, 214, 180], 10);
      s.ball(0, 1.04, -0.07, 0.27, 0.27, 0.27, WHITE, 12);
      s.ball(0, 1.1, 0.035, 0.3, 0.34, 0.24, NAVY, 12);
      s.ball(0, 1.38, 0, 0.29, 0.12, 0.16, NAVY, 10);
      for (const k of [1, -1]) {
        s.ball(k * 0.16, 1.12, -0.19, 0.13, 0.28, 0.11, NAVY, 9);
        for (const y of [0.98, 1.14]) s.ball(k * 0.1, y, -0.3, 0.022, 0.022, 0.02, GOLD, 6);
        s.ball(k * 0.27, 1.44, 0, 0.1, 0.035, 0.1, GOLD, 8);
      }
      s.box(0, 1.3, -0.2, 0.1, 0.14, 0.04, 0, RED);
    }, com);
    comHead = group(com);
    comHead.setLocalPosition(0, 1.77, -0.01);
    part((s: Solid) => {
      L.head(s, 0, 0, 0, 0, 0.18, skin, [236, 234, 230], 2);
      s.ball(0, 0.02, -0.185, 0.052, 0.05, 0.06, [226, 96, 80], 7);
      for (const k of [1, -1]) {
        s.ball(k * 0.1, -0.02, -0.14, 0.05, 0.045, 0.04, [238, 140, 118], 6);
        s.tube([0, -0.055, -0.2], [k * 0.15, -0.09, -0.15], 0.042, 0.012, 6, WHITE);
      }
      s.ball(0, -0.17, -0.08, 0.13, 0.12, 0.1, WHITE, 8); // red nose, white moustache and beard
      s.cone(0, 0.1, 0, 0.185, 0.195, 0.07, 14, INK);
      s.cone(0, 0.125, 0, 0.197, 0.197, 0.02, 14, GOLD);
      s.cone(0, 0.17, -0.01, 0.19, 0.27, 0.09, 14, WHITE);
      s.cone(0, 0.26, -0.01, 0.27, 0.2, 0.05, 14, WHITE);
      s.quad([-0.15, 0.11, -0.12], [0.15, 0.11, -0.12], [0.11, 0.06, -0.31], [-0.11, 0.06, -0.31], INK);
      s.quad([-0.11, 0.055, -0.31], [0.11, 0.055, -0.31], [0.15, 0.1, -0.12], [-0.15, 0.1, -0.12], INK);
      s.ball(0, 0.2, -0.225, 0.045, 0.045, 0.025, GOLD, 7);
    }, comHead).setLocalEulerAngles(0, 0, 5);
    glasses = part((s: Solid) => {
      for (const k of [1, -1]) {
        s.tube([k * 0.065, 0, 0], [k * 0.065, 0, -0.16], 0.045, 0.06, 9, INK);
        s.tube([k * 0.065, 0, -0.16], [k * 0.065, 0, -0.2], 0.07, 0.07, 9, INK);
        s.ball(k * 0.065, 0, -0.2, 0.055, 0.055, 0.012, [120, 190, 210], 8);
      }
      s.box(0, -0.02, -0.09, 0.08, 0.04, 0.08, 0, INK);
    }, comHead);
    glasses.setLocalPosition(0, 0.02, -0.17);
    const arm = (to: pc.Entity, sleeve: Colour, col: Colour, w = 1) =>
      [0, 1].map(k =>
        part((s: Solid) => {
          s.tube([0, 0, 0], [0, 0, 1], (k ? 0.062 : 0.08) * w, (k ? 0.05 : 0.066) * w, 7, sleeve);
          if (k) {
            s.ball(0, 0, 0.97, 0.066 * w, 0.066 * w, 0.1, col, 7);
          }
        }, to),
      );
    arms = [arm(com, NAVY, skin), arm(com, NAVY, skin)];
    horn = part((s: Solid) => {
      s.tube([0, 0, 0.16], [0, 0, -0.2], 0.19, 0.065, 12, WHITE);
      s.tube([0, 0, 0.19], [0, 0, 0.16], 0.2, 0.2, 12, RED);
      s.tube([0, 0, -0.2], [0, 0, -0.3], 0.06, 0.075, 9, RED);
      s.tube([0, 0, -0.05], [0, -0.17, -0.05], 0.03, 0.03, 6, INK);
    }, com); // the wide end goes to his mouth
    flag = part(
      (s: Solid) => {
        s.tube([0, -0.35, 0], [0, 1.15, 0], 0.025, 0.025, 6, WOOD);
        for (let i = 0; i < 6; i++)
          for (let j = 0; j < 4; j++) {
            const y = 1.12 - j * 0.17;
            const q = (v: number) => Math.sin(v * 1.1) * 0.06;
            const a = [0.02 + i * 0.17, y - 0.17, q(i)];
            const b = [0.19 + i * 0.17, y - 0.17, q(i + 1)];
            const c = [0.19 + i * 0.17, y, q(i + 1)];
            const d = [0.02 + i * 0.17, y, q(i)];
            s.quad(a, b, c, d, (i + j) % 2 ? INK : WHITE);
          }
      },
      com,
      bright,
    ); // a finish flag, for the start
    prize = part((s: Solid) => treat(s, 0, -0.12, 0, 1.25), com);

    // ---- The timekeeper, asleep in a lawn chair ----
    tk = group(crew);
    tk.setLocalPosition(-1.35, DECK, 3.95);
    tk.setLocalScale(1.25, 1.25, 1.25);
    tk.setLocalEulerAngles(0, 62, 0);
    part((s: Solid) => {
      const t = [214, 220, 224];
      const web = [[72, 190, 150], WHITE];
      for (const k of [1, -1]) {
        s.tube([k * 0.36, 0.02, 0.34], [k * 0.36, 0.5, -0.34], 0.022, 0.022, 5, t);
        s.tube([k * 0.36, 0.02, -0.3], [k * 0.36, 0.68, 0.22], 0.022, 0.022, 5, t);
        s.tube([k * 0.36, 0.4, 0.12], [k * 0.36, 1.25, 0.72], 0.022, 0.022, 5, t);
        s.box(k * 0.36, 0.66, -0.02, 0.08, 0.04, 0.56, 0, WOOD);
      }
      for (let i = 0; i < 4; i++) s.box(0, 0.39, -0.28 + i * 0.13, 0.7, 0.02, 0.11, 0, web[i % 2]);
      for (let i = 0; i < 7; i++) {
        const a = [0, 0.44 + i * 0.12, 0.17 + i * 0.085];
        s.tube([-0.36, a[1], a[2]], [0.36, a[1], a[2]], 0.045, 0.045, 4, web[i % 2]);
      }
    }, crew).reparent(tk);
    nap = group(tk);
    part((s: Solid) => {
      const sk = [150, 100, 72];
      const sh = [72, 176, 196];
      for (const k of [1, -1]) {
        L.limb(
          s,
          [
            [k * 0.12, 0.54, -0.02],
            [k * 0.17, 0.6, -0.46],
            [k * 0.2, 0.12, -0.78],
          ],
          [0.125, 0.09, 0.06],
          [[232, 160, 60], sk],
        );
        s.box(k * 0.21, 0.02, -0.86, 0.12, 0.07, 0.28, 0, [80, 60, 50]);
      }
      s.ball(0, 0.55, 0.04, 0.23, 0.16, 0.2, [232, 160, 60], 9);
      s.tube([0, 0.56, 0.06], [0, 1.0, 0.36], 0.21, 0.22, 10, sh);
      s.ball(0, 0.76, 0.15, 0.22, 0.2, 0.2, sh, 10);
      s.ball(0, 1.02, 0.36, 0.26, 0.13, 0.16, sh, 9);
      for (let i = 0; i < 9; i++)
        s.ball(
          Math.sin(i * 2.3) * 0.16,
          0.68 + (i % 3) * 0.13,
          -0.03 + (i % 3) * 0.1,
          0.045,
          0.045,
          0.03,
          i % 2 ? [255, 226, 90] : [255, 120, 130],
          5,
        ); // a loud shirt
      L.limb(
        s,
        [
          [-0.25, 1.02, 0.34],
          [-0.46, 0.72, 0.2],
          [-0.52, 0.32, 0.1],
        ],
        [0.085, 0.065, 0.045],
        [sh, sk],
      );
      s.ball(-0.52, 0.28, 0.1, 0.06, 0.07, 0.06, sk, 6);
      s.tube([-0.52, 0.28, 0.1], [-0.53, 0.16, 0.08], 0.008, 0.008, 4, INK);
      s.tube([-0.53, 0.1, 0.04], [-0.53, 0.1, 0.1], 0.085, 0.085, 12, METAL);
      s.tube([-0.53, 0.1, 0.03], [-0.53, 0.1, 0.04], 0.066, 0.066, 12, WHITE);
      s.box(-0.53, 0.18, 0.07, 0.035, 0.04, 0.035, 0, METAL); // the stopwatch, not being looked at
      L.limb(
        s,
        [
          [0.25, 1.02, 0.34],
          [0.44, 0.74, 0.16],
          [0.37, 0.76, -0.14],
        ],
        [0.085, 0.065, 0.05],
        [sh, sk],
      );
      s.ball(0.37, 0.77, -0.18, 0.06, 0.06, 0.065, sk, 6);
    }, nap);
    const nod = group(nap);
    nod.setLocalPosition(0.05, 1.29, 0.46);
    nod.setLocalEulerAngles(38, 0, -20);
    part((s: Solid) => {
      L.head(s, 0, 0, 0, 0, 0.17, [150, 100, 72], [38, 30, 30], 2);
      s.ball(0, -0.075, -0.16, 0.035, 0.045, 0.03, [90, 30, 34], 6);
      if (night) dress.hat(s, night, 0, 0, 0, 0, 0.17, 1);
      else {
        s.cone(0, 0.06, 0, 0.3, 0.29, 0.02, 14, [236, 214, 160]);
        s.cone(0, 0.08, 0, 0.18, 0.15, 0.14, 12, [236, 214, 160]);
        s.cone(0, 0.08, 0, 0.183, 0.18, 0.04, 12, RED);
      }
    }, nod);
    beer = part((s: Solid) => treat(s, 0, -0.1, 0, 1.15), tk);
    beer.setLocalPosition(0.37, 0.84, -0.2);
    zs = [0, 1, 2].map(() =>
      part(
        (s: Solid) => {
          s.quad([-0.2, 0.16, 0], [0.2, 0.16, 0], [0.2, 0.25, 0], [-0.2, 0.25, 0], WHITE);
          s.quad([-0.2, -0.25, 0], [0.2, -0.25, 0], [0.2, -0.16, 0], [-0.2, -0.16, 0], WHITE);
          s.quad([-0.2, -0.16, 0], [-0.07, -0.16, 0], [0.2, 0.16, 0], [0.07, 0.16, 0], WHITE);
        },
        crew,
        bright,
      ),
    );
    zs.forEach(z => z.setLocalEulerAngles(0, -45, 0));
    drops = Array.from({ length: 12 }, (_, i) =>
      part(
        (s: Solid) =>
          kids
            ? s.box(0, 0, 0, 0.06, 0.06, 0.34, i, [255, 206, 74])
            : s.ball(0, 0, 0, 0.055 + (i % 3) * 0.015, 0.07, 0.055, i % 3 ? [255, 190, 50] : WHITE, 5),
        crew,
        bright,
      ),
    );
    drops.forEach(d => {
      d.enabled = false;
    });

    // ---- The scorekeeper: a duck, and the only one who is sober ----
    duck = group(crew);
    duck.setLocalPosition(-1.35, DECK + 0.62, -0.72);
    duck.setLocalEulerAngles(0, 68, 0);
    add(
      new pc.MeshInstance(duckMesh([158, 146, 132], [30, 112, 84], [244, 182, 44], 1.05, night || undefined), paint),
      duck,
    );
    part((s: Solid) => {
      for (const k of [1, -1]) {
        s.tube([k * 0.11, 0.99, -0.72], [k * 0.11, 0.99, -0.745], 0.105, 0.105, 10, INK);
        s.tube([k * 0.11, 0.99, -0.74], [k * 0.11, 0.99, -0.752], 0.08, 0.08, 10, [226, 240, 244]);
        s.ball(k * 0.1, 0.975, -0.755, 0.03, 0.036, 0.012, INK, 6);
      }
      s.box(0, 0.97, -0.74, 0.06, 0.025, 0.02, 0, INK); // reading glasses
      s.box(0.42, 0.28, -0.5, 0.42, 0.56, 0.035, 0.35, WOOD2);
      s.box(0.427, 0.31, -0.523, 0.36, 0.46, 0.02, 0.35, WHITE);
      s.box(0.42, 0.8, -0.525, 0.16, 0.06, 0.05, 0.35, METAL);
      for (let i = 0; i < 4; i++) s.box(0.43, 0.4 + i * 0.09, -0.537, 0.27 - (i % 2) * 0.08, 0.022, 0.012, 0.35, INK);
    }, duck); // and a clipboard
    sheets = part((s: Solid) => {
      for (let i = 0; i < 6; i++)
        s.box((i % 3) * 0.02, i * 0.035, 0, 0.34, 0.03, 0.44, i * 0.22, i % 2 ? WHITE : [236, 232, 218]);
    }, crew);
    sheets.setLocalPosition(-2.05, DECK, -0.05); // the paperwork
    papers = Array.from({ length: 10 }, () => ({
      wet: false,
      e: part((s: Solid) => {
        for (const f of [0, 0.006]) s.box(0, f, 0, 0.36, 0.008, 0.48, 0, f ? WHITE : [226, 222, 208]);
        for (let j = 0; j < 4; j++) s.box(0, 0.015, -0.16 + j * 0.09, 0.24, 0.004, 0.025, 0, INK);
      }, crew),
    }));
    papers.forEach(p => {
      p.e.enabled = false;
    });

    tins = PILE.map(p => {
      const e = part((s: Solid) => treat(s, 0, 0, 0, 1), crew);
      e.setLocalPosition(-1.75 + p[0], DECK + p[1], 2.35 + p[2]);
      e.setLocalEulerAngles(0, p[0] * 900, 0);
      return { e };
    });
  }

  const reach = (pair: Arm, sh: pc.Vec3, hand: pc.Vec3, out: number) => {
    const el = vec(0, 0, 0).lerp(sh, hand, 0.5);
    const gap = Math.max(0, 0.62 - sh.distance(hand));
    el.y -= gap * 0.5;
    el.x += out * (0.04 + gap * 0.55);
    for (const [a, b, k] of [
      [sh, el, 0],
      [el, hand, 1],
    ] as const) {
      const v = vec(0, 0, 0).sub2(b, a);
      const l = v.length() || 0.01;
      pair[k].setLocalPosition(a);
      pair[k].setLocalRotation(new pc.Quat().setFromDirections(vec(0, 0, 1), v.mulScalar(1 / l)));
      pair[k].setLocalScale(1, 1, l);
    }
  };
  const bearing = (x: number, z: number) => wrap(Math.atan2(x - BARGE.x, -(z - BARGE.z)) - BARGE.h);
  const hook = vec(0, 0, 0);
  const ease = (a: number, b: number, k: number) => a + (b - a) * k;

  if (document.fonts)
    document.fonts
      .load('40px "Lilita One"', 'RACE')
      .then(() => {
        if (S && body) {
          build(night);
          api.load(S, night);
        }
      })
      .catch(() => {}); // the signs are painted, so paint them again once the lettering has arrived
  const api = {
    root,
    /** Called when they catch a beer. Set by main.ts. */
    caught: null as ((you?: boolean) => void) | null,
    get flying() {
      return thrown.length > 0 || cheer > 0 || toss >= 0;
    },
    load(sim: Race, id: NightId | null) {
      S = sim;
      if (!body || id !== night || sim.kids !== kids) {
        kids = sim.kids;
        build(id);
      }
      thrown.forEach(t => t.e.destroy());
      thrown = [];
      shown = START;
      spill = toss = -1;
      cheer = 0;
      tooted = S.t > LATE;
      beer.enabled = true;
      beer.setLocalPosition(0.37, 0.84, -0.2);
      beer.setLocalEulerAngles(0, 0, 0);
      crew.enabled = !S.free;
      away.enabled = !!S.free;
      tins.forEach((t, i) => {
        t.e.enabled = i < shown;
        t.e.setLocalScale(1, 1, 1);
      });
      drops.forEach(d => {
        d.enabled = false;
      });
      papers.forEach(p => {
        p.e.enabled = false;
      });
      hands[0].set(-0.4, 1, -0.1);
      hands[1].set(0.4, 1, -0.1);
      yaw = 0;
    },
    // Somebody pays with n beers: they fly over from their boat, wherever that is. Lunch only comes from the delivery boat, which is alongside by now.
    bribe(b: Boat, n: number) {
      if (!S || S.free) return;
      const from = S.skiffs.find(s => s.by === b) ?? b;
      for (let i = 0; i < n; i++) {
        const e = part((s: Solid) => treat(s, 0, -0.14, 0, 1.6), root);
        thrown.push({
          e,
          t: -i * 0.45,
          x: from.x,
          z: from.z,
          T: clamp(Math.hypot(from.x - BARGE.x, from.z - BARGE.z) / 45, 1.5, 2.6),
          you: b.you,
        });
      }
    },
    draw(dt: number, time: number) {
      if (!S) return;
      const q = calm ? 0 : time;
      const bob = Math.sin(q * 1.1) * 0.05;
      root.setPosition(BARGE.x, bob, BARGE.z);
      root.setEulerAngles(Math.sin(q * 0.8) * 0.7, -BARGE.h / D, Math.sin(q * 1.1 + 1) * 1.4 + 1.2); // she lists a little towards the beer
      const gone = S.free > 0;
      smoke.forEach((m, i) => {
        const u = (q * 0.22 + i / 4) % 1;
        m.enabled = !calm && !gone;
        m.setLocalPosition(1.35 + u * u * 0.8, DECK + 1.0 + u * 2.1, 2.7 + Math.sin(u * 5 + i) * 0.15 + u * 0.7);
        const k = Math.sin(Math.min(1, u * 1.15) * Math.PI) * (0.6 + u);
        m.setLocalScale(k, k, k);
      });
      if (S.free) return;
      const t = S.t;
      if (!tooted && t >= LATE) {
        tooted = true;
        if (t < LATE + 1) spill = 0;
      }
      cheer = Math.max(0, cheer - dt);

      // Beers in the air. World coordinates turned into the barge's own, so the catch lines up as she rocks.
      let coming: Thrown | null = null;
      for (const c of thrown) {
        c.t += dt;
        const u = clamp(c.t / c.T, 0, 1);
        c.e.enabled = c.t > 0;
        if (c.t <= 0) continue;
        coming = coming || c;
        const dx = c.x - BARGE.x;
        const dz = c.z - BARGE.z;
        const cs = Math.cos(BARGE.h);
        const sn = Math.sin(BARGE.h);
        const lx = dx * cs + dz * sn;
        const lz = -dx * sn + dz * cs;
        const far = Math.hypot(dx, dz);
        hook.set(-1.45 + Math.sin(yaw) * 0.45, DECK + 2.95, 1.0 - Math.cos(yaw) * 0.45);
        c.e.setLocalPosition(
          ease(lx, hook.x, u),
          ease(1.6, hook.y, u) + Math.sin(u * Math.PI) * Math.min(16, 3 + far * 0.14),
          ease(lz, hook.z, u),
        );
        c.e.setLocalEulerAngles(q * 520, q * 200, 0);
      }
      for (const c of thrown.filter(c => c.t >= c.T)) {
        c.e.destroy();
        cheer = 3;
        toss = 0;
        if (shown < tins.length) {
          const n = tins[shown++];
          n.e.enabled = true;
          n.pop = 0;
        }
        api.caught?.(c.you);
      }
      thrown = thrown.filter(c => c.t < c.T);
      tins.forEach(n => {
        if (n.pop === undefined) return;
        n.pop += dt * 2.5;
        const k = n.pop < 1 ? n.pop * (1 + 0.5 * Math.sin(n.pop * Math.PI)) : 1;
        n.e.setLocalScale(k, k, k);
        if (n.pop >= 1) n.pop = undefined;
      });

      // What the commodore is up to: the wrong flag, then the horn, otherwise a good look at the wrong boat
      const job =
        coming && coming.t > coming.T - 1.1
          ? 'catch'
          : cheer > 0
            ? 'cheer'
            : t > -10 && t < LATE - 0.35
              ? 'flag'
              : t >= LATE - 0.35 && t < LATE + 1.7
                ? 'horn'
                : 'look';
      if ((watch -= dt) < 0) {
        watch = 7;
        const L = S.boats;
        const me = L[0];
        wrong = L.reduce(
          (a, b, i) => (i && Math.hypot(b.x - me.x, b.z - me.z) > Math.hypot(L[a].x - me.x, L[a].z - me.z) ? i : a),
          1,
        );
      }
      const w = S.boats[wrong];
      const to =
        coming && job === 'catch'
          ? bearing(coming.x, coming.z)
          : job === 'cheer'
            ? wrap(-105 * D)
            : job === 'look'
              ? clamp(bearing(w.x, w.z), -2.7, 0.4)
              : -2.2;
      yaw += wrap(to - yaw) * Math.min(1, dt * (job === 'catch' ? 6 : 3));
      com.setLocalEulerAngles(0, -yaw / D, Math.sin(q * 1.3) * 3.5);
      com.setLocalPosition(-1.45, DECK + (job === 'cheer' && !calm ? Math.abs(Math.sin(time * 9)) * 0.16 : 0), 1.0);
      const lift = Math.sin(q * 5.5);
      const up = Math.sin(q * 9) * 0.06;
      const aim: [Vec3, Vec3] = {
        flag: [
          [-0.42, 0.98, -0.16],
          [0.46 + lift * 0.16, 1.95, -0.2],
        ],
        horn: [
          [-0.42, 0.98, -0.16],
          [0.13, 1.52, -0.42],
        ],
        look: [
          [-0.12, 1.72, -0.33],
          [0.44, 0.92, -0.2],
        ],
        catch: [
          [-0.4, 1.9, -0.36],
          [0.24, 2.24, -0.36],
        ],
        cheer: [
          [-0.42, 2.1 + up, -0.1],
          [0.4, 2.2 - up, -0.12],
        ],
      }[job] as [Vec3, Vec3];
      hands.forEach((h, i) => {
        h.lerp(h, tmp.set(...aim[i]), Math.min(1, dt * 9));
        reach(arms[i], i ? vec(0.27, 1.36, 0) : vec(-0.27, 1.36, 0), h, i ? 1 : -1);
      });
      const r = hands[1];
      comHead.setLocalEulerAngles(
        job === 'catch' ? 28 : job === 'cheer' ? 14 : job === 'horn' ? 6 : -2,
        job === 'flag' ? Math.sin(q * 1.4) * 22 : 0,
        Math.sin(q * 1.7) * 4,
      );
      glasses.enabled = job === 'look';
      flag.enabled = job === 'flag';
      flag.setLocalPosition(r);
      flag.setLocalEulerAngles(-8, Math.sin(q * 3) * 14, -lift * 24 - 6);
      horn.enabled = job === 'horn' || job === 'look';
      horn.setLocalPosition(r.x, r.y + (job === 'horn' ? 0.15 : -0.1), r.z);
      const blow = job === 'horn' && t > LATE && t < LATE + 1 && !calm ? 1 + Math.sin(time * 60) * 0.07 : 1;
      horn.setLocalScale(blow, blow, blow);
      if (job === 'horn') {
        horn.setLocalPosition(0, 1.7, -0.42);
        horn.setLocalEulerAngles(4, 0, 0);
      } else horn.setLocalEulerAngles(-70, 0, 0);
      prize.enabled = job === 'cheer';
      prize.setLocalPosition(r.x, r.y + 0.14, r.z);

      // The timekeeper sleeps through everything but the horn, which costs a beer
      const jolt = spill >= 0 ? Math.max(0, 1 - spill / 1.1) : 0;
      nap.setLocalPosition(0, calm ? 0 : Math.sin(Math.min(1, spill >= 0 ? spill / 0.45 : 1) * Math.PI) * 0.3, 0);
      nap.setLocalScale(1, 1 + Math.sin(q * 1.5) * 0.018, 1);
      nap.setLocalEulerAngles(-14 * jolt, 0, Math.sin(time * 30) * jolt * 5);
      if (spill >= 0) {
        spill += dt;
        const u = spill;
        beer.enabled = u < 1.5 || u > 9;
        if (u < 1.5) {
          beer.setLocalPosition(0.37 - u * 1.0, 0.84 + 3.4 * u - 4.6 * u * u, -0.2 - u * 1.9);
          beer.setLocalEulerAngles(u * 520, 0, u * 340);
        } else {
          beer.setLocalEulerAngles(0, 0, 0);
          beer.setLocalPosition(0.37, 0.84, -0.2);
        }
        drops.forEach((d, i) => {
          const v = u - i * 0.02;
          const a = i * 2.4;
          d.enabled = v > 0 && v < 1.4;
          d.setLocalPosition(
            -1.9 + (Math.sin(a) * 0.7 - 1.3) * v,
            DECK + 1.2 + (3.2 + (i % 4) * 0.5) * v - 4.9 * v * v,
            3.9 + (Math.cos(a) * 0.9 + 0.6) * v,
          );
        });
        if (u > 9) spill = -1;
      }
      zs.forEach((z, i) => {
        const u = (q * 0.28 + i / 3) % 1;
        const k = Math.sin(u * Math.PI) * (0.6 + u * 0.7);
        z.enabled = !(spill >= 0 && spill < 2.5);
        z.setLocalPosition(-1.55 - u * 0.5 + Math.sin(u * 6 + i) * 0.12, DECK + 1.95 + u * 1.5, 4.5 + u * 0.35);
        z.setLocalScale(k, k, k);
      });

      // The scorekeeper has seen everything. When a bribe lands, the evidence goes over the side.
      duck.setLocalEulerAngles(0, 68 + (cheer > 0 && !calm ? Math.sin(time * 8) * 26 : Math.sin(q * 0.5) * 14), 0);
      if (toss >= 0) {
        toss += dt;
        papers.forEach((p, i) => {
          const v = toss - i * 0.05;
          const a = i * 1.9;
          p.e.enabled = v > 0 && toss < 7;
          if (v <= 0) return;
          const vx = -2.1 - (i % 4) * 0.5;
          const fall = 3 + (i % 3) * 0.5;
          const T = 1.9 + (i % 3) * 0.3;
          const k = Math.min(v, T);
          const y = 1.3 + fall * k - ((1.3 + fall * T) / (T * T)) * k * k - bob;
          p.e.setLocalPosition(-2.0 + vx * k, y + 0.07, -0.05 + Math.sin(a) * 1.1 * k + Math.sin(k * 5 + a) * 0.2);
          const air = v < T;
          p.e.setLocalEulerAngles(air ? k * 260 + a * 50 : 0, a * 57 + k * 120, air ? k * 190 : 0);
          const f = clamp(7 - toss, 0, 1);
          p.e.setLocalScale(f, f, f);
          if (!air && !p.wet && foam) foam(p.e.getPosition());
          p.wet = !air;
        });
        if (toss > 7) {
          toss = -1;
          papers.forEach(p => {
            p.e.enabled = p.wet = false;
          });
        }
      }
      sheets.enabled = toss < 0 || toss > 6;
    },
  };
  return api;
}
