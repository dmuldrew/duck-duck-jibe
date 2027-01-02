// Tilt steering: turns the angle a phone or tablet is held at into rudder and sail. No web page code in here, so it runs in tests.
import { clamp, wrap } from './sim.ts';

/** How tilt steering feels. */
export interface Feel {
  /** Degrees of lean for full rudder. */
  full: number;
  /** Degrees either side of straight that do nothing, so shaky hands don't steer. */
  slack: number;
  /** How hard a nearly still device is averaged, from 0 to 10. A quick lean always gets through. */
  smooth: number;
  /** 1 is even. Higher is gentler near the middle. */
  soft: number;
  /** Swaps left and right. */
  flip: boolean;
  /** Degrees of tipping up or down that move the sail at full speed. */
  tip: number;
  /** Degrees of tipping that leave the sail alone. */
  still: number;
  /** Tipping up pulls the sail in, instead of letting it out. */
  upIn: boolean;
}
export const FEEL: Readonly<Feel> = {
  full: 22,
  slack: 2.5,
  smooth: 4,
  soft: 1.3,
  flip: false,
  tip: 20,
  still: 6,
  upIn: false,
};
/** Degrees of lean for full rudder at each sensitivity. */
export const FULL = { low: 30, medium: FEEL.full, high: 15 };
export type Sense = keyof typeof FULL;

/** Seconds of averaging before an angle counts as straight ahead. */
const SETTLE = 0.4;
/** Turning the screen round takes longer to hold still again. */
const TURNED = 0.9;
/** Straight ahead can't be further over than this, in degrees, or there would be no room left to lean. */
const MOST = 35;
/** How much a moving device cuts the averaging, in Hz for each degree a second. */
const QUICK = 0.1;
/** Leaning hard to steer also tips the device a little, so each degree of lean adds this much to `still`. */
const TWIST = 0.2;

const D = Math.PI / 180;
/** How far the right side of the screen is down, in degrees, whichever way round the device is held. All angles in degrees. */
export function leanOf(beta: number, gamma: number, screen: number) {
  const [b, g, a] = [beta * D, gamma * D, screen * D];
  return Math.asin(clamp(Math.cos(b) * Math.sin(g) * Math.cos(a) + Math.sin(b) * Math.sin(a), -1, 1)) / D;
}
/** How far the top of the screen is raised, in degrees: 0 lying flat, 90 standing up, and more once it hangs over you. */
export function tipOf(beta: number, gamma: number, screen: number) {
  const [b, g, a] = [beta * D, gamma * D, screen * D];
  return Math.atan2(Math.sin(b) * Math.cos(a) - Math.cos(b) * Math.sin(g) * Math.sin(a), Math.cos(b) * Math.cos(g)) / D;
}
/** Share of the way to move towards a new value in dt seconds. */
const share = (hz: number, dt: number) => 1 - Math.exp(-2 * Math.PI * hz * dt);

/** A One Euro filter: steady while the device is nearly still, quick to follow when it moves. */
function steady() {
  let speed = 0; // degrees a second
  const f = {
    at: 0,
    snap(to: number) {
      f.at = to;
      speed = 0;
    },
    step(to: number, dt: number, smooth: number) {
      speed += ((to - f.at) / dt - speed) * share(1, dt);
      f.at += (to - f.at) * share(8 * 2 ** (-smooth / 2) + QUICK * Math.abs(speed), dt);
    },
  };
  return f;
}

export function createTilt(feel: Feel) {
  let raw: { lean: number; tip: number } | null = null; // the last thing the sensor said
  let screen = 0;
  const lean = steady();
  const tip = steady();
  let zero: { lean: number; tip: number } | null = null; // the angles that count as straight ahead and level
  let wait = SETTLE;
  let fresh = true;
  const straight = (after = SETTLE) => {
    zero = null;
    wait = after;
  };
  /** From -1 to 1 for an angle, with nothing below `slack`. */
  const push = (deg: number, slack: number, full: number) =>
    Math.sign(deg) * Math.min(1, (Math.max(0, Math.abs(deg) - slack) / Math.max(1, full - slack)) ** feel.soft);
  return {
    get seen() {
      return raw !== null;
    },
    /** Degrees away from straight ahead. Right is positive. */
    get lean() {
      return zero ? (lean.at - zero.lean) * (feel.flip ? -1 : 1) : 0;
    },
    /** Degrees that the top of the screen has been raised since it was set straight. */
    get tip() {
      return zero ? tip.at - zero.tip : 0;
    },
    /** Makes the way it is being held now count as straight ahead and level. */
    straight,
    /** Forgets everything, for when the sensor starts again. */
    reset() {
      raw = null;
      straight();
    },
    read(beta: number, gamma: number, angle: number) {
      if (raw === null || angle !== screen) {
        fresh = true;
        if (raw !== null) straight(TURNED);
      }
      screen = angle;
      const t = tipOf(beta, gamma, angle);
      // the short way round from the last one, for somebody lying on their back
      raw = { lean: leanOf(beta, gamma, angle), tip: raw ? raw.tip + wrap((t - raw.tip) * D) / D : t };
    },
    /** Call on every frame. Some phones go quiet while held still, so the averaging can't wait for the sensor. */
    step(dt: number) {
      if (raw === null || dt <= 0) return;
      if (fresh) {
        fresh = false;
        lean.snap(raw.lean);
        tip.snap(raw.tip);
      }
      lean.step(raw.lean, dt, feel.smooth);
      tip.step(raw.tip, dt, feel.smooth);
      if (zero === null && (wait -= dt) <= 0) zero = { lean: clamp(lean.at, -MOST, MOST), tip: tip.at };
    },
    /** From -1, hard left, to 1, hard right. */
    rudder() {
      return push(this.lean, feel.slack, feel.full);
    },
    /** How fast the sail should move, from -1, pulling it in, to 1, letting it out. */
    trim() {
      const twist = TWIST * Math.abs(this.lean);
      return push(this.tip, feel.still + twist, feel.tip + twist) * (feel.upIn ? -1 : 1);
    },
  };
}
export type Tilt = ReturnType<typeof createTilt>;
