// Aiming bread: a ring on the water that moves with your boat while you hold the button. Used by main.ts, and by helm.ts for controllers on a TV.
import { T, clamp, wrap } from './sim.ts';
import type { Boat, Point, Race } from './types.ts';

/** How near a boat the ring has to be to jump to it, in metres. */
const SNAP = 8;

export function createAim() {
  /** Where the ring has been pushed to, from the boat. null = not aiming. */
  let off: Point | null = null;
  let on: Boat | null = null;
  const far = (o: Boat, p: Point) => Math.hypot(o.x - p.x, o.z - p.z);
  /** Everyone that bread can reach now, nearest first. */
  const reach = (S: Race, b: Boat) =>
    S.boats
      .filter(
        o => o !== b && !o.finish && far(o, b) > T.near && Math.hypot(S.meets(o).x - b.x, S.meets(o).z - b.z) < T.throw,
      )
      .sort((p, q) => far(p, b) - far(q, b));
  const pick = (b: Boat, o: Boat | null) => {
    on = o;
    if (o) off = { x: o.x - b.x, z: o.z - b.z };
  };
  return {
    get on() {
      return !!off;
    },
    /** The boat the ring has jumped to. */
    get at() {
      return off && on;
    },
    /** Starts on the nearest boat ahead, or a little way in front. */
    start(S: Race, b: Boat) {
      off = { x: Math.sin(b.h) * 30, z: -Math.cos(b.h) * 30 };
      pick(b, S.prey(b));
    },
    /** Pushes the ring right and forward, in metres, as seen by somebody looking this way. */
    move(S: Race, b: Boat, right: number, fore: number, look: number) {
      if (!off || !(right || fore)) return;
      // a ring that has jumped to a boat is pushed on from there
      off.x += Math.cos(look) * right + Math.sin(look) * fore;
      off.z += Math.sin(look) * right - Math.cos(look) * fore;
      const n = Math.hypot(off.x, off.z) || 0.01;
      const k = clamp(n, T.near, T.throw) / n;
      off.x *= k;
      off.z *= k;
      const p = { x: b.x + off.x, z: b.z + off.z };
      on =
        reach(S, b)
          .sort((q, r) => far(q, p) - far(r, p))
          .find(o => far(o, p) < SNAP) ?? null;
    },
    /** Jumps to the next boat round, clockwise. */
    next(S: Race, b: Boat) {
      if (!off) return;
      const turn = (x: number, z: number) => Math.atan2(x, -z);
      const from = turn(off.x, off.z);
      const round = (o: Boat) => (wrap(turn(o.x - b.x, o.z - b.z) - from) + 2 * Math.PI) % (2 * Math.PI);
      const list = reach(S, b).filter(o => o !== on);
      pick(b, list.sort((p, q) => round(p) - round(q))[0] ?? on);
    },
    /** Call it every frame. Returns where to draw the ring, or null when there is nothing to aim. */
    ring(S: Race, b: Boat): Point | null {
      if (!off) return null;
      if (!S.armed(b)) return (off = null);
      if (on && !reach(S, b).includes(on)) on = null;
      return on ? { x: on.x, z: on.z } : { x: b.x + off.x, z: b.z + off.z };
    },
    /** Lets go. Returns where to throw: where the boat will be when the bread comes down. */
    release(S: Race, b: Boat): Point | null {
      const p = this.ring(S, b);
      const at = on && p ? S.meets(on) : p;
      off = on = null;
      return at;
    },
    cancel() {
      off = on = null;
    },
  };
}
export type Aim = ReturnType<typeof createAim>;
