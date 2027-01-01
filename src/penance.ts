// What happens after a foul: an apology that says itself if you don't, then spins that do themselves. One for each person on this device.
import type { Boat, Race } from './types.ts';

// With beer aboard, auto spin waits a moment before each penalty so there is time to pay instead. The boat sails straight on meanwhile.
const THINK = 3;
const REGRET = 3;

export function createPenance() {
  let think = THINK;
  let regret = REGRET;
  let owed = 0;
  let sorryFor = 0;
  const thinking = (b: Boat, auto: boolean) =>
    auto && b.owe > 0 && !b.held && !b.unfed && b.sorry && !b.part && b.beer > 0 && think > 0 && !b.finish;
  return {
    thinking,
    /** The boat is working the penalty off, by itself or by hand. */
    spinning: (b: Boat, auto: boolean) =>
      b.owe > 0 && b.sorry && !b.part && !thinking(b, auto) && (auto || Math.abs(b.spun) > 15),
    /** Seconds until the apology says itself. */
    regret: () => regret,
    /** Seconds until the spinning starts. */
    think: () => think,
    /** False just after the apology, when a second press was probably meant for that and shouldn't cost a beer. */
    settled: () => sorryFor > 0.35,
    /** Moves the clocks on. True when it is time to say sorry. */
    step(b: Boat, auto: boolean, dt: number) {
      let now = false;
      if (!b.owe || b.sorry || b.owe > owed) regret = REGRET;
      else if ((regret -= dt) <= 0) {
        regret = REGRET;
        now = true;
      }
      if (!b.owe || !b.sorry || b.part || b.owe > owed) think = THINK;
      else if (thinking(b, auto)) think -= dt;
      else think = 0;
      sorryFor = b.owe && b.sorry ? sorryFor + dt : 0;
      owed = b.owe;
      return now;
    },
    /** Which way to steer to work a penalty off. */
    rudder(S: Race, b: Boat, auto: boolean) {
      if (b.part) return S.clearRudder(b);
      if (thinking(b, auto)) return 0;
      // keep going the way it's already turning, otherwise turn away from the wind first, which keeps more speed
      return Math.abs(b.spun) > 15 ? Math.sign(b.spun) : b.side || 1;
    },
  };
}
