// Simple solids: boxes, cones, balls and tubes, each with its own colours. Nearly everything on the lake is built from them.
import * as pc from 'playcanvas';
import type { Colour, Vec, Vec3 } from './types.ts';

// Collects simple solids into one mesh with a colour per corner, so the whole shoreline is a single draw.
export function Solid() {
  const P: number[] = [];
  const N: number[] = [];
  const C: number[] = [];
  const I: number[] = [];
  const s = {
    tri(a: Vec, b: Vec, c: Vec, col: Colour) {
      const u = b.map((v: number, i: number) => v - a[i]);
      const w = c.map((v: number, i: number) => v - a[i]);
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n) || 1;
      n = n.map(v => v / l);
      const k = P.length / 3;
      P.push(...a, ...b, ...c);
      N.push(...n, ...n, ...n);
      for (let i = 0; i < 3; i++) C.push(col[0], col[1], col[2], col[3] ?? 255);
      I.push(k, k + 1, k + 2);
    },
    quad(a: Vec, b: Vec, c: Vec, d: Vec, col: Colour) {
      s.tri(a, b, c, col);
      s.tri(a, c, d, col);
    },
    // A box standing on y, w wide, h tall, d deep, turned by yaw; roof > 0 adds a pitched roof.
    box(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      d: number,
      yaw: number,
      col: Colour,
      roof = 0,
      roofCol = col,
    ) {
      const c = Math.cos(yaw);
      const q = Math.sin(yaw);
      const p = (a: number, b: number, e: number): Vec3 => [x + a * c + e * q, y + b, z - a * q + e * c];
      const W = w / 2;
      const E = d / 2;
      const v = [
        p(-W, 0, E),
        p(W, 0, E),
        p(W, 0, -E),
        p(-W, 0, -E),
        p(-W, h, E),
        p(W, h, E),
        p(W, h, -E),
        p(-W, h, -E),
      ];
      s.quad(v[0], v[1], v[5], v[4], col);
      s.quad(v[1], v[2], v[6], v[5], col);
      s.quad(v[2], v[3], v[7], v[6], col);
      s.quad(v[3], v[0], v[4], v[7], col);
      if (!roof) return s.quad(v[4], v[5], v[6], v[7], col);
      const f = p(0, h + roof, E);
      const g = p(0, h + roof, -E);
      s.tri(v[4], v[5], f, col);
      s.tri(v[6], v[7], g, col);
      s.quad(v[5], v[6], g, f, roofCol);
      s.quad(v[7], v[4], f, g, roofCol);
    },
    // A tapered column with n sides; r1 = 0 makes a cone.
    cone(x: number, y: number, z: number, r0: number, r1: number, h: number, n: number, col: Colour) {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const b = ((i + 1) / n) * Math.PI * 2;
        const f = (t: number, r: number, e: number): Vec3 => [x + Math.sin(t) * r, y + e, z + Math.cos(t) * r];
        s.quad(f(a, r0, 0), f(b, r0, 0), f(b, r1, h), f(a, r1, h), col);
        if (r1) s.tri(f(a, r1, h), f(b, r1, h), [x, y + h, z], col);
      }
    },
    ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, col: Colour, n = 12) {
      const f = (i: number, j: number): Vec3 => {
        const a = (i / n) * Math.PI * 2;
        const b = (j / 8) * Math.PI;
        return [x + Math.sin(a) * Math.sin(b) * rx, y + Math.cos(b) * ry, z + Math.cos(a) * Math.sin(b) * rz];
      };
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 8; j++) {
          const a = f(i, j);
          const b = f(i, j + 1);
          const c = f(i + 1, j + 1);
          const d = f(i + 1, j);
          if (j < 7) s.tri(a, b, c, col);
          if (j) s.tri(a, c, d, col);
        }
    },
    // A tapered tube between two points.
    tube(a: Vec, b: Vec, r0: number, r1: number, n: number, col: Colour) {
      const d = b.map((v: number, i: number) => v - a[i]);
      const l = Math.hypot(...d) || 1;
      const y = d.map((v: number) => v / l);
      const up = Math.abs(y[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const cr = (p: Vec, q: Vec): Vec3 => [
        p[1] * q[2] - p[2] * q[1],
        p[2] * q[0] - p[0] * q[2],
        p[0] * q[1] - p[1] * q[0],
      ];
      let x = cr(up, y);
      const m = Math.hypot(...x);
      x = x.map(v => v / m) as Vec3;
      const z = cr(x, y);
      const f = (t: number, r: number, o: Vec) => o.map((v, i) => v + (Math.sin(t) * x[i] + Math.cos(t) * z[i]) * r);
      for (let i = 0; i < n; i++) {
        const t = (i / n) * Math.PI * 2;
        const u = ((i + 1) / n) * Math.PI * 2;
        s.quad(f(t, r0, a), f(u, r0, a), f(u, r1, b), f(t, r1, b), col);
        if (r1 > 0.03) s.tri(f(t, r1, b), f(u, r1, b), b, col);
      }
    },
    // The same solid cut into k slices by direction from the origin, so the parts behind you needn't be drawn.
    slices(dev: pc.GraphicsDevice, k: number) {
      const B = Array.from({ length: k }, () => ({ P: [] as number[], N: [] as number[], C: [] as number[] }));
      for (let i = 0; i < P.length; i += 9) {
        const x = P[i] + P[i + 3] + P[i + 6];
        const z = P[i + 2] + P[i + 5] + P[i + 8];
        const b = B[Math.min(k - 1, (((Math.atan2(z, x) / Math.PI + 1) / 2) * k) | 0)];
        for (let j = 0; j < 9; j++) {
          b.P.push(P[i + j]);
          b.N.push(N[i + j]);
        }
        for (let j = 0; j < 12; j++) b.C.push(C[(i / 3) * 4 + j]);
      }
      return B.filter(b => b.P.length).map(b => {
        const m = new pc.Mesh(dev);
        m.setPositions(b.P);
        m.setNormals(b.N);
        m.setColors32(b.C);
        m.setIndices(Array.from({ length: b.P.length / 3 }, (_, i) => i));
        m.update();
        return m;
      });
    },
    mesh(dev: pc.GraphicsDevice) {
      const m = new pc.Mesh(dev);
      m.setPositions(P);
      m.setNormals(N);
      m.setColors32(C);
      m.setIndices(I);
      m.update();
      return m;
    },
  };
  return s;
}

/** A solid being built. */
export type Solid = ReturnType<typeof Solid>;

/** Something with a mesh. */
export type Model = pc.Entity & { render: pc.RenderComponent };

/** What scene.ts hands to the files that draw for it. */
export interface Stage {
  dev: pc.GraphicsDevice;
  /** Puts a mesh in the scene, or on another entity. */
  add: (mi: pc.MeshInstance | pc.MeshInstance[], parent?: pc.Entity) => Model;
  Solid: typeof Solid;
  /** Lit by the sun. */
  paint: pc.StandardMaterial;
  /** Glows by itself: lamps, fire and fairy lights. */
  bright: pc.StandardMaterial;
  shader: MakeShader;
}
export type MakeShader = (
  name: string,
  vertex: string,
  fragment: string,
  options?: Partial<pc.ShaderMaterial>,
  attributes?: Record<string, string>,
) => pc.ShaderMaterial;
