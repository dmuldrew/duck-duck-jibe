// Sails one boat with a controller plugged into the TV. The watch page has no boat of its own, so this works out the steering,
// the penalties and the words that a player's own device would. The room still holds the true race.
import type { Grip, Press } from './pad.ts';
import { createPenance } from './penance.ts';
import { COURSE, bestBoom, clamp } from './sim.ts';
import type { Boat, Race } from './types.ts';
import { DO } from './wire.ts';
import type { Act, Move } from './wire.ts';

export function createHelm() {
  const penance = createPenance();
  let rudder = 0;
  let sheet = 0;
  let auto = true;
  return {
    /** What the hands do now, as a move for the room. */
    move(S: Race, b: Boat, pad: Grip & { hit: Set<Press> }, dt: number): Move {
      let act: Act = DO.none;
      if (penance.step(b, true, dt)) act = DO.sorry;
      const spinning = b.owe > 0 && b.sorry && !b.finish;
      const want = pad.steer || (spinning ? penance.rudder(S, b, true) : 0);
      rudder += clamp(want - rudder, -dt * 6, dt * 6);
      if (auto) sheet = b.sheet;
      if (pad.trim) {
        auto = false;
        sheet = clamp(sheet + pad.trim * dt * 0.7, 0, 1);
      }
      if (pad.hit.has('auto')) auto = !auto;
      if (pad.hit.has('sorry') && b.owe) {
        if (!b.sorry) act = DO.sorry;
        else if (b.beer && penance.settled()) act = DO.bribe;
      }
      if (pad.hit.has('kite') && !b.owe) act = b.kiteOn ? DO.drop : DO.hoist;
      const three = (v: number) => Math.round(v * 1000) / 1000;
      return [0, three(rudder), three(sheet), (pad.ease ? 1 : 0) + (auto ? 2 : 0), act];
    },
  };
}

/** What this player should know, and what to do about it. */
export function advice(S: Race, b: Boat, sideways = false): { t: string; act: string; bad: boolean } {
  const say = (t: string, act = '', bad = false) => ({ t, act, bad });
  if (S.t < (S.free ? -4 : -9))
    return say(
      sideways
        ? 'The stick steers. Hold SL or SR to ease the sail in a gust.'
        : 'Left stick steers. Hold a shoulder button to ease the sail in a gust.',
    );
  if (b.finish) return say('');
  if (b.owe) {
    if (!b.sorry)
      return b.victim === 'board'
        ? say(
            b.pals === 'goose' ? 'You upset the goose' : 'You knocked a paddle boarder in',
            'Bottom button: so sorry!',
            true,
          )
        : say('You startled a duck', 'Bottom button: sorry, duck', true);
    return say(
      b.owe > 400 ? 'Two full spins' : 'One full spin',
      b.beer ? 'Bottom button: give a beer to skip it' : '',
      true,
    );
  }
  const near = S.puff.on && !b.dry && Math.hypot(b.x - S.puff.x, b.z - S.puff.z) < 55;
  if (b.load > 2.2 || (b.tip > 0.25 && b.ease < 0.5))
    return say('Gust! Ease the sail until it passes.', sideways ? 'Hold SL or SR' : 'Hold a shoulder button', true);
  if (b.strain > 0.3 && b.kite > 0.3) return say('Too close to the wind!', 'Drop spinnaker', true);
  if (near) return say('', 'Hold to ease sail');
  if (b.twa < 33) return say('Pointing into the wind. Turn until the sail fills.');
  if (!b.auto && b.power < 0.72)
    return say(b.boom > bestBoom(b.twa) ? 'Sail is flapping. Pull it in.' : 'Sail is too tight. Let it out.');
  if (S.free) return say('');
  if (!b.started && S.t > 0)
    return say(b.z < COURSE.line.z ? 'Go back below the line, then cross it.' : 'Cross the start line.');
  const leg = b.leg % 3;
  const m = COURSE.marks[2];
  if (b.kiteOn && (!leg || (leg === 2 && Math.hypot(m.x - b.x, m.z - b.z) < 48))) return say('', 'Drop spinnaker');
  if (!b.kiteOn && !b.kite && leg && b.leg < 3 * S.T.laps && b.twa > 108 && S.canHoist(b))
    return say('', 'Hoist spinnaker');
  return say('');
}
