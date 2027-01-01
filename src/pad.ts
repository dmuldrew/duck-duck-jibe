// Game controllers: Switch, Xbox, PlayStation and most others, through the browser's Gamepad API.
// Buttons go by where they are, not by their letter, because Nintendo swaps A with B and X with Y, and some browsers swap them back.
// So each of those pairs does one job, and it doesn't matter which way round they come.
import type { Boat, RaceEvent } from './types.ts';

/** One press: the four directions also count when the stick is pushed. */
export type Press = 'sorry' | 'kite' | 'pause' | 'view' | 'auto' | 'join' | 'up' | 'down' | 'left' | 'right';
export interface Grip {
  /** -1 left to 1 right. */
  steer: number;
  /** 1 lets the sail out, -1 pulls it in. */
  trim: number;
  /** The right stick, -1 left to 1 right. It only aims bread. */
  slide: number;
  ease: boolean;
  down: Set<Press>;
}
/** The parts of a Gamepad that matter here, so that tests can make one. */
export type Raw = Pick<Gamepad, 'mapping' | 'axes'> & { buttons: readonly { pressed: boolean; value: number }[] };

/** A worn stick never quite comes back to the middle. */
const past = (v: number, slack: number) =>
  Math.abs(v) < slack ? 0 : (Math.sign(v) * (Math.min(1, Math.abs(v)) - slack)) / (1 - slack);

export function read(g: Raw): Grip {
  const on = (i: number) => !!g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.4);
  const known = g.mapping === 'standard'; // otherwise a trigger can pass for the right stick, so leave that alone
  const cross = (on(15) ? 1 : 0) - (on(14) ? 1 : 0);
  const rise = (on(12) ? 1 : 0) - (on(13) ? 1 : 0);
  const [x = 0, y = 0] = g.axes;
  const stick = past(x, 0.14);
  const down = new Set<Press>();
  const add = (p: Press, yes: boolean) => yes && down.add(p);
  add('sorry', on(0) || on(1));
  add('kite', on(2) || on(3));
  add('view', on(8));
  add('pause', on(9));
  add('auto', known && on(11));
  add('left', cross < 0 || x < -0.55);
  add('right', cross > 0 || x > 0.55);
  add('up', rise > 0 || y < -0.55);
  add('down', rise < 0 || y > 0.55);
  return {
    steer: cross || Math.sign(stick) * Math.abs(stick) ** 1.3,
    trim: rise || (known && -past(g.axes[3] ?? 0, 0.3)) || 0,
    slide: (known && past(g.axes[2] ?? 0, 0.3)) || 0,
    // the shoulder buttons, the triggers, and the two on the rail of a sideways Joy-Con
    ease: [4, 5, 6, 7].some(on),
    down,
  };
}

// ---- Sharing a pair of Joy-Cons ----
// Chrome joins a left and a right Joy-Con into one controller as soon as both are connected. The TV can split them again, using the
// Switch's own gesture. The rail buttons come last in the list, and nothing is turned for sideways use, so that happens here.
const RAIL = { left: [18, 19], right: [20, 21] };
/** Where each button of a sideways Joy-Con, rail up, is in the pair's list. The numbers in front are a normal controller's. */
const HALF = {
  left: { 0: 14, 1: 13, 2: 12, 3: 15, 4: 18, 5: 19, 6: 6, 8: 4, 9: 8 } as Record<number, number>,
  right: { 0: 1, 1: 3, 2: 0, 3: 2, 4: 20, 5: 21, 7: 7, 8: 5, 9: 9 } as Record<number, number>,
};
type Side = keyof typeof HALF;
export const isPair = (g: Raw & { id: string }) =>
  g.mapping === 'standard' && g.buttons.length >= 22 && /joy-?con|057e/i.test(g.id);
/** One half of a pair, as a controller of its own. */
export function half(g: Raw, side: Side): Raw {
  const [lx = 0, ly = 0, rx = 0, ry = 0] = g.axes;
  const off = { pressed: false, value: 0 };
  return {
    mapping: 'standard',
    axes: side === 'left' ? [ly, -lx] : [-ry, rx],
    buttons: Array.from({ length: 17 }, (_, i) => g.buttons[HALF[side][i]] ?? off),
  };
}
const both = (g: Raw, [a, b]: number[]) => !!g.buttons[a]?.pressed && !!g.buttons[b]?.pressed;
/** Halves get numbers of their own: this much more than the pair's. */
const APART = { left: 100, right: 200 };
export const isHalf = (index: number) => index >= APART.left;
/** Whole, left or right. */
export const kind = (index: number) => Math.floor(index / 100);

export interface Pad extends Grip {
  index: number;
  /** Pressed since the last look. */
  hit: Set<Press>;
  /** Somebody is using it right now. */
  busy: boolean;
  /** A pair of Joy-Cons, and whether its players have yet to say if they are sharing it. */
  pair?: 'undecided' | 'decided';
}
/** swap hears that whoever held any of these controllers now holds another. */
export function createPads(swap?: (was: number[], now: number) => void) {
  const shared = new Map<number, boolean>();
  const was = new Map<number, Set<Press>>();
  const list = () => {
    try {
      return (navigator.getGamepads?.() ?? []).filter(g => g?.connected) as Gamepad[];
    } catch {
      return []; // some frames don't allow it
    }
  };
  return {
    /** Call it once a frame. choosing = players may split or join a pair now, when there is a swap to hear about it. */
    poll(choosing = false): Pad[] {
      const see = (g: Raw, index: number, join = false, pair?: Pad['pair']): Pad => {
        const grip = read(g);
        if (join) grip.down.add('join');
        const hit = new Set([...grip.down].filter(p => !was.get(index)?.has(p)));
        return {
          ...grip,
          index,
          hit,
          busy: !!(grip.steer || grip.trim || grip.slide || grip.ease || grip.down.size),
          pair,
        };
      };
      const pads = list().flatMap(g => {
        const i = g.index;
        if (!swap || !isPair(g)) return see(g, i);
        const sides = (['left', 'right'] as const).filter(side => both(g, RAIL[side]));
        const whole = both(g, [4, 5]);
        if (choosing || !shared.has(i)) {
          if (sides.length && !shared.get(i)) {
            shared.set(i, true);
            swap([i], i + APART[sides[0]]);
          } else if (whole && !sides.length && shared.get(i) !== false) {
            shared.set(i, false);
            swap([i + APART.left, i + APART.right], i);
          }
        }
        if (!shared.get(i)) return see(g, i, whole, shared.has(i) ? 'decided' : 'undecided');
        return (['left', 'right'] as const).map(side =>
          see(half(g, side), i + APART[side], both(g, RAIL[side]), 'decided'),
        );
      });
      was.clear();
      for (const p of pads) was.set(p.index, p.down);
      return pads;
    },
    rumble(index: number, force: number) {
      if (!force) return;
      list()
        .find(g => g.index === index)
        ?.vibrationActuator?.playEffect('dual-rumble', {
          duration: 90 + force * 260,
          strongMagnitude: force,
          weakMagnitude: force * 0.6,
        })
        .catch(() => {}); // not every controller can
    },
  };
}

/** How hard an event shakes the hands of whoever sails b, from 0 to 1. */
export function jolt(e: RaceEvent, b: Boat) {
  if (e.type === 'bump') return e.a !== b && e.b !== b ? 0 : e.hard ? 1 : 0.5;
  if (!('b' in e) || e.b !== b) return 0;
  if (e.type === 'plane') return e.why === 'hit' || e.why === 'ram' ? 1 : 0;
  const felt: Partial<Record<RaceEvent['type'], number>> = {
    flat: 1,
    soaked: 1,
    boarded: 0.7,
    aground: 0.6,
    splash: 0.5,
    goose: 0.5,
    duck: 0.5,
    boing: 0.5,
    jimothy: 0.4,
    puff: 0.25,
    roll: 0.25,
  };
  return felt[e.type] ?? 0;
}

/** Moves between the buttons of whichever sheet is showing, and presses them. */
export function createMenuPad() {
  let sheet: Element | null = null;
  let since = 0;
  /** Call it with null on every frame too, so that it knows how long a sheet has been up. */
  return (pad: Pad | null, dt: number) => {
    const now = [...document.querySelectorAll('.sheet:not([hidden])')].at(-1) ?? null;
    if (now !== sheet) {
      sheet = now;
      since = performance.now();
    }
    if (!sheet || !pad) return;
    if (pad.trim) sheet.scrollTop -= pad.trim * dt * 700;
    const all = [...sheet.querySelectorAll<HTMLButtonElement>('button')].filter(
      b => !b.disabled && b.getClientRects().length,
    );
    const at = all.find(b => b === document.activeElement);
    const pick = (b: HTMLElement | undefined) => {
      document.querySelector('.picked')?.classList.remove('picked');
      b?.classList.add('picked');
      b?.focus();
    };
    const way = (['up', 'down', 'left', 'right'] as const).find(k => pad.hit.has(k));
    const first = all.find(b => b.classList.contains('go')) ?? all[0];
    if (way && !at) return pick(first);
    if (way && at) {
      const a = at.getBoundingClientRect();
      const flat = way === 'left' || way === 'right';
      const sign = way === 'left' || way === 'up' ? -1 : 1;
      const far = (b: HTMLElement) => {
        const r = b.getBoundingClientRect();
        const x = r.x + r.width / 2 - a.x - a.width / 2;
        const y = r.y + r.height / 2 - a.y - a.height / 2;
        const [on, off] = flat ? [x, y] : [y, x];
        if (on * sign < 6 || (flat && Math.abs(y) > a.height / 2)) return Infinity; // sideways stays in its row
        return on * sign * 2 + Math.abs(off);
      };
      const next = all.map(b => ({ b, d: far(b) })).sort((p, q) => p.d - q.d)[0];
      if (next.d < Infinity) pick(next.b);
      return;
    }
    // a press meant for the race shouldn't start another one as the results come up
    if (pad.hit.has('sorry') && performance.now() - since > 700) (at ?? first)?.click();
  };
}

/** Browsers only start sound after a tap or a key, and a controller's buttons don't count. */
export const silent = () => navigator.userActivation?.hasBeenActive === false;
