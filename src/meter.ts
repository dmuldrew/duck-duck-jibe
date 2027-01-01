// How long messages take to get to the room and back. It costs no messages of its own: the room's next update says which moves it last heard.
const KEEP = 40; // about ten seconds of steering
const REPORT = 2000; // milliseconds between telling the room, so the TV can show it
const SMALL = 5; // a smaller change isn't worth sending

/** The last moves the room heard, and how long it held on to them before this update, in milliseconds. */
export type Echo = [step: number, held: number];

export function createMeter() {
  let out = new Map<number, number>();
  let trips: number[] = [];
  let told = -1;
  let toldAt = -Infinity;
  const at = (share: number) => {
    const all = [...trips].sort((a, b) => a - b);
    return all.length ? Math.round(all[Math.floor((all.length - 1) * share)]) : null;
  };
  const delay = () => at(0.5);
  return {
    /** Moves for this step have just been sent. Two lots for one step can't be told apart, so neither counts. */
    sent(step: number, now: number) {
      out.set(step, out.has(step) ? NaN : now);
      if (out.size > 200) out.delete(out.keys().next().value!);
    },
    heard([step, held]: Echo, now: number) {
      const trip = now - out.get(step)! - held;
      for (const n of out.keys()) if (n <= step) out.delete(n);
      if (!Number.isFinite(trip)) return;
      trips.push(Math.max(0, trip));
      if (trips.length > KEEP) trips.shift();
    },
    /** The connection dropped, so nothing on its way will be answered. */
    fresh() {
      out = new Map();
    },
    /** There and back in milliseconds, or null before anything has been measured. */
    delay,
    /** How much that jumps around, in milliseconds, leaving out the odd one. */
    jumps: () => (trips.length < 8 ? null : at(0.9)! - at(0.1)!),
    /** The delay, when it is time to tell the room about it. */
    news(now: number): number | undefined {
      const d = delay();
      if (d === null || now - toldAt < REPORT || Math.abs(d - told) < SMALL) return undefined;
      toldAt = now;
      return (told = d);
    },
  };
}
export type Meter = ReturnType<typeof createMeter>;

/** A plain word for a delay. */
export const speedy = (ms: number) => (ms < 100 ? 'Good' : ms < 200 ? 'OK' : 'Slow');
/** A plain word for how much it jumps around. */
export const steady = (ms: number) => (ms < 40 ? 'Steady' : ms < 100 ? 'A little jumpy' : 'Jumpy');
