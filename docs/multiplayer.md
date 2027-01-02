# How races with friends work

The server runs the one true race. Each player's device runs the same race code slightly ahead of it, so your own boat answers at once, and corrects itself whenever the server says how things really stood.

```mermaid
flowchart TB
  subgraph A["Your device"]
    direction TB
    A1["<b>main.ts</b><br/>Tiller, sail and buttons<br/>Words, sound and scores"]
    A2["<b>sync.ts</b> + sim.ts<br/>Your copy of the lake,<br/>a moment ahead of the server"]
    A3["<b>scene.ts</b><br/>Draws the lake"]
    A1 -- "steering" --> A2
    A2 -- "what happened" --> A1
    A2 --> A3
  end

  subgraph C["Cloudflare"]
    direction TB
    C0["<b>worker/index.ts</b><br/>Finds the room for a race code"]
    C1["<b>Room</b>: one per race, in memory only<br/>worker/room.ts + sim.ts<br/>The true race: wind, ducks, computer boats,<br/>bumps, penalties and places"]
    C2[("<b>Leaderboard</b><br/>Solo scores only, for now")]
    C3["<b>Door</b><br/>worker/door.ts<br/>How long each network's<br/>rooms have run today"]
    C0 --> C1
    C0 --> C2
    C1 -- "five more minutes?" --> C3
  end

  B1["<b>Each friend's device</b><br/>The same game, with<br/>its own copy of the lake"]

  D1["<b>A TV or laptop</b><br/>watch.ts: everyone's view<br/>at once"]

  A2 -- "steering and sail trim,<br/>up to 20 times a second" --> C1
  C1 -- "what changed on the lake,<br/>15 times a second" --> A2
  B1 -- "steering" --> C1
  C1 -- "what changed" --> B1
  C1 -- "what changed" --> D1

  E1["<b>Game controllers</b><br/>plugged into the TV's computer"]
  E1 -- "sticks and buttons" --> D1
  D1 -- "each controller's steering" --> C1
```

`worker/index.ts` only handles the first connection. After that, each device talks straight to its room over a WebSocket.

## What happens when you steer

```mermaid
sequenceDiagram
  participant You as Your device
  participant Room as Room on Cloudflare
  participant Friend as Friend's device
  You->>You: Turn your boat at once
  You->>Room: "Tiller left on step 640"
  Note over Room: Reaches step 640 and<br/>sails everyone forward
  Room->>You: The lake after step 640
  Room->>Friend: The lake after step 640
  Note over You: Go back to step 640, replay your<br/>steering since, slide any difference away
  Note over Friend: The same, so your boat<br/>turns there too
```

## Watching on a big screen

`/watch` shows every player's view at once, for a TV or laptop that everybody can see. Play on a TV (under Raft up on the start screen) goes straight to it. Press New game there to set one up, or type in the code of a race that already exists. The code can also go in the address: `/watch?race=code`.

While it waits, the panel shows the four places, with the name of everyone who has joined by phone or controller. Someone whose connection dropped is marked as away until they are back or their place is given up.

A screen that watches says `watch` to the room instead of `hi`. It hears everything the players hear but has no seat, so it can't steer. The players start races on their own devices, or with [controllers plugged into the TV](#controllers-plugged-into-the-tv), so nobody has to walk up to it. A screen in a room set up from the watch page can start one too, once somebody has joined.

A room set up by a player closes when the players leave. A room set up from the watch page (`watch` with `make`) stays open while a screen is watching, so the next people can join with the same code. It still closes after 15 minutes without a race.

## Playing again

When a game on a TV ends, Play again on any phone, on a controller or on the TV starts the same kind of game at once, in the same room with the same code. Everyone connected is in it, and it counts toward the daily limit like any other.

Phones ask to stay awake for as long as they are in a room on a TV. One that locks anyway keeps its place in the page's address, stops trying to connect once it has failed for a while, and tries again when somebody looks at it (`look` in `src/friends.ts`). When a device that lost its connection comes back (`back`) and has no boat in the race, the room tells it that its last one is `over`.

## Race nights

The room keeps the night for its next race (`night` in `worker/room.ts`). It starts with the one picked on the start screen of whoever set the room up. Anyone who can start a race can change it (`night` in `src/wire.ts`), and it stays until somebody does. One picked during a race counts for the next.

The level (`level`: kid friendly, normal or advanced, see `src/levels.ts`) works the same way. It is for the whole room, because everyone has to race by the same rules.

Kid help (`help`, steering help and one-spin penalties) comes on with the kid friendly level, but each player can turn off their own. It travels with their moves, as flag 4, so the server and every phone agree about it. The silly awards (`src/awards.ts`) are handed out by the room, like the score.

Each device builds the night's scenery itself, so only the visitor has to be sent: where it is, what it has dropped, and whose turn it is (`GUEST` in `src/wire.ts`). That adds less than 2% to an update. A device moves the visitor along between updates but never decides when it comes or where a cannonball goes, because that takes the server's dice (`calm` in `src/sync.ts`).

The flamingo, Neptune and the ghost boat each come to one person, and take turns (`turn` in `src/nights.ts`). On New Year's Eve, midnight strikes when the first person starts lap two.

On a TV, the snow and the ghost look different from each view, so `look` in `src/dress.ts` is called before each one is drawn.

## A phone as the controller

In a room set up from the watch page, one player is enough, and phones and tablets show only a controller (`remote` in `src/main.ts`). It has four big pads that never move, so nobody has to look at it: steer and ease the sail at the bottom, where thumbs rest, and sorry (or a beer, or bread when nothing is owed) and the spinnaker above them. In a turn through the wind, the steering pad turns green when it is time to steer hard, and the phone buzzes if it can. In the kid friendly version lunch sends itself, so the sorry pad only says sorry or throws bread.

The phone still sails its own copy of the race, but doesn't draw it. It works out the advice as usual and sends the words to the room (`tell`), which passes them to the TV. While somebody aims bread, the same message says where, so the TV can draw the ring. The TV makes the sound and the phone stays quiet.

As a game begins, each view on the TV shows small pictures of its player's controls: a phone, a controller or half a pair of Joy-Cons (`src/guide.ts`). They go away five seconds before a race starts. Somebody who chose to see the lake on their own device gets them there instead.

With tilt steering on, leaning the phone steers, tipping it up or down moves the sail, and holding a thumb still on the steering pad sets straight. Sliding a thumb still wins.

## Controllers plugged into the TV

A game controller connected to the TV's computer takes a seat of its own, over its own connection (`sit` in `src/watch.ts`). To the room it looks like any other player. The watch page has no copy of the race that runs ahead for it, so `src/helm.ts` only turns the sticks and buttons into moves, aims bread, works off penalties and picks the words. The boat turns when the room's answer comes back, as it does on the TV with a phone.

Chrome joins a left and a right Joy-Con into one controller. The panel asks what to do with a joined pair: L and R together seats it as one player, and SL and SR together seats that half on its own, held sideways. Players can change this until the race starts. `half` in `src/pad.ts` turns the stick and buttons.

`src/pad.ts` reads the controllers here and in the normal game.

## More views

Up to four screens can watch one race. `scene.split` in `src/scene.ts` draws one view for each player. Two or three are as wide as the screen, one above the other, and four are two by two (`layout` in `src/watch.ts`). In a stack, the top camera tips up a little, so that the clock doesn't cover the wind arrow on the mast. The page expects a computer with a graphics chip: it starts at full quality, lowers the sharpness only if the frame rate drops, and says so when the browser is drawing without one.

## Joining

Up to four people can be in one race (`SEATS` in `src/wire.ts`). They take the place of the slowest computer boats, so there are always six on the lake.

A race has a code of six letters. The link, the QR code (`src/qr.ts`) and Join with a code (under Raft up on the start screen) all lead to the same place, `/?race=code`. The QR code is drawn on the device, so no other site sees the link.

## Measuring the delay

The pause screen shows how long messages take to reach the room and come back (`src/meter.ts`). Nothing extra is sent for it during a race, because messages count toward the daily allowance. Each update says which moves the room last heard and how long it held on to them (`p` in `src/wire.ts`), and the device takes that wait off. A paused player sends no moves, so while Details is open on the pause screen the device sends a tiny `ping` every five seconds instead. It is answered and timed the same way, so the numbers compare, and it doesn't wake the boat from sailing itself.

When its delay changes, a device adds it to its next moves or ping (`d`), at most every two seconds. The room passes it on to the screens that watch, and a TV shows it next to the player's name. It turns pink from 200 ms.

Steadiness is how unevenly the room's updates arrive. The room sends 15 a second to everyone, paused or not, so that needs no messages at all. Each update also says how long after its step it was sent (`o`), because a step is rounded to a sixtieth of a second and that alone looked like 13 ms of unevenness.

The pause screen shows the last ten seconds of sailing, with a word for it, and how it is during the pause on a line of its own. The second can be much higher on a phone or tablet. We think that is because a device that sends almost nothing rests its Wi-Fi between updates, so they come in bunches.

## Rules of the road

- Both ends build the race from the same seed with `src/sim.ts`, so only changes have to be sent. `src/wire.ts` lists what travels.
- A device may guess where boats go, but never who gets a penalty or a place. Those only come from the server.
- The room keeps the black duck score too, so every player and the watch page show the same points, even after a reload. In Fowl Play a boat that is sailing itself scores nothing.
- A boat whose player goes quiet for a second (a pause, a hidden tab, a dropped connection) sails itself until they are back.
- One network can keep rooms open for six hours a day in total, so one person can't easily use up the site's daily allowance. `worker/door.ts` counts it for whoever opened the room, however many people are in it, so a party on one Wi-Fi shares it. A flood of messages uses it up faster. Joining a race that somebody else opened is always free. When the time runs out, the race being sailed finishes and the room closes after it. Addresses are scrambled with a secret that changes daily, and yesterday's are deleted.
- Rooms keep nothing. Once everyone has left, the race is forgotten.
