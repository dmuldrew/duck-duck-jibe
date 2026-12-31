// Tilt steering: turns the angle a phone or tablet is held at into rudder. No web page code in here, so it runs in tests.
import { clamp } from './sim.ts';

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
}
export const FEEL: Readonly<Feel> = { full: 22, slack: 2.5, smooth: 4, soft: 1.3, flip: false };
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

const D = Math.PI / 180;
/** How far the right side of the screen is down, in degrees, whichever way round the device is held. All angles in degrees. */
export function leanOf(beta: number, gamma: number, screen: number) {
  const [b, g, a] = [beta * D, gamma * D, screen * D];
  return Math.asin(clamp(Math.cos(b) * Math.sin(g) * Math.cos(a) + Math.sin(b) * Math.sin(a), -1, 1)) / D;
}
/** Share of the way to move towards a new value in dt seconds. */
const share = (hz: number, dt: number) => 1 - Math.exp(-2 * Math.PI * hz * dt);

export function createTilt(feel: Feel) {
  let raw: number | null = null; // the last thing the sensor said
  let screen = 0;
  let lean = 0; // raw, averaged
  let speed = 0; // degrees a second
  let zero: number | null = null; // the angle that counts as straight ahead
  let wait = SETTLE;
  let fresh = true;
  const straight = (after = SETTLE) => {
    zero = null;
    wait = after;
  };
  return {
    get seen() {
      return raw !== null;
    },
    /** Degrees away from straight ahead. Right is positive. */
    get lean() {
      return zero === null ? 0 : (lean - zero) * (feel.flip ? -1 : 1);
    },
    /** Makes the way it is being held now count as straight ahead. */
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
      raw = leanOf(beta, gamma, angle);
    },
    /** Call on every frame. Some phones go quiet while held still, so the averaging can't wait for the sensor. */
    step(dt: number) {
      if (raw === null || dt <= 0) return;
      if (fresh) {
        fresh = false;
        lean = raw;
        speed = 0;
      }
      // A One Euro filter: steady while the device is nearly still, quick to follow when it moves
      speed += ((raw - lean) / dt - speed) * share(1, dt);
      lean += (raw - lean) * share(8 * 2 ** (-feel.smooth / 2) + QUICK * Math.abs(speed), dt);
      if (zero === null && (wait -= dt) <= 0) zero = clamp(lean, -MOST, MOST);
    },
    /** From -1, hard left, to 1, hard right. */
    rudder() {
      const over = Math.max(0, Math.abs(this.lean) - feel.slack) / Math.max(1, feel.full - feel.slack);
      return Math.sign(this.lean) * Math.min(1, over ** feel.soft);
    },
  };
}
export type Tilt = ReturnType<typeof createTilt>;
