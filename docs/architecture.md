# How the game fits together

A tour of the whole game, for anyone about to change it. The [README](../README.md#where-things-are) lists every file, [`AGENTS.md`](../AGENTS.md) has the design rules, and [`multiplayer.md`](multiplayer.md) covers playing with friends in detail.

The one idea behind it all: **what happens in the race doesn't depend on the screen.** `src/sim.ts` holds the race and its rules, with no drawing, sound or web page in it. Everything else steers it, or watches it. That's why the same race can run on a phone, on a server and in a test.

## One race

![Your steering goes to the lake, which moves on in 60 small steps a second. The lake's positions become the picture, and what happened on it becomes words, sound and scores.](pictures/solo-race.svg)

- **Steering.** `main.ts` reads touch, mouse and keys, `pad.ts` reads game controllers, and `tilt.ts` turns the lean of a phone into steering and its tip into sail. They only set what your hands are doing, such as the tiller and the sail.
- **The lake.** `sim.ts` moves everything on by 1/60 of a second at a time: wind, boats, ducks, planes, penalties and the computer sailors. `nights.ts` adds the visitor that each race night brings. The same seed always gives the same race.
- **The picture.** `scene.ts` looks at where everything is and draws it with [PlayCanvas](https://playcanvas.com). It never changes the race.
- **Words and sound.** When something happens, `sim.ts` adds an event to a list, such as `duck`, `bump` or `finish`. `main.ts` turns each one into a message, a sound and points. `effects.ts` has the short sounds, `music.ts` the tunes, `ambience.ts` the lake and `quack.ts` the ducks.
- **Scores.** `board.ts` keeps them on your device. On the main site, `cloud.ts` also sends the good ones to the shared leaderboards in `worker/scores.ts`. The game carries on without those if they can't be reached. `deeds.ts` has the black duck points, and `awards.ts` the silly awards for Kid friendly races.

Fowl Play is the same lake with a clock and without the penalties. `levels.ts` names the three levels, which change some of the rules, and `aim.ts` moves the ring that aims bread.

### Every time the screen updates

```mermaid
flowchart LR
  A["Read the<br/>controls"] --> B["Move the lake on<br/>in 1/60 second steps,<br/>until it catches up"]
  B --> C["Turn each event<br/>into words, sound<br/>and points"]
  C --> D["Draw<br/>the lake"]
  D --> E["Update the<br/>instruments"]
```

A fast screen may draw twice between steps, and a slow one may take several steps before it draws. Boats sail at the same speed on both. This loop is near the end of `main.ts`.

## Who draws what

![The lake at sunset, with a label on each part that names the file it comes from.](pictures/who-draws-what.svg)

There are no image or model files in the game. `solid.ts` makes boxes, cones, balls and tubes, and everything on the lake is built from those. Shapes that don't move are joined together, so they are quick to draw.

`lakeunion.ts` holds the hills, buildings and trees around the lake, made from map data. `looks.ts` shapes the crews, paddle boarders and animals, and `dress.ts` has their costumes, the scenery and the visitors for each race night.

## The same rules, alone or with friends

![A yellow badge marks each copy of sim.ts: one on your own device when you play alone, and with friends one on the server and one on each device and TV.](pictures/same-rules.svg)

On your own, your device runs the whole race and no server is involved.

With friends, a room on Cloudflare runs the true race, using the very same `sim.ts`. Devices send their steering and get back what changed on the lake. Each one also runs its own copy, so your boat answers at once instead of waiting for the server. If the two disagree, the server wins and your boat slides to the right place.

![Three frames: your boat turns at once, the server's answer puts it in a slightly different place, and your boat slides over to it.](pictures/guess-then-correct.svg)

The gap in the picture is drawn much bigger than it usually is. The server's answer is also a moment old by the time it arrives, so `sync.ts` goes back to that moment and replays your steering since, then slides any difference away.

So a change to the rules changes them for everyone at once. Anything new that changes during a race also has to be listed in `wire.ts`, or friends won't see it.

### A party at home

![Three people with phones and one with a Joy-Con face a TV split four ways. Steering goes to the room on Cloudflare, and the lake comes back to the phones and the TV.](pictures/party-at-home.svg)

Up to four people can play. Each phone talks straight to the room, not to the TV. A Joy-Con or another controller pairs with the TV's computer, which sends its steering to the room like any other player's. The phones stay quiet, and the TV makes the sound.

[`multiplayer.md`](multiplayer.md) has the rest: joining, TVs, phones as controllers, and what happens when somebody drops out.

## How a change goes live

![A boat sails past three buoys, a branch, a pull request and Daniel's yes, then the route splits to the main site and itch.io.](pictures/going-live.svg)

1. **A branch.** Cloudflare builds every branch that is pushed here and gives it a preview link. A preview has leaderboards of its own, so test scores never reach the real ones.
2. **A pull request.** `.github/workflows/check.yml` checks the types and formatting, sails some test races without graphics, and plays the game in a real browser. It has to pass before a merge. The preview link is posted on the pull request.
3. **Daniel's yes.** Merging to `main` publishes the game, so nothing is merged without it.

Then two things happen side by side, and neither waits for the other:

- **The [main site](https://duck-duck-jibe.dmuldrew.workers.dev).** Cloudflare builds it using `wrangler.jsonc`, with the shared leaderboards and party mode.
- **[itch.io](https://dmuldrew.itch.io/duck-duck-jibe).** `.github/workflows/itch.yml` runs the types, formatting and test races again, then builds the game and uploads it. This version is for one player and keeps scores on the device.

It's the same code for both. `vite.config.ts` adds two tags to the page for the main site, and the game only offers shared leaderboards and party mode when it finds them.

## How far party mode stretches

These are rough numbers from January 2027, to show what runs out first. They are not promises.

**Speed isn't the limit.** Each race with friends gets its own room. In a small test on a cloud computer, not on Cloudflare itself, a room with four players took about 0.3 ms to work out each update. It has 67 ms to do it. To try many rooms at once, use `tests/load.ts` on a local copy, never on the real site.

**The daily allowance is.** Nearly all of it goes on steering messages. These are sums from [Cloudflare's prices](https://developers.cloudflare.com/durable-objects/platform/pricing/), for five-minute races with four people who each send the most the game allows, 20 messages a second. Real races should use a little less.

| Plan | Races with friends | Cost      |
| ---- | ------------------ | --------- |
| Free | About 80 a day     | $0        |
| Paid | 10,000 a month     | About $7  |
| Paid | 100,000 a month    | About $66 |

<details>
<summary>How those are worked out</summary>

One race is 4 people × 20 messages × 300 seconds = 24,000 messages. Cloudflare counts 20 of those as one request, so that's 1,200 requests. The room is also open for 300 seconds with 128 MB of memory, which is about 38 GB-seconds.

- The free plan has 100,000 requests and 13,000 GB-seconds a day. Requests run out first, after 83 races.
- The paid plan is $5 a month with 1 million requests and 400,000 GB-seconds. More costs $0.15 a million requests and $12.50 a million GB-seconds.

Time spent waiting in a room between races isn't counted here.

</details>

**Delay matters more than bandwidth.** In the same small test, a room sent each device about 0.2 Mbps, which any home connection can manage. On your own screen your boat answers at once. The tests in `tests/friends.test.ts` check that it stays smooth with a simulated delay of up to 230 ms each way. With a phone as the controller for a TV, the boat turns on the TV only after the steering has been to the server and back, so a slow connection shows most there. Nobody has measured how that feels yet.

## Changing the pictures

The pictures are in [`docs/pictures`](pictures) as SVG files. Open one in a text editor to change a word, a color or where something sits, or in a drawing app such as Inkscape or Figma. Each thing, such as a duck or a boat, is drawn once near the top of the file and then placed. They have their own background, so they look the same in light and dark mode. They are only for these pages and aren't part of the game.
