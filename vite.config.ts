import { execFileSync } from 'node:child_process';
import { defineConfig } from 'vite';
import type { Plugin } from 'vite';

// `npx vite build --mode claude` makes the version that runs as a Claude artifact: the same game, plus Claude's comment and share buttons.
/** What people see when they search for the game in Claude. */
const ABOUT = `<meta name="claude:search" content="A 3D sailing race game on Seattle's Lake Union at sunset, ringed by the city skyline. The player steers one sailboat against five computer boats, rounds buoys twice, and owes two full spins and an apology for startling a duck. Downwind, a spinnaker adds speed. Strong gusts knock the boat flat unless the player eases the sail. Paddle boarders and a float plane share the lake, and help explains who has right of way. Beers picked up on the lake bribe the race committee to skip spins. Leaderboards keep the fastest races and the most outrageous ones. Fowl Play is a three-minute free sail with no rules or spins, just points for mischief. Steer by touch or keys. Pick a race night: Tropical, Pirate, Toga, Fourth of July, Halloween, Holiday lights or New Year's Eve, each with costumes, scenery, music and a surprise on the water.">`;

const forClaude: Plugin = {
  name: 'claude-buttons',
  transformIndexHtml: html =>
    html
      .replace(
        /(<div id="menu"[^>]*>)/,
        '$1<div id="share"><claude-comment></claude-comment><claude-share></claude-share></div>',
      )
      .replace(
        '</head>',
        `${ABOUT}<style>#share{position:fixed;top:var(--pad);right:var(--pad);display:flex;gap:6px;--claude-color:var(--cream);--claude-background:#17303a99}</style></head>`,
      ),
};

// The Cloudflare site has shared leaderboards and races with friends. These tags tell the game where they are; without them, scores stay on the player's device and friends can't join.
const forCloudflare: Plugin = {
  name: 'cloudflare-site',
  transformIndexHtml: html =>
    html.replace(
      '</head>',
      '<meta name="duck-scores" content="/api/runs"><meta name="duck-rooms" content="/api/rooms"></head>',
    ),
};

/** The day and code of the last change, so that players can tell which version they have. */
const version = () => {
  try {
    return execFileSync('git', ['log', '-1', '--format=%cs (%h)'], { encoding: 'utf8' }).trim();
  } catch {
    return 'Unknown'; // built from a download, without its history
  }
};

// WORKERS_CI is set while Cloudflare builds the site. `npx vite build --mode cloudflare` makes the same version anywhere else.
const cloudflare = (mode: string) => mode === 'cloudflare' || (mode !== 'claude' && !!process.env.WORKERS_CI);
export default defineConfig(({ mode }) => ({
  define: { __VERSION__: JSON.stringify(version()) },
  base: './', // relative links, so the build works in any folder: itch.io, a preview or your own site
  build: {
    chunkSizeWarningLimit: 4000, // the 3D engine is one big file
    // Only the Cloudflare site has races to watch, so only that one gets the page that shows them
    ...(cloudflare(mode) ? { rolldownOptions: { input: ['index.html', 'watch.html'] } } : {}),
  },
  plugins: mode === 'claude' ? [forClaude] : cloudflare(mode) ? [forCloudflare] : [],
}));
