# Duck, Duck, Jibe

A funny 3D sailing race on Seattle's Lake Union. Round the buoys, dodge the ducks, and bribe the committee with beer.

It is written in TypeScript and drawn with [PlayCanvas](https://playcanvas.com). There are no image or model files: everything you see is built from simple shapes in code, and all the sound except the ducks is made on the spot.

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```sh
npm install
npm run dev
```

Open the address it prints. The page updates as you save.

| Command          | What it does                                             |
| ---------------- | -------------------------------------------------------- |
| `npm run dev`    | Runs the game while you work on it                       |
| `npm run build`  | Checks the types, then puts the finished game in `dist/` |
| `npm run check`  | Checks types and formatting                              |
| `npm run format` | Fixes formatting                                         |
| `npm test`       | Sails some races without graphics and checks the rules   |

The build uses relative links, so `dist/` works in any folder on any web host.

## Where things are

| File               | What's in it                                                                           |
| ------------------ | -------------------------------------------------------------------------------------- |
| `src/sim.ts`       | The race: wind, boats, penalties, computer sailors, ducks, planes. No drawing, no page |
| `src/nights.ts`    | Race nights such as Halloween, and the visitor each one brings                         |
| `src/types.ts`     | The shapes shared between files. Start here to see what a race is made of              |
| `src/main.ts`      | Controls, on-screen instruments, messages, menus and the flow of a race                |
| `src/scene.ts`     | Draws the lake, boats, ducks and camera                                                |
| `src/looks.ts`     | Shapes of sailors, dogs, birds and paddle boarders                                     |
| `src/dress.ts`     | Costumes, scenery and visitors for race nights                                         |
| `src/committee.ts` | The race committee's barge                                                             |
| `src/seattle.ts`   | The shore, bridges, Space Needle and Mount Rainier                                     |
| `src/solid.ts`     | The boxes, cones, balls and tubes everything is built from                             |
| `src/music.ts`     | The tunes. `ambience.ts` and `quack.ts` are the lake and the ducks                     |
| `src/board.ts`     | Leaderboards                                                                           |
| `src/school.ts`    | The How to sail pages                                                                  |
| `src/lakeunion.ts` | Baked data for the hills, buildings and trees. `ducks.ts` holds the quacks             |

`sim.ts` moves the race on 60 times a second and lists what happened as events. `scene.ts` and `main.ts` read it to draw, make noise and talk to you, and never change where the boats go except through the controls. The same seed always gives the same race, which makes problems easy to repeat.

## Good to know

- Distances are in metres, times in seconds and angles in radians. `x` points east and `z` south. A heading of 0 is north and turns clockwise.
- In the browser's console, `duck.S` is the race being sailed, and `duckNight('pirate')` changes the night.
- Tilt steering is switched off until it has had more testing. Set `TILT` to `true` in `src/main.ts` to try it.

Every change to `main` is checked, built and uploaded to [itch.io](https://dmuldrew.itch.io/duck-duck-jibe) by `.github/workflows/itch.yml`.

Credits for the engine, fonts, sounds and map data are in [`public/CREDITS.txt`](public/CREDITS.txt).
