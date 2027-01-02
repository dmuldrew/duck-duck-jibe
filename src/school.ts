// The how-to page: short lessons, taught by a duck with opinions.
import { $ } from './dom.ts';
import type { Level } from './levels.ts';

const C = '#fff4dc';
const Y = '#ffc933';
const R = '#f0503f';
const G = '#57d08f';
const O = '#ff8a3d';
const B = '#8fe6fb';
const K = '#17303a';
const boat = (x: number, y: number, deg: number, boom: number, c = C, s = 1) =>
  `<g transform="translate(${x} ${y}) rotate(${deg}) scale(${s})"><path d="M0-22C10-9 10 7 7 20H-7C-10 7-10-9 0-22z" fill="${c}" stroke="${K}" stroke-width="2"/><path d="M0-9Q${boom * 0.9} 0 ${boom} 15L0-9" fill="#fff" stroke="${K}" stroke-width="2" stroke-linejoin="round"/></g>`;
const buoy = (x: number, y: number, r = 9) =>
  `<ellipse cx="${x}" cy="${y + r * 0.7}" rx="${r * 1.7}" ry="${r * 0.5}" fill="#0002"/><circle cx="${x}" cy="${y}" r="${r}" fill="${O}" stroke="${C}" stroke-width="2.5"/>`;
const duck = (x: number, y: number, s: number, col = Y, beak = '#f0702c', flip = 1) =>
  `<g transform="translate(${x} ${y}) scale(${s * flip} ${s}) translate(-60 -60)"><path d="M24 66c4 20 20 27 38 27 21 0 36-12 37-32 0-4-5-5-8-2-7 7-16 7-23 4 7-5 10-11 10-18 0-12-9-20-20-20s-20 8-20 19c0 6 2 11 5 15-7 0-20-2-19 7z" fill="${col}"/><path d="M50 74c10 8 25 7 33-1-2 11-26 15-33 1z" fill="#0002"/><path d="M39 45c-8-3-16-1-20 5 6 4 14 5 21 2z" fill="${beak}"/><circle cx="51" cy="40" r="3.8" fill="${K}"/></g>`;
const line = (d: string, c = C, w = 4, dash = '') =>
  `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;
const tip = (x: number, y: number, deg: number, c = C) =>
  `<path d="M-9 7L0-8L9 7z" fill="${c}" transform="translate(${x} ${y}) rotate(${deg})"/>`;
const label = (x: number, y: number, t: string, c = C, at = 'middle') =>
  `<text x="${x}" y="${y}" fill="${c}" font-size="15" font-weight="800" text-anchor="${at}">${t}</text>`;
const wind = (x: number, y: number) =>
  line(`M${x} ${y}v26`, B, 5) + tip(x, y + 30, 180, B) + label(x + 14, y + 20, 'Wind', B, 'start');

// The wind dial, drawn like the one in the race: w = where the wind comes from, b = way to the buoy, s = sail angle, all in degrees from the bow
const dial = (x: number, y: number, r: number, w: number, b: number, s: number, word = '') => {
  const at = (d: number, k: number) =>
    `${(Math.sin((d * Math.PI) / 180) * r * k).toFixed(1)} ${(-Math.cos((d * Math.PI) / 180) * r * k).toFixed(1)}`;
  return `<g transform="translate(${x} ${y})"><circle r="${r}" fill="${K}"/><circle r="${r * 0.8}" fill="#24505d"/><path d="M0 0L${at(w - 38, 0.8)}A${r * 0.8} ${r * 0.8} 0 0 1 ${at(w + 38, 0.8)}z" fill="#c8402f"/><path d="M0 ${-r * 0.36}Q${r * 0.2} 0 ${r * 0.12} ${r * 0.4}H${-r * 0.12}Q${-r * 0.2} 0 0 ${-r * 0.36}z" fill="${C}"/><path d="M0 ${-r * 0.1}L${(Math.sin((s * Math.PI) / 180) * r * 0.46).toFixed(1)} ${(Math.cos((s * Math.PI) / 180) * r * 0.46 - r * 0.1).toFixed(1)}" stroke="${K}" stroke-width="${r * 0.06}" stroke-linecap="round"/><path transform="rotate(${w}) scale(${r})" d="M0-.4L-.17-.66H-.07V-.97H.07V-.66H.17z" fill="#6fdcf5" stroke="${K}" stroke-width=".03"/><path transform="rotate(${b}) scale(${r})" d="M0-.99L.17-.7H-.17z" fill="#ff7a2f" stroke="${C}" stroke-width=".035" stroke-linejoin="round"/>${word && `<rect x="${-r * 0.5}" y="${r * 0.5}" width="${r}" height="${r * 0.35}" rx="${r * 0.12}" fill="${word === 'Helps' ? G : '#e23d2e'}" stroke="${K}" stroke-width="2"/><text y="${r * 0.78}" fill="${word === 'Helps' ? K : '#fff'}" font-size="${r * 0.28}" font-weight="800" text-anchor="middle">${word}</text>`}</g>`;
};

/** The committee boat in the bribe lesson, with two officials asleep on it. */
const committee =
  `<path d="M196 170V106h104v64z" fill="${C}"/><path d="M186 108h124v-10H186z" fill="${Y}"/>` +
  label(248, 144, 'Race', K) +
  label(248, 160, 'committee', K) +
  [222, 262]
    .map(
      x =>
        `<circle cx="${x}" cy="74" r="14" fill="#e9b48c"/><path d="M${x - 16} 70a16 16 0 0 1 32 0z" fill="${K}"/><path d="M${x - 6} 81q6 5 12 0" stroke="${K}" stroke-width="2.5" fill="none" stroke-linecap="round"/><path d="M${x - 7} 75h4M${x + 3} 75h4" stroke="${K}" stroke-width="3" stroke-linecap="round"/>`,
    )
    .join('');

interface Page {
  h: string;
  p: string;
  q: string;
  a: string;
  /** What the kid friendly version says or draws instead. */
  kids?: Partial<Page>;
}
/** Each section is short and stands on its own, so a new player can read the first one and go racing. */
const sections = {
  play: [
    {
      h: 'Go round three buoys, twice',
      p: "Sail counterclockwise, keeping every orange buoy on your left. The orange pointer on your dial shows the way to the next one. If it's in the red, you can't sail straight there, so zigzag. First boat back over the line wins.",
      q: 'On your left. No, your other left.',
      a:
        `<g transform="translate(-66 0)">` +
        line('M176 150C246 142 256 60 176 26C120 6 66 40 84 84C96 112 128 146 176 150', C, 4, '2 11') +
        buoy(172, 50) +
        buoy(116, 74) +
        buoy(168, 122) +
        tip(231, 92, 4) +
        tip(90, 58, 200) +
        boat(214, 126, 38, -9) +
        label(172, 82, 'Buoys') +
        '</g>' +
        dial(254, 74, 50, 70, -45, -30) +
        label(254, 146, 'Next buoy', '#ffb27a') +
        label(254, 162, 'is that way', '#ffb27a'),
    },
    {
      h: 'Drag the tiller to steer',
      p: 'Drag the cream block at the bottom left towards the side you want to go, or press A and D or the arrow keys. Auto trim looks after the sail. Drag the water to look around, and tap "Reset view" to go back.',
      q: "A real tiller works backwards. We fixed that. You're welcome.",
      a:
        `<rect x="46" y="104" width="228" height="46" rx="14" fill="${K}"/>` +
        label(76, 132, 'Left') +
        label(244, 132, 'Right') +
        `<rect x="136" y="110" width="76" height="34" rx="10" fill="${C}"/>` +
        line('M104 127h14', Y, 5) +
        tip(124, 127, 90, Y) +
        line('M160 84C160 60 172 44 196 38', C, 4, '2 10') +
        tip(205, 36, 80) +
        boat(160, 70, 14, -10),
    },
    {
      h: 'Never startle a duck',
      p: "Give ducks and paddle boarders plenty of room. Scare a duck and you owe it an apology and two full spins. When the yellow lane's lights flash, get out: a float plane is coming.",
      kids: {
        p: "Give ducks and paddle boarders plenty of room. Scare a duck and you owe it an apology and a full spin. When the yellow lane's lights flash, get out: a float plane is coming.",
      },
      q: 'We remember faces. And boats.',
      a:
        `<circle cx="66" cy="96" r="50" fill="none" stroke="${R}" stroke-width="4"/>` +
        duck(64, 90, 0.7) +
        duck(96, 124, 0.26, '#e8c45a') +
        `<path d="M28 10h66a10 10 0 0 1 10 10v10a10 10 0 0 1-10 10H76l-6 9l-4-9H28a10 10 0 0 1-10-10V20a10 10 0 0 1 10-10z" fill="${C}"/>` +
        label(61, 30, 'Excuse me', K) +
        `<circle cx="168" cy="96" r="36" fill="none" stroke="#ffe9a8" stroke-width="4"/>` +
        `<rect x="156" y="66" width="16" height="60" rx="8" fill="#7ff0e4"/><circle cx="164" cy="96" r="8" fill="${K}"/>` +
        line('M170 90L188 116', C, 4) +
        line('M226 6V164M302 6V164', Y, 4, '12 9') +
        [30, 128]
          .flatMap(y => [226, 302].map(x => [x, y]))
          .map(
            ([x, y]) =>
              `<circle cx="${x}" cy="${y}" r="7" fill="${Y}"/><circle cx="${x}" cy="${y}" r="13" fill="${Y}44"/>`,
          )
          .join('') +
        `<path transform="translate(28 4)" d="M236 34L242 62L270 70V80L242 78L240 106L250 114V120H222V114L232 106L230 78L202 80V70L230 62z" fill="${C}" stroke="${K}" stroke-width="2"/>`,
    },
    {
      h: 'What the rings on the water mean',
      p: 'Red broken ring: keep clear of that boat. Green ring: that boat keeps clear of you. Red or pale yellow circle: ducks or paddle boarders, so stay out. Orange arrow: go round the buoy that way.',
      q: 'My ring is my personal space. It is not a target.',
      a:
        `<circle cx="44" cy="84" r="31" fill="none" stroke="${R}" stroke-width="4.5" stroke-dasharray="13 8"/>` +
        boat(44, 84, 30, -9, C, 0.9) +
        `<circle cx="122" cy="84" r="31" fill="none" stroke="${G}" stroke-width="4.5"/>` +
        boat(122, 84, -30, 9, C, 0.9) +
        `<circle cx="200" cy="84" r="31" fill="${R}33" stroke="${R}" stroke-width="4.5"/>` +
        duck(200, 82, 0.48) +
        buoy(274, 84) +
        line('M288 111A30 30 0 1 0 252 105', O, 7) +
        tip(256, 109, 135, O) +
        (
          [
            [44, 'Keep', 'clear'],
            [122, 'Avoids', 'you'],
            [200, 'Stay', 'out'],
            [274, 'Go round', 'this way'],
          ] as const
        )
          .map(([x, t, u]) => label(x, 137, t) + label(x, 154, u))
          .join(''),
    },
    {
      h: 'Crashed? Get clear, then spin',
      p: 'Both boats move apart first. Then whoever was in the wrong spins: once for a bump, twice for a proper crash. Auto spin does it for you.',
      kids: {
        p: 'Both boats move apart first. Then whoever was in the wrong does one spin. Auto spin does it for you.',
      },
      q: 'Afterwards, act natural. Everybody saw.',
      a:
        boat(44, 92, -40, -10, G) +
        line('M106 92H84', C, 4) +
        tip(80, 92, -90) +
        line('M126 92H148', C, 4) +
        tip(152, 92, 90) +
        label(112, 66, '1. Get clear') +
        line('M262 62A40 40 0 1 1 210 66', Y, 5) +
        tip(212, 60, 38, Y) +
        boat(234, 92, 30, -10, R) +
        label(222, 34, '2. Then spin'),
    },
    {
      h: 'Or you can just bribe the committee',
      p: 'Sail over a floating can to pick up a beer. Hand one over when you owe a spin and the committee forgets it. Two spins cost two beers. You can carry three.',
      q: "It doesn't work on ducks. We take bread, and we still tell everyone.",
      a:
        committee +
        line('M112 84C132 62 158 58 176 68', C, 4, '2 10') +
        tip(185, 74, 128) +
        `<g transform="translate(78 88) rotate(-10)"><path d="M-22-40L-16-49H16L22-40V38L16 46H-16L-22 38z" fill="${Y}" stroke="${C}" stroke-width="3" stroke-linejoin="round"/><path d="M-22-40H22" stroke="${C}" stroke-width="3"/><path d="M-22-20H22V20H-22z" fill="${R}"/><path d="M-7-49q7-8 14 0" fill="none" stroke="${C}" stroke-width="3"/></g>` +
        label(76, 93, 'Beer'),
      kids: {
        p: 'Sail over a floating basket to pick up fish and chips. When you owe a spin, a duck takes it to the committee in a toy sailboat, and the spin is forgotten. You can carry three baskets. If a seagull or another boat gets there first, you have to spin.',
        a:
          committee +
          line('M128 118H168', C, 4, '2 10') +
          tip(178, 118, 90) +
          // running before the wind, with the sail out to one side
          `<path d="M46 118H122L110 138H60z" fill="${R}" stroke="${C}" stroke-width="3" stroke-linejoin="round"/><path d="M78 118V44" stroke="${C}" stroke-width="4"/><path d="M74 48V108H36z" fill="${C}"/>` +
          `<g stroke="#b87414" stroke-width="1.5" fill="${Y}"><path d="M90 106L86 86l6-1 4 21zM98 106L98 82h6v24zM106 106L112 87l6 2-6 17z"/></g><path d="M86 104h32l-5 14H91z" fill="${C}" stroke="${R}" stroke-width="2"/>` +
          duck(62, 106, 0.3),
      },
    },
    {
      h: 'Throw bread at your problems',
      p: 'You get two slices in a race. Tap "Throw bread" to land one in front of the nearest boat ahead, or hold the button and drag to aim. On a deck, the ducks it brings slow that boat down. On the water, anyone who startles one owes two spins. That includes you.',
      kids: {
        p: 'You get two slices in a race. Tap "Throw bread" to land one in front of the nearest boat ahead, or hold the button and drag to aim. On a deck, the ducks it brings slow that boat down. On the water, anyone who startles one has to spin. That includes you.',
      },
      q: 'In real life, bring peas. Bread is bad for ducks. I am a professional.',
      a:
        boat(44, 60, 60, 14, R) +
        line('M74 52C110 20 164 24 180 74', C, 4, '2 10') +
        tip(182, 81, 170) +
        `<g transform="translate(178 116) rotate(-8)"><path d="M-20 22V-4C-32-10-28-28-12-28H12C28-28 32-10 20-4V22z" fill="#f6dfae" stroke="#9a5a22" stroke-width="5" stroke-linejoin="round"/></g>` +
        duck(150, 134, 0.36, Y, '#f0702c', -1) +
        duck(226, 126, 0.42) +
        duck(198, 156, 0.36) +
        boat(118, 84, 60, 14, G) +
        label(44, 104, 'You') +
        label(270, 104, 'Oh no'),
    },
  ],
  sail: [
    {
      h: 'Think of it like a car',
      p: "The sail is your gas pedal and the tiller is your steering wheel. A parked car won't turn, and a stopped boat hardly will. Trim the sail to get moving first, then steer.",
      q: 'There are no brakes. I checked. So did several docks.',
      a:
        `<g transform="translate(36 74)"><path d="M0-44V34" stroke="#7a5c46" stroke-width="4" stroke-linecap="round"/><path d="M4-42Q36-8 34 22H4z" fill="${Y}" stroke="${K}" stroke-width="2" stroke-linejoin="round"/><path d="M0 26H36" stroke="#7a5c46" stroke-width="4" stroke-linecap="round"/></g>` +
        label(80, 87, '=') +
        `<g transform="translate(121 76)"><path d="M-26 36H24M4 10L10 34" stroke="${K}" stroke-width="6" stroke-linecap="round"/><g transform="rotate(-25)"><path d="M-14 5H28" stroke="${K}" stroke-width="11" stroke-linecap="round"/><path d="M-14 5H28" stroke="${Y}" stroke-width="6" stroke-linecap="round"/><path d="M-22-1V-38H-4V-22C6-17 24-19 26-5V-1z" fill="${R}" stroke="${K}" stroke-width="2.5" stroke-linejoin="round"/><path d="M-22-3H26" stroke="${C}" stroke-width="4"/><path d="M0-19L-4-13M7-17L4-11" stroke="${C}" stroke-width="2.5" stroke-linecap="round"/></g></g>` +
        `<g transform="translate(196 78)"><path d="M-20 20C-22-6-14-28 0-42C14-28 22-6 20 20z" fill="${C}" stroke="${K}" stroke-width="2"/><path d="M0 22L-9-10" stroke="#7a5c46" stroke-width="6" stroke-linecap="round"/><path d="M0 22L5 38" stroke="${R}" stroke-width="7" stroke-linecap="round"/><circle cy="21" r="4" fill="${K}"/></g>` +
        label(231, 83, '=') +
        line('M203 24Q219 26 224 40', G, 4) +
        tip(226, 46, 166, G) +
        `<g transform="translate(276 84) rotate(28)"><circle r="28" fill="none" stroke="${K}" stroke-width="9"/><circle r="28" fill="none" stroke="${C}" stroke-width="4.5"/><path d="M-26 0H26M0 0V26" stroke="${C}" stroke-width="5.5"/><circle r="8" fill="${Y}" stroke="${K}" stroke-width="2"/></g>` +
        line('M160 26V128', '#fff4dc33', 2) +
        (
          [
            [80, 'Sail', 'makes it go'],
            [240, 'Tiller', 'points it'],
          ] as const
        )
          .map(([x, t, u]) => label(x, 138, t, Y) + label(x, 155, u))
          .join(''),
    },
    {
      h: 'Read the round wind dial',
      p: "Your boat always points up. The blue arrow blows in from where the wind is, and gets fatter in a gust. Red is where you can't sail. The dark line is your sail. It turns red when the trim is off.",
      q: 'It looks like a pizza. Do not steer into the red slice.',
      a:
        dial(160, 85, 74, -58, 102, 24) +
        line('M70 34H84L101 48', B, 2.5) +
        label(64, 39, 'Wind', B, 'end') +
        line('M78 92H112', '#ffb3a8', 2.5) +
        label(72, 88, "Can't", '#ffb3a8', 'end') +
        label(72, 105, 'sail here', '#ffb3a8', 'end') +
        line('M248 66H172', C, 2.5) +
        label(254, 71, 'Boat', C, 'start') +
        line('M248 100H229', O, 2.5) +
        label(254, 97, 'Next', '#ffb27a', 'start') +
        label(254, 114, 'buoy', '#ffb27a', 'start') +
        line('M248 138H190L176 113', C, 2.5) +
        label(254, 143, 'Sail', C, 'start'),
    },
    {
      h: 'Zigzag towards the wind',
      p: "You can't sail straight into the wind. Sail along the edge of the red wedge on your dial, then turn through the wind and do the same on the other side.",
      q: 'You will look lost. Look confident instead, and nobody will ask.',
      a:
        `<path d="M172 122L141 90A44 44 0 0 1 203 90z" fill="${R}"/>` +
        wind(28, 18) +
        buoy(176, 20) +
        line('M136 158L212 82L166 36', C, 4, '2 10') +
        boat(172, 122, 45, 9, C, 0.85) +
        label(224, 118, 'Zig') +
        label(150, 62, 'Zag', C, 'end') +
        label(118, 110, 'Not here', '#ffb3a8'),
    },
    {
      h: 'What is trim?',
      p: 'Trim is the angle you set your sail at to catch the wind. Get it right and the wind pushes you along. Get it wrong and you slow down. The best angle changes each time you turn, and auto trim looks after it for you.',
      q: 'Auto trim is for sailors holding a sandwich. I respect that.',
      a:
        wind(16, 12) +
        (
          [
            [90, 45, 12, 'Towards'],
            [168, 92, 44, 'Across'],
            [252, 180, 80, 'Away from'],
          ] as const
        )
          .map(
            ([x, h, t, n]) =>
              `<g transform="translate(${x} 62) rotate(${h}) scale(1.35)"><path d="M0-22C10-9 10 7 7 20H-7C-10 7-10-9 0-22z" fill="${C}" stroke="${K}" stroke-width="1.6"/><g transform="translate(0 -7) rotate(${-t})"><path d="M0 0Q8 13 0 27z" fill="${Y}" stroke="${K}" stroke-width="1.4" stroke-linejoin="round"/><path d="M0 0V28" stroke="#7a5c46" stroke-width="2.6" stroke-linecap="round"/></g><circle cy="-7" r="2.2" fill="${K}"/></g>` +
              label(x, 124, n) +
              label(x, 141, 'the wind'),
          )
          .join(''),
    },
    {
      h: 'Let it flap, then pull it in',
      p: 'To go slightly faster than auto trim, do it yourself. Let the sail out with W, up or the slider until it flaps, then pull it in with S or down just until it stops. The yellow mark shows the best spot.',
      q: 'A flapping sail is just a flag. Nobody has ever won a race with a flag.',
      a:
        wind(16, 12) +
        (
          [
            [106, 54, 'M0 0C8 5 8 10 1 14S-5 22 0 28', '1. Out until', 'it flaps', C],
            [232, 24, 'M0 0Q9 13 0 28z', '2. In until', 'it stops', Y],
          ] as const
        )
          .map(
            ([x, t, sail, l, m, c]) =>
              `<g transform="translate(${x} 66) rotate(70) scale(1.9)"><path d="M0-22C10-9 10 7 7 20H-7C-10 7-10-9 0-22z" fill="${C}" stroke="${K}" stroke-width="1.4"/><g transform="translate(0 -7) rotate(${-t})"><path d="M0 0V28" stroke="#7a5c46" stroke-width="2.2" stroke-linecap="round"/><path d="${sail}" fill="${c === Y ? Y : 'none'}" stroke="${K}" stroke-width="${c === Y ? 1.2 : 4.4}" stroke-linejoin="round" stroke-linecap="round"/>${c === Y ? '' : `<path d="${sail}" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/>`}</g><circle cy="-7" r="1.8" fill="${K}"/></g>` +
              label(x, 142, l, c) +
              label(x, 159, m, c),
          )
          .join(''),
    },
    {
      h: 'Ease the sail in a gust',
      p: 'Dark water and blue arrows mean a strong gust. Hold the "ease sail" button until it passes, or your boat gets knocked flat.',
      q: "Do nothing and you'll be swimming. I swim for a living. It's cold.",
      a:
        `<ellipse cx="112" cy="84" rx="104" ry="58" fill="#0f3440"/>` +
        [44, 74, 104].map(x => line(`M${x} 66l16 18l-16 18`, B, 8)).join('') +
        `<g transform="translate(196 116) rotate(52)"><path d="M-4 0V-92L36-14z" fill="#fff" stroke="${K}" stroke-width="2"/><path d="M-30-4H34C30 14 14 18-8 18C-22 18-28 8-30-4z" fill="${C}" stroke="${K}" stroke-width="2"/></g>` +
        line('M150 146q10-8 20 0t20 0t20 0t20 0', B, 4) +
        label(222, 28, 'Whoops'),
    },
    {
      h: 'Hoist the spinnaker downwind',
      p: 'With the wind behind you, tap "Hoist spinnaker" for a lot more speed. Drop it before the bottom buoy. Turn towards the wind with it up and it lands in the lake.',
      q: 'It has my face on it. Please keep my face out of the water.',
      a:
        `<defs><linearGradient id="kg" x1="0" y1=".2" x2="1" y2=".7"><stop offset="0" stop-color="#d98a12"/><stop offset=".38" stop-color="#ffc933"/><stop offset=".72" stop-color="#ffdc6b"/><stop offset="1" stop-color="#eda51f"/></linearGradient><linearGradient id="mg" x1="0" x2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#d9ccb4"/></linearGradient><linearGradient id="hg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff4dc"/><stop offset=".3" stop-color="#fff4dc"/><stop offset=".31" stop-color="#e23d2e"/><stop offset="1" stop-color="#a82a20"/></linearGradient><clipPath id="kc"><path d="M139 17C176 4 232 22 249 62C257 82 254 98 246 108C224 119 196 124 168 121C180 88 170 46 139 17z"/></clipPath></defs>` +
        `<ellipse cx="152" cy="153" rx="106" ry="9" fill="#0f3440" opacity=".45"/>` +
        line('M16 34H52', B, 5) +
        tip(58, 34, 90, B) +
        label(16, 22, 'Wind', B, 'start') +
        line('M139 104L245 107', '#7a5c46', 3) +
        `<path d="M137 14V132" stroke="#7a5c46" stroke-width="4" stroke-linecap="round"/><path d="M137 15L70 131M137 15L212 130" stroke="#fff4dc66" stroke-width="1"/>` +
        `<path d="M134 22C113 44 94 76 82 101C99 105 118 105 134 101z" fill="url(#mg)"/><path d="M121 37L134 40M108 56L134 61M97 75L134 80M88 90L134 94" stroke="#17303a33" stroke-width="1.2"/><path d="M136 103L79 103" stroke="#7a5c46" stroke-width="3.5" stroke-linecap="round"/>` +
        `<path d="M139 17C176 4 232 22 249 62C257 82 254 98 246 108C224 119 196 124 168 121C180 88 170 46 139 17z" fill="url(#kg)"/><g clip-path="url(#kc)"><path d="M139 17C186 24 208 70 193 124M139 17C202 14 232 62 221 122" stroke="#9c5f0a" stroke-opacity=".45" stroke-width="1.3" fill="none"/><path d="M158 40C186 34 214 30 236 40M172 72C200 74 230 70 256 64M174 100C202 104 232 100 256 90" stroke="#9c5f0a" stroke-opacity=".35" stroke-width="1.3" fill="none"/><path d="M165 124C196 126 230 120 250 106L252 97C228 110 200 114 170 112z" fill="#e23d2e" opacity=".9"/><path d="M139 17C172 40 184 84 168 124L160 124L136 17z" fill="#7a4300" opacity=".18"/><ellipse cx="200" cy="55" rx="8.5" ry="10.5" fill="${K}" transform="rotate(8 200 55)"/><ellipse cx="231" cy="57" rx="6.5" ry="10" fill="${K}" transform="rotate(14 231 57)"/><circle cx="203" cy="51" r="3" fill="#fff"/><circle cx="233" cy="53" r="2.5" fill="#fff"/><path d="M190 82C202 70 226 68 246 77C246 90 232 97 216 97C202 97 192 91 190 82z" fill="#f0702c"/><path d="M192 82C208 86 228 86 245 78" stroke="#a9430f" stroke-width="2" fill="none"/></g>` +
        line('M168 121L84 134', C, 1.4) +
        line('M246 108L206 133', C, 1.2) +
        `<path d="M66 130C108 135 170 135 220 126C212 142 200 152 184 153H86C74 152 68 143 66 130z" fill="url(#hg)"/><path d="M112 131L118 123H158L170 130z" fill="#fff4dc" stroke="#17303a44"/><path d="M124 126H134M140 126H150" stroke="#2b7383" stroke-width="3"/>` +
        `<path d="M83 131C81 117 99 117 99 131z" fill="${Y}"/><circle cx="91" cy="115" r="5.5" fill="#ecbc96"/><path d="M84 113a7 6 0 0 1 14 0l4 1z" fill="${C}"/>` +
        line('M212 147q10-7 22 0M40 151q12-6 24 0M56 157q14-6 28 0t28 0t28 0t28 0t28 0', '#dff6fb', 2.5),
    },
    {
      h: 'Wait, why is spinning the penalty?',
      p: 'Most sailboat races have no referee on the water. If you break a rule, you own up and turn a full circle. That takes you through the wind, which kills your speed, while everyone else sails past. Real racers do the same.',
      q: 'No whistle. No yellow card. Just you, going in a circle, thinking about it.',
      a:
        wind(16, 12) +
        `<circle cx="104" cy="82" r="42" fill="none" stroke="${Y}" stroke-width="5" stroke-dasharray="212 52" transform="rotate(-62 104 82)"/>` +
        tip(76, 51, 48, Y) +
        `<g transform="translate(104 82) scale(1.25)"><path d="M0-22C10-9 10 7 7 20H-7C-10 7-10-9 0-22z" fill="${R}" stroke="${K}" stroke-width="1.8"/><path d="M0-10C7-5 6-1 0 3S-6 11 0 17S5 24 1 28" fill="none" stroke="${K}" stroke-width="6" stroke-linecap="round"/><path d="M0-10C7-5 6-1 0 3S-6 11 0 17S5 24 1 28" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/></g>` +
        label(104, 154, 'You') +
        line('M190 92H284', C, 5, '2 10') +
        tip(294, 92, 90) +
        boat(222, 122, 90, 17, G, 0.9) +
        boat(254, 60, 90, 17, G, 0.9) +
        label(240, 154, 'Everyone else'),
    },
  ],
  advanced: [
    {
      h: 'Turn when the wind turns on you',
      p: 'The wind swings from side to side, so one side of your zigzag gets you up the course faster. When your dial says "Helps", you are on that side, so keep going. When it says "Hurts", the other side is better, so turn soon. Turning slows you down, so don\'t turn for every swing.',
      q: 'Bad wind is just good wind seen from the wrong side. Bread has no wrong side.',
      a:
        dial(78, 76, 58, -45, -57, 12, 'Hurts') +
        dial(242, 76, 58, 45, 33, -12, 'Helps') +
        line('M152 76H164', Y, 5) +
        tip(169, 76, 90, Y) +
        label(160, 58, 'Turn', Y) +
        label(78, 160, 'Buoy far left') +
        label(242, 160, 'Buoy closer'),
    },
    {
      h: 'Roll the boat as you turn',
      p: 'Turning through the wind costs speed. To win some back, start gently, then steer hard when your tiller turns green. Your crew rocks the boat, the sail fans the air and you glide out faster. With keys, let go for a moment, then press again.',
      q: 'It looks like the whole crew saw a spider. It is called technique.',
      a:
        wind(28, 18) +
        line('M124 144L150 118Q172 94 158 66L128 32', C, 4, '2 10') +
        boat(122, 146, 45, 9, C, 0.85) +
        boat(166, 88, 0, 0, Y, 1.1) +
        boat(126, 30, -45, -9, C, 0.85) +
        line('M143 76Q136 90 143 104M134 72Q125 90 134 108M189 76Q196 90 189 104M198 72Q207 90 198 108', Y, 4) +
        label(216, 95, 'Now hard!', Y, 'start') +
        label(148, 158, 'Start gently', C, 'start') +
        label(150, 28, 'Glide out', C, 'start'),
    },
    {
      h: 'Steal their wind',
      p: 'Your sails use up the wind, so the water just downwind of you goes calm. Put that pale patch over another boat and it slows down. If someone does it to you, turn until you are out of it.',
      q: 'It is completely legal. That is the part I respect.',
      a:
        wind(16, 12) +
        `<defs><linearGradient id="lg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#dff6fb" stop-opacity=".6"/><stop offset="1" stop-color="#dff6fb" stop-opacity=".05"/></linearGradient></defs><path d="M114 46H166L180 166H100z" fill="url(#lg)"/>` +
        boat(140, 42, 90, 17, G) +
        boat(140, 112, 90, 17, R) +
        label(184, 38, 'You', C, 'start') +
        label(190, 108, 'Slow, and', C, 'start') +
        label(190, 125, 'wondering why', C, 'start'),
    },
    {
      h: 'Shake off a rival',
      p: 'On the way up to the top buoy, a boat ahead may sit upwind of you, block your wind and copy your turns. To fool it, point up into the wind as if to turn, then turn back. It will turn without you. Two quick turns in a row work too.',
      q: 'I tell people I am going left for bread. Then I go right, where the bread is.',
      a:
        wind(12, 18) +
        `<g transform="translate(8 -5)">` +
        line('M146 150L176 120Q184 108 180 98', C, 4, '2 10') +
        line('M192 88L222 58', C, 4, '2 10') +
        tip(227, 53, 45, C) +
        line('M146 92L170 68Q178 52 162 40L142 24', R, 4, '2 10') +
        tip(137, 20, -50, R) +
        boat(144, 152, 45, 9, C, 0.85) +
        boat(180, 98, 8, 0, Y, 0.85) +
        boat(144, 94, 45, 9, R, 0.85) +
        label(198, 104, 'Fake a turn', Y, 'start') +
        label(222, 74, 'Clean wind', C, 'start') +
        label(128, 30, 'Fooled', C, 'end') +
        label(128, 156, 'You', C, 'end') +
        label(128, 98, 'Rival', C, 'end') +
        '</g>',
    },
    {
      h: 'Get to the buoy on the inside',
      p: 'Everyone passes the buoys on their left. Be nearer the buoy than the boat beside you when the first of you gets close, and it has to leave you room to turn. If you are on the outside or behind, you leave the room. Cutting in late does not count.',
      q: 'Same rule as bread. Get there first, on the inside, and look entitled.',
      a:
        wind(16, 12) +
        line('M134 66C164 90 180 122 208 116S238 84 240 48', G, 4, '2 10') +
        tip(240, 42, 2, G) +
        line('M112 124C150 150 190 164 226 150S276 92 278 62', R, 4, '2 10') +
        tip(278, 56, 2, R) +
        buoy(204, 74, 11) +
        boat(122, 56, 125, 12, G) +
        boat(96, 110, 125, 12, R) +
        label(150, 38, 'Inside') +
        label(48, 146, 'Outside'),
    },
  ],
} satisfies Record<string, Page[]>;
type Section = keyof typeof sections;
const names = Object.keys(sections) as Section[];

/** level says what to teach: the kid friendly one has fish and chips, and the advanced lessons only work in races on the Advanced level. */
export const createSchool = (el: HTMLElement, done: (from: string, finished: boolean) => void, level: () => Level) => {
  let at = 0;
  let from = 'menu';
  let section: Section = 'play';
  const raceable = () => section !== 'advanced' || level() === 'advanced';
  const draw = () => {
    const list: Page[] = sections[section];
    const g = { ...list[at], ...(level() === 'kids' ? list[at].kids : {}) };
    $('sart').innerHTML =
      `<rect width="320" height="170" fill="#2b7383"/>${line('M18 152q8-6 16 0t16 0M250 16q8-6 16 0t16 0M286 154q8-6 16 0', '#fff4dc33', 3)}${g.a}`;
    $('sh').textContent = g.h;
    $('sp').textContent = g.p;
    $('sq').textContent = g.q;
    $('scount').textContent = `${at + 1} of ${list.length}`;
    $('sback').textContent = at ? 'Back' : 'Close';
    $('snext').textContent = at < list.length - 1 ? 'Next' : from === 'menu' && raceable() ? 'Start race' : 'Done';
    $('sneed').hidden = raceable();
    for (const n of names) $(`s-${n}`).setAttribute('aria-pressed', String(n === section));
    el.scrollTop = 0;
  };
  const open = (to: Section, page = 0) => {
    section = to;
    at = page;
    draw();
  };
  const go = (d: number) => {
    if (at + d < 0) done(from, false);
    else if (at + d < sections[section].length) open(section, at + d);
    else done(from, raceable()); // the advanced lessons don't lead into a race where they wouldn't work
  };
  for (const n of names) $(`s-${n}`).onclick = () => open(n);
  $('sduck').innerHTML = duck(60, 60, 1);
  $('sback').onclick = () => go(-1);
  $('snext').onclick = () => go(1);
  $('sclose').onclick = () => done(from, false);
  addEventListener('keydown', e => {
    if (el.hidden) return;
    if (e.key === 'ArrowRight') go(1);
    else if (e.key === 'ArrowLeft') {
      if (at) go(-1);
    } else if (e.key === 'Escape') done(from, false);
  });
  return (f: string) => {
    from = f;
    open('play');
  };
};
