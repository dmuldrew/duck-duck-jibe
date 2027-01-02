// Sails one boat with a controller plugged into the TV. The watch page has no boat of its own, so this works out the steering,
// the penalties and the words that a player's own device would. The room still holds the true race.
import { createAim } from './aim.ts';
import type { Aim } from './aim.ts';
import { TACK, shift, shouldTack } from './dial.ts';
import type { Grip, Press } from './pad.ts';
import { createPenance } from './penance.ts';
import { COURSE, bestBoom, clamp, helped, rollWorth } from './sim.ts';
import type { Boat, Race } from './types.ts';
import { DO, throwAt } from './wire.ts';
import type { Act, Move } from './wire.ts';

/** Holding the bread button for this many seconds aims instead. */
export const HOLD = 0.25;

export function createHelm() {
  const penance = createPenance();
  let rudder = 0;
  let sheet = 0;
  let auto = true;
  let help = true;
  const aim = createAim();
  let held = -1; // seconds the bread button has been down, or -1
  return {
    aim,
    /** What the hands do now, as a move for the room. */
    move(S: Race, b: Boat, pad: Grip & { hit: Set<Press> }, dt: number): Move {
      let act: Act = DO.none;
      if (penance.step(b, true, dt)) act = DO.sorry;
      const spinning = b.owe > 0 && b.sorry && !b.finish;
      const want = pad.steer || (spinning ? penance.rudder(S, b, true) : 0);
      rudder += clamp(want - rudder, -dt * 6, dt * 6);
      if (auto) sheet = b.sheet;
      if (aim.on) aim.move(S, b, pad.slide * dt * 35, pad.trim * dt * 35, b.h);
      else if (pad.trim) {
        auto = false;
        sheet = clamp(sheet + pad.trim * dt * 0.7, 0, 1);
      }
      if (pad.hit.has('auto')) auto = !auto;
      if (pad.hit.has('view') && !aim.on) help = !help;
      if (pad.hit.has('sorry')) {
        if (!b.owe) held = S.armed(b) ? 0 : -1;
        else if (!b.sorry) act = DO.sorry;
        else if (b.beer && penance.settled()) act = DO.bribe;
      }
      if (held >= 0) {
        // a tap throws in front of the boat ahead, and holding it down aims
        held += dt;
        if (!pad.down.has('sorry')) {
          const at = aim.release(S, b);
          if (at) act = throwAt(at);
          else if (held < HOLD && S.canToss(b)) act = DO.bread;
          held = -1;
        } else if (held >= HOLD && !aim.on && held < 1e3) {
          aim.start(S, b);
          held = 1e3; // only once, so that calling it off sticks
        }
        if (pad.hit.has('view')) aim.cancel();
        if (pad.hit.has('kite')) aim.next(S, b);
      } else if (pad.hit.has('kite') && !b.owe) act = b.kiteOn ? DO.drop : DO.hoist;
      const three = (v: number) => Math.round(v * 1000) / 1000;
      return [0, three(rudder), three(sheet), (pad.ease ? 1 : 0) + (auto ? 2 : 0) + (S.kids && help ? 4 : 0), act];
    },
  };
}

/** Rings of red on the water show where a cannonball will land. True when this boat is in or near one. */
const incoming = (S: Race, b: Boat) =>
  S.guest?.kind === 'galleon' && S.guest.shots.some(s => s.t < s.len && Math.hypot(s.x - b.x, s.z - b.z) < 10);
/** News of whoever is visiting tonight, shown for a few seconds. The words are the ones main.ts says. */
function news(S: Race, b: Boat): string {
  const g = S.guest;
  if (!g) return '';
  const just = (until: number, lasts: number) => until > S.t + lasts - 3; // these keep the time until it can happen again
  if (just(b.soaked, 12)) return 'Direct hit! Everyone is soaked and you have lost your speed.';
  if (just(b.rammed, 9)) return 'You ran into a pirate ship. They seem more surprised than you are.';
  if (just(b.spooked, 10)) return 'Boo! You sailed through a ghost and your crew froze.';
  if (just(b.bounced, 5)) return 'Boing! You bounced off the flamingo.';
  if (g.kind === 'flamingo') return g.on && g.t < 5 ? 'A giant flamingo has broken loose! Stay clear.' : '';
  if (g.kind === 'neptune')
    return g.on && g.t > 27 ? 'Neptune has risen! Reach his golden ring first for a favor.' : '';
  if (g.kind === 'ghost')
    return g.on && g.who === b ? 'A ghost boat is right behind you! Turn sharply to shake it off.' : '';
  if (g.kind === 'galleon') {
    const gone = g.way * g.z; // how far it is across the lake
    if (g.sail && gone < -175) return 'Pirates! Turn away from the red circles before the cannonballs land.';
    if (g.sail && g.dropped && gone < 70) return 'The pirates dropped their treasure! Look for the golden light.';
  }
  if (g.kind === 'show') {
    if (g.count && g.count > 4)
      return S.free ? 'Nearly midnight!' : 'Nearly midnight! All penalties are about to be forgiven.';
    if (g.year) return g.show > 40 ? 'Happy New Year!' : '';
    return g.show > 19 ? 'Fireworks! The ducks have left until it is over.' : '';
  }
  return '';
}

/** Whoever is taking enough of this boat's wind to matter. */
export const thief = (b: Boat) => (b.shade > 0.12 && !b.finish ? b.thief : null);
export const ROBBED = (n: string) => `${n} is stealing your wind. Turn out of the calm water.`;
/** The same, by a computer boat that defends. */
export const GUARDED = (n: string) => `${n} copies your turns to block your wind. Start a turn, then turn back.`;
export const SHOOK = 'You shook them off! Enjoy the clean wind.';
/** What to say to a boat whose wind o is taking. */
export const robbedBy = (b: Boat, o: Boat) => (o.foe === b ? GUARDED : ROBBED)(o.name);
export const ROBBING = (n: string) => `You're stealing ${n}'s wind. Stay upwind to slow them down.`;
/** The boat that this one is slowing down most, if any. */
export const victim = (S: Race, b: Boat) =>
  S.boats.filter(o => thief(o) === b).sort((p, q) => q.shade - p.shade)[0] ?? null;

/** Somebody's bread is about to land on this boat. */
export const dodging = (S: Race, b: Boat) => S.slices.some(s => s.left && !s.down && s.to === b);
export const DODGE = 'Bread incoming! Turn hard to dodge it.';
export const MOBBED = 'Ducks are after the bread on your deck. They slow you down until it is gone.';
export const aimWords = (aim: Aim) =>
  aim.at ? `Let go to throw bread at ${aim.at.name}.` : 'Let go to throw bread there.';

/** Before a roll tack. */
export const GENTLY = 'Steer gently, then hard as you pass through the wind.';
/** How the last roll tack went, and what to do better. */
export const rolled = (b: Boat) => {
  if (rollWorth(b.rollAt) === 1) return 'Perfect roll tack!';
  return `Good roll. Next time, steer hard a moment ${b.rollAt < 0 ? 'later' : 'sooner'}.`;
};

/** What this player should know, and what to do about it. */
export function advice(
  S: Race,
  b: Boat,
  sideways = false,
  aim: Aim | null = null,
): { t: string; act: string; bad: boolean } {
  const say = (t: string, act = '', bad = false) => ({ t, act, bad });
  if (S.t < (S.free ? -4 : -9))
    return say(
      sideways
        ? 'The stick steers. Hold SL or SR to ease the sail in a gust.'
        : 'Left stick steers. Hold a shoulder button to ease the sail in a gust.',
      S.kids && !sideways ? `Small left button: kid help ${b.help ? 'off' : 'on'}` : '',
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
      b.beer && !S.kids ? 'Bottom button: give a beer to skip it' : '',
      true,
    );
  }
  if (aim?.on) return say(aimWords(aim), 'Top button: next boat. Small left button: cancel');
  if (dodging(S, b)) return say(DODGE, '', true);
  const near = S.puff.on && !b.dry && Math.hypot(b.x - S.puff.x, b.z - S.puff.z) < 55;
  if (b.load > 2.2 || (b.tip > 0.25 && b.ease < 0.5))
    return say('Gust! Ease the sail until it passes.', sideways ? 'Hold SL or SR' : 'Hold a shoulder button', true);
  if (incoming(S, b)) return say('Incoming! Turn out of the red circle.', '', true);
  if (b.strain > 0.3 && b.kite > 0.3) return say('Too close to the wind!', 'Drop spinnaker', true);
  if (near) return say('', 'Hold to ease sail');
  if (b.mob > 0.3) return say(MOBBED);
  if (S.canRoll(b)) return S.rollNow(b) ? say('', 'Steer hard now!') : say(GENTLY);
  if (S.t < b.eluded + 3) return say(SHOOK);
  if (S.t < b.rollT + 2.5) return say(rolled(b));
  if (b.twa < 33)
    return say(helped(b) ? 'Turning you out of the wind.' : 'Pointing into the wind. Turn until the sail fills.');
  if (!b.auto && b.power < 0.72)
    return say(b.boom > bestBoom(b.twa) ? 'Sail is flapping. Pull it in.' : 'Sail is too tight. Let it out.');
  if (b.held)
    return S.gull.s?.by === b && S.gull.mode === 'swoop'
      ? say('The seagull has spotted your lunch!', '', true)
      : say('Your lunch is on its way to the committee. Keep racing.');
  const t = news(S, b);
  const o = S.t > 0 ? thief(b) : null;
  const v = S.t > 0 ? victim(S, b) : null;
  const at = S.target(b);
  // near a buoy, turning out of the calm water could mean missing it, or hitting a boat that is leaving room
  const busy = !S.free && !!at.out && Math.hypot(at.x - b.x, at.z - b.z) < 30;
  const air = busy ? '' : o ? robbedBy(b, o) : v ? ROBBING(v.name) : '';
  if (t || S.free) return say(t || air);
  const thrown = S.slices.find(s => s.left && !s.on && s.by && S.t < s.at + 4 && Math.hypot(s.x - b.x, s.z - b.z) < 70);
  if (thrown)
    return say(
      thrown.by === b
        ? 'Bread away! The ducks are coming.'
        : `${thrown.by!.name} threw some bread. Watch out for ducks.`,
    );
  if (!b.started && S.t > 0)
    return say(b.z < COURSE.line.z ? 'Go back below the line, then cross it.' : 'Cross the start line.');
  if (shouldTack(S, b, shift(S, b, 0))) return say(TACK);
  const leg = b.leg % 3;
  const m = COURSE.marks[2];
  if (b.kiteOn && (!leg || (leg === 2 && Math.hypot(m.x - b.x, m.z - b.z) < 48))) return say('', 'Drop spinnaker');
  if (!b.kiteOn && !b.kite && leg && b.leg < 3 * S.T.laps && b.twa > 108 && S.canHoist(b))
    return say(air, 'Hoist spinnaker');
  if (b.bread === S.T.bread && S.canToss(b)) return say(air || 'Somebody is just ahead.', 'Bottom button: throw bread');
  return say(air);
}
