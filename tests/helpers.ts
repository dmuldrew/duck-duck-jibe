// Shared by the tests: ways to set up a moment on the lake.
import { DatabaseSync } from 'node:sqlite';
import { D, create } from '../src/sim.ts';
import type { Boat, EventType, Race, RaceOptions } from '../src/types.ts';
import { createDoor } from '../worker/door.ts';
import { createScores } from '../worker/scores.ts';
import type { Sql } from '../worker/scores.ts';

export const run = (S: Race, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) S.step(1 / 60);
};
export const happened = (S: Race, type: EventType) => S.events.filter(e => e.type === type).length;

/** Hands the player's boat to the computer, as the game does behind the menu. */
export const robot = (S: Race) => Object.assign(S.boats[0], { robot: true, tack: -1, lastTack: -99, stage: 0 });

/** A race under way with only you and one other boat. The ducks, boards, beer and plane are out of the way. */
export function quiet(opt: RaceOptions = {}) {
  const S = create({ seed: 1, ...opt });
  S.boats.splice(2);
  S.ducks.length = 0;
  S.beers.length = 0;
  S.plane.t = 1e9;
  S.puff.next = 1e9;
  for (const p of S.boarders) p.cool = 1e9;
  const [me, rival] = S.boats;
  put(rival, 0, 200, 0);
  run(S, (S.free ? 1 : 5) - S.t);
  Object.assign(me, { started: true });
  Object.assign(rival, { started: true, owe: 0, cool: 0 });
  S.events.length = 0;
  return { S, me, rival };
}

/** Puts a boat somewhere with a heading in degrees (0 = north, 90 = east) and a speed. The wind blows from about north. */
export const put = (b: Boat, x: number, z: number, heading: number, v = 0) =>
  Object.assign(b, { x, z, h: heading * D, v, rate: 0, rudder: 0, side: Math.sin(heading * D) >= 0 ? 1 : -1 });

/** An empty database of the kind that Cloudflare gives each small server. */
function database(): Sql {
  const db = new DatabaseSync(':memory:');
  return {
    exec(query, ...values) {
      const rows = db.prepare(query).all(...values);
      return { toArray: () => rows.map(r => ({ ...r })) };
    },
  };
}
/** The shared leaderboards, as the Cloudflare site runs them, with a database that lasts as long as the test. */
export const scores = () => createScores(database());

/** What counts each network's time, and a look at everything it has stored. */
export function door() {
  const sql = database();
  const list = (table: string) => sql.exec(`SELECT * FROM ${table}`).toArray();
  return { take: createDoor(sql), all: () => ({ days: list('days'), used: list('used') }) };
}
