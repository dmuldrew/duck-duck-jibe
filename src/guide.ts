// The little pictures of the controls that show beside the lake as a game begins. Each player gets the ones for what is in their hands.
/** What somebody steers with: fingers on the lake itself, tilt with a finger for the rest, a keyboard, a controller, half a pair of Joy-Cons, or a phone with the lake on a TV. */
export type Hands = 'touch' | 'tilt' | 'keys' | 'pad' | 'half' | 'phone';

/** The pictures go away at this time on the race clock: as the last five seconds are counted, or just after Fowl Play begins. */
export const guideEnd = (free: number) => (free ? 5 : -5);

const INK = '#17303a';
const CREAM = '#fff4dc';
const DUCK = '#ffc933';
const DULL = '#7d9aa0';

const pic = (body: string, box = '0 0 72 44') => `<svg viewBox="${box}" aria-hidden="true">${body}</svg>`;
/** Yellow if this is the part to use. */
const lit = (on: boolean) => `fill="${on ? DUCK : DULL}"`;
const arrows = (x: number, y: number, gap: number) =>
  `<path d="M${x - gap} ${y}l7-5v10zM${x + gap} ${y}l-7-5v10z" fill="${DUCK}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`;
const upDown = (x: number, y: number, gap: number) =>
  `<path d="M${x} ${y - gap}l-5 7h10zM${x} ${y + gap}l-5-7h10z" fill="${DUCK}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`;
/** A hand with one finger out, its tip at x, y. */
const hand = (x: number, y: number) =>
  `<path transform="translate(${x} ${y})" d="M-3 3a3 3 0 0 1 6 0v7l7 2q3 1 2.5 4l-1 6h-12l-6-8q1-3 3.5-1z" fill="${CREAM}" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/>`;

// ---- Keys ----
const ARROW: Record<string, string> = {
  left: 'M-4 0L3-4.500V4.500z',
  right: 'M4 0L-3-4.500V4.500z',
  up: 'M0-4L4.5 3H-4.500z',
  down: 'M0 4L4.5-3H-4.500z',
};
function keys(...names: string[]) {
  const wide = (k: string) => (k === 'Space' ? 40 : 16);
  let x = 36 - (names.reduce((w, k) => w + wide(k) + 2, 0) - 2) / 2;
  return pic(
    names
      .map(k => {
        const w = wide(k);
        const mid = x + w / 2;
        const cap = `<rect x="${x}" y="13" width="${w}" height="20" rx="4" fill="${DULL}"/><rect x="${x}" y="11" width="${w}" height="18" rx="4" fill="${CREAM}"/>`;
        x += w + 2;
        return (
          cap +
          (ARROW[k]
            ? `<path transform="translate(${mid} 20)" d="${ARROW[k]}" fill="${INK}"/>`
            : `<text x="${mid}" y="24" font-size="11" font-weight="800" text-anchor="middle" fill="${INK}">${k}</text>`)
        );
      })
      .join(''),
    '0 8 72 27',
  );
}

// ---- Things to hold, with the part to use in yellow ----
type Part = 'steer' | 'ease' | 'trim' | 'kite' | 'sorry';
const controller = (p: Part) =>
  pic(
    `<rect x="14" y="3" width="15" height="8" rx="3.5" ${lit(p === 'ease')}/><rect x="43" y="3" width="15" height="8" rx="3.5" ${lit(p === 'ease')}/>` +
      `<path d="M18 8H54Q62 8 65 24T62 41Q57 43 50 33H22Q15 43 10 41T7 24 18 8z" fill="${CREAM}"/>` +
      `<circle cx="21" cy="19" r="5.5" ${lit(p === 'steer')}/><circle cx="43" cy="27" r="4.5" ${lit(p === 'trim')}/>` +
      `<circle cx="53" cy="13.5" r="3" ${lit(p === 'kite')}/><circle cx="53" cy="23.5" r="3" ${lit(p === 'sorry')}/>` +
      `<circle cx="48" cy="18.5" r="3" ${lit(p === 'kite')}/><circle cx="58" cy="18.5" r="3" ${lit(p === 'sorry')}/>` +
      (p === 'steer' ? arrows(21, 19, 16) : p === 'trim' ? upDown(43, 27, 14) : ''),
  );
/** Held sideways with its rail up, so the two rail buttons are on top. */
const half = (p: Part) =>
  pic(
    `<rect x="14" y="5" width="13" height="8" rx="3" ${lit(p === 'ease')}/><rect x="45" y="5" width="13" height="8" rx="3" ${lit(p === 'ease')}/>` +
      `<path d="M6 10H66V22Q66 38 50 38H22Q6 38 6 22z" fill="${CREAM}"/><circle cx="23" cy="24" r="6" ${lit(p === 'steer')}/>` +
      `<circle cx="49" cy="17.5" r="3.2" ${lit(p === 'kite')}/><circle cx="49" cy="30.5" r="3.2" ${lit(p === 'sorry')}/>` +
      `<circle cx="42.5" cy="24" r="3.2" ${lit(p === 'kite')}/><circle cx="55.5" cy="24" r="3.2" ${lit(p === 'sorry')}/>` +
      (p === 'steer' ? arrows(23, 24, 16) : ''),
  );
/** The four big pads of a phone that steers a boat on the TV. */
const phone = (p: Part) =>
  pic(
    `<rect x="22" y="0" width="28" height="44" rx="5" fill="${CREAM}"/>` +
      `<circle cx="36" cy="8" r="4.5" fill="${DULL}"/>` +
      `<rect x="24.5" y="15" width="10.5" height="12" rx="2.5" ${lit(p === 'sorry')}/><rect x="37" y="15" width="10.5" height="12" rx="2.5" ${lit(p === 'kite')}/>` +
      `<rect x="24.5" y="29" width="10.5" height="12" rx="2.5" ${lit(p === 'steer')}/><rect x="37" y="29" width="10.5" height="12" rx="2.5" ${lit(p === 'ease' || p === 'trim')}/>` +
      (p === 'steer' ? arrows(30, 35, 20) : p === 'trim' ? upDown(58, 35, 9) : ''),
  );

// ---- Tilt ----
const leaning = pic(
  `<g transform="rotate(14 36 22)"><rect x="25" y="7" width="22" height="31" rx="4" fill="${CREAM}"/><rect x="28" y="11" width="16" height="23" rx="1.5" fill="${DULL}"/></g>${arrows(36, 22, 27)}`,
);
/** From the side, with the top of the phone to the right. */
const tipped = pic(
  `<path d="M14 35L50 22" stroke="${CREAM}" stroke-width="7" stroke-linecap="round"/><path d="M17 31.500L48 20.300" stroke="${DULL}" stroke-width="2.500"/>${upDown(61, 21, 16)}`,
);

// ---- Touch ----
const slide = pic(
  `<rect x="6" y="6" width="60" height="18" rx="6" fill="${DULL}"/><rect x="26" y="8" width="20" height="14" rx="4" fill="${CREAM}"/>${arrows(36, 15, 27)}${hand(36, 16)}`,
);
const press = pic(`<rect x="10" y="5" width="52" height="19" rx="6" fill="${DUCK}"/>${hand(36, 15)}`);
const look = pic(
  `<path d="M12 25Q36 9 60 25" fill="none" stroke="${DUCK}" stroke-width="3" stroke-dasharray="5 4"/><path d="M7 29l2-10 8 7zM65 29l-2-10-8 7z" fill="${DUCK}"/>${hand(36, 16)}`,
);

/** spare = can be left out where there is little room. */
type Tile = [picture: string, words: string, spare?: boolean];
/** arrows = the arrow keys steer too, instead of turning the view. upIn = tipping a phone up pulls the sail in. */
export function guide(hands: Hands, free: boolean, arrows = true, upIn = false): Tile[] {
  // Nobody says sorry or has any bread in Fowl Play
  const race = (t: Tile): Tile[] => (free ? [] : [t]);
  if (hands === 'tilt')
    return [
      [leaning, 'Lean to steer'],
      [tipped, `Tip up: sail ${upIn ? 'in' : 'out'}. Down: ${upIn ? 'out' : 'in'}.`],
      [press, 'Tap or hold buttons as they appear', true],
    ];
  if (hands === 'touch')
    return [
      [slide, 'Drag to steer'],
      [press, 'Tap or hold buttons as they appear'],
      [look, 'Drag the lake to look around'],
    ];
  if (hands === 'keys')
    return [
      [keys('A', 'D', ...(arrows ? ['left', 'right'] : [])), 'Steer'],
      [keys('W', 'S', ...(arrows ? ['up', 'down'] : [])), 'Sail out or in'],
      [keys('E'), 'Hold to ease sail'],
      [keys('K'), 'Spinnaker'],
      ...race([keys('F'), 'Throw bread']),
      ...race([keys('Space'), 'Say sorry']),
    ];
  const draw = { pad: controller, half, phone }[hands];
  return [
    [draw('steer'), hands === 'phone' ? 'Slide to steer' : 'Steer'],
    [draw('ease'), 'Hold to ease sail'],
    ...(hands === 'half'
      ? []
      : ([[draw('trim'), hands === 'phone' ? 'Slide to trim' : 'Trim the sail', true]] as Tile[])),
    [draw('kite'), 'Spinnaker'],
    ...race([draw('sorry'), 'Sorry or bread']),
  ];
}

/** Puts the pictures in a box, or hides it when there are none to show. */
export function drawGuide(box: HTMLElement, hands: Hands | null, free: boolean, arrows = true, upIn = false) {
  const now = hands ? `${hands} ${free} ${arrows} ${upIn}` : '';
  if (box.hidden === !!hands) box.hidden = !hands;
  if (!hands || box.dataset.now === now) return;
  box.dataset.now = now;
  box.innerHTML = guide(hands, free, arrows, upIn)
    .map(([picture, words, spare]) => `<div${spare ? ' class="spare"' : ''}>${picture}<span>${words}</span></div>`)
    .join('');
}
