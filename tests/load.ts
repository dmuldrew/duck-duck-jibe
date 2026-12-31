// Fills a local copy of the Cloudflare site with races and says how it coped. It isn't part of npm test.
//   npx vite build --mode cloudflare && npx wrangler dev
//   node tests/load.ts [races] [people in each] [seconds]
// Never point it at the real site: that would use up the day's allowance for everyone.
import { BEAT } from '../worker/room.ts';
import { SEATS } from '../src/wire.ts';
import type { ToPlayer, ToRoom } from '../src/wire.ts';

const [races = 20, people = SEATS, seconds = 40] = process.argv.slice(2).map(Number);
const SITE = `http://localhost:${process.env.PORT ?? 8787}`;
const wait = (ms: number) => new Promise(done => setTimeout(done, ms));
const letters = 'bcdfghjkmnpqrstvwxz';
/** A different code for each race, and different ones each time this is run. */
const from = Math.floor(Math.random() * 19 ** 5);
const codeOf = (i: number) =>
  Array.from({ length: 6 }, (_, k) => letters[Math.floor((from + i) / 19 ** k) % 19]).join('');

const gaps: number[] = [];
const seeds = new Map<string, number>();
let measuring = false;
let bytes = 0;
let updates = 0;
let sent = 0;
let refused = 0;
let dropped = 0;
let wrong = 0;

/** One player, who steers in slow curves and sends as often as the game does. Each race comes from its own network, as real ones would. */
function player(race: number, seat: number) {
  const code = codeOf(race);
  const ip = `10.${race >> 8}.${race & 255}.${seat + 1}`;
  const ws = new WebSocket(`${SITE.replace('http', 'ws')}/api/rooms/${code}`, {
    headers: { origin: SITE, 'cf-connecting-ip': ip },
  } as unknown as string[]);
  const p = { ws, here: 0, going: false, tick: 0, at: 0, first: 0, firstAt: 0, closing: false };
  const send = (m: ToRoom) => {
    if (ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify(m));
    if (measuring) sent++;
  };
  let timer: ReturnType<typeof setInterval>;
  ws.onopen = () =>
    send({ k: 'hi', name: `R${race}`, key: `${code}-${seat}`.padEnd(20, '-'), make: seat === 0, easy: true });
  ws.onmessage = e => {
    const m: ToPlayer = JSON.parse(e.data);
    if (m.k === 'no') refused++;
    if (m.k === 'room') p.here = m.crew.length;
    if (m.k === 'go') {
      if (m.names.some(n => n !== `R${race}`) || (seeds.get(code) ?? m.seed) !== m.seed) wrong++;
      seeds.set(code, m.seed);
      p.going = true;
      timer = setInterval(() => {
        const n = p.tick + 8;
        send({ k: 'in', n, i: [[n, Math.round(Math.sin(n / 200 + seat) * 50) / 100, 0.5, 2, 1]] });
      }, 50);
    }
    if (m.k === 's') {
      const now = performance.now();
      if (measuring) {
        gaps.push(now - p.at);
        bytes += e.data.length;
        updates++;
        p.first ||= m.n;
        p.firstAt ||= now;
      }
      p.tick = m.n;
      p.at = now;
    }
  };
  ws.onclose = () => {
    clearInterval(timer);
    if (!p.closing) dropped++;
  };
  ws.onerror = () => {};
  return { ...p, p, send };
}

const all: ReturnType<typeof player>[][] = [];
for (let r = 0; r < races; r++) {
  const crew = [player(r, 0)];
  all.push(crew);
  await wait(15);
}
await wait(1000);
for (const [r, crew] of all.entries()) {
  for (let s = 1; s < people; s++) crew.push(player(r, s));
  await wait(15);
}
await wait(2000);
for (const [host] of all) host.send({ k: 'go' });
await wait(3000);
measuring = true;
const t0 = performance.now();
await wait(seconds * 1000);
measuring = false;
const took = (performance.now() - t0) / 1000;
const everyone = all.flat();
const pace = everyone.filter(q => q.p.first).map(q => (q.p.tick - q.p.first) / 0.06 / (q.p.at - q.p.firstAt));
gaps.sort((a, b) => a - b);
const at = (share: number) => +(gaps[Math.floor(gaps.length * share)] ?? NaN).toFixed(0);
console.log(
  JSON.stringify(
    {
      races,
      people,
      started: `${everyone.filter(q => q.p.going).length} of ${races * people} players`,
      refused,
      dropped,
      wrong,
      differentRaces: new Set(seeds.values()).size,
      updateEveryMs: { goal: Math.round(BEAT), middle: at(0.5), p95: at(0.95), p99: at(0.99), worst: at(0.99999) },
      slowestRacePace: +Math.min(...pace).toFixed(3), // 1 = real time
      sentPerPlayerPerSecond: +(sent / everyone.length / took).toFixed(1),
      kbPerPlayerPerSecond: +(bytes / 1024 / everyone.length / took).toFixed(1),
      updates,
    },
    null,
    1,
  ),
);
for (const q of everyone) {
  q.p.closing = true;
  q.send({ k: 'bye' });
}
await wait(500);
process.exit(0);
