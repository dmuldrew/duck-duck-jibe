// The shared leaderboards: checks each score that comes in, keeps the best and hands them out.
// Nothing here is Cloudflare's own, so the tests can run it.
import { NIGHTS } from '../src/nights.ts';

/** The part of Cloudflare's database that is used here. */
export interface Sql {
  exec(query: string, ...values: (string | number)[]): { toArray(): Record<string, unknown>[] };
}

const SHOWN = 10; // on each board
const KEPT = 100;
const WRITES = 12; // a minute from one address
const BOARDS = [
  'free = 0 AND easy = 1 ORDER BY time, at',
  'free = 0 AND easy = 0 ORDER BY time, at',
  'pts > 0 ORDER BY pts DESC, at',
];

const reply = (status: number, body: unknown) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
const between = (v: unknown, a: number, b: number): v is number => typeof v === 'number' && v >= a && v <= b;

/** The score if it could be real, or null. The game runs on the player's device, so a careful cheat still gets through. */
function check(r: any) {
  if (!r || typeof r !== 'object') return null;
  const name = String(r.name ?? '')
    .replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '')
    .trim()
    .slice(0, 16);
  const ok =
    typeof r.key === 'string' &&
    /^[0-9a-f]{32}$/.test(r.key) &&
    typeof r.easy === 'boolean' &&
    typeof r.free === 'boolean' &&
    between(r.time, r.free ? 180 : 100, 7200) && // even a perfect race takes longer than 100 seconds
    Number.isInteger(r.place) &&
    between(r.place, 1, 6) &&
    Number.isInteger(r.pts) &&
    between(r.pts, -1000, 1000) &&
    typeof r.why === 'string' &&
    /^(\d{1,3} [a-z ]{3,30}(, \d{1,3} [a-z ]{3,30}){0,2})?$/i.test(r.why) && // "2 crashes, 1 swiped beer"
    typeof r.night === 'string' &&
    Object.hasOwn(NIGHTS, r.night);
  return ok ? { ...r, name: name || 'Sailor' } : null;
}

export function createScores(sql: Sql) {
  sql.exec(`CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY, key TEXT NOT NULL, name TEXT NOT NULL, time REAL NOT NULL, place INTEGER NOT NULL,
    easy INTEGER NOT NULL, pts INTEGER NOT NULL, why TEXT NOT NULL, night TEXT NOT NULL, free INTEGER NOT NULL, at INTEGER NOT NULL
  )`);
  const best = (what: string, n: number) =>
    BOARDS.map(b => `SELECT * FROM (SELECT ${what} FROM runs WHERE ${b} LIMIT ${n})`).join(' UNION ');
  // Who has written lately. Only in memory, so addresses are never stored.
  let recent = new Map<string, number>();
  let minute = 0;

  return async function handle(request: Request, now = Date.now()): Promise<Response> {
    const url = new URL(request.url);
    const [, id] = /^\/api\/runs(?:\/([a-z0-9]{8,24}))?$/.exec(url.pathname) ?? [null, null];
    if (id === null) return reply(404, { error: 'not found' });
    if (request.method === 'GET' && !id) {
      const rows = sql.exec(best('id, name, time, place, easy, pts, why, night, free, at', SHOWN)).toArray();
      return reply(
        200,
        rows.map(r => ({ ...r, easy: !!r.easy, free: !!r.free })),
      );
    }
    if (request.method !== 'PUT' || !id) return reply(405, { error: 'method not allowed' });
    const from = request.headers.get('origin');
    if (from && from !== url.origin) return reply(403, { error: 'wrong site' });
    if (Math.floor(now / 60_000) !== minute) {
      minute = Math.floor(now / 60_000);
      recent = new Map();
    }
    const who = request.headers.get('cf-connecting-ip') ?? '';
    recent.set(who, (recent.get(who) ?? 0) + 1);
    if (recent.get(who)! > WRITES) return reply(429, { error: 'too many scores' });
    if (Number(request.headers.get('content-length') ?? 0) > 2000) return reply(413, { error: 'too big' });
    const text = await request.text();
    if (text.length > 2000) return reply(413, { error: 'too big' });
    let run;
    try {
      run = check(JSON.parse(text));
    } catch {
      run = null;
    }
    if (!run) return reply(400, { error: 'not a score' });
    const [old] = sql.exec('SELECT key FROM runs WHERE id = ?', id).toArray();
    if (old) {
      // a saved score can't change, but whoever set it can fix their name
      if (old.key !== run.key) return reply(403, { error: 'not yours' });
      sql.exec('UPDATE runs SET name = ? WHERE id = ?', run.name, id);
      return reply(200, { ok: true });
    }
    sql.exec(
      'INSERT INTO runs (id, key, name, time, place, easy, pts, why, night, free, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ...[id, run.key, run.name, run.time, run.place, +run.easy, run.pts, run.why, run.night, +run.free, now],
    );
    sql.exec(`DELETE FROM runs WHERE id NOT IN (${best('id', KEPT)})`);
    return reply(200, { ok: true });
  };
}
