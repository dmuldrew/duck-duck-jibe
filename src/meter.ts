// How long messages take to get to the room and back. The room's next update says which moves it last heard, so sailing needs no extra messages.
// A paused player sends no moves, so the pause screen asks now and then instead. Both are timed the same way, so the numbers compare.
// How steady it is comes from when the room's updates arrive. Those keep coming during a pause, so that costs nothing.
// Sailing and paused are counted apart, because a device that sends next to nothing may rest its Wi-Fi and get updates in bunches.
const KEEP = 40; // about ten seconds of steering
const LEAST = 3; // enough for a fair middle, however old they are
const STALE = 20_000; // milliseconds
const UPDATES = 150; // ten seconds of them
const REPORT = 2000; // milliseconds between telling the room, so the TV can show it
const SMALL = 5; // a smaller change isn't worth sending

/** The last moves the room heard, and how long it held on to them before this update, in milliseconds. */
export type Echo = [step: number, held: number];

export function createMeter() {
  let out = new Map<number, number>();
  let trips: { ms: number; at: number }[] = [];
  let told = -1;
  let toldAt = -Infinity;
  /** For each update, how far it was behind its place in the race. Only the differences mean anything. */
  let sailing: number[] = [];
  let paused: number[] = [];
  const at = (list: number[], share: number) => {
    const all = [...list].sort((a, b) => a - b);
    return all.length ? Math.round(all[Math.round((all.length - 1) * share)]) : null;
  };
  const delay = () =>
    at(
      trips.map(t => t.ms),
      0.5,
    );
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
      trips.push({ ms: Math.max(0, trip), at: now });
      // old ones make way, so a pause soon shows how things are now
      while (trips.length > KEEP || (trips.length > LEAST && now - trips[0].at > STALE)) trips.shift();
    },
    /** The room's update has just arrived. It was sent some milliseconds after this step. */
    came(step: number, after: number, now: number, idle: boolean) {
      if (!idle) paused = [];
      const late = idle ? paused : sailing;
      late.push(now - after - (step * 1000) / 60);
      if (late.length > UPDATES) late.shift();
    },
    /** The connection dropped, so nothing on its way will be answered. */
    fresh() {
      out = new Map();
      sailing = [];
      paused = [];
    },
    /** There and back in milliseconds, or null before anything has been measured. */
    delay,
    /** How unevenly updates arrive, in milliseconds, leaving out the odd one. The last ten seconds of sailing, or of this pause. */
    jumps(idle = false) {
      const late = idle ? paused : sailing;
      return late.length < 30 ? null : at(late, 0.9)! - at(late, 0.1)!;
    },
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
/** A plain word for how unevenly updates arrive. They are 67 ms apart, so up to that the next one is never more than one behind. */
export const steady = (ms: number) => (ms < 67 ? 'Steady' : ms < 150 ? 'A little jumpy' : 'Jumpy');
