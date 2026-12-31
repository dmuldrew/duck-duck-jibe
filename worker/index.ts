// The Cloudflare site. Cloudflare serves the game's files itself and only asks this when nothing matches, which is how the leaderboards are reached.
import { DurableObject } from 'cloudflare:workers';
import type { Context, State } from 'cloudflare:workers';
import { createScores } from './scores.ts';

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

export default {
  fetch(request: Request, _env: unknown, ctx: Context) {
    if (!new URL(request.url).pathname.startsWith('/api/')) return new Response('Not found', { status: 404 });
    return ctx.exports.Leaderboard.getByName('main').fetch(request);
  },
};
