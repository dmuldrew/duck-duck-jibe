// What to tell the game when Cloudflare won't run a room or the leaderboards.

/** 'cap' when the day's free allowance is used up, or 'down' for anything else. Cloudflare doesn't document the wording, so this looks for the likely words. */
export const reason = (e: unknown): 'cap' | 'down' =>
  /free (tier|plan)|exceeded allowed|daily .*limit/i.test(e instanceof Error ? e.message : String(e)) ? 'cap' : 'down';
