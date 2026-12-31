// Keeps one person from using up the whole site's allowance on Cloudflare: counts how long the rooms opened from each network have run today.
// Nothing here is Cloudflare's own, so the tests can run it.
import type { Sql } from './scores.ts';

/** Rooms are paid for in blocks this long, in milliseconds, starting when they open. */
export const BLOCK = 5 * 60_000;
/** Blocks a day for one network: six hours of open rooms. Everybody at a party shares it, and only the room counts, not the people in it. */
export const BLOCKS = 72;
/** Connections a minute from one network. Eight players and a TV on a bad connection stay well below it. */
export const CALLS = 100;

const DAY = 86_400_000;

/** The part of an address that a whole home shares. An IPv6 home has endless addresses, but they all start the same. */
export function network(ip: string) {
  if (!ip.includes(':')) return ip;
  const [head, tail] = ip.split('::').map(half => half.split(':').filter(Boolean));
  const all = tail ? [...head, ...Array<string>(Math.max(0, 8 - head.length - tail.length)).fill('0'), ...tail] : head;
  const four = all.slice(0, 4).map(part => parseInt(part, 16) || 0);
  four[3] &= 0xff00; // providers give a home 256 of these
  return four.map(n => n.toString(16)).join(':');
}

export function createDoor(sql: Sql) {
  // Networks are scrambled with a new secret each day, and yesterday's are deleted, so no address is ever stored.
  sql.exec('CREATE TABLE IF NOT EXISTS days (day INTEGER PRIMARY KEY, salt TEXT NOT NULL)');
  sql.exec('CREATE TABLE IF NOT EXISTS used (who TEXT PRIMARY KEY, blocks INTEGER NOT NULL)');

  /** Takes one block for whoever opened a room. False when they have none left until midnight UTC, when Cloudflare's own allowance starts again. */
  return async function take(ip: string, now = Date.now()): Promise<boolean> {
    const day = Math.floor(now / DAY);
    let [today] = sql.exec('SELECT salt FROM days WHERE day = ?', day).toArray();
    if (!today) {
      today = { salt: crypto.randomUUID() };
      sql.exec('DELETE FROM days');
      sql.exec('DELETE FROM used');
      sql.exec('INSERT INTO days (day, salt) VALUES (?, ?)', day, today.salt as string);
    }
    const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${today.salt} ${network(ip)}`));
    const who = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    const [old] = sql.exec('SELECT blocks FROM used WHERE who = ?', who).toArray();
    if (old && (old.blocks as number) >= BLOCKS) return false;
    sql.exec('INSERT INTO used (who, blocks) VALUES (?, 1) ON CONFLICT (who) DO UPDATE SET blocks = blocks + 1', who);
    return true;
  };
}

/** Counts connections in memory. False when a network has made too many this minute. */
export function createTally() {
  let calls = new Map<string, number>();
  let minute = 0;
  return (ip: string, now = Date.now()) => {
    if (Math.floor(now / 60_000) !== minute) {
      minute = Math.floor(now / 60_000);
      calls = new Map();
    }
    const who = network(ip);
    const n = (calls.get(who) ?? 0) + 1;
    calls.set(who, n);
    return n <= CALLS;
  };
}
