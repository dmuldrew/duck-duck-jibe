// Connects tilt steering to the device's tilt sensor.
import type { Tilt } from './tilt.ts';

/** How asking for the sensor went. "untapped" means the page has to ask during a tap, and "missing" that the sensor said nothing. */
export type Heard = 'on' | 'refused' | 'untapped' | 'missing';

let stop = () => {};
/** Stops listening to the sensor. */
export const unhear = () => stop();

/** Starts feeding the sensor to `wheel`. Call it from a tap, because iPhones and iPads ask the player first. */
export async function hear(wheel: Tilt): Promise<Heard> {
  const E = [window.DeviceOrientationEvent, window.DeviceMotionEvent].find(e => e?.requestPermission);
  try {
    if (E && (await E.requestPermission!()) !== 'granted') return 'refused';
  } catch {
    return 'untapped';
  }
  stop();
  wheel.reset();
  return new Promise(done => {
    const heed = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return;
      wheel.read(e.beta, e.gamma, window.orientation ?? screen.orientation?.angle ?? 0);
      done('on');
    };
    stop = () => {
      removeEventListener('deviceorientation', heed);
      done('missing');
    };
    addEventListener('deviceorientation', heed);
    setTimeout(() => {
      if (!wheel.seen) stop();
    }, 1500);
  });
}
