// The Cloudflare site. Cloudflare serves the game's files itself and only asks this when nothing matches, which is how the leaderboards and the races with friends are reached.
import { DurableObject } from 'cloudflare:workers';
import type { Context, State } from 'cloudflare:workers';
import type { ToPlayer } from '../src/wire.ts';
import { createDoor, createTally } from './door.ts';
import { BEAT, createRoom } from './room.ts';
import { reason } from './refuse.ts';
import { createScores } from './scores.ts';

const IP = 'cf-connecting-ip';
const mayCall = createTally();

/** One small server with its own database. Every pull request preview gets a separate one, so test scores never reach the real boards. */
export class Leaderboard extends DurableObject {
  handle;
  constructor(state: State, env: unknown) {
    super(state, env);
    this.handle = createScores(state.storage.sql);
  }
  fetch(request: Request) {
    return this.handle(request);
  }
}

/** Counts how long each network's rooms have run today, so that nobody can use up the allowance for everyone. Its address arrives in the same header that Cloudflare sets. */
export class Door extends DurableObject {
  take;
  constructor(state: State, env: unknown) {
    super(state, env);
    this.take = createDoor(state.storage.sql);
  }
  async fetch(request: Request) {
    return Response.json(await this.take(request.headers.get(IP) ?? ''));
  }
}

/** One race between friends. It lives in memory only, and is forgotten when everyone has left. */
export class Room extends DurableObject {
  room;
  timer: ReturnType<typeof setInterval> | null = null;
  constructor(state: State, env: unknown) {
    super(state, env);
    this.room = createRoom(Math.random, async who => {
      const door = state.exports.Door.getByName('main');
      return (await door.fetch(new Request('https://door/', { headers: { [IP]: who } }))).json();
    });
  }
  /** Keeps the room going until everyone has left. */
  run() {
    this.timer ??= setInterval(() => {
      if (this.room.beat(Date.now())) return;
      clearInterval(this.timer!);
      this.timer = null;
    }, BEAT);
  }
  fetch(request: Request) {
    const { 0: theirs, 1: ours } = new WebSocketPair();
    ours.accept();
    const line = this.room.join({
      send(text) {
        try {
          ours.send(text);
        } catch {
          // it has just closed
        }
      },
      close: () => ours.close(1000),
      from: request.headers.get(IP) ?? '',
    });
    setTimeout(() => {
      if (!line.met()) ours.close(1008);
    }, 5000);
    let second = 0;
    let count = 0;
    ours.addEventListener('message', e => {
      const now = Date.now();
      if (Math.floor(now / 1000) !== second) {
        second = Math.floor(now / 1000);
        count = 0;
      }
      if (++count > 90) return ours.close(1008); // the game sends about 20 a second
      if (typeof e.data !== 'string') return;
      line.hear(e.data, now);
      if (line.met()) this.run(); // not before, or the room could stop while a slow phone is still saying hi
    });
    for (const k of ['close', 'error'] as const) ours.addEventListener(k, () => line.gone(Date.now()));
    return new Response(null, { status: 101, webSocket: theirs } as ResponseInit);
  }
}

/** A refused connection can't say why to a web page, so this connects just long enough to tell it. */
function turnAway(e: unknown) {
  console.error('No room:', e); // Cloudflare's own words, for its logs
  const { 0: theirs, 1: ours } = new WebSocketPair();
  ours.accept();
  ours.send(JSON.stringify({ k: 'no', why: reason(e) } satisfies ToPlayer));
  ours.close(1000);
  return new Response(null, { status: 101, webSocket: theirs } as ResponseInit);
}

export default {
  async fetch(request: Request, _env: unknown, ctx: Context) {
    const url = new URL(request.url);
    const [, code] = /^\/api\/rooms\/([a-z]{6})$/.exec(url.pathname) ?? [];
    if (code) {
      if (request.headers.get('upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      if (request.headers.get('origin') !== url.origin) return new Response('Wrong site', { status: 403 });
      if (!mayCall(request.headers.get(IP) ?? '')) return new Response('Too many connections', { status: 429 });
      try {
        return await ctx.exports.Room.getByName(code).fetch(request);
      } catch (e) {
        return turnAway(e);
      }
    }
    if (!url.pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    try {
      return await ctx.exports.Leaderboard.getByName('main').fetch(request);
    } catch (e) {
      console.error('No leaderboards:', e);
      return Response.json({ error: reason(e) }, { status: 503, headers: { 'cache-control': 'no-store' } });
    }
  },
};
