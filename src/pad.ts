// Game controllers: Switch, Xbox, PlayStation and most others, through the browser's Gamepad API.
// Buttons go by where they are, not by their letter, because Nintendo swaps A with B and X with Y, and some browsers swap them back.
// So each of those pairs does one job, and it doesn't matter which way round they come.
import type { Boat, RaceEvent } from './types.ts';

/** One press: the four directions also count when the stick is pushed. */
export type Press = 'sorry' | 'kite' | 'pause' | 'view' | 'auto' | 'up' | 'down' | 'left' | 'right';
export interface Grip {
  /** -1 left to 1 right. */
  steer: number;
  /** 1 lets the sail out, -1 pulls it in. */
  trim: number;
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
    // the shoulder buttons, the triggers, and the two on the rail of a sideways Joy-Con
    ease: [4, 5, 6, 7].some(on),
    down,
  };
}

export interface Pad extends Grip {
  index: number;
  /** Pressed since the last look. */
  hit: Set<Press>;
  /** Somebody is using it right now. */
  busy: boolean;
}
export function createPads() {
  const was = new Map<number, Set<Press>>();
  const list = () => {
    try {
      return (navigator.getGamepads?.() ?? []).filter(g => g?.connected) as Gamepad[];
    } catch {
      return []; // some frames don't allow it
    }
  };
  return {
    /** Call it once a frame. */
    poll(): Pad[] {
      const pads = list().map(g => {
        const grip = read(g);
        const hit = new Set([...grip.down].filter(p => !was.get(g.index)?.has(p)));
        return { ...grip, index: g.index, hit, busy: !!(grip.steer || grip.trim || grip.ease || grip.down.size) };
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
    duck: 0.5,
    boing: 0.5,
    jimothy: 0.4,
    puff: 0.25,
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
