// The little pictures on the race night cards.
import { $ } from './dom.ts';
import { LEVELS } from './levels.ts';
import type { Level } from './levels.ts';
import { NIGHTS, onNow } from './nights.ts';
import type { Night, NightId, Tint } from './types.ts';

const css = (c: Tint) => `rgb(${c.map((v: number) => Math.round(Math.min(1, v) * 255)).join()})`;
const boat = (x: number, y: number, sail: string, hull: string, k = 1) =>
  `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-22 0H22L15 10H-15z" fill="${hull}"/><path d="M1-3V-52L25-3z" fill="${sail}"/><path d="M-2-3V-42L-19-3z" fill="${sail}" opacity=".85"/></g>`;
const burst = (x: number, y: number, r: number, c: string) =>
  Array.from({ length: 12 }, (_, i) => {
    const a = (i * Math.PI) / 6;
    const q = i % 2 ? r : r * 0.7;
    return `<path d="M${x + Math.cos(a) * r * 0.28} ${y + Math.sin(a) * r * 0.28}L${x + Math.cos(a) * q} ${y + Math.sin(a) * q}" stroke="${c}" stroke-width="2.6" stroke-linecap="round"/>`;
  }).join('');
const skull = (x: number, y: number, k: number, c: string, e: string) =>
  `<g transform="translate(${x} ${y}) scale(${k})"><path d="M-12 8L12 19M12 8L-12 19" stroke="${c}" stroke-width="3.4" stroke-linecap="round"/><circle r="10" fill="${c}"/><rect x="-6" y="5" width="12" height="9" rx="2" fill="${c}"/><circle cx="-4" cy="1" r="2.9" fill="${e}"/><circle cx="4" cy="1" r="2.9" fill="${e}"/></g>`;
const ART = {
  classic: `<circle cx="42" cy="58" r="15" fill="#fff0c2"/>` + boat(108, 78, '#fff4dc', '#e23d2e'),
  tropical: `<circle cx="40" cy="56" r="17" fill="#fff0b8"/><path d="M146 88Q148 52 138 28" stroke="#8a6242" stroke-width="5" fill="none"/>${[
    -165, -125, -80, -35, 5,
  ]
    .map(a => {
      const t = (a * Math.PI) / 180;
      return `<path d="M138 28Q${138 + Math.cos(t) * 16} ${28 + Math.sin(t) * 20} ${138 + Math.cos(t) * 32} ${34 + Math.sin(t) * 16}" stroke="#2c7a4c" stroke-width="5.5" fill="none" stroke-linecap="round"/>`;
    })
    .join(
      '',
    )}<g fill="none" stroke="#ff5f97" stroke-linecap="round"><path d="M66 82H98" stroke-width="15"/><path d="M68 78C58 62 74 56 68 44C65 38 58 38 56 43" stroke-width="7"/></g><path d="M56 43l-7 6" stroke="#23232c" stroke-width="4" stroke-linecap="round"/>`,
  pirate: `<circle cx="136" cy="22" r="11" fill="#fffbe2"/><path d="M38 72H122L110 92H52z" fill="#6b4430"/><path d="M80 72V12" stroke="#6b4430" stroke-width="4"/><path d="M52 18Q80 26 108 18Q114 42 108 62Q80 70 52 62Q46 42 52 18z" fill="#22222c"/>${skull(80, 36, 1.15, '#f4efe2', '#22222c')}`,
  toga:
    `<g fill="#f7efdc"><path d="M34 30L80 10L126 30z"/><rect x="36" y="32" width="88" height="7"/>${[42, 60, 78, 96, 112].map(x => `<rect x="${x - 2}" y="41" width="9" height="33"/>`).join('')}<rect x="32" y="75" width="96" height="6"/></g>` +
    boat(140, 88, '#fff', '#6a5acd', 0.62),
  july4:
    burst(48, 32, 24, '#ff6a5c') +
    burst(112, 26, 20, '#ffe08a') +
    burst(82, 48, 13, '#8fb8ff') +
    boat(84, 90, '#fdf8ee', '#2b4a9c', 0.62),
  halloween: `<circle cx="126" cy="26" r="14" fill="#ffc46a"/><g transform="translate(66 62)"><ellipse rx="34" ry="27" fill="#ee7f26"/><ellipse rx="15" ry="27" fill="#ff9640"/><path d="M0-26Q2-38 10-38" stroke="#4e6b2c" stroke-width="6" fill="none"/><path d="M-19-3L-6-3L-12-14zM19-3L6-3L12-14zM-20 5Q0 14 20 5Q12 20 0 20Q-12 20-20 5z" fill="#2c1c2e"/></g><path d="M124 92V66a11 11 0 0 1 22 0V92l-5.500-5-5.500 5-5.500-5z" fill="#dffff0"/><circle cx="131" cy="66" r="2" fill="#22222c"/><circle cx="139" cy="66" r="2" fill="#22222c"/>`,
  holiday:
    `<path d="M44 84L60 52H52L64 30H58L70 12L82 30H76L88 52H80L96 84z" fill="#2c7a4c"/>${[
      [70, 11, '#ffe27a', 5],
      [64, 34, '#ff5a4c', 3],
      [76, 44, '#7cc4ff', 3],
      [62, 58, '#ffe27a', 3],
      [78, 66, '#ff5a4c', 3],
      [58, 76, '#7cf09a', 3],
    ]
      .map(([x, y, c, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`)
      .join('')}` +
    boat(126, 86, '#fff', '#d23b38', 0.7) +
    [
      [20, 20],
      [36, 48],
      [100, 16],
      [146, 30],
      [112, 40],
      [24, 70],
      [150, 12],
      [48, 14],
    ]
      .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2" fill="#fff"/>`)
      .join(''),
  newyear:
    burst(118, 28, 24, '#ffd45c') +
    burst(146, 54, 12, '#ff8ab6') +
    `<g fill="#f4eee0"><path d="M50 34H66L61 58L68 90H48L55 58z"/><ellipse cx="58" cy="32" rx="22" ry="5"/><path d="M57 10h2v18h-2z"/></g><ellipse cx="58" cy="28" rx="13" ry="4" fill="#f09a30"/>`,
};
const cardPicture = (n: Night) =>
  `<svg viewBox="0 0 160 100" aria-hidden="true"><defs><linearGradient id="g-${n.id}" x1="0" y1="1" x2="0" y2="0">${[0, 0.3, 0.65, 1].map((o, i) => `<stop offset="${o}" stop-color="${css(n.sky[i])}"/>`).join('')}</linearGradient></defs><rect width="160" height="86" fill="url(#g-${n.id})"/>${ART[n.id]}<path d="M0 84q10-5 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0V100H0z" fill="${css(n.deep[1])}"/></svg>`;

/** Fills the sheet that picks a race night. Both pages have one. Returns what marks the night that is picked now. */
export function createNightCards(pick: (id: NightId) => void) {
  const cards = Object.values(NIGHTS).map(n => {
    const b = document.createElement('button');
    const s = document.createElement('span');
    const h = document.createElement('b');
    const p = document.createElement('small');
    b.className = 'night';
    b.dataset.id = n.id;
    b.innerHTML = cardPicture(n);
    h.textContent = n.name;
    p.textContent = n.line;
    s.append(h, p);
    if (onNow(n)) {
      const i = document.createElement('i');
      i.textContent = 'On now';
      b.append(i);
    }
    b.append(s);
    b.onclick = () => pick(n.id);
    $(n.group === 'theme' ? 'themes' : 'events').append(b);
    return { b, n };
  });
  return (id: NightId) => {
    for (const { b, n } of cards) b.setAttribute('aria-pressed', String(n.id === id));
  };
}

/** Fills a row of buttons that picks the level. Returns what marks the one that is picked now. */
export function createLevelButtons(id: string, pick: (level: Level) => void) {
  const all = Object.entries(LEVELS).map(([k, { name, about }]) => {
    const b = document.createElement('button');
    const level = k as Level;
    b.dataset.level = level;
    b.textContent = name;
    b.title = about;
    b.onclick = () => pick(level);
    return b;
  });
  $(id).append(...all);
  return (level: Level) => {
    for (const b of all) b.setAttribute('aria-pressed', String(b.dataset.level === level));
  };
}
