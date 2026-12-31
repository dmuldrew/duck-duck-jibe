# Contributing

Thanks for helping the ducks. The [README](README.md) says how to run the game and where things are.

## Who owns your work

You do. You keep the copyright in everything you add, and can use it anywhere else you like.

By opening a pull request, you agree that:

- Your work is shared with everyone, including Daniel Muldrew (@dmuldrew), under the same [noncommercial licenses](LICENSE.md) as the rest of the game. Nobody can use it commercially without asking you.
- You made the work, or have the right to share it this way. If any of it came from somewhere else, say where and under what license.

## Before you open a pull request

- Read [`AGENTS.md`](AGENTS.md). It covers the feel of the game, how the code is laid out and what to check, for people as well as AI agents.
- Run `npm run format`, `npm run check`, `npm test` and `npm run test:browser`. The [README](README.md#run-it) says how to set them up.
- If you change a rule, add a test for it in `tests/`.

## After you open it

- GitHub runs the same checks and tests by itself. Fix anything that fails.
- Once Cloudflare is connected, branches in this repository also get a link to play your version, posted on the pull request. Pull requests from forks may not get one, so add a screenshot of anything people can see.
- Daniel reviews and merges. Merging publishes the game straight away.
