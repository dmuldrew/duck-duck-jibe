# Working on Duck, Duck, Jibe

For anyone changing the game, person or AI agent. The [README](README.md) says how to run it, what each file does and which units it uses, and [`docs/architecture.md`](docs/architecture.md) shows how it all fits together. This file is about keeping it feeling like the same game.

**Agents: never push or merge to `main` without asking Daniel first.** Every change to `main` is published to itch.io straight away, and to the main site on Cloudflare. Work on a branch and open a pull request. A yes covers that one change, not later ones.

## The feel

It's a funny sailing race at sunset that quietly teaches real sailing. Keep it easy to pick up, light and a little absurd. The lake is full of trouble, but nobody gets hurt and the ducks have the moral high ground.

If a change alters one of the rules below, ask Daniel (@dmuldrew) first. They were chosen on purpose.

### Ducks and other animals

- Startling a duck is always bad. In a race you owe an apology and two full spins. In Fowl Play it costs 3 points.
- Other animals deserve respect and cannot be harmed.
- The goose is on our team against the paddle board horde. It took that board fair and square. It is worth no points, in Fowl Play or toward the black duck. In a race, upsetting it costs an apology and one spin.
- Jimothy the raccoon is doing his own thing. Nobody knows what it is. Do not ask. He can't be knocked off his board...he just wobbles. He is worth nothing in the game: no points and no penalty.

### Penalties

- Penalty spins are a little wide, not on the spot. `spin` in `src/sim.ts` sets this.
- With a beer aboard, auto spin waits three seconds so you can bribe the committee instead. The beer button counts down while it waits, then stops being highlighted once the spin starts. It still works.
- Beer can't buy off an apology. Sorry buttons press themselves after three seconds.

### Levels

- The start screen picks one of three: Kid friendly, Normal (the default) or Advanced (`src/levels.ts`, `S.level`). Fowl Play follows it too, and everyone in a room shares one.
- Only Advanced has wind shifts on the dial, roll tacks, stolen wind, rivals that defend and room at the buoys. Their lessons have a section of their own in "How to play". Bread is on every level.
- A rival defends only against a person just behind it, on the way up to the top buoy, one rival to each person. It copies up to three turns. A fake turn or two quick ones always fool it, and then it leaves everyone alone for 15 seconds (`defend` in `src/sim.ts`).
- All levels share the same leaderboards.

### Bread

- A tap lands it in front of the nearest boat ahead. Holding the button aims instead, up to 60 m away in any direction (`src/aim.ts`). Aiming never takes over steering.
- Each person gets two slices a race. There is none in Fowl Play.
- It is in the air for 2.5 seconds, so a boat that turns hard can dodge it. Computer boats neither throw nor dodge.
- On the water, the ducks are in everyone's way as usual. On a deck, they slow that boat by 40% until the slice is gone, about 8 seconds, and nobody can startle them.

### Fowl Play

- It lasts three minutes. Each beer adds 30 seconds, and seagulls bring more.
- There are no spins and no apologies.
- Each boat scores once.
- With friends, each of you can score a computer boat once, but you can ram each other for points every five seconds. The clock is shared, so a beer adds time for everyone.

### Kid friendly

- One of the levels. It changes beer to fish and chips everywhere, so nothing it shows or says may mention beer. In code, `S.kids` is on and food still counts as `beer`.
- With beer you throw the bribe and are forgiven at once. Lunch goes by toy sailboat instead. It sets off by itself once you have said sorry and got clear, with no button, and the penalty waits until it arrives, within 20 seconds.
- The seagull can eat it, and any other boat can run it over and leave the basket floating. Then the penalty is back, and you spin even if you have more lunch aboard.
- You can't finish while lunch is on its way.
- Kid help comes on with it: the boat turns itself out of the wind when nobody is steering, without getting in the way of a tack, and a person never owes more than one spin. Computer boats still owe two. Each player can turn off their own help. The food is for everyone.
- Everybody wins a silly award at the end (`src/awards.ts`), and no two boats get the same one. Awards are kind, and they say nothing untrue.
- In Fowl Play there are no penalties to change, but the rest still applies.

### Playing with friends

- Only the Cloudflare site has it. itch.io stays single player, so anything for more than one player must be hidden there. The `duck-rooms` tag in `vite.config.ts` decides.
- One network can keep these games open for six hours a day in total (`BLOCKS` in `worker/door.ts`), so that nobody uses up the site's free allowance for everyone. Joining somebody else's game is free.
- Race nights are shared: the room's night is the same for everyone, and its visitor takes turns with each player.
- Up to four views are drawn at once on the TV, so the watch page expects a computer with a graphics chip.

### Controls

- On the TV, the phone is a controller that nobody should have to look at. Its four big pads never move, the TV gives the advice and makes the sound, and the phone stays quiet.
- W or up lets the sail out. S or down pulls it in.
- A and D always steer. The arrow keys steer and trim by default, and turning the view with them is an option.
- Game controllers work too. Buttons go by where they are, not by their letter, because Nintendo swaps A with B and X with Y. `src/pad.ts` says what each one does.
- Everything must work by touch as well as by keyboard.
- Tilt steering stays off (`TILT` in `src/main.ts`) until it has been tested more.

## Words

- The duck teaches "How to play" in short, dry, funny lines. The best joke also explains something true about sailing: "There are no brakes. I checked. So did several docks."
- In a lesson, the plain text (`p`) teaches and the duck's line (`q`) jokes. A reader who skips the joke should still learn the skill.
- The lessons come in three sections: "Play the game", "Learn to sail" and "Advanced". Keep the first one to about seven pages, so a new player is soon racing. When you add a lesson, look for one to merge or cut.
- Messages during a race are read while steering. Keep them to a sentence or two, and say what to do: "Too shallow. Turn back to the lake."
- Use plain words and American spelling for anything players read. Explain a sailing term or leave it out.
- Daniel edits the wording closely. Don't reword existing lines in passing, and list new or changed lines in the pull request.

## Looks

- Simple, flat-shaded shapes in warm sunset colors. Build them in code from `src/solid.ts`. Sail art is drawn in code too. Don't add image or model files.
- Daniel plans to add a stylized photogrammetry model of the shore and buildings later. Leave that to Daniel unless asked.
- Race nights change the costumes, sails, scenery, music and one surprise. They don't change the basic rules.
- Sails must be on the correct side for the wind, in the game, lesson drawings and screenshots. The sail swings out on the side away from the wind: wind from the left, sail on the right.

## Keep it smooth

- The game must stay smooth on an iPad. Test anything that adds shapes, effects or work on every frame, and say in the pull request what you tested on.
- Join still shapes into one mesh with `Solid()`, so they are drawn together.
- The game lowers its sharpness when a device struggles. That is a safety net, not room to spend.

## Code

- `src/sim.ts` and `src/nights.ts` hold the rules. Keep drawing and web page code out of them, so they run in tests. `src/scene.ts` draws the race and never changes it.
- The same seed must always give the same race. In those two files use the seeded dice, never `Math.random()` or the clock.
- The race moves in steps of 1/60 second. Don't tie the rules to the frame rate.
- When something happens on the lake, emit an event. `src/main.ts` turns events into words, sound and points.
- Numbers that set how sailing feels are in `T` at the top of `src/sim.ts`. Points for mischief are in `DEEDS` in `src/deeds.ts`.
- Up to four people can be in one race. In the rules, `human` means any person's boat and `you` only means the one on this device, so rules use `human`.
- Anything new that changes during a race has to be listed in `src/wire.ts`, or friends won't see it. A test checks this. See [`docs/multiplayer.md`](docs/multiplayer.md).
- Shared types go in `src/types.ts`. Type checking is strict, so avoid `any`.
- Comments are short, plain sentences that say why.
- `src/lakeunion.ts` and `src/ducks.ts` are baked data. Don't edit them by hand.
- The game works offline and keeps scores on the player's device. The Cloudflare site also shares them on leaderboards, and must keep working when those can't be reached. Don't add trackers, accounts or files loaded from other sites.
- The shared leaderboards must last. Don't rename or remove `Leaderboard` in `worker/` or `wrangler.jsonc`, and don't change its table without a plan for the scores already in it. Ask Daniel first.

## Before you open a pull request

1. Run `npm run format`, `npm run check`, `npm test` and `npm run test:browser`, which also builds the game.
2. Add a test in `tests/` when you change a rule. `tests/helpers.ts` sets up a quiet lake with two boats.
3. Play it. Sail a race, or Fowl Play if you changed that, and try a phone-sized window.
4. For anything you can see, add a screenshot.
5. Wait for Daniel's yes before merging.

If players will notice the change, update these too:

- The How to play lessons in `src/school.ts`.
- The README and `itch/page-text.md`, which share the same description. Change `itch/page-text.html` to match, because that is the one to paste. The itch.io page doesn't update itself, so remind Daniel to paste the new text in.
- [`docs/multiplayer.md`](docs/multiplayer.md), if playing with friends or on a TV works differently.
- `public/CREDITS.txt`, for any new sound, font, tune or data. Check that its license allows it.

If the parts of the game fit together differently, or changes go live another way, update [`docs/architecture.md`](docs/architecture.md) and its pictures too.
