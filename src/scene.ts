// Everything you see on the lake, drawn with PlayCanvas in plain shapes. Reads the race state from sim.ts and never changes it.
import * as pc from 'playcanvas';
import { createCommittee } from './committee.ts';
import * as dress from './dress.ts';
import { shoreData } from './lakeunion.ts';
import * as looks from './looks.ts';
import { NIGHTS } from './nights.ts';
import { createSeattle } from './seattle.ts';
import { Solid } from './solid.ts';
import { closeEnd } from './start.ts';
import { COURSE, D, LANE, T, bestBoom, clamp, edge, shore, wrap } from './sim.ts';
import type { Model } from './solid.ts';
import type { Boarder, Boat, Colour, Duck, Night, NightId, Point, Race, Skiff, Vec, Vec3 } from './types.ts';

const hex = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));

const SKY = `
    uniform vec3 uS0; uniform vec3 uS1; uniform vec3 uS2; uniform vec3 uS3; uniform vec3 uGlow; uniform vec4 uDisc;
    vec3 skyColor(vec3 d) {
      float y = clamp(d.y, 0.0, 1.0);
      vec3 c = mix(uS0, uS1, smoothstep(0.0, .12, y));
      c = mix(c, uS2, smoothstep(.10, .42, y));
      c = mix(c, uS3, smoothstep(.38, .95, y));
      float s = max(dot(d, uSun), 0.0);
      return c + uGlow * pow(s, 10.0) * .38 + uDisc.rgb * smoothstep(uDisc.a, uDisc.a + .0004, s);
    }`;

interface SailColours {
  main: Colour;
  /** Stripe across the sail. */
  band?: Colour;
  /** How far the back edge bulges out, in metres. */
  roach?: number;
}
/** A patch of foam that spreads and fades. */
interface Foam extends Point {
  h: number;
  /** Age in seconds. */
  t: number;
  w: number;
  len?: number;
  life?: number;
  /** Drifting speed. */
  dx?: number;
  dz?: number;
}
/** The parts of a duck, and how it is moving. */
interface DuckModel {
  d: Duck;
  e: pc.Entity;
  wings: Model[];
  kids: Model[];
  /** The radar arm of a mother duck. */
  sweep: Model | null;
  spin: number;
  form: number;
  wob: number;
  up: boolean;
}
export type Scene = ReturnType<typeof createScene>;

export function createScene(canvas: HTMLCanvasElement) {
  const app = new pc.Application(canvas, {
    graphicsDeviceOptions: { antialias: true, powerPreference: 'high-performance' },
  });
  app.setCanvasFillMode(pc.FILLMODE_NONE);
  app.setCanvasResolution(pc.RESOLUTION_AUTO);
  app.autoRender = true;
  const dev = app.graphicsDevice;
  dev.maxPixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
  const sun = new pc.Vec3(-0.8, 0.2, -0.35).normalize();
  const sunArr = [sun.x, sun.y, sun.z];
  const haze = [0.96, 0.72, 0.6];
  app.scene.fog.type = pc.FOG_LINEAR;
  app.scene.fog.start = 160;
  app.scene.fog.end = 1100;

  const root = app.root as pc.Entity;
  const add = (mi: pc.MeshInstance | pc.MeshInstance[], parent: pc.Entity = root) => {
    const e = new pc.Entity() as Model;
    e.addComponent('render', { meshInstances: Array.isArray(mi) ? mi : [mi], castShadows: false });
    parent.addChild(e);
    return e;
  };
  const mat = (o: Partial<pc.StandardMaterial> = {}) => {
    const m = new pc.StandardMaterial();
    m.diffuseVertexColor = true;
    m.useMetalness = false;
    m.specular = new pc.Color(0.03, 0.03, 0.03);
    m.gloss = 0.3;
    Object.assign(m, o);
    m.update();
    return m;
  };
  const paint = mat();
  const cloth = mat({ cull: pc.CULLFACE_NONE, twoSidedLighting: true, emissive: new pc.Color(0.1, 0.08, 0.06) });

  const light = new pc.Entity();
  light.addComponent('light', {
    type: 'directional',
    color: new pc.Color(1, 0.8, 0.58),
    intensity: 1.9,
    castShadows: false,
  });
  root.addChild(light);

  const cam = new pc.Entity();
  cam.addComponent('camera', { fov: 58, nearClip: 0.3, farClip: 2400, clearColor: new pc.Color(haze) });
  root.addChild(cam);

  const shader = (
    name: string,
    vs: string,
    fs: string,
    o: Partial<pc.ShaderMaterial> = {},
    attributes: Record<string, string> = { aPosition: pc.SEMANTIC_POSITION },
  ) => {
    const m = new pc.ShaderMaterial({ uniqueName: name, vertexGLSL: vs, fragmentGLSL: fs, attributes });
    Object.assign(m, o);
    m.update();
    return m;
  };
  const VS = `attribute vec3 aPosition; uniform mat4 matrix_model; uniform mat4 matrix_viewProjection; varying vec3 vP;
      void main() { vec4 p = matrix_model * vec4(aPosition, 1.0); vP = p.xyz; gl_Position = matrix_viewProjection * p; }`;
  const skyMat = shader(
    'duck-sky',
    VS,
    `precision highp float; varying vec3 vP; uniform vec3 uEye; uniform vec3 uSun; uniform vec3 uC0; uniform vec3 uC1; uniform float uStars; uniform vec3 uFlash; ${SKY}
      float ns(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }
      void main() { vec3 d = normalize(vP - uEye), c = skyColor(d); // long evening clouds, lit from below by the low sun
        if (uStars > 0.0 && d.y > .04) { vec2 g = vec2(atan(d.x, -d.z) * 42.0, asin(d.y) * 60.0), i = floor(g), f = fract(g) - .5; vec2 h = fract(sin(vec2(dot(i, vec2(127.1, 311.7)), dot(i, vec2(269.5, 183.3)))) * 43758.5); c += vec3(.95, .97, 1.0) * uStars * step(.80, h.x) * smoothstep(.13, .02, length((f - (h.yx - .5) * .6) * vec2(max(.3, sqrt(1.0 - d.y * d.y)), 1.0))) * (.35 + .65 * h.y) * smoothstep(.08, .35, d.y); }
        if (d.y > .02) { vec2 q = d.xz / (d.y + .16) * vec2(1.1, 2.6); float n = ns(q) * .55 + ns(q * 2.3 + 7.0) * .28 + ns(q * 5.1 + 3.0) * .17, k = smoothstep(.52, .78, n) * smoothstep(.02, .14, d.y) * smoothstep(1.0, .5, d.y), s = .5 + .5 * dot(normalize(d.xz + .001), normalize(uSun.xz)); c = mix(c, mix(uC0, uC1, s * .7 + .3 * smoothstep(.6, .9, n)), k * .62); }
        gl_FragColor = vec4(c + uFlash * .5, 1.0); }`,
    { cull: pc.CULLFACE_NONE, depthWrite: false },
  );
  const skyBall = Solid();
  skyBall.ball(0, 0, 0, 1900, 1900, 1900, [255, 255, 255], 16);
  const sky = add(new pc.MeshInstance(skyBall.mesh(dev), skyMat));
  sky.render.meshInstances[0].cull = false;

  // Water: ripples that run downwind, sky reflected at low angles, and darker, rougher patches where it gusts.
  const waterMat = shader(
    'duck-water',
    VS,
    `precision highp float; varying vec3 vP;
      uniform vec3 uEye; uniform vec3 uSun; uniform vec3 uHaze; uniform float uTime; uniform vec2 uWind; uniform vec4 uGust[8]; uniform vec3 uD0; uniform vec3 uD1; uniform vec3 uGlit; uniform vec3 uFlash; uniform float uDim; ${SKY}
      vec2 slope(vec2 p, vec2 w, float f, float sp, float a) { float k = dot(p, w) * f + uTime * sp; return w * cos(k) * a; }
      float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // Whitecaps: each breaks along a short crest across the wind, sharp in front, then leaves lacy foam behind and fades. More wind, more of them.
      float caps(vec2 p, float size, float seed, float g) {
        vec2 q = p / size; q.y -= uTime * 1.5 / size; q.y += hash(vec2(floor(q.x), seed)) * 7.0;
        vec2 id = floor(q), f = (fract(q) - .5) * size; float h = hash(id + seed), t = uTime * (.13 + .07 * h) + h * 9.0, n = floor(t); t -= n;
        float k = hash(id + seed + n * 7.3), big = .55 + .75 * hash(id - seed - n * 3.1), want = clamp(.46 + g * 1.7, .04, .95); if (k > want) return 0.0;
        f -= (vec2(hash(id + n + 1.7), hash(id + n + 5.1)) - .5) * size * .34;
        float x = dot(f, -uWind), y = dot(f, vec2(-uWind.y, uWind.x)), L = size * .30 * big * smoothstep(0.0, .22, t);
        float rag = sin(y * 2.9 + h * 40.0) * .07 + sin(y * 8.7 + x * 3.0 + n) * .05 + sin(y * 19.0 + h * 9.0 + x * 7.0) * .04, d = -x - y * y * .20 / big + rag, tail = (.22 + 1.9 * smoothstep(.08, .9, t)) * big;
        float lace = sin(x * 7.0 + 2.2 * sin(y * 3.1 + h * 20.0)) * sin(y * 6.3 + 2.0 * sin(x * 4.1)) * .5 + .5, along = smoothstep(L, L * .45, abs(y) + rag * 1.5);
        float crest = smoothstep(0.0, .05, d) * smoothstep((.62 + .5 * lace) * big * (1.0 - .5 * abs(y) / L), .12 * big, d) * (.72 + .28 * lace) * (1.0 - smoothstep(.34, .70, t)), foam = smoothstep(0.0, .06, d) * smoothstep(tail, tail * .2, d) * smoothstep(.30, .75, lace + .35 * (1.0 - d / tail) - t * .45) * (1.0 - t) * .75;
        return max(crest, foam) * along * smoothstep(0.0, .07, t);
      }
      void main() {
        vec3 V = uEye - vP; float dist = length(V); V /= dist;
        vec2 p = vP.xz, w = uWind, c = vec2(-w.y, w.x);
        float g = 0.0;
        for (int i = 0; i < 8; i++) { vec2 q = (p - uGust[i].xy) * vec2(1.0, 1.4) / uGust[i].z; q += .16 * sin(p.yx * .11 + float(i)); g += uGust[i].w * smoothstep(1.0, .35, length(q)); }
        float rough = clamp(1.0 + g * 2.6, .3, 2.4), fade = 1.0 / (1.0 + dist * .012);
        float f2 = 1.0 / (1.0 + dist * dist * .0009);
        vec2 s = slope(p, -w, .35, -1.3, .05) + slope(p, normalize(-w + c * .5), .9, -2.1, .06) * fade + slope(p, normalize(-w - c * .7), 1.7, -2.9, .06) * f2
               + (slope(p, normalize(-w + c * 1.3), 3.7, -4.2, .07) + slope(p, normalize(-w - c * .25), 5.9, -5.6, .08)) * f2;
        vec3 N = normalize(vec3(-s.x * rough * fade, 1.0, -s.y * rough * fade));
        float fr = .03 + .97 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
        vec3 R = reflect(-V, N); R.y = abs(R.y);
        vec3 deep = mix(uD0, uD1, .5 + .5 * N.x);
        deep *= 1.0 - clamp(g, 0.0, .6) * 1.15; deep += vec3(.05, .06, .06) * uDim * clamp(-g * 3.0, 0.0, 1.0);
        vec3 col = mix(deep, skyColor(R) * (1.0 - clamp(g, 0.0, .5) * .75), clamp(fr, 0.0, .82));
        col += uGlit * pow(max(dot(R, uSun), 0.0), 180.0) * 1.1 + uFlash * (.35 + 1.4 * fr + .6 * abs(N.x) * fade);
        { // the dark bank and its lamps, mirrored in the water beside it
          vec2 o = p - vec2(0.0, 10.0); float r = length(o); if (r > 145.0) { float an = atan(o.y, o.x), cs = o.x / max(r, 1.0), sn = o.y / max(r, 1.0), R0 = 1.0 / sqrt(cs * cs / 46225.0 + sn * sn / 68644.0) * (1.0 + .05 * sin(3.0 * an + 1.0) + .03 * sin(5.0 * an)), back = R0 - r, wob = s.x * 40.0 + s.y * 30.0;
          float bank = smoothstep(46.0, 4.0, back + wob * 4.0) * smoothstep(-2.0, 0.0, back) * smoothstep(20.0, 90.0, dist), cell = an * 57.3 / 2.0, on = smoothstep(.28, .06, abs(fract(cell + wob * .02) - .5)) * step(.45, hash(vec2(floor(cell), 3.0)));
          col = mix(col, vec3(.17, .25, .25) * uDim, bank * .62); col += vec3(1.0, .62, .28) * on * bank * .34 * (.6 + .4 * sin(back * 1.7 + wob * 9.0)); } }
        if (dist < 420.0) { float w1 = caps(p, 7.0, 3.0, g); if (dist < 130.0) w1 = max(w1, caps(p + 31.0, 4.3, 11.0, g) * .85 * smoothstep(130.0, 90.0, dist)); col = mix(col, vec3(1.0, .955, .90) * (.45 + .55 * uDim) * (.90 + .10 * N.y), w1 * .93 * smoothstep(420.0, 140.0, dist)); }
        col = mix(col, uHaze, smoothstep(220.0, 1100.0, dist) * .9);
        gl_FragColor = vec4(col, 1.0);
      }`,
  );
  const flat = Solid();
  flat.quad([-1600, 0, 1600], [1600, 0, 1600], [1600, 0, -1600], [-1600, 0, -1600], [255, 255, 255]);
  add(new pc.MeshInstance(flat.mesh(dev), waterMat));

  // ---- The shore is drawn by seattle.ts, once the materials it needs exist ----

  // ---- Boats ----
  function sail(len: number, height: number, belly: number, col: SailColours, tip: number, wave = 0) {
    const s = Solid();
    const U = wave ? 14 : 8;
    const V = 18;
    const f = (i: number, j: number): Vec3 => {
      const v = j / V;
      const u = i / U;
      const w = len * (1 - v * (1 - tip)) + (col.roach || 0) * Math.sin(v * Math.PI);
      return [
        wave
          ? Math.sin(u * 11 + v * 5) * wave * u * (1 - v * 0.5)
          : Math.sin(u * Math.PI) * belly * (1 - v * 0.55) * len,
        v * height,
        u * w,
      ];
    };
    for (let i = 0; i < U; i++)
      for (let j = 0; j < V; j++)
        s.quad(
          f(i, j),
          f(i + 1, j),
          f(i + 1, j + 1),
          f(i, j + 1),
          col.band && (j === 12 || j === 13)
            ? col.band
            : j % 4 === 3
              ? col.main.map((k: number) => (k * 0.9) | 0)
              : col.main,
        ); // seams between the panels
    return s.mesh(dev);
  }
  // On a race night the sails are painted: the same shape, with a picture on it.
  function artSail(
    len: number,
    height: number,
    belly: number,
    roach: number,
    tip: number,
    wave: number,
    pic: pc.Material,
  ) {
    const U = wave ? 14 : 8;
    const V = 18;
    const P: number[] = [];
    const N: number[] = [];
    const T: number[] = [];
    const I: number[] = [];
    const f = (u: number, v: number): Vec3 => {
      const w = len * (1 - v * (1 - tip)) + roach * Math.sin(v * Math.PI);
      return [
        wave
          ? Math.sin(u * 11 + v * 5) * wave * u * (1 - v * 0.5)
          : Math.sin(u * Math.PI) * belly * (1 - v * 0.55) * len,
        v * height,
        u * w,
      ];
    };
    for (let i = 0; i <= U; i++)
      for (let j = 0; j <= V; j++) {
        const u = i / U;
        const v = j / V;
        const p = f(u, v);
        const a = f(u + 0.01, v);
        const b = f(u, v + 0.01);
        const x = a.map((q, k) => q - p[k]);
        const y = b.map((q, k) => q - p[k]);
        const n = [y[1] * x[2] - y[2] * x[1], y[2] * x[0] - y[0] * x[2], y[0] * x[1] - y[1] * x[0]];
        const l = Math.hypot(...n) || 1;
        P.push(...p);
        N.push(...n.map(q => q / l));
        T.push(p[2] / (len + roach), v);
        if (i < U && j < V) {
          const k = i * (V + 1) + j;
          I.push(k, k + 1, k + V + 2, k, k + V + 2, k + V + 1);
        }
      }
    const m = new pc.Mesh(dev);
    m.setPositions(P);
    m.setNormals(N);
    m.setUvs(0, T);
    m.setIndices(I);
    m.update();
    return new pc.MeshInstance(m, pic);
  }
  let night = NIGHTS.classic;
  let world: ReturnType<typeof dress.world> | false | null = null;
  const pics = new Map<string, { t: pc.Texture; m: pc.StandardMaterial }>();
  const themed = () => (night && night.id !== 'classic' ? night.id : null);
  const picture = (b: Boat, i: number, jib = false) => {
    const k = i + (jib ? 'j' : 'm');
    let p = pics.get(k);
    if (!p) {
      const t = dress.canvasTexture(dev, dress.sailArt(night.id, hex(b.color), jib, i));
      p = { t, m: dress.clothMap(t) };
      pics.set(k, p);
    }
    return p.m;
  };
  // The spinnaker's ropes: one up to the masthead, one from each bottom corner back to the stern, and the jib's own. They bend, so they can hang slack.
  function ropes() {
    const SEG = 10;
    const SIDE = 4;
    const LINES = 4;
    const P = new Float32Array(LINES * (SEG + 1) * SIDE * 3);
    const N = new Float32Array(P.length);
    const C: number[] = [];
    const I: number[] = [];
    const mesh = new pc.Mesh(dev);
    const row = (SEG + 1) * SIDE;
    for (let l = 0; l < LINES; l++)
      for (let i = 0; i <= SEG; i++)
        for (let j = 0; j < SIDE; j++) {
          C.push(255, 244, 214, 255);
          if (i < SEG) {
            const a = l * row + i * SIDE;
            const n = (j + 1) % SIDE;
            I.push(a + j, a + n, a + SIDE + n, a + j, a + SIDE + n, a + SIDE + j);
          }
        }
    mesh.clear(true, false);
    mesh.setPositions(P);
    mesh.setNormals(N);
    mesh.setColors32(C);
    mesh.setIndices(I);
    mesh.update(pc.PRIMITIVE_TRIANGLES, false);
    mesh.aabb = new pc.BoundingBox(new pc.Vec3(0, 4.5, 0), new pc.Vec3(7, 6, 7));
    return {
      mesh,
      /** Hides rope l. */
      hide(l: number) {
        P.fill(0, l * row * 3, (l + 1) * row * 3);
      },
      /** Rope l from a to b, hanging sag metres in the middle, w thick. */
      set(l: number, a: pc.Vec3, b: pc.Vec3, sag: number, w: number) {
        let k = l * row * 3;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dz = b.z - a.z;
        const L = Math.hypot(dx, dy, dz) || 1;
        const h = Math.hypot(dx, dz);
        const sx = h > 0.01 ? dz / h : 1;
        const sz = h > 0.01 ? -dx / h : 0;
        const ux = (-dy / L) * sz;
        const uy = (dz * sx - dx * sz) / L;
        const uz = (dy / L) * sx; // two directions square to the rope
        for (let i = 0; i <= SEG; i++) {
          const t = i / SEG;
          const x = a.x + dx * t;
          const y = Math.max(a.y + dy * t - 4 * sag * t * (1 - t), Math.min(a.y, b.y, 0.25));
          const z = a.z + dz * t;
          for (let j = 0; j < SIDE; j++) {
            const p = (j * Math.PI) / 2;
            const c = Math.cos(p);
            const s = Math.sin(p);
            const nx = sx * c + ux * s;
            const ny = uy * s;
            const nz = sz * c + uz * s;
            N[k] = nx;
            P[k++] = x + nx * w;
            N[k] = ny;
            P[k++] = y + ny * w;
            N[k] = nz;
            P[k++] = z + nz * w;
          }
        }
      },
      done() {
        mesh.setPositions(P);
        mesh.setNormals(N);
        mesh.update(pc.PRIMITIVE_TRIANGLES, false);
      },
    };
  }
  const MAST = new pc.Vec3(0, 9.12, -1.03);
  const STAY = new pc.Vec3(0, 7.85, -1.05);
  const STERN = [-1, 1].map(k => new pc.Vec3(k * 1.04, 0.74, 2.35));
  const tipA = new pc.Vec3();
  const tipB = new pc.Vec3();
  function makeBoat(b: Boat, idx: number) {
    const id = themed();
    const e = new pc.Entity();
    const tilt = new pc.Entity();
    const c = hex(b.color);
    const cream = [250, 243, 228];
    root.addChild(e);
    e.addChild(tilt);
    const s = Solid();
    looks.hull(s, c, !!b.you);
    add(new pc.MeshInstance(s.mesh(dev), paint), tilt);
    const boom = new pc.Entity();
    boom.setLocalPosition(0, 1.75, -0.95);
    tilt.addChild(boom);
    const bs = Solid();
    bs.box(0, -0.12, 1.75, 0.1, 0.12, 3.5, 0, [120, 92, 70]);
    add(new pc.MeshInstance(bs.mesh(dev), paint), boom);
    const main = add(
      id
        ? artSail(3.4, 7.2, 0.15, 0.42, 0.06, 0, picture(b, idx))
        : new pc.MeshInstance(sail(3.4, 7.2, 0.15, { main: cream, band: c, roach: 0.42 }, 0.06), cloth),
      boom,
    );
    const flog = add(
      id
        ? artSail(3.4, 7.2, 0.15, 0.42, 0.06, 0.42, picture(b, idx))
        : new pc.MeshInstance(sail(3.4, 7.2, 0.15, { main: cream, band: c, roach: 0.42 }, 0.06, 0.42), cloth),
      boom,
    );
    flog.enabled = false; // the same sail, rippling
    // What is left of the mainsail after an argument with a plane: ragged strips and silver tape
    const rg = Solid();
    {
      let y0 = 0.1;
      for (const [h, w, x] of [
        [1.5, 0.95, 0.1],
        [1.0, 0.5, -0.25],
        [1.3, 0.85, 0.2],
        [1.1, 0.4, -0.15],
        [1.9, 0.8, 0.1],
      ]) {
        const len = (y: number) => 3.3 * (1 - y / 7.4);
        const y1 = y0 + h - 0.16;
        const a = len(y0) * w;
        const c2 = len(y1) * w * 0.8;
        const m = ((a + c2) / 2) * 0.72;
        const col = y0 > 3.4 && y0 < 5 ? c : cream;
        for (const f of [0, 1]) {
          const t = (...q: [Vec3, Vec3, Vec3]) => (f ? rg.tri(q[2], q[1], q[0], col) : rg.tri(q[0], q[1], q[2], col));
          const M: Vec3 = [x * 0.7, (y0 + y1) / 2, m];
          t([0, y0, 0], [x, y0 + 0.12, a], M);
          t([0, y0, 0], M, [0, y1, 0]);
          t([0, y1, 0], M, [x, y1 - 0.1, c2]);
        }
        y0 += h;
      }
      for (const [y, z] of [
        [1.5, 0.5],
        [2.6, 0.35],
        [3.9, 0.45],
      ])
        for (const f of [1, -1]) rg.box(f * 0.05, y - 0.3, z, 0.03, 0.75, 0.2, f * 0.5, [188, 196, 204]);
    }
    const rag = add(new pc.MeshInstance(rg.mesh(dev), cloth), boom);
    rag.enabled = false;
    const jib = new pc.Entity();
    jib.setLocalPosition(0, 1.05, -3.25);
    tilt.addChild(jib);
    // White water thrown up at the bow. It grows with speed.
    const fs = Solid();
    for (const k of [1, -1])
      for (let r = 0; r < 3; r++)
        for (let i = 0; i < 9; i++) {
          // three ragged rows of splashes peeling off each side of the bow
          const h1 = Math.abs(Math.sin(i * 12.99 + r * 78.2 + k) * 43.7) % 1;
          const h2 = Math.abs(Math.sin(i * 39.3 + r * 11.1 + k * 3) * 17.3) % 1;
          const u = i / 8;
          const z = -3.7 + u * 3 + h1 * 0.15;
          const o = k * (0.08 + u * 0.85 + r * 0.16 + h2 * 0.08);
          const top = (0.16 + 0.42 * Math.sin((u * 0.8 + 0.18) * Math.PI)) * (1 - r * 0.24) * (0.6 + 0.7 * h1);
          const w = 0.2 + 0.16 * h2;
          const c = r ? [226, 242, 242] : [255, 253, 247];
          const A = [o, -0.14, z - w];
          const B = [o + k * 0.1, -0.14, z + w];
          const C = [o + k * (0.14 + 0.2 * h2), top, z + 0.16];
          fs.tri(A, B, C, c);
          fs.tri(B, A, C, c);
          if (h2 > 0.45)
            fs.ball(
              C[0] + k * 0.1,
              top + 0.07 + 0.14 * h1,
              C[2],
              0.035 + 0.03 * h1,
              0.035 + 0.03 * h1,
              0.035 + 0.03 * h1,
              [255, 253, 247],
              4,
            );
        }
    const surf = add(new pc.MeshInstance(fs.mesh(dev), bright), e);
    surf.enabled = false;
    const js = add(
      id && !b.you
        ? artSail(2.5, 5.6, 0.16, 0, 0.05, 0, picture(b, idx, true))
        : new pc.MeshInstance(sail(2.5, 5.6, 0.16, { main: b.you ? [255, 214, 92] : [240, 232, 216] }, 0.05), cloth),
      jib,
    );
    js.setLocalEulerAngles(20, 0, 0);
    // The rope that holds the boom in. It runs out when the sail is eased.
    const rs = Solid();
    rs.box(0, -0.5, 0, 1, 1, 1, 0, [255, 244, 214]);
    const rope = add(new pc.MeshInstance(rs.mesh(dev), bright), tilt);
    // Spinnaker, hung from its top corner so it can grow downwards as it goes up. Yours is a duck.
    const K = b.you ? 44 : 14;
    const ks = Solid();
    const at = (u: number, v: number): Vec3 => {
      const w = 2.75 * Math.pow(Math.sin(Math.min(1, v * 1.02 + 0.03) * Math.PI * 0.62), 0.7);
      const belly = Math.sin(Math.PI * Math.min(1, v * 0.93 + 0.05)) * (1 - u * u * 0.75);
      return [u * w, -6.9 * v + 0.35 * u * u * v, -1.1 * v - 2.3 * belly];
    };
    const paintAt = (u: number, v: number) => {
      const top = id && b.you && dress.crest(id, u, v);
      if (top) return top;
      if (!b.you) return Math.abs(u) < 0.34 ? cream : v < 0.2 ? cream : c.slice(0, 3);
      const eye = Math.hypot((Math.abs(u) - 0.36) / 0.17, (v - 0.36) / 0.085);
      if (eye < 0.5) return [250, 250, 250];
      if (eye < 1) return [28, 40, 50];
      return Math.hypot(u / 0.5, (v - 0.6) / 0.1) < 1
        ? Math.abs(v - 0.605) < 0.02
          ? [190, 78, 20]
          : [240, 96, 14]
        : [255, 186, 18];
    };
    for (let i = 0; i < K; i++)
      for (let j = 0; j < K; j++) {
        const u = (i / K) * 2 - 1;
        const q = ((i + 1) / K) * 2 - 1;
        const v = j / K;
        const r = (j + 1) / K;
        ks.quad(
          at(u, r),
          at(q, r),
          at(q, v),
          at(u, v),
          paintAt((u + q) / 2, (v + r) / 2).map(
            (k: number) => (k * (0.97 - (0.2 * Math.abs(u + q)) / 2 - 0.1 * (v > 0.8 ? 1 : 0))) | 0,
          ),
        );
      }
    const kite = add(new pc.MeshInstance(ks.mesh(dev), bright), tilt);
    kite.enabled = false;
    // The jib in a heap on the foredeck, for while the spinnaker is flying
    const hs = Solid();
    for (let i = 0; i < 9; i++) {
      const u = i / 8;
      const k = i % 2 ? 1 : -1;
      hs.ball(
        k * (0.05 + 0.13 * u),
        0.06 + 0.05 * Math.sin(i * 2.4),
        -3.1 + 1.25 * u,
        0.13 + 0.15 * u,
        0.1 + 0.03 * Math.sin(i * 1.7),
        0.17,
        (b.you ? [255, 214, 92] : id ? c : [240, 232, 216]).map(q => (q * (k > 0 ? 1 : 0.86)) | 0),
        7,
      );
    }
    const heap = add(new pc.MeshInstance(hs.mesh(dev), paint), tilt);
    heap.setLocalPosition(0, 0.9, 0);
    heap.enabled = false;
    const lines = ropes();
    const rig = add(new pc.MeshInstance(lines.mesh, bright), tilt);
    rig.enabled = false;
    const ends = [at(-1, 1), at(1, 1)].map(q => new pc.Vec3(q)); // the spinnaker's bottom corners
    // Two sailors on the high side, and the tiller one of them holds
    const p = Solid();
    looks.crew(p, { you: b.you, color: c, n: b.you ? 0 : idx, night: id });
    if (id) {
      const l = Solid();
      if (dress.lights(l, id, idx)) add(new pc.MeshInstance(l.mesh(dev), bright), tilt);
    }
    const crew = add(new pc.MeshInstance(p.mesh(dev), paint), tilt);
    const ts = Solid();
    looks.tiller(ts);
    const stick = add(new pc.MeshInstance(ts.mesh(dev), paint), tilt);
    stick.setLocalPosition(0, 0.74, 3.36);
    return {
      b,
      e,
      rag,
      surf,
      tilt,
      boom,
      main,
      jib,
      heap,
      lines,
      ends,
      rig,
      crew,
      stick,
      kite,
      rope,
      flog,
      /** Which side the sail is on, from -1 to 1. */
      flip: -1,
      /** The last plane crash that has been drawn. */
      shown: b.struck,
      wob: Math.random() * 9,
    };
  }

  function duckMesh(col: Colour, head: Colour, bill: Colour, k: number, id?: NightId | null) {
    const s = Solid();
    if (id) dress.hat(s, id, 0, 0.88 * k, -0.42 * k, 0, 0.27 * k, k < 1 ? 1 : head[0] > 100 ? 1 : 0);
    s.ball(0, 0.28 * k, 0, 0.42 * k, 0.32 * k, 0.62 * k, col, 10);
    s.cone(0, 0.36 * k, 0.56 * k, 0.2 * k, 0, 0.34 * k, 6, col);
    s.ball(0, 0.86 * k, -0.42 * k, 0.25 * k, 0.26 * k, 0.27 * k, head, 10);
    s.cone(0, 0.4 * k, -0.38 * k, 0.15 * k, 0.12 * k, 0.34 * k, 7, k < 0.6 ? col : [246, 242, 232]);
    s.box(0, 0.78 * k, -0.76 * k, 0.22 * k, 0.09 * k, 0.28 * k, 0, bill);
    s.ball(0.17 * k, 0.93 * k, -0.58 * k, 0.05 * k, 0.05 * k, 0.05 * k, [20, 20, 24], 5);
    s.ball(-0.17 * k, 0.93 * k, -0.58 * k, 0.05 * k, 0.05 * k, 0.05 * k, [20, 20, 24], 5);
    return s.mesh(dev);
  }
  const K = 1.55;
  const flock = (id: NightId | null) => ({
    drake: duckMesh([158, 146, 132], [30, 112, 84], [244, 182, 44], K, id),
    hen: duckMesh([152, 112, 76], [128, 92, 62], [226, 142, 50], K, id),
    kid: duckMesh([252, 212, 84], [252, 212, 84], [236, 134, 46], 0.72),
    mate: duckMesh([158, 146, 132], [30, 112, 84], [244, 182, 44], 0.82, id),
    wife: duckMesh([152, 112, 76], [128, 92, 62], [226, 142, 50], 0.82, id),
  });
  let mesh = flock(null); // ducks dress up too
  // Paddle boarders: board, person with paddle, and usually a dog, a duck or both
  const boarder = (i: number, pals: string) => {
    // pals: who is aboard, such as 'dog2 duck'
    const e = new pc.Entity();
    const up = new pc.Entity();
    const s = Solid();
    const p = Solid();
    const col = [
      [72, 190, 184],
      [250, 140, 90],
      [240, 214, 90],
      [214, 96, 140],
      [120, 150, 220],
      [240, 240, 230],
    ][i % 6];
    const has = (k: string) => pals.includes(k);
    const dogs = has('dog') ? +pals[pals.indexOf('dog') + 3] : null;
    const fowl: 'mate' | 'wife' | null = has('duck') ? 'mate' : has('hen') ? 'wife' : null;
    root.addChild(e);
    e.addChild(up);
    const make = (f: (s: Solid) => void, to: pc.Entity) => {
      const m = Solid();
      f(m);
      return add(new pc.MeshInstance(m.mesh(dev), paint), to);
    };
    looks.board(s, col, dogs === null && !fowl && !/cat|otter/.test(pals));
    const look = has('raccoon')
      ? looks.raccoon(p, themed() || undefined)
      : looks.rider(p, i % 6, themed() || undefined);
    add(new pc.MeshInstance(s.mesh(dev), paint), e);
    add(new pc.MeshInstance(p.mesh(dev), paint), up);
    if (has('raccoon')) {
      up.setLocalScale(0.8, 0.8, 0.8);
    }
    const o = Solid();
    o.tube([0, -1.1, 0], [0, 0.62, 0], 0.028, 0.028, 6, [232, 214, 180]);
    o.tube([-0.07, 0.63, 0], [0.07, 0.63, 0], 0.035, 0.035, 6, [44, 52, 78]);
    o.ball(0, -1.22, -0.02, 0.13, 0.27, 0.035, col, 8);
    const oar = add(new pc.MeshInstance(o.mesh(dev), paint), up);
    oar.setLocalPosition(new pc.Vec3(look.oar || [0.42, 1.35, -0.25]));
    const pal = new pc.Entity();
    e.addChild(pal);
    let tail: Model | null = null;
    let bird: Model | null = null;
    let extra: Model | null = null;
    let wings: Model[] | null = null;
    if (dogs !== null) {
      make(s => looks.dog(s, dogs), pal);
      tail = make(s => looks.dogTail(s, dogs), pal);
      tail.setLocalPosition(0, 0.34, -0.8);
    }
    if (fowl) {
      bird = add(new pc.MeshInstance(mesh[fowl], paint), e);
      bird.setLocalPosition(0, 0.22, dogs === null && !has('otter') ? -1.2 : 1.25);
    }
    if (has('cat')) make(looks.cat, e); // the cat is on nobody's side and moves for nobody
    if (has('otter')) {
      extra = make(looks.otter, e);
      extra.setLocalScale(1.25, 1.2, 1.12);
    }
    if (has('parrot')) {
      extra = make(looks.parrot, e);
      extra.setLocalScale(1.45, 1.45, 1.45);
      wings = flaps(extra, 0.3, 0.16, [40, 120, 214], [250, 204, 52], 0.2);
    }
    const arm = () =>
      [0, 1].map(k => {
        const a = Solid();
        a.tube([0, 0, 0], [0, 0, 1], k ? 0.05 : 0.062, k ? 0.036 : 0.05, 7, k ? look.skin : look.sleeve);
        if (k) a.ball(0, 0, 1, 0.055, 0.055, 0.13, look.skin, 6);
        return add(new pc.MeshInstance(a.mesh(dev), paint), up);
      });
    const arms = [arm(), arm()];
    return {
      e,
      up,
      oar,
      arms,
      pal,
      tail,
      bird,
      extra,
      wings,
      pals,
      hold: look.hold || [
        [-0.2, 0.6],
        [0.2, -0.22],
      ],
      sh: look.sh || [1.58, 0.02],
    };
  };
  const flaps = (to: pc.Entity, len: number, wide: number, col: Colour, tip: Colour, y: number) =>
    [1, -1].map(k => {
      const m = Solid();
      looks.wing(m, len, wide, col, tip);
      const w = add(new pc.MeshInstance(m.mesh(dev), cloth), to);
      w.setLocalPosition(k * 0.05, y, 0);
      w.setLocalScale(k, 1, 1);
      w.enabled = false;
      return w;
    });
  // The seagull, with a stolen can to carry, or a basket in the kid friendly version
  const [gull, courier] = [0, 1].map(() => {
    const e = new pc.Entity();
    const m = Solid();
    root.addChild(e);
    looks.gull(m);
    add(new pc.MeshInstance(m.mesh(dev), paint), e);
    const c = Solid();
    c.tube([0, -0.3, 0], [0, 0, 0], 0.1, 0.1, 9, [255, 201, 51]);
    c.tube([0, -0.22, 0], [0, -0.08, 0], 0.104, 0.104, 9, [226, 61, 46]);
    const can = add(new pc.MeshInstance(c.mesh(dev), paint), e);
    const f = Solid();
    looks.basket(f, 0, -0.42, 0, 0.5);
    const lunch = add(new pc.MeshInstance(f.mesh(dev), paint), e);
    e.setLocalScale(1.35, 1.35, 1.35);
    return { e, can, lunch, wings: flaps(e, 1.05, 0.34, [160, 168, 180], [44, 46, 52], 0.36) };
  });
  // The goose, sitting or flying
  const goose = (() => {
    const e = new pc.Entity();
    root.addChild(e);
    const [sat, up] = [false, true].map(flying => {
      const m = Solid();
      looks.goose(m, flying);
      return add(new pc.MeshInstance(m.mesh(dev), paint), e);
    });
    return { e, sat, up, wings: flaps(e, 0.95, 0.5, [120, 98, 78], [66, 56, 50], 0.68) };
  })();
  // Float plane, nose towards -z
  const plane = (() => {
    const e = new pc.Entity();
    const s = Solid();
    const Y = [255, 206, 62];
    const W = [250, 244, 230];
    const K2 = [50, 58, 70];
    const G = [92, 140, 150];
    root.addChild(e);
    s.ball(0, 3, -0.6, 1.05, 1.15, 4.4, W, 14);
    s.box(0, 2.7, 4.2, 0.5, 0.7, 4.4, 0, W);
    s.box(0, 2.15, -1, 2.14, 0.5, 5, 0, Y);
    s.box(0, 3.35, -1.9, 1.7, 0.75, 1.9, 0, G);
    s.box(0, 4.15, -1, 15.5, 0.26, 2.1, 0, Y);
    s.box(0, 3.1, 6, 5, 0.16, 1.3, 0, Y);
    s.box(0, 3.1, 6.1, 0.2, 2.5, 1.5, 0, Y);
    s.cone(0, 2.6, -4.9, 0.5, 0.5, 0.8, 8, K2);
    for (const k of [1, -1]) {
      s.ball(k * 1.75, 0.35, -0.4, 0.48, 0.55, 4.2, W, 10);
      s.box(k * 1.4, 0.6, -2, 0.14, 1.9, 0.14, 0, K2);
      s.box(k * 1.4, 0.6, 1.2, 0.14, 1.9, 0.14, 0, K2);
      s.box(k * 3.2, 3.1, -1, 0.12, 1.1, 0.3, 0, K2);
    }
    add(new pc.MeshInstance(s.mesh(dev), paint), e);
    const p = Solid();
    p.box(0, -1.35, 0, 0.2, 2.7, 0.08, 0, K2);
    const prop = add(new pc.MeshInstance(p.mesh(dev), cloth), e);
    prop.setLocalPosition(0, 3, -5.35);
    return { e, prop };
  })();
  // The landing lane: yellow buoys whose lights flash when a plane is coming
  {
    const s = Solid();
    for (const z of LANE.buoys) {
      s.cone(LANE.x, -0.3, z, 0.75, 0.55, 1.5, 10, [255, 206, 62]);
      s.cone(LANE.x, 1.2, z, 0.08, 0.08, 0.7, 5, [60, 60, 66]);
    }
    const [dx, dz] = LANE.dock;
    s.box(dx + 12, 0, dz, 14, 0.8, 5, 0, [120, 100, 82]);
    s.box(dx + 26, 0, dz, 13, 6, 17, 0, [250, 244, 230], 2, [255, 206, 62]);
    for (const k of [-5.4, -1.8, 1.8, 5.4]) s.box(dx + 19.4, 1.8, dz + k, 0.2, 2.2, 2.2, 0, [64, 92, 112]);
    s.box(dx + 19.3, 4.7, dz, 0.3, 0.9, 13, 0, [64, 92, 112]);
    for (const x of [6, 12, 18])
      for (const k of [-2.4, 2.4]) s.cone(dx + x, -0.5, dz + k, 0.22, 0.22, 2.4, 6, [92, 74, 60]);
    add(new pc.MeshInstance(s.mesh(dev), paint));
  }
  const lampMat = shader(
    'duck-lamp',
    VS,
    `precision highp float; varying vec3 vP; uniform float uOn; void main() { gl_FragColor = vec4(mix(vec3(.35, .30, .28), vec3(1.0, .93, .55), uOn), 1.0); }`,
  );
  {
    const s = Solid();
    for (const z of LANE.buoys) s.ball(LANE.x, 2.15, z, 0.42, 0.42, 0.42, [255, 255, 255], 9);
    add(new pc.MeshInstance(s.mesh(dev), lampMat));
  }

  const wing = (() => {
    const s = Solid();
    s.quad([0, 0, -0.35], [0, 0, 0.45], [1.35, 0.1, 0.35], [1.35, 0.1, -0.1], [120, 108, 104]);
    return s.mesh(dev);
  })();
  for (const m of [...Object.values(mesh), wing]) m.incRefCount(); // shared, so keep them when a race is cleared away

  // Buoys, start line and the ring that shows which way to go round
  const marks = COURSE.marks.map(m => {
    const s = Solid();
    s.cone(0, -0.3, 0, 1.45, 1.45, 2.1, 14, [245, 104, 38]);
    s.cone(0, 1.8, 0, 1.45, 0, 1.7, 14, [245, 104, 38]);
    s.cone(0, 0.7, 0, 1.49, 1.49, 0.5, 14, [255, 246, 230]);
    const e = add(new pc.MeshInstance(s.mesh(dev), paint));
    e.setPosition(m.x, 0, m.z);
    return e;
  });
  const L = COURSE.line;
  {
    const s = Solid();
    s.cone(L.x0, -0.3, L.z, 0.9, 0.9, 1.6, 12, [255, 210, 60]);
    s.cone(L.x0, 1.3, L.z, 0.06, 0.06, 3.2, 5, [90, 80, 80]);
    s.box(L.x0 + 0.8, 3.5, L.z, 1.6, 0.9, 0.05, 0, [226, 61, 46]);
    add(new pc.MeshInstance(s.mesh(dev), paint));
  }
  const glow = (name: string, frag: string) => {
    const m = shader(name, VS, frag, { cull: pc.CULLFACE_NONE, depthWrite: false, blendType: pc.BLEND_NORMAL });
    return m;
  };
  const lineMat = glow(
    'duck-line',
    `precision highp float; varying vec3 vP; uniform float uTime; uniform float uEnd; void main() {
      float thin = step(abs(vP.z - ${L.z.toFixed(1)}), .3), d = step(.45, fract(vP.x * .28)) * thin;
      float near = step(${(L.x1 / 2).toFixed(1)}, vP.x * uEnd); // the end that is closer to the first buoy, on the Advanced level
      gl_FragColor = vec4(mix(vec3(1.0, .95, .75), vec3(.55, .95, .42), near), mix(d * .85, .7 + .25 * sin(uTime * 4.0), near)); }`,
  );
  {
    const s = Solid();
    s.quad(
      [L.x0, 0.06, L.z + 0.9],
      [L.x1, 0.06, L.z + 0.9],
      [L.x1, 0.06, L.z - 0.9],
      [L.x0, 0.06, L.z - 0.9],
      [255, 255, 255],
    );
    add(new pc.MeshInstance(s.mesh(dev), lineMat));
  }
  // The next buoy: a big arrow on the water showing which way to go round it, and a tall beam you can see from across the lake.
  const ringMat = glow(
    'duck-ring',
    `precision highp float; varying vec3 vP; uniform float uTime; uniform vec3 uMark; uniform vec2 uOut;
      void main() { vec2 p = vP.xz - uMark.xy; float r = length(p), a = atan(uOut.y * p.x - uOut.x * p.y, dot(p, uOut)), u = abs(r - 11.0), px = .12;
        float A = 1.75, body = step(-A, a) * step(a, A) * smoothstep(1.7, 1.7 - px, u), h = (a - A) / .5, head = step(0.0, h) * step(h, 1.0) * smoothstep(0.0, px, 4.6 * (1.0 - h) - u);
        float inner = step(-A + .03, a) * step(a, A) * smoothstep(1.35, 1.35 - px, u) + step(.05, h) * smoothstep(0.0, px, 4.6 * (1.0 - h) - u - .5);
        float run = fract(a * 2.1 + u * .33 - uTime * .9), chev = step(.55, run) * step(a, A - .02), on = max(body, head), in1 = clamp(inner, 0.0, 1.0);
        vec3 col = mix(vec3(1.0, .95, .86), mix(vec3(1.0, .42, .10), vec3(1.0, .93, .80), chev * body), in1);
        gl_FragColor = vec4(col, on * .95); }`,
  );
  // Help arrow: curls round your boat from the bow towards the course you should be steering. Only shown when you are well off.
  const turnMat = glow(
    'duck-turn',
    `precision highp float; varying vec3 vP; uniform float uTime; uniform vec4 uTurn; uniform float uShow;
      void main() { vec2 p = vP.xz - uTurn.xy, f = vec2(sin(uTurn.z), -cos(uTurn.z)), rt = vec2(-f.y, f.x); float r = length(p), sg = sign(uTurn.w), a = atan(dot(p, rt), dot(p, f)) * sg, u = abs(r - 8.0), px = .12, A = max(abs(uTurn.w) - .3, .12), h = (a - A) / .5;
        float body = step(.02, a) * step(a, A) * smoothstep(1.35, 1.35 - px, u), head = step(0.0, h) * step(h, 1.0) * smoothstep(0.0, px, 3.5 * (1.0 - h) - u);
        float in1 = clamp(step(.06, a) * step(a, A) * smoothstep(1.0, 1.0 - px, u) + step(.05, h) * smoothstep(0.0, px, 3.5 * (1.0 - h) - u - .45), 0.0, 1.0);
        float run = fract(a * 1.7 + u * .4 - uTime * 1.6), chev = step(.55, run) * step(a, A);
        gl_FragColor = vec4(mix(vec3(.09, .19, .23), mix(vec3(1.0, .80, .20), vec3(1.0, .97, .86), chev), in1), max(body, head) * uShow); }`,
  );
  const ts = Solid();
  ts.quad([-12, 0.13, 12], [12, 0.13, 12], [12, 0.13, -12], [-12, 0.13, -12], [255, 255, 255]);
  const turn = add(new pc.MeshInstance(ts.mesh(dev), turnMat));
  turn.enabled = false;
  let turnA = 0;
  let lost = false;
  let lostOff = 1;
  const beamMat = glow(
    'duck-beam',
    `precision highp float; varying vec3 vP; uniform float uTime;
      void main() { float y = vP.y / 30.0; gl_FragColor = vec4(1.0, .50, .16, (1.0 - y) * (.42 + .10 * sin(uTime * 3.0 - vP.y * .5))); }`,
  );
  const bm = Solid();
  bm.cone(0, 3.4, 0, 0.5, 0.9, 26.6, 10, [255, 255, 255]);
  const beamMesh = bm.mesh(dev);
  beamMesh.incRefCount();
  const beam = add(new pc.MeshInstance(beamMesh, beamMat));
  beam.enabled = false;
  const rs = Solid();
  rs.quad([-16, 0.09, 16], [16, 0.09, 16], [16, 0.09, -16], [-16, 0.09, -16], [255, 255, 255]);
  const ringMesh = rs.mesh(dev);
  ringMesh.incRefCount();
  const ring = add(new pc.MeshInstance(ringMesh, ringMat));
  const laneMat = glow(
    'duck-lane',
    `precision highp float; varying vec3 vP; uniform vec3 uLane; void main() { float e = smoothstep(1.0, .5, abs(abs(vP.x - uLane.x) - uLane.y)) * step(.4, fract(vP.z * .09)); gl_FragColor = vec4(1.0, .82, .25, (e * .9 + .10) * uLane.z); }`,
  );
  const laneQuad = Solid();
  laneQuad.quad(
    [LANE.x - LANE.half - 1, 0.05, LANE.z1],
    [LANE.x + LANE.half + 1, 0.05, LANE.z1],
    [LANE.x + LANE.half + 1, 0.05, LANE.z0],
    [LANE.x - LANE.half - 1, 0.05, LANE.z0],
    [255, 255, 255],
  );
  add(new pc.MeshInstance(laneQuad.mesh(dev), laneMat));
  const warnMat = glow(
    'duck-warn',
    `precision highp float; varying vec3 vP; uniform vec4 uDuck; void main() { float r = length(vP.xz - uDuck.xy); gl_FragColor = vec4(1.0, .32, .20, (smoothstep(.45, .25, abs(r - 4.2)) + .16 * step(r, 4.2)) * uDuck.z); }`,
  );
  const ws = Solid();
  ws.quad([-5, 0.08, 5], [5, 0.08, 5], [5, 0.08, -5], [-5, 0.08, -5], [255, 255, 255]);
  const warn = add(new pc.MeshInstance(ws.mesh(dev), warnMat));
  warn.enabled = false;

  // Where bread is being aimed, and where a slice in the air will come down
  const aimMat = glow(
    'duck-aim',
    `precision highp float; varying vec3 vP; uniform vec4 uAim; uniform float uTime; void main() { vec2 p = vP.xz - uAim.xy; float r = length(p), out1 = smoothstep(.55, .35, abs(r - 4.0)) * step(.3, fract(atan(p.y, p.x) * 1.2732 + uTime * .4));
      float in1 = smoothstep(.9, .7, r) + .18 * step(r, 4.0); gl_FragColor = vec4(mix(vec3(1.0, .82, .25), vec3(1.0, .36, .2), uAim.w), clamp(out1 + in1, 0.0, 1.0) * uAim.z); }`,
  );
  const aq = Solid();
  aq.quad([-5, 0.14, 5], [5, 0.14, 5], [5, 0.14, -5], [-5, 0.14, -5], [255, 255, 255]);
  const aimMesh = aq.mesh(dev);
  // up to four people aiming, and the eight slices of a full race
  const aims = Array.from({ length: 12 }, () => {
    const e = add(new pc.MeshInstance(aimMesh, aimMat));
    e.enabled = false;
    return e;
  });
  let aiming: Point[] = [];

  // Duck families: mother turns in the middle, ducklings sweep round her like a radar arm. The arm stays inside the 4.2 m that startles them.
  const sweepMat = glow(
    'duck-sweep',
    `precision highp float; varying vec3 vP; uniform vec4 uArm; void main() { vec2 p = vP.xz - uArm.xy; float r = length(p), back = mod(uArm.z - atan(p.x, -p.y), 6.28318), in1 = smoothstep(4.2, 4.0, r) * smoothstep(.5, 1.1, r);
      float tail = pow(max(0.0, 1.0 - back / 2.6), 1.6) * in1, rim = smoothstep(.13, .05, abs(r - 4.1)) * .32; gl_FragColor = vec4(1.0, .93, .58, (tail * .85 + rim) * uArm.w); }`,
  );
  const swm = Solid();
  swm.quad([-4.4, 0.07, 4.4], [4.4, 0.07, 4.4], [4.4, 0.07, -4.4], [-4.4, 0.07, -4.4], [255, 255, 255]);
  const sweepMesh = swm.mesh(dev);
  sweepMesh.incRefCount();

  // Right-of-way rings: red and broken = keep clear of this boat, green and solid = this boat keeps clear of you
  const wayMat = glow(
    'duck-way',
    `precision highp float; varying vec3 vP; uniform vec4 uBoat; void main() { vec2 p = vP.xz - uBoat.xy; float r = length(p), give = step(0.0, uBoat.z);
      float dash = mix(1.0, step(.35, fract(atan(p.y, p.x) * 1.9099)), give); gl_FragColor = vec4(mix(vec3(.35, .95, .60), vec3(1.0, .30, .20), give), smoothstep(.55, .35, abs(r - 5.2)) * dash * abs(uBoat.z)); }`,
  );
  const wq = Solid();
  wq.quad([-6, 0.1, 6], [6, 0.1, 6], [6, 0.1, -6], [-6, 0.1, -6], [255, 255, 255]);
  const wm = wq.mesh(dev);
  wm.incRefCount();
  const ways = Array.from({ length: 5 }, () => {
    const e = add(new pc.MeshInstance(wm, wayMat));
    e.enabled = false;
    return e;
  });

  // Wind shadows: the calm, pale water downwind of each boat's sails. Faint until somebody is losing wind in one.
  const leeMat = glow(
    'duck-lee',
    `precision highp float; varying vec3 vP; uniform vec4 uLee; uniform vec2 uFrom; uniform float uReach; uniform float uTime; uniform float uDim; void main() { vec2 p = vP.xz - uLee.xy; float d = -dot(p, uFrom), v = (p.x * uFrom.y - p.y * uFrom.x) / (4.0 + d * .1), e = abs(v);
      float far = clamp(d / uReach, 0.0, 1.0), on = smoothstep(1.0, 4.0, d) * (1.0 - far * far), fill = smoothstep(1.0, .55, e), drift = .5 + .5 * sin(d * .9 - uTime * 1.6 + 1.3 * sin(v * 2.4 + d * .21)), edge = smoothstep(.16, .04, abs(e - .9)) * step(.4, fract(d * .2 - uTime * .25));
      gl_FragColor = vec4(vec3(.74, .87, .86) * uDim, on * (fill * (.16 + .1 * drift) * (.6 + uLee.w) + edge * .6 * uLee.w) * uLee.z); }`,
  );
  const lq = Solid(); // any lower and the water sometimes hides it
  lq.quad([-9, 0.09, T.reach], [9, 0.09, T.reach], [9, 0.09, 0], [-9, 0.09, 0], [255, 255, 255]);
  const leeMesh = lq.mesh(dev);
  const lees = Array.from({ length: 6 }, () => {
    const e = add(new pc.MeshInstance(leeMesh, leeMat));
    e.enabled = false;
    return { e, show: 0, busy: 0 };
  });

  // Wakes: small fading foam patches dropped behind each boat, redrawn as one mesh
  const NW = 760;
  const wake = { p: new Float32Array(NW * 12), list: [] as Foam[] };
  const wakeMesh = new pc.Mesh(dev);
  {
    const I: number[] = [];
    for (let i = 0; i < NW; i++) I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    wakeMesh.clear(true, false);
    wakeMesh.setPositions(wake.p);
    wakeMesh.setIndices(I);
    wakeMesh.update();
    wakeMesh.aabb = new pc.BoundingBox(new pc.Vec3(), new pc.Vec3(500, 5, 500));
  }
  const foamMat = glow(
    'duck-foam',
    `precision highp float; varying vec3 vP; uniform float uDim; void main() { float n = sin(vP.x * 5.1 + sin(vP.z * 3.7)) * sin(vP.z * 4.6 + sin(vP.x * 2.9)) + .6 * sin(vP.x * 11.3 + 2.0 * sin(vP.z * 6.1)) * sin(vP.z * 12.7 + sin(vP.x * 8.3)); gl_FragColor = vec4(vec3(1.0, .96, .90) * uDim, .10 + .34 * smoothstep(-.2, .9, n)); }`,
  );
  add(new pc.MeshInstance(wakeMesh, foamMat));

  // Arrows on the upwind side of your boat when a strong gust is coming. The whitecaps are in the water itself.
  const blowMat = glow(
    'duck-blow',
    `precision highp float; varying vec3 vP; uniform vec4 uBlow; uniform vec2 uFrom; void main() { vec2 p = vP.xz - uBlow.xy; float u = dot(p, uFrom), v = abs(p.x * uFrom.y - p.y * uFrom.x);
      float c = fract((u - v * .9) / 2.6 + uBlow.z); float a = smoothstep(.0, .06, c) * smoothstep(.46, .40, c) * smoothstep(1.7, 1.5, v) * smoothstep(5.6, 7.0, u) * smoothstep(15.0, 12.0, u); gl_FragColor = vec4(.44, .86, .96, a * .85 * uBlow.w); }`,
  );
  const bq = Solid();
  bq.quad([-15, 0.11, 15], [15, 0.11, 15], [15, 0.11, -15], [-15, 0.11, -15], [255, 255, 255]);
  const blow = add(new pc.MeshInstance(bq.mesh(dev), blowMat));
  let blowT = 0;
  let blowK = 0;
  // Masthead wind arrow, like the ones on real boats: it swings to point at the wind, over two fixed arms that show how close you can sail.
  // Plain bright colours with dark edges and no shading, so it reads against sky, hills and water.
  const bright = new pc.StandardMaterial();
  Object.assign(bright, {
    useLighting: false,
    useFog: false,
    diffuse: new pc.Color(0, 0, 0),
    emissive: new pc.Color(1, 1, 1),
    emissiveVertexColor: true,
    cull: pc.CULLFACE_NONE,
  });
  bright.update();
  const party = createCommittee({
    dev,
    add,
    Solid,
    paint,
    bright,
    shader,
    duckMesh,
    calm: matchMedia('(prefers-reduced-motion: reduce)').matches,
    foam: (p: pc.Vec3) => {
      for (let i = 0; i < 4; i++)
        wake.list.push({
          x: p.x + Math.sin(i * 1.57) * 0.4,
          z: p.z + Math.cos(i * 1.57) * 0.4,
          h: i * 1.57,
          t: 0,
          w: 0.5,
          life: 2,
        });
    },
  });
  root.addChild(party.root);
  const town = createSeattle({ dev, add, bright, Solid, shader, sun, real: shoreData });
  const INKY = [20, 38, 48];
  const AQUA = [96, 224, 255];
  const AQUA2 = [40, 168, 208];
  const PALE = [236, 252, 255];
  const vaneSolid = Solid();
  vaneSolid.box(0, -0.07, -0.05, 0.14, 0.14, 3.3, 0, INKY);
  const spike = (z0: number, z1: number, r: number, cols: Colour[]) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * 6.2832;
      const b = ((i + 1) / 8) * 6.2832;
      vaneSolid.tri(
        [0, 0, z1],
        [Math.cos(a) * r, Math.sin(a) * r, z0],
        [Math.cos(b) * r, Math.sin(b) * r, z0],
        cols[i < 4 ? 0 : 1],
      );
      vaneSolid.tri([0, 0, z0], [Math.cos(a) * r, Math.sin(a) * r, z0], [Math.cos(b) * r, Math.sin(b) * r, z0], INKY);
    }
  };
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.2832;
    const b = ((i + 1) / 8) * 6.2832;
    vaneSolid.tri(
      [0, 0, -1.22],
      [Math.cos(a) * 0.37, Math.sin(a) * 0.37, -1.22],
      [Math.cos(b) * 0.37, Math.sin(b) * 0.37, -1.22],
      AQUA2,
    );
  } // bright from behind too
  spike(-1.25, -2.62, 0.47, [INKY, INKY]);
  spike(-1.32, -2.72, 0.38, [AQUA, AQUA2]);
  {
    const fin = (h: number, z0: number, z1: number, cut: number, off: number, col: Colour, flat: boolean) => {
      const P = (y: number, z: number) => (flat ? [y, off, z] : [off, y, z]);
      for (const k of [1, -1]) vaneSolid.quad(P(0, z0), P(k * h, z0 + cut), P(k * h, z1 + cut), P(0, z1), col);
    }; // feathers, swept back
    for (const flat of [false, true]) {
      fin(0.66, 0.5, 1.5, 0.5, 0, INKY, flat);
      for (const o of [0.03, -0.03]) fin(0.55, 0.62, 1.38, 0.46, o, flat ? AQUA2 : AQUA, flat);
    }
  }
  const vaneMesh = vaneSolid.mesh(dev);
  vaneMesh.incRefCount();
  let vanes: { o: ReturnType<typeof makeBoat>; e: Model }[] = [];
  let streamers: Model;
  const rigSolid = Solid();
  const rod = (a: Vec, b: Vec, w: number, col: Colour) => {
    rigSolid.quad([a[0] - w, a[1], a[2]], [a[0] + w, a[1], a[2]], [b[0] + w, b[1], b[2]], [b[0] - w, b[1], b[2]], col);
    rigSolid.quad([a[0], a[1], a[2] - w], [a[0], a[1], a[2] + w], [b[0], b[1], b[2] + w], [b[0], b[1], b[2] - w], col);
  };
  const TOP = [0, 10.15, -0.95];
  rod([0, 9.1, -0.95], TOP, 0.05, INKY);
  for (const k of [1, -1]) {
    rod([0, 7.6, -0.95], [k * 1.02, 0.85, -0.6], 0.022, [60, 66, 74]);
    const e = [k * Math.sin(40 * D) * 1.45, 9.8, -0.95 + Math.cos(40 * D) * 1.45];
    rigSolid.quad([0, 9.76, -0.95], [0, 9.84, -0.95], [e[0], 9.84, e[2]], [e[0], 9.76, e[2]], INKY);
    rigSolid.box(e[0], 9.66, e[2], 0.26, 0.28, 0.26, 0, [240, 80, 63]);
  }
  const rigMesh = rigSolid.mesh(dev);
  rigMesh.incRefCount();
  // Ribbons that stream downwind: a long striped one from the masthead, and a red and a green one on the wires beside the mast.
  const RIB = [
    { at: TOP, n: 12, l: 4.6, w: 0.3, cols: [AQUA, PALE], from: 1.6 },
    {
      at: [-0.72, 3.2, -0.72],
      n: 7,
      l: 2.0,
      w: 0.11,
      cols: [
        [240, 80, 63],
        [240, 80, 63],
      ],
      from: 0,
    },
    {
      at: [0.72, 3.2, -0.72],
      n: 7,
      l: 2.0,
      w: 0.11,
      cols: [
        [87, 208, 143],
        [87, 208, 143],
      ],
      from: 0,
    },
  ];
  const ribN = RIB.reduce((a, r) => a + r.n, 0);
  const ribP = new Float32Array(ribN * 12);
  const ribMesh = new pc.Mesh(dev);
  ribMesh.incRefCount();
  {
    const C: number[] = [];
    const I: number[] = [];
    let q = 0;
    for (const r of RIB)
      for (let i = 0; i < r.n; i++, q += 4) {
        for (let j = 0; j < 4; j++) C.push(...r.cols[i % 2], 255);
        I.push(q, q + 1, q + 2, q, q + 2, q + 3);
      }
    ribMesh.setPositions(ribP);
    ribMesh.setColors32(C);
    ribMesh.setIndices(I);
    ribMesh.update(pc.PRIMITIVE_TRIANGLES, false);
    ribMesh.aabb = new pc.BoundingBox(new pc.Vec3(0, 6, 0), new pc.Vec3(8, 8, 8));
  }
  // For things that belong to one night: a soft light over anything worth collecting, and the ring round Neptune
  const gleam = glow(
    'duck-gleam',
    `precision highp float; varying vec3 vP; void main() { gl_FragColor = vec4(1.0, .86, .38, (1.0 - clamp((vP.y - 3.0) / 15.0, 0.0, 1.0)) * .5); }`,
  );
  const haloMat = glow(
    'duck-halo',
    `precision highp float; varying vec3 vP; uniform vec4 uHalo; void main() { float r = length(vP.xz - uHalo.xy), w = fract(r * .32 - uHalo.w * .5); gl_FragColor = vec4(1.0, .86, .38, (smoothstep(.5, .25, abs(r - 9.0)) * .9 + smoothstep(.0, .5, w) * smoothstep(1.0, .6, w) * smoothstep(9.0, 3.0, r) * .4) * uHalo.z); }`,
  );
  let boom: (metres: number) => void = () => {};
  // A second, small view of the committee boat, for when something happens there and you are across the lake. It draws into one corner of the same picture.
  const cam2 = new pc.Entity();
  const eye2 = [0, 0, 0];
  cam2.addComponent('camera', { fov: 36, nearClip: 0.3, farClip: 2400, priority: 1 });
  root.addChild(cam2);
  cam2.enabled = false;
  {
    const c = COURSE.barge;
    const q = Math.cos(c.h);
    const n = Math.sin(c.h);
    const P = (x: number, y: number, z: number) => new pc.Vec3(c.x + x * q - z * n, y, c.z + x * n + z * q);
    cam2.setPosition(P(-10.5, 4.6, 6.2));
    cam2.lookAt(P(-1.0, 2.75, 1.0));
    const p = cam2.getPosition();
    eye2[0] = p.x;
    eye2[1] = p.y;
    eye2[2] = p.z;
  }
  // Split screen, for watch.ts: a camera behind each boat, and the things only that boat's crew should see on a layer of their own.
  interface Pane {
    cam: pc.Entity;
    boat: Boat;
    ring: Model;
    beam: Model;
    h: number;
    rush: number;
    eye: pc.Vec3;
    look: pc.Vec3;
    at: pc.Vec3;
    to: pc.Vec3;
    snap: boolean;
    hid: number;
  }
  let panes: Pane[] = [];
  const layers: pc.Layer[] = [];
  app.scene.on('prerender', (c: pc.CameraComponent) => {
    const pane = panes.find(q => q.cam === c.entity);
    if (pane) town.look(pane.at);
    const p = pane
      ? [pane.at.x, pane.at.y, pane.at.z]
      : c.entity === cam2
        ? eye2
        : (({ x, y, z }): Vec3 => [x, y, z])(cam.getPosition());
    skyMat.setParameter('uEye', p);
    waterMat.setParameter('uEye', p);
    if (world) world.look(p);
  }); // sky and water are worked out from where the eye is
  const peek = (r: DOMRect | null) => {
    cam2.enabled = !!r;
    if (r) {
      const c = canvas.getBoundingClientRect();
      cam2.camera!.rect = new pc.Vec4(
        (r.left - c.left) / c.width,
        1 - (r.bottom - c.top) / c.height,
        r.width / c.width,
        r.height / c.height,
      );
    }
  };
  function setNight(n: Night) {
    // colours, light, scenery and costumes. Boats and ducks change with the next race that is loaded.
    const was = night;
    night = n;
    sun.copy(new pc.Vec3(n.sun)).normalize();
    [sunArr[0], sunArr[1], sunArr[2]] = [sun.x, sun.y, sun.z];
    n.haze.forEach((v: number, i: number) => {
      haze[i] = v;
    });
    app.scene.ambientLight = new pc.Color(n.ambient);
    app.scene.fog.color.copy(new pc.Color(haze));
    cam.camera!.clearColor = new pc.Color(haze);
    light.light!.color = new pc.Color(n.light);
    light.light!.intensity = n.power;
    light.setRotation(
      new pc.Quat().setFromDirections(new pc.Vec3(0, -1, 0), new pc.Vec3(-sun.x, -sun.y - 0.28, -sun.z).normalize()),
    );
    for (const m of [skyMat, waterMat]) {
      n.sky.forEach((c, i: number) => m.setParameter('uS' + i, c));
      m.setParameter('uGlow', n.glow);
      m.setParameter('uDisc', [...n.disc, n.orb]);
      m.setParameter('uFlash', [0, 0, 0]);
    }
    skyMat.setParameter('uC0', n.cloud[0]);
    skyMat.setParameter('uC1', n.cloud[1]);
    skyMat.setParameter('uStars', n.stars);
    waterMat.setParameter('uD0', n.deep[0]);
    waterMat.setParameter('uD1', n.deep[1]);
    waterMat.setParameter('uGlit', n.dark ? n.disc.map((v: number) => v * 0.7) : [1, 0.72, 0.38]);
    waterMat.setParameter('uDim', 1 - n.dark * 0.55);
    foamMat.setParameter('uDim', 1 - n.dark * 0.3);
    leeMat.setParameter('uDim', 1 - n.dark * 0.45);
    town.tone(n, sunArr, haze);
    if (was === n && world !== null) return;
    if (world) world.end();
    world =
      n.id === 'classic'
        ? false
        : dress.world(n, {
            dev,
            add,
            root,
            Solid,
            paint,
            bright,
            cloth,
            shader,
            calm,
            water: waterMat,
            ringMat: warnMat,
            gleam,
            haloMat,
            boom: d => boom(d),
            flash: (c, k) => {
              const f = c.map(v => v * k);
              skyMat.setParameter('uFlash', f);
              town.flash(f);
            },
          });
    marks.forEach(m => {
      m.enabled = n.id !== 'halloween';
    });
    fresh = true;
  }
  let fresh = false;
  const outfit = () => {
    fresh = false;
    for (const p of pics.values()) {
      p.m.destroy();
      p.t.destroy();
    }
    pics.clear();
    for (const m of Object.values(mesh)) {
      m.decRefCount();
      if (m.refCount < 1) m.destroy();
    }
    mesh = flock(themed());
    for (const m of Object.values(mesh)) m.incRefCount();
  };
  let flap = 0;
  const ribbons = (rel: number, knots: number, dt: number) => {
    // rel = where the wind comes from, measured from the bow
    const k = clamp((knots - 4) / 10, 0.15, 1);
    const dx = -Math.sin(rel);
    const dz = Math.cos(rel);
    flap += dt * (5 + knots * 0.75);
    let o = 0;
    for (const r of RIB) {
      const at = (u: number): Vec3 => {
        const s = u * r.l * (0.8 + k * 0.3);
        const a = Math.sin(u * 7.5 - flap + r.at[0]) * u * r.l * 0.11 * (1.15 - k * 0.3);
        const d = r.from + s;
        return [
          r.at[0] + dx * d - dz * a,
          r.at[1] - u * u * r.l * 0.5 * (1 - k) + Math.sin(u * 5 - flap * 0.8) * u * r.l * 0.035,
          r.at[2] + dz * d + dx * a,
        ];
      };
      for (let i = 0; i < r.n; i++) {
        const u0 = i / r.n;
        const u1 = (i + 1) / r.n;
        const a = at(u0);
        const b = at(u1);
        const wa = r.w * (1 - u0 * 0.75);
        const wb = r.w * (1 - u1 * 0.75);
        (
          [
            [a, -wa],
            [a, wa],
            [b, wb],
            [b, -wb],
          ] as const
        ).forEach(([p, w]) => {
          ribP[o++] = p[0];
          ribP[o++] = p[1] + w;
          ribP[o++] = p[2];
        });
      }
    }
    ribMesh.setPositions(ribP);
    ribMesh.update(pc.PRIMITIVE_TRIANGLES, false);
  };

  // Beer: a fat can with BEER across the front and foam bursting out of the top. It always turns its label to the camera.
  const can = Solid();
  {
    const y = [255, 186, 18];
    const a = [226, 234, 238];
    const d = [140, 156, 166];
    const w = [255, 255, 255];
    const r = [214, 40, 30];
    const R = 0.82;
    can.cone(0, 0.03, 0, 1.45, 1.3, 0.06, 18, [206, 236, 240]);
    can.cone(0, 0.05, 0, R * 0.84, R, 0.18, 20, a);
    can.cone(0, 0.23, 0, R, R, 0.4, 20, y);
    can.cone(0, 0.63, 0, R + 0.01, R + 0.01, 1.12, 20, r);
    can.cone(0, 1.75, 0, R, R, 0.4, 20, y);
    can.cone(0, 2.15, 0, R, R * 0.8, 0.2, 20, a);
    can.cone(0, 2.35, 0, R * 0.84, R * 0.84, 0.08, 20, d);
    const font: Record<string, string[]> = {
      B: ['110', '101', '110', '101', '110'],
      E: ['111', '100', '110', '100', '111'],
      R: ['110', '101', '110', '101', '101'],
    };
    const step = 7.6 * D;
    const q = R + 0.05;
    const p = (t: number, h: number): Vec3 => [Math.sin(t) * q, h, Math.cos(t) * q];
    [...'BEER'].forEach((c, n) =>
      font[c].forEach((row, k) =>
        [...row].forEach((on, m) => {
          if (on === '0') return;
          const t = (n * 4 + m - 7.5) * step;
          const h = 1.58 - k * 0.16;
          can.quad(p(t, h - 0.16), p(t + step, h - 0.16), p(t + step, h), p(t, h), w);
        }),
      ),
    );
    for (const [x, h, z, k] of [
      [0, 2.62, 0, 0.42],
      [-0.4, 2.52, 0.2, 0.32],
      [0.42, 2.5, 0.12, 0.33],
      [0.1, 2.48, 0.45, 0.3],
      [-0.1, 2.95, 0.05, 0.26],
      [0.62, 2.2, 0.42, 0.2],
      [0.66, 1.98, 0.46, 0.14],
    ])
      can.ball(x, h, z, k, k * 0.85, k, w, 8);
  }
  const canMesh = can.mesh(dev);
  canMesh.incRefCount();
  // Bread: one giant slice with a crust and a domed top, so nobody can say they didn't see it
  const toast = Solid();
  {
    const crumb = [244, 210, 146];
    const crust = [138, 72, 28];
    const edge: [number, number][] = [
      [-1.15, -1.3],
      [1.15, -1.3],
      [1.2, 0.35],
      [1.6, 0.75],
      [1.5, 1.35],
      [0.85, 1.7],
      [-0.85, 1.7],
      [-1.5, 1.35],
      [-1.6, 0.75],
      [-1.2, 0.35],
    ];
    edge.forEach(([x, y], i) => {
      const [u, v] = edge[(i + 1) % edge.length];
      const k = 0.84;
      toast.quad([x, y, 0.24], [x, y, -0.24], [u, v, -0.24], [u, v, 0.24], crust);
      for (const s of [1, -1]) {
        const z = 0.24 * s;
        const rim = [
          [x, y, z],
          [u, v, z],
          [u * k, v * k, z],
          [x * k, y * k, z],
        ];
        const fill = [
          [0, 0, z],
          [x * k, y * k, z],
          [u * k, v * k, z],
        ];
        if (s < 0) {
          rim.reverse();
          fill.reverse();
        }
        toast.quad(rim[0], rim[1], rim[2], rim[3], crust);
        toast.tri(fill[0], fill[1], fill[2], crumb);
      }
    });
  }
  const toastMesh = toast.mesh(dev);
  toastMesh.incRefCount();
  // Enough for four people's two slices each
  const loaf = Array.from({ length: 8 }, () => ({ e: add(new pc.MeshInstance(toastMesh, bright)), air: false }));
  const lunch = Solid();
  lunch.cone(0, 0.03, 0, 1.75, 1.6, 0.06, 18, [206, 236, 240]);
  looks.basket(lunch, 0, 0.05, 0, 2.5);
  const lunchMesh = lunch.mesh(dev);
  lunchMesh.incRefCount();
  /** What floats about: cans, or baskets. Lunch that falls off a delivery boat needs a few more. */
  const floats = (mesh: pc.Mesh, m: pc.Material, length: number) =>
    Array.from({ length }, () => ({ e: add(new pc.MeshInstance(mesh, m)), air: false }));
  const tins = floats(canMesh, bright, 6);
  const baskets = floats(lunchMesh, bright, 10);
  // The delivery boats: a toy hull, a basket in the bow, a duck at the tiller and a sail with a fish on it
  let skiffs: { s: Skiff; e: pc.Entity; sail: Model; wake: number }[] = [];
  const skiff = (s: Skiff) => {
    const e = new pc.Entity();
    root.addChild(e);
    const h = Solid();
    const c = hex(s.by.color);
    const WOOD = [196, 140, 84];
    const rim = [
      [0, -2],
      [0.62, -1],
      [0.74, 0.2],
      [0.6, 1.5],
      [-0.6, 1.5],
      [-0.74, 0.2],
      [-0.62, -1],
    ];
    rim.forEach(([x, z], i) => {
      const [u, w] = rim[(i + 1) % rim.length];
      h.quad([u * 0.6, -0.15, w * 0.8], [x * 0.6, -0.15, z * 0.8], [x, 0.42, z], [u, 0.42, w], c);
      h.quad([u, 0.42, w], [x, 0.42, z], [x, 0.54, z], [u, 0.54, w], [255, 250, 238]);
      h.tri([0, 0.46, 0], [u, 0.46, w], [x, 0.46, z], WOOD);
    });
    h.tube([0, 0.4, -0.25], [0, 3.5, -0.25], 0.05, 0.035, 6, WOOD);
    looks.basket(h, 0, 0.46, -0.95, 0.85);
    add(new pc.MeshInstance(h.mesh(dev), paint), e);
    add(new pc.MeshInstance(mesh.mate, paint), e).setLocalPosition(0, 0.36, 0.85);
    const q = Solid();
    q.tri([0, 0.75, 0.05], [0, 3.35, 0.05], [0, 0.75, 1.75], [255, 250, 238]);
    q.tube([0, 0.72, 0], [0, 0.72, 1.8], 0.035, 0.035, 5, WOOD);
    for (const x of [0.03, -0.03]) {
      q.ball(x, 1.4, 0.55, 0.01, 0.2, 0.34, [240, 124, 42], 10);
      q.tri([x, 1.4, 0.8], [x, 1.62, 1.1], [x, 1.18, 1.1], [240, 124, 42]);
    }
    const sail = add(new pc.MeshInstance(q.mesh(dev), cloth), e);
    sail.setLocalPosition(0, 0, -0.25);
    e.enabled = false;
    return { s, e, sail, wake: 0 };
  };
  let boats: ReturnType<typeof makeBoat>[] = [];
  let ducks: DuckModel[] = [];
  let boarders: ({ p: Boarder } & ReturnType<typeof boarder>)[] = [];
  let S: Race | null = null;
  let view = 0;
  let time = 0;
  let wakeT = 0;
  let planeWake = 0;
  let rush = 0;
  let jolt = 0;
  const eye = new pc.Vec3();
  const look = new pc.Vec3();
  const at = new pc.Vec3();
  const to = new pc.Vec3();
  const pan = { yaw: 0, lift: 0, right: 0, fore: 0, zoom: 0, home: false };
  const rest = () => Object.assign(pan, { yaw: 0, lift: 0, right: 0, fore: 0, zoom: 0, home: false });
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const gust = new Float32Array(32);
  let camH = 0;
  let snap = true;
  let help = false;

  function load(sim: Race) {
    split([]);
    rest();
    S = sim;
    boarders.forEach(o => o.e.destroy());
    boats.forEach(o => o.e.destroy());
    ducks.forEach(o => {
      o.e.destroy();
      if (o.sweep) o.sweep.destroy();
    });
    if (fresh) outfit();
    boarders = S.boarders.map((p, i) => ({ p, ...boarder(i, p.pals) }));
    boats = S.boats.map(makeBoat);
    vanes = boats
      .filter(o => o === boats[0] || o.b.you) // a split screen shows more than one player's boat
      .map(o => {
        const e = add(new pc.MeshInstance(vaneMesh, bright), o.tilt);
        e.setLocalPosition(new pc.Vec3(TOP));
        add(new pc.MeshInstance(rigMesh, bright), o.tilt);
        return { o, e };
      });
    streamers = add(new pc.MeshInstance(ribMesh, bright), boats[0].tilt);
    wake.list.length = 0;
    skiffs.forEach(o => o.e.destroy());
    skiffs = S.skiffs.map(skiff);
    for (const c of S.kids ? tins : baskets) c.e.enabled = false;
    snap = true;
    party.load(S, themed());
    peek(null);
    ducks = S.ducks.map((d, i) => {
      const e = new pc.Entity();
      root.addChild(e);
      add(new pc.MeshInstance(i % 2 && !d.kids ? mesh.drake : mesh.hen, paint), e);
      const wings = [1, -1].map(k => {
        const w = add(new pc.MeshInstance(wing, cloth), e);
        w.setLocalPosition(0.4 * k, 0.7, 0);
        w.setLocalScale(k, 1, 1);
        w.enabled = false;
        return w;
      });
      const kids = Array.from({ length: d.kids }, () => add(new pc.MeshInstance(mesh.kid, paint), e));
      const sweep = d.kids ? add(new pc.MeshInstance(sweepMesh, sweepMat)) : null;
      return { d, e, wings, kids, sweep, spin: d.h, form: 0, wob: i * 1.7, up: false };
    });
  }
  const quick = (b: Boat) => clamp((b.v / 1.13 - 2.2) / 5, 0, 1); // 0 at about 2 knots on the dial, 1 at about 7
  /** Keeps a camera over the water, out of people's houses. */
  const ashore = (at: pc.Vec3) => {
    const r = Math.hypot(at.x, at.z - 10);
    const lim = shore(at.x, at.z) - 3;
    if (at.y < 30 && r > lim) {
      at.x *= lim / r;
      at.z = 10 + ((at.z - 10) * lim) / r;
    }
  };
  const overRoofs = (at: pc.Vec3, aboard: boolean) => {
    // houseboats stand out in the water: look over their roofs, or from on board stop short of the front door
    const deep = edge(at.x, at.z).out - 14;
    const r = Math.hypot(at.x, at.z - 10);
    const gap = shore(at.x, at.z) - r;
    if (deep > 5) {
      if (aboard) {
        const lim = r + gap - 19.5;
        if (r > lim) {
          at.x *= lim / r;
          at.z = 10 + ((at.z - 10) * lim) / r;
        }
      } else at.y = Math.max(at.y, 12 * clamp((26 - gap) / 6, 0, 1));
    }
  };
  const weather = (S: Race) => {
    skyMat.setParameter('uSun', sunArr);
    S.gusts.forEach((g, i) => gust.set([g.x, g.z, g.r, g.k], i * 4));
    waterMat.setParameter('uSun', sunArr);
    waterMat.setParameter('uHaze', haze);
    waterMat.setParameter('uTime', time % 600);
    lineMat.setParameter('uTime', calm ? 0 : time);
    lineMat.setParameter('uEnd', S.t < 6 ? closeEnd(S) : 0);
    waterMat.setParameter('uWind', [Math.sin(S.windDir), -Math.cos(S.windDir)]);
    waterMat.setParameter('uGust[0]', gust);
  };
  /** Shows these boats at once, each in its part of the picture: left, bottom, width and height, from 0 to 1. hid = how much of the top of its view is covered. None goes back to one view. */
  function split(list: { boat: Boat; rect: [number, number, number, number]; hid: number }[]) {
    const same = panes.length === list.length && panes.every((p, i) => p.boat === list[i].boat);
    if (!same) {
      for (const p of panes) for (const e of [p.cam, p.ring, p.beam]) e.destroy();
      panes = list.map(({ boat }, i) => {
        if (!layers[i]) app.scene.layers.push((layers[i] = new pc.Layer({ name: `pane${i}` })));
        const only = (e: Model) => {
          e.render.layers = [layers[i].id];
          e.enabled = false;
          return e;
        };
        const c = new pc.Entity();
        c.addComponent('camera', { nearClip: 0.3, farClip: 2400, clearColor: new pc.Color(haze), priority: i });
        c.camera!.layers = [...c.camera!.layers, layers[i].id];
        root.addChild(c);
        return {
          cam: c,
          boat,
          ring: only(add(new pc.MeshInstance(ringMesh, ringMat))),
          beam: only(add(new pc.MeshInstance(beamMesh, beamMat))),
          h: 0,
          rush: 0,
          eye: new pc.Vec3(),
          look: new pc.Vec3(),
          at: new pc.Vec3(),
          to: new pc.Vec3(),
          snap: true,
          hid: 0,
        };
      });
    }
    panes.forEach((p, i) => {
      p.cam.camera!.rect = new pc.Vec4(list[i].rect);
      p.hid = list[i].hid;
    });
    cam.enabled = !panes.length;
  }
  function drawPanes(S: Race, dt: number) {
    for (const p of panes) {
      const y = p.boat;
      const spinning = y.owe && y.sorry && Math.abs(y.rate) > 46 * D;
      p.h = p.snap ? y.h : p.h + wrap(y.h - p.h) * Math.min(1, dt * (spinning ? 0.25 : 2.2));
      p.rush = p.snap ? quick(y) : p.rush + (quick(y) - p.rush) * Math.min(1, dt * 1.6);
      const s = Math.sin(p.h);
      const c = -Math.cos(p.h);
      const zip = calm ? 0.5 : p.rush;
      const { z: w, w: h } = p.cam.camera!.rect;
      const shape = (dev.width * w) / (dev.height * h);
      const tall = shape < 0.6 ? 1.45 : shape < 0.8 ? 1.35 : shape < 1.1 ? 1.15 : 1;
      const back = 17 * tall * (0.97 + 0.09 * zip);
      const f = p.snap ? 1 : Math.min(1, dt * 5);
      p.snap = false;
      p.eye.lerp(p.eye, new pc.Vec3(y.x - s * back, 10 * tall * (1 - 0.13 * zip), y.z - c * back), f);
      p.look.lerp(p.look, new pc.Vec3(y.x + s * 5, 2.4, y.z + c * 5), f);
      p.at.copy(p.eye);
      ashore(p.at);
      overRoofs(p.at, false);
      p.cam.camera!.fov = 54 + 11 * zip;
      p.cam.setPosition(p.at);
      p.cam.lookAt(p.look);
      if (p.hid) p.cam.rotateLocal(Math.atan(p.hid * Math.tan((p.cam.camera!.fov / 2) * D)) / D, 0, 0); // tip up, to center the boat in the part that shows
      const go = !S.free && y.started && y.leg < 3 * S.T.laps && !y.finish;
      p.ring.enabled = p.beam.enabled = go;
      if (go) {
        const m = COURSE.marks[y.leg % 3];
        p.ring.setPosition(m.x, 0, m.z);
        p.beam.setPosition(m.x, 0, m.z);
        beamMat.setParameter('uTime', time);
        ringMat.setParameter('uTime', time);
        p.ring.render.meshInstances[0].setParameter('uMark', [m.x, m.z, 0]);
        p.ring.render.meshInstances[0].setParameter('uOut', m.out);
      }
    }
    sky.setPosition(0, 0, 0);
    if (world) {
      const { at, look } = panes[Math.floor(Math.random() * panes.length)]; // fireworks go off in front of everyone in turn
      world.draw(dt, time, S, at, Math.atan2(look.x - at.x, -(look.z - at.z)));
    }
    weather(S);
  }
  function draw(dt: number) {
    if (S) drawRace(S, dt);
  }
  function drawRace(S: Race, dt: number) {
    time += dt;
    jolt = Math.max(0, jolt - dt * 1.4);
    for (const o of boats)
      if (o.b.struck !== o.shown) {
        const b = o.b;
        o.shown = b.struck;
        if (b.you && !calm && !panes.length) jolt = 1;
        for (let i = 0; i < 26; i++) {
          const a = i * 2.4;
          const r = 1 + i * 0.17;
          const v = 1.5 + (i % 5) * 0.9;
          wake.list.push({
            x: b.x + Math.sin(a) * r,
            z: b.z - Math.cos(a) * r,
            h: a,
            t: 0,
            w: 1.1,
            life: 2.2,
            dx: Math.sin(a) * v,
            dz: -Math.cos(a) * v,
          });
        }
      } // a big splash where the plane hit
    const y = S.boats[0];
    for (const o of boats) {
      const b = o.b;
      const bob = calm ? 0 : Math.sin(time * 1.5 + o.wob) * 0.07;
      const flap = b.power < 0.45 && !b.finish ? Math.sin(time * 23 + o.wob) * (0.5 - b.power) * 12 : 0;
      o.flip += (b.side - o.flip) * Math.min(1, dt * 5);
      const spill = b.ease * (b.finish ? 0 : 1);
      const luff = calm ? 0 : Math.sin(time * 24 + o.wob) * spill;
      const out = Math.min(88, b.boom + (b.auto ? 48 * spill : 0));
      const a = out * o.flip + luff * 5;
      o.e.setPosition(b.x, bob, b.z);
      o.e.setEulerAngles(0, -b.h / D, 0);
      o.tilt.setLocalEulerAngles(quick(b) * 4.5 + bob * 6, 0, -b.heel); // the bow lifts as the boat speeds up
      {
        const q = quick(b);
        o.surf.enabled = q > 0.12;
        if (o.surf.enabled) {
          const j = calm ? 1 : 1 + 0.12 * Math.sin(time * 13 + o.wob) + 0.07 * Math.sin(time * 31);
          o.surf.setLocalScale(0.7 + 0.6 * q, (0.25 + 1.25 * q) * j, 0.8 + 0.35 * q);
        }
      }
      o.boom.setLocalEulerAngles(0, a + flap, 0);
      const full = o.flip * clamp(b.power, 0.25, 1) * clamp(b.wind / 10, 0.6, 1.2);
      o.flog.enabled = spill > 0.35;
      o.main.enabled = !o.flog.enabled;
      o.rag.enabled = b.broke > 0;
      if (o.rag.enabled) {
        o.main.enabled = o.flog.enabled = false;
        o.rag.setLocalScale(o.flip * (calm ? 1 : 1 + 0.7 * Math.sin(time * 15 + o.wob)), 1, 1);
      }
      if (o.flog.enabled) {
        const k = calm ? 0.8 : Math.sin(time * 21 + o.wob);
        o.flog.setLocalScale((Math.abs(k) < 0.12 ? 0.12 : k) * 1.3, 1, 1);
      }
      const flog = full * (1 - 0.75 * spill) + Math.sin(time * 17 + o.wob * 2) * 0.75 * spill * (calm ? 0 : 1);
      o.main.setLocalScale(Math.abs(flog) < 0.05 ? 0.05 : flog, 1, 1);
      {
        const t = a * D;
        const ex = 3.3 * Math.sin(t);
        const ez = 3.3 * Math.cos(t) - 0.95 - 2.5;
        const ey = 1.63 - 0.75;
        const n = Math.hypot(ex, ey, ez);
        const w = b.you ? 0.055 + 0.05 * spill : 0.05;
        o.rope.setLocalPosition(ex / 2, 0.75 + ey / 2, 2.5 + ez / 2);
        o.rope.setLocalRotation(
          new pc.Quat().setFromDirections(new pc.Vec3(0, 0, 1), new pc.Vec3(ex / n, ey / n, ez / n)),
        );
        o.rope.setLocalScale(w, w, n);
      }
      // Coming down, the jib slides down its wire and swings in over the deck. What has come down lies in a heap.
      const up = b.jib;
      const busy = up > 0 && up < 1;
      o.jib.enabled = up > 0.02;
      o.heap.enabled = up < 0.98;
      if (o.heap.enabled) o.heap.setLocalScale(0.5 + 0.5 * (1 - up), 0.25 + 0.75 * (1 - up), 1);
      if (o.jib.enabled) {
        o.jib.setLocalEulerAngles(
          0,
          a * 0.8 * up + flap * 1.3 + (busy && !calm ? Math.sin(time * 21 + o.wob) * 5 : 0),
          0,
        );
        o.jib.children[0].setLocalScale(Math.abs(flog) < 0.05 ? 0.05 : flog, up, up);
      }
      o.kite.enabled = b.kite > 0.02 || b.wet > 0;
      if (b.wet > 0) {
        o.kite.setLocalPosition(-o.flip * 2.2, 0.1, 0.8);
        o.kite.setLocalEulerAngles(-86, 25, 0);
        o.kite.setLocalScale(0.6, 0.55 * clamp(b.wet / 2, 0.15, 1), 0.3);
      }
      // Fully up, the head is tight against the mast and the foot swings out and forward, clear of the jib
      else if (o.kite.enabled) {
        const lee = wrap(S.windDir + Math.PI - b.h) / D;
        const soft = Math.max(1 - b.fill, 0.45 * spill);
        const shake = calm ? 0 : Math.sin(time * 19 + o.wob) * soft;
        o.kite.setLocalPosition(-o.flip * 0.9 * (1 - b.kite), 1 + 7.98 * b.kite, -1.6 + 0.42 * b.kite);
        o.kite.setLocalEulerAngles(
          5 * b.kite + 7 * b.fill,
          clamp(-lee * 0.25, -16, 16) + shake * 9,
          -o.flip * (8 * b.kite + 5 * b.fill) + shake * 4,
        );
        o.kite.setLocalScale(
          (0.22 + 0.78 * b.fill) * (1 - 0.22 * spill) + shake * 0.1,
          Math.max(0.05, b.kite),
          0.3 + 0.7 * b.fill,
        );
      }
      o.rig.enabled = o.kite.enabled || busy;
      if (o.rig.enabled) {
        const w = b.you ? 0.032 : 0.028;
        const m = o.kite.getLocalTransform();
        const slack = b.wet > 0 ? 0.5 : 1.1 * (1 - b.fill) + 0.12 + 0.5 * spill;
        if (o.kite.enabled) {
          o.lines.set(0, MAST, o.kite.getLocalPosition(), 0, w);
          o.ends.forEach((q, i) => {
            m.transformPoint(q, tipA);
            o.lines.set(
              i + 1,
              tipA,
              STERN[i],
              slack + (calm ? 0 : Math.sin(time * 9 + i * 2 + o.wob) * 0.07 * slack),
              w,
            );
          });
        } else for (const i of [0, 1, 2]) o.lines.hide(i);
        if (busy) {
          o.jib.children[0].getLocalTransform().transformPoint(tipB.set(0, 5.6, 0), tipA);
          o.jib.getLocalTransform().transformPoint(tipA, tipA);
          o.lines.set(3, STAY, tipA, 0, w * 0.8);
        } else o.lines.hide(3);
        o.lines.done();
      }
      {
        const k = o.flip > 0 ? 1 : -1;
        o.crew.setLocalScale(k, 1, 1);
      }
      o.stick.setLocalEulerAngles(0, clamp(b.rudder, -1, 1) * -16 + o.flip * 14, 0);
      o.crew.setLocalPosition(-o.flip * 0.78, 0.66, 1.9);
      o.crew.setLocalEulerAngles(0, 0, b.heel * 0.7);
    }
    for (const o of ducks) {
      const d = o.d;
      o.e.setPosition(d.x, d.y + (d.fly ? 0 : Math.sin(time * 2 + o.wob) * 0.05), d.z);
      o.e.enabled = d.mode !== 'away';
      {
        const k = d.y > 45 ? clamp((72 - d.y) / 20, 0.05, 1) : 1;
        o.e.setLocalScale(k, k, k);
      }
      if (o.up && !d.fly)
        for (let i = 0; i < 5; i++)
          wake.list.push({
            x: d.x + Math.sin(i * 1.26) * 0.9,
            z: d.z + Math.cos(i * 1.26) * 0.9,
            h: i * 1.26,
            t: 0,
            w: 0.8,
          });
      o.up = d.fly > 0; // a splash as they land
      if (o.sweep) {
        // in formation they turn; startled, they string out behind her
        const play = d.radar > 0 && !d.fly && !calm;
        o.form = clamp(o.form + (play ? 1 : d.fly > 0 ? -4 : -0.8) * dt, 0, 1);
        if (!play) o.spin += wrap(d.h - o.spin) * Math.min(1, dt * (d.fly > 0 ? 8 : 2.5));
        else o.spin = wrap(o.spin + 1.5 * o.form * dt);
        d.arm = o.form > 0.3 ? wrap(o.spin + Math.PI) : null;
        o.kids.forEach((c, j) => {
          const f = o.form;
          c.setLocalPosition(
            (Math.sin(j * 2) * 0.3 + (calm ? 0 : Math.sin(time * 1.6 - j * 0.8) * 0.16 * j)) * (1 - f),
            Math.sin(time * 5 - j * 0.9) * 0.05 * f,
            (1.9 + j * 1.05) * (1 - f) + (1.62 + j * 0.72) * f,
          );
          c.setLocalEulerAngles(0, 90 * f, 0);
        });
        o.sweep.enabled = o.form > 0.02;
        o.sweep.setPosition(d.x, 0, d.z);
        o.sweep.render.meshInstances[0].setParameter('uArm', [d.x, d.z, wrap(o.spin + Math.PI), o.form]);
      }
      o.e.setEulerAngles(0, -(o.sweep ? o.spin : d.h) / D, 0);
      for (const [i, w] of o.wings.entries()) {
        w.enabled = d.fly > 0;
        if (d.fly) w.setLocalEulerAngles(0, 0, Math.sin(time * 28) * 45 * (i ? -1 : 1));
      }
    }
    for (const o of skiffs) {
      const { s, e } = o;
      e.enabled = s.on;
      if (!s.on) continue;
      const off = wrap(s.h - S.windDir);
      e.setPosition(s.x, calm ? 0.05 : 0.08 + Math.sin(time * 5 + s.x * 0.3) * 0.07, s.z);
      e.setEulerAngles(calm ? 0 : Math.sin(time * 4) * 4, -s.h / D, calm ? 0 : Math.sin(time * 3) * 5);
      o.sail.setLocalEulerAngles(0, bestBoom(off / D) * (off >= 0 ? 1 : -1), 0); // out on the side away from the wind
      if ((o.wake -= dt) < 0) {
        o.wake = 0.12;
        wake.list.push({ x: s.x - Math.sin(s.h) * 1.5, z: s.z + Math.cos(s.h) * 1.5, h: s.h, t: 0, w: 0.5, life: 1.4 });
      }
    }
    (S.kids ? baskets : tins).forEach((can, i) => {
      const e = can.e;
      const m = S.beers[i];
      const air = m && m.drop > 0;
      e.enabled = !!m && (air || !(m.gone > 0));
      if (m && can.air && !air)
        for (let i = 0; i < 8; i++)
          wake.list.push({
            x: m.x + Math.sin(i * 0.785) * 1.2,
            z: m.z + Math.cos(i * 0.785) * 1.2,
            h: i * 0.785,
            t: 0,
            w: 1,
          });
      can.air = air;
      if (e.enabled) {
        const q = calm ? 0 : time;
        e.setPosition(m.x, air ? m.drop : Math.sin(q * 1.7 + i) * 0.12, m.z);
        const far = (p: Pane) => Math.hypot(p.at.x - m.x, p.at.z - m.z);
        const at = panes.length ? panes.reduce((a, p) => (far(p) < far(a) ? p : a)).at : cam.getPosition();
        e.setEulerAngles(0, Math.atan2(at.x - m.x, at.z - m.z) / D, 0);
        e.rotateLocal(Math.sin(q * 1.3 + i) * 4, 0, 7 + Math.cos(q * 1.1 + i) * 6);
      }
    });
    loaf.forEach((o, i) => {
      const s = S.slices[i];
      o.e.enabled = !!s?.left;
      if (!s?.left) return;
      const u = clamp((S.t - s.at) / S.T.toss, 0, 1);
      const air = u < 1;
      if (o.air && !air && !s.on)
        for (let i = 0; i < 8; i++)
          wake.list.push({
            x: s.x + Math.sin(i * 0.785) * 1.2,
            z: s.z + Math.cos(i * 0.785) * 1.2,
            h: i * 0.785,
            t: 0,
            w: 1,
          });
      o.air = air;
      const q = calm ? 0 : time;
      const k = 0.35 + 0.65 * clamp(s.left / S.T.crumbs, 0, 1); // eaten away
      o.e.setLocalScale(k, k, k);
      if (air && s.by) {
        o.e.setPosition(
          s.by.x + (s.x - s.by.x) * u,
          1.5 * (1 - u) + Math.sin(u * Math.PI) * 9,
          s.by.z + (s.z - s.by.z) * u,
        );
        o.e.setEulerAngles(calm ? -50 : u * 670, 0, 0);
      } else {
        o.e.setPosition(s.x, (s.on ? 2.2 : 0.75) * k + Math.sin(q * 1.9 + i) * 0.1, s.z);
        o.e.setEulerAngles(-38 + Math.sin(q * 1.4 + i) * 5, i * 50 + q * 14, 0); // turns slowly, so it shows from every side
      }
    });
    aimMat.setParameter('uTime', calm ? 0 : time);
    const falling = S.slices.filter(s => s.left && !s.down);
    aims.forEach((e, i) => {
      const p = i < 4 ? aiming[i] : falling[i - 4];
      e.enabled = !!p;
      if (!p) return;
      e.setPosition(p.x, 0, p.z);
      e.render.meshInstances[0].setParameter('uAim', [p.x, p.z, 0.95, i < 4 ? 0 : 1]);
    });
    party.draw(dt, time);
    for (const o of boarders) {
      const p = o.p;
      const wet = p.swim > 0;
      const stroke = Math.sin(time * 2.6 + p.hx) * Math.min(1, p.v);
      o.e.setPosition(p.x, Math.sin(time * 1.7 + p.hz) * 0.05, p.z);
      o.e.setEulerAngles(0, -p.h / D, wet ? 0 : Math.sin(time * 2 + p.hx) * 2 + p.near * Math.sin(time * 9) * 9);
      if (!calm) {
        if (o.tail) o.tail.setLocalEulerAngles(0, 0, Math.sin(time * (wet ? 16 : 9) + p.hx) * 38);
        o.pal.setLocalPosition(0, wet ? Math.abs(Math.sin(time * 6)) * 0.07 : 0, 0);
        if (o.bird)
          o.bird.setLocalEulerAngles(0, Math.sin(time * 0.7 + p.hz) * 28 + (wet ? Math.sin(time * 11) * 25 : 0), 0);
      } // tails wag, and passengers get excited when their person falls in
      if (o.wings)
        o.wings.forEach((w, k) => {
          w.enabled = wet;
          w.setLocalEulerAngles(0, 0, (k ? -1 : 1) * (15 + (calm ? 0 : Math.sin(time * 24) * 42)));
        });
      const x = o.extra;
      if (x && o.pals.includes('parrot')) {
        x.setLocalPosition(wet ? 0 : -0.24, wet ? 1.75 + Math.sin(time * 3) * 0.15 : 1.66, wet ? -0.2 : 0.03);
        x.setLocalEulerAngles(0, calm ? 0 : Math.sin(time * 0.9 + 2) * 35, 0);
      }
      if (x && o.pals.includes('otter') && !calm)
        x.setLocalEulerAngles(0, 0, Math.sin(time * 1.3) * 5 + (wet ? Math.sin(time * 9) * 7 : 0)); // it finds this very funny
      const f = wet ? Math.min(1, (7 - p.swim) * 2.5) * Math.min(1, p.swim * 1.4) : 0;
      o.up.setLocalPosition(f * 1.3, -f * 1.25 + (o.pals === 'raccoon' ? 0.03 : 0), 0);
      o.up.setLocalEulerAngles(0, 0, -f * 22 + (wet ? Math.sin(time * 7) * 6 : 0));
      o.oar.setLocalEulerAngles(stroke * 26, 0, 8 + f * 70);
      if (p.wob > S.t) {
        const u = (p.wob - S.t) / 3.2;
        o.up.setLocalEulerAngles(Math.sin(time * 7) * 14 * u, 0, Math.sin(time * 9) * 42 * u);
      } // Jimothy rocks like a toy that always comes back up
      const rot = o.oar.getLocalRotation();
      const base = o.oar.getLocalPosition();
      o.hold.forEach(([sx, h], k) => {
        // shoulder to elbow to the paddle
        const hand = rot.transformVector(new pc.Vec3(0, h, 0)).add(base);
        const sh = new pc.Vec3(sx, o.sh[0], o.sh[1]);
        const el = new pc.Vec3().lerp(sh, hand, 0.5);
        el.y -= 0.1;
        el.x += Math.sign(sx) * 0.07;
        for (const [a, b, q] of [
          [sh, el, 0],
          [el, hand, 1],
        ] as const) {
          const v = new pc.Vec3().sub2(b, a);
          const l = v.length() || 0.01;
          const m = o.arms[k][q];
          m.setLocalPosition(a);
          m.setLocalRotation(new pc.Quat().setFromDirections(new pc.Vec3(0, 0, 1), v.mulScalar(1 / l)));
          m.setLocalScale(1, 1, l);
        }
      });
    }
    {
      const g = S.mail;
      courier.e.enabled = g.on;
      if (g.on) {
        courier.e.setPosition(g.x, g.y, g.z);
        courier.e.setLocalScale(2, 2, 2);
        courier.e.setEulerAngles(clamp(g.climb * 3, -25, 25), -g.h / D, 0);
        courier.can.enabled = g.can && !S.kids;
        courier.lunch.enabled = g.can && S.kids;
        courier.wings.forEach((w, k) => {
          w.enabled = true;
          w.setLocalEulerAngles(0, 0, (k ? -1 : 1) * (6 + (calm ? 0 : Math.sin(time * 11) * 34)));
        });
      }
    }
    {
      const g = S.gull;
      const fly = g.mode !== 'sit';
      gull.e.enabled = true;
      gull.e.setPosition(g.x, g.y + (fly ? 0 : 0.02), g.z);
      gull.e.setEulerAngles(fly ? clamp(g.climb * -3, -25, 25) * -1 : 0, -g.h / D, 0);
      gull.can.enabled = g.can && !S.kids;
      gull.lunch.enabled = g.can && S.kids;
      gull.wings.forEach((w, k) => {
        w.enabled = fly;
        w.setLocalEulerAngles(0, 0, (k ? -1 : 1) * (6 + (calm ? 0 : Math.sin(time * 12) * 34)));
      });
    }
    {
      const g = S.goose;
      const fly = g.mode !== 'sit';
      const near = fly || !g.p ? 0 : g.p.near;
      const angry = near > 0.3 && !calm;
      goose.e.enabled = g.mode !== 'away';
      goose.sat.enabled = !fly;
      goose.up.enabled = fly;
      goose.e.setPosition(g.x, g.y + (g.p && !fly ? Math.sin(time * 1.7 + g.p.hz) * 0.05 : 0), g.z);
      const big = 1 + Math.min(1, g.y / 8) * 0.8; // larger in the air, so that people see it coming
      goose.e.setLocalScale(big, big, big);
      goose.e.setEulerAngles(
        fly ? clamp(g.climb * 3, -25, 25) : angry ? 8 + Math.sin(time * 6) * 7 : 0,
        -g.h / D + (fly || calm ? 0 : Math.sin(time * 0.6) * 22),
        0,
      );
      goose.wings.forEach((w, k) => {
        w.enabled = fly || near > 0.3;
        w.setLocalEulerAngles(0, 0, (k ? -1 : 1) * (15 + (calm ? 0 : Math.sin(time * (fly ? 9 : 13)) * 42)));
      });
    }
    {
      const p = S.plane;
      const on = p.mode !== 'away';
      plane.e.enabled = on;
      plane.e.setPosition(p.x, p.y, p.z);
      plane.e.setEulerAngles(
        (p.mode === 'takeoff' && p.v > 24) || p.mode === 'around' ? 7 : p.mode === 'approach' && p.y < 9 ? 4 : 0,
        -p.h / D,
        p.hurt > 0 && !calm ? Math.sin(time * 11) * p.hurt * 3 : p.y > 0 ? Math.sin(time * 0.9) * 1.5 : 0,
      );
      plane.prop.setLocalEulerAngles(0, 0, p.mode === 'dock' ? 20 : (time * 1900) % 360);
      const flash = p.hot && Math.sin(time * 9) > 0 ? 1 : 0;
      lampMat.setParameter('uOn', flash);
      laneMat.setParameter('uLane', [LANE.x, LANE.half, p.hot ? 0.75 + 0.25 * flash : 0.28]);
      if (on && p.y < 0.5 && p.v > 1 && (planeWake -= dt) < 0) {
        planeWake = p.v > 15 ? 0.05 : 0.16;
        for (const k of [1.75, -1.75])
          wake.list.push({
            x: p.x + Math.cos(p.h) * k,
            z: p.z + Math.sin(p.h) * k + 3,
            h: p.h,
            t: p.v > 15 ? 0 : 1.5,
            w: 1,
          });
      }
    }
    const near = [...S.ducks, ...S.boarders].reduce<Duck | Boarder | null>(
      (a, d) => (d.near > (a ? a.near : 0.05) ? d : a),
      null,
    );
    warn.enabled = !!near && !panes.length;
    if (warn.enabled && near) {
      warn.setPosition(near.x, 0, near.z);
      warnMat.setParameter('uDuck', [near.x, near.z, Math.min(1, near.near * 1.6), 0]);
    }
    const eyeOn = help && !y.finish ? S.lookout(y) : null;
    ways.forEach((w, i) => {
      const b = S.boats[i + 1];
      const d = Math.hypot(b.x - y.x, b.z - y.z);
      const on = help && !S.free && !b.finish && !y.finish && d < 32;
      w.enabled = on;
      if (!on) return;
      w.setPosition(b.x, 0, b.z);
      const k = eyeOn && eyeOn.o === b ? 1 : 0.4 * Math.min(1, (32 - d) / 10);
      w.render.meshInstances[0].setParameter('uBoat', [b.x, b.z, S.duty(y, b).give === y ? k + 0.001 : -k - 0.001, 0]);
    });
    turnA = clamp(turnA + (lost ? dt : -dt) * 3, 0, 1);
    turn.enabled = turnA > 0 && !y.finish;
    if (turn.enabled) {
      turn.setPosition(y.x, 0, y.z);
      turnMat.setParameter('uTurn', [y.x, y.z, y.h, lostOff]);
      turnMat.setParameter('uShow', turnA * 0.95);
      turnMat.setParameter('uTime', time);
    }
    const go = !S.free && y.started && y.leg < 3 * S.T.laps && !y.finish;
    ring.enabled = beam.enabled = go && !panes.length;
    if (ring.enabled) {
      const m = COURSE.marks[y.leg % 3];
      ring.setPosition(m.x, 0, m.z);
      beam.setPosition(m.x, 0, m.z);
      beamMat.setParameter('uTime', time);
      ringMat.setParameter('uMark', [m.x, m.z, 0]);
      ringMat.setParameter('uOut', m.out);
      ringMat.setParameter('uTime', time);
    }

    {
      // the vane and the arrows point where the wind comes from
      const fx = Math.sin(S.windDir);
      const fz = -Math.cos(S.windDir);
      for (const { o, e } of vanes)
        e.setLocalEulerAngles(0, -wrap(S.windDir - o.b.h) / D + Math.sin(time * 2.3) * 2.5, 0);
      streamers.enabled = !panes.length; // these only follow the wind on the first boat
      ribbons(wrap(S.windDir - y.h), y.wind, dt);
      {
        const p = S.puff;
        const want = p.on && !y.finish && !y.dry && p.gap < 62 ? 1 : 0;
        blowK += clamp(want - blowK, -dt * 2, dt * 3);
        blow.enabled = blowK > 0.02 && !panes.length;
      }
      blowT = (blowT + dt * y.wind * 0.075) % 1;
      blow.setPosition(y.x, 0, y.z);
      blowMat.setParameter('uBlow', [y.x, y.z, blowT, blowK]);
      blowMat.setParameter('uFrom', [fx, fz]);
      leeMat.setParameter('uFrom', [fx, fz]);
      leeMat.setParameter('uReach', S.T.reach);
      leeMat.setParameter('uTime', calm ? 0 : time);
      const people = panes.length ? panes.map(p => p.boat) : [y];
      lees.forEach((l, i) => {
        const b = S.boats[i];
        if (!b) return void (l.e.enabled = false);
        const idle = S.level !== 'advanced' || b.hold || b.flat > 0 || b.finish;
        const d = Math.min(...people.map(p => Math.hypot(p.x - b.x, p.z - b.z)));
        const robs = S.boats.some(o => o.thief === b && o.shade > 0.12 && (people.includes(o) || people.includes(b)));
        l.show += ((idle ? 0 : clamp((75 - d) / 20, 0, 1)) - l.show) * Math.min(1, dt * 3);
        l.busy += ((robs ? 1 : 0) - l.busy) * Math.min(1, dt * 4);
        l.e.enabled = l.show > 0.02;
        if (!l.e.enabled) return;
        l.e.setPosition(b.x, 0, b.z);
        l.e.setEulerAngles(0, -S.windDir / D, 0);
        l.e.render.meshInstances[0].setParameter('uLee', [b.x, b.z, l.show, l.busy]);
      });
    }
    wakeT -= dt;
    if (wakeT < 0) {
      wakeT = 0.14;
      for (const { b } of boats)
        if (b.v > 0.8) {
          const q = quick(b);
          const s = Math.sin(b.h);
          const c = Math.cos(b.h);
          wake.list.push({
            x: b.x - s * 3.3,
            z: b.z + c * 3.3,
            h: b.h,
            t: 0,
            w: 0.35 + 1.15 * q,
            len: b.v * 0.09,
            life: 2.2 + 4.3 * q,
          }); // a fast boat leaves a long wide trail, a slow one hardly any
          if (q > 0.15)
            for (const k of [1, -1])
              wake.list.push({
                x: b.x + s * 2.6 + c * k * 0.7,
                z: b.z - c * 2.6 + s * k * 0.7,
                h: b.h - k * Math.atan((0.9 + 1.3 * q) / b.v),
                t: 0,
                w: 0.3 + 0.4 * q,
                len: b.v * 0.09,
                life: 1 + 1.7 * q,
                dx: c * k * (0.9 + 1.3 * q),
                dz: s * k * (0.9 + 1.3 * q),
              }); // the bow wave spreading out on each side
        }
      wake.list = wake.list.filter(q => q.t < (q.life || 5));
      while (wake.list.length > NW) wake.list.shift();
    }
    const P = wake.p;
    P.fill(0);
    wake.list.forEach((q, i) => {
      q.t += dt;
      if (q.dx) {
        q.x += q.dx * dt;
        q.z += (q.dz || 0) * dt;
      }
      const u = q.t / (q.life || 5);
      if (u > 1) return;
      const w = (0.5 + u * 1.5) * q.w * (1 - u * u);
      const l = Math.max(0.5, q.len || 0) * (1 - u * (q.len ? 0 : 0.4));
      const c = Math.cos(q.h);
      const s = Math.sin(q.h);
      const k = i * 12;
      [
        [-w, l],
        [w, l],
        [w, -l],
        [-w, -l],
      ].forEach(([a, e], j) => {
        P[k + j * 3] = q.x + a * c - e * s;
        P[k + j * 3 + 1] = 0.05;
        P[k + j * 3 + 2] = q.z + a * s + e * c;
      });
    });
    wakeMesh.setPositions(P);
    wakeMesh.update(pc.PRIMITIVE_TRIANGLES, false);

    if (panes.length) return drawPanes(S, dt);
    // Camera: 0 = behind the boat, 1 = high above, 2 = on board
    if (snap) camH = y.h;
    camH +=
      wrap(y.h - camH) * Math.min(1, dt * (y.owe && y.sorry && Math.abs(y.rate) > 46 * D && view !== 2 ? 0.25 : 2.2)); // hold still while the boat does its penalty spins

    const s = Math.sin(camH);
    const c = -Math.cos(camH);
    const slim = dev.width < dev.height * 0.6;
    const tall = slim ? 1.45 : dev.width < dev.height * 0.8 ? 1.35 : 1;
    let [back, up, ahead, ly] = [
      [17 * tall, 10 * tall, 5, 2.4],
      [30, 62 * tall, 4, 0],
      [6.8 * tall, 4.2 * tall, 20, 2.4],
    ][view];
    rush = snap ? quick(y) : rush + (quick(y) - rush) * Math.min(1, dt * 1.6);
    const zip = calm ? 0.5 : rush;
    cam.camera!.fov = 54 + 11 * zip; // going fast, the boat pulls ahead and the view opens out
    const f = snap ? 1 : Math.min(1, dt * (view === 2 ? 14 : 5));
    snap = false;
    if (!view) {
      back *= 0.97 + 0.09 * zip;
      up *= 1 - 0.13 * zip;
    }
    const hi = view === 2 ? -boats[0].flip * 1.1 : 0; // on board, sit on the high side so the sail doesn't block the view
    eye.lerp(eye, new pc.Vec3(y.x - s * back - c * hi, up, y.z - c * back + s * hi), f);
    look.lerp(look, new pc.Vec3(y.x + s * ahead, ly, y.z + c * ahead), f);
    // Looking around: swing the camera about the boat, or turn your head when on board. Up and down changes how high you look from.
    if (pan.home) {
      const k = Math.min(1, dt * 7);
      let left = 0;
      for (const n of ['yaw', 'lift', 'right', 'fore', 'zoom'] as const) {
        pan[n] -= pan[n] * k;
        left += Math.abs(pan[n]);
      }
      if (left < 0.01) rest();
    }
    const turnBy = (v: pc.Vec3, o: Point, q: pc.Vec3) => {
      const a = Math.cos(pan.yaw);
      const b = Math.sin(pan.yaw);
      return q.set(o.x + (v.x - o.x) * a - (v.z - o.z) * b, v.y, o.z + (v.x - o.x) * b + (v.z - o.z) * a);
    };
    if (view === 2) {
      at.copy(eye);
      turnBy(look, eye, to);
      to.y -= pan.lift * 9;
    } else {
      turnBy(eye, y, at);
      turnBy(look, y, to);
      at.y = Math.max(2.2, at.y * (1 + pan.lift * (pan.lift > 0 ? 1.6 : 0.8)));
      to.y += Math.max(0, -pan.lift) * 9;
      const z = Math.exp(pan.zoom);
      const mx = -c * pan.right + s * pan.fore;
      const mz = s * pan.right + c * pan.fore; // slid sideways and forwards, in the boat's own directions
      at.set(y.x + (at.x - y.x) * z + mx, Math.max(2.2, at.y * z), y.z + (at.z - y.z) * z + mz);
      to.x += mx;
      to.z += mz;
      ashore(at);
    }
    overRoofs(at, view === 2);
    if (jolt > 0) {
      const k = jolt * jolt * 0.9;
      at.x += Math.sin(time * 47) * k;
      at.y += Math.sin(time * 39) * k * 0.6;
      to.y += Math.sin(time * 53) * k * 0.5;
    }
    cam.setPosition(at);
    cam.lookAt(to);
    sky.setPosition(at.x, 0, at.z);
    town.look(at);
    if (world) world.draw(dt, time, S, at, Math.atan2(to.x - at.x, -(to.z - at.z)));
    const E = [at.x, at.y, at.z];
    skyMat.setParameter('uEye', E);
    waterMat.setParameter('uEye', E);
    weather(S);
  }
  const size = () => {
    const r = canvas.parentElement!.getBoundingClientRect();
    canvas.style.width = r.width + 'px';
    canvas.style.height = r.height + 'px';
    app.resizeCanvas(r.width, r.height);
  };
  const ro = new ResizeObserver(size);
  ro.observe(canvas.parentElement!);
  if (night) setNight(night);
  return {
    app,
    load,
    draw,
    size,
    setNight,
    party,
    peek,
    split,
    onBoom: (f: (distance: number) => void) => {
      boom = f;
    },
    /** Shows a ring at each place where somebody is aiming bread. */
    aim(list: Point[]) {
      aiming = list;
    },
    soften() {
      if (dev.maxPixelRatio > 1) {
        dev.maxPixelRatio = Math.max(1, dev.maxPixelRatio - 0.25);
        size();
      }
      return dev.maxPixelRatio;
    },
    setView: (v: number) => {
      view = v % 3;
      snap = true;
      rest();
    },
    get panned() {
      return (
        !pan.home &&
        Math.abs(pan.yaw) + Math.abs(pan.lift) + Math.abs(pan.zoom) + (Math.abs(pan.right) + Math.abs(pan.fore)) / 20 >
          0.04
      );
    },
    get pan() {
      return { ...pan };
    },
    right(x: number, z: number) {
      const f = cam.right;
      return (x - at.x) * f.x + (z - at.z) * f.z > 0;
    },
    /** Which way the camera looks, as a heading. */
    get look() {
      const f = cam.forward;
      return Math.atan2(f.x, -f.z);
    },
    get yaw() {
      return pan.yaw;
    },
    turn(x: number, y: number) {
      pan.home = false;
      pan.yaw = wrap(pan.yaw + x);
      pan.lift = clamp(pan.lift + y, -1, 1);
    },
    ahead() {
      pan.home = true;
    },
    slide(x: number, y: number) {
      if (view === 2) return this.turn(-x * 1.2, -y);
      pan.home = false;
      const h = 1.11 * at.distance(to);
      const r = -x * h;
      const f = y * h * 1.6;
      const a = Math.cos(pan.yaw);
      const b = Math.sin(pan.yaw);
      pan.right += r * a + f * b;
      pan.fore += f * a - r * b;
      const n = Math.hypot(pan.right, pan.fore);
      const k = n > 60 ? 60 / n : 1;
      pan.right *= k;
      pan.fore *= k;
    }, // x, y in screen heights
    zoom(k: number) {
      if (view === 2) return;
      pan.home = false;
      pan.zoom = clamp(pan.zoom - Math.log(k), -0.7, view ? 0.35 : 1);
    },
    setHelp: (v: boolean) => {
      help = v;
    },
    setLost: (v: boolean, off?: number) => {
      lost = v;
      if (off) lostOff = off;
    },
    get view() {
      return view;
    },
    screen(x: number, y: number, z: number) {
      return cam.camera!.worldToScreen(new pc.Vec3(x, y, z));
    },
  };
}
