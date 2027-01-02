// The shapes shared between files. sim.ts builds a Race and moves it on; scene.ts and main.ts only read it.
// Units: metres, seconds, radians. x = east, z = south. Heading 0 = north, clockwise positive.
import type { Level } from './levels.ts';

export type Vec3 = [x: number, y: number, z: number];
/** A point as [x, y, z], where the length doesn't have to be checked. */
export type Vec = number[];
/** Red, green and blue from 0 to 255, with an optional 4th value the shore uses to pick window lights. */
export type Colour = number[];
/** Red, green and blue from 0 to 1. */
export type Tint = number[];

export interface Point {
  x: number;
  z: number;
}

// ---- The course ----

export interface Target extends Point {
  name: string;
  /** Direction pointing away from the course. Only buoys have one. */
  out?: [number, number];
}
export interface Mark extends Target {
  out: [number, number];
}
export interface Line {
  z: number;
  x0: number;
  x1: number;
}
export interface Barge extends Point {
  h: number;
  half: number;
  wide: number;
}
export interface Course {
  line: Line;
  barge: Barge;
  marks: Mark[];
}
/** What a boat hits when it runs aground. Empty means the bare bank. */
export type Bank = '' | 'homes' | 'marina' | 'dock';

// ---- Boats ----

export interface Boat extends Point {
  name: string;
  color: string;
  /** The boat of whoever is playing on this device. */
  you?: boolean;
  /** Sailed by a person, on this device or a friend's. */
  human?: boolean;
  /** Steered by the computer. */
  ai?: boolean;
  /** A person's boat steering itself, as it does behind the menu or when a friend's connection drops. */
  robot?: boolean;

  // Sailing
  h: number;
  v: number;
  /** -1 (left) to 1 (right). */
  rudder: number;
  /** How fast it is turning. */
  rate: number;
  /** Sail angle, in degrees off the centreline. */
  boom: number;
  /** 1 = wind from the left (port tack), -1 = wind from the right. */
  side: number;
  heel: number;
  power: number;
  /** Mainsheet, from 0 (pulled in) to 1 (let out). */
  sheet: number;
  /** Trims its own sail. */
  auto: boolean;
  /** Wind speed at the boat, in knots. */
  wind: number;
  /** How much of that another boat's sails are taking, from 0 to 1. */
  shade: number;
  /** Whose sails those are. */
  thief: Boat | null;
  /** Angle between the bow and the wind, in degrees. */
  twa: number;
  /** Until when it counts as tacking. */
  tackEnd: number;
  /** Speed going into this turn through the wind, or 0 once the crew has rolled the boat in it. */
  tackV: number;
  /** When the crew last rolled the boat, and the side it was turning onto. */
  rollT: number;
  rollTo: number;
  /** How far the bow was past the wind at that moment, in degrees. Below zero = not there yet. */
  rollAt: number;
  /** Speed that roll still has to give, and the most it can bring the boat back up to. */
  push: number;
  rollV: number;
  /** Seconds of gentle steering so far in this turn through the wind. */
  soft: number;
  skill: number;
  hold?: boolean;

  // The race
  started: boolean;
  below: boolean;
  /** Buoys rounded so far. */
  leg: number;
  crossed: boolean;
  /** Race time at the finish, or 0. */
  finish: number;
  place?: number;
  gun: number;

  // Penalties
  /** Degrees of penalty spin still owed. */
  owe: number;
  /** Degrees on hold while a delivery boat takes lunch to the committee. Only in the kid friendly version. */
  held: number;
  /** Lunch was lost on the way, so this penalty has to be spun off. */
  unfed: boolean;
  /** Kid help: the boat turns itself out of the wind, and never owes more than one spin. Each player can turn off their own. */
  help: boolean;
  /** Degrees spun so far. */
  spun: number;
  still: number;
  /** False while an apology is due. */
  sorry: boolean;
  /** No new penalties before this time. */
  cool: number;
  aground: number;
  victim?: 'duck' | 'board';
  /** Who was on the paddle board you hit. */
  pals?: string;
  beer: number;
  /** How many ducks are crowding it, for the bread on its deck, from 0 to 1. */
  mob: number;
  /** Slices of bread left to throw. */
  bread: number;
  /** When it last threw one. */
  tossed: number;
  /** Beers lost when the plane hit. */
  lost?: number;

  // Gusts
  puff: number;
  load: number;
  ease: number;
  easing: boolean;
  /** 0 to 1. At 1 the boat is knocked flat. */
  tip: number;
  flat: number;
  dry: number;
  clumsy?: boolean;

  // Spinnaker
  kiteOn: boolean;
  /** How far up it is, from 0 to 1. */
  kite: number;
  /** How full of wind it is, from 0 to 1. */
  fill: number;
  jib: number;
  strain: number;
  wet: number;
  kiteT: number;
  flew?: boolean;

  // Being hit, and getting clear afterwards
  /** Seconds left on a torn sail. */
  broke: number;
  struck: number;
  flung: Point | null;
  twirl: number;
  part: Boat | null;
  partEnd: number;
  partH: number;
  partRest: number;
  /** Close to the buoy it has to round next. */
  zone: boolean;
  /** Boats that this one has to leave room for at the buoy. */
  room: Boat[];

  // Race night surprises
  bounced: number;
  soaked: number;
  rammed: number;
  spooked: number;

  // Fowl Play
  /** When each person last scored by hitting this boat, in the order they joined. */
  got: number[];
  panic: number;
  dodgeT: number;
  dodgeH: number;

  // How computer boats think
  tack: number;
  lastTack: number;
  /** Advanced: the person behind that this computer boat is keeping in its calm water, or null. */
  foe: Boat | null;
  /** When it will copy their turn, or 0, and the side it will turn onto. Once it has made up its mind it can't change it. */
  copyAt: number;
  copyTo: number;
  /** Turns copied so far, and when it may defend again after being fooled. */
  copied: number;
  rested: number;
  /** When this person last got away from one. */
  eluded: number;
  stage: number;
  corridor: number;
  back?: boolean;
  asked?: boolean;
  wasLeg?: number;
  legT: number;
  slow: number;
  bail: number;
  round?: number;
  roundT: number;
  kiteLeg?: number;
  keenKite?: boolean;
  oops?: boolean;

  // Kept by main.ts, or by the room in a game with friends, for the score and the race committee's cards
  fouls?: number;
  wasAt?: number | null;
  did?: Record<string, number>;
  pts?: number;
  /** Kid friendly: how often things happened to this boat, and the silly award it gets for them. */
  tally?: Record<string, number>;
  award?: string;
}

// ---- Everything else on the lake ----

export interface Duck extends Point {
  /** The bread it is after. */
  snack: Slice | null;
  y: number;
  h: number;
  v: number;
  turn: number;
  /** Seconds of flight left. */
  fly: number;
  len: number;
  cool: number;
  kids: number;
  mode: '' | 'hop' | 'leave' | 'away' | 'arrive';
  to: Point | null;
  rest: number;
  trip: number;
  /** Seconds left of a game of radar. */
  radar: number;
  play: number;
  till: number;
  near: number;
  // Where it is flying from and to
  fx: number;
  fy: number;
  fz: number;
  tx: number;
  ty: number;
  tz: number;
  hx: number;
  hz: number;
  /** Where the radar arm points. Set by scene.ts. */
  arm?: number | null;
}

export interface Gang extends Point {
  size: number;
  by: Boat | null;
  at: number;
  mates: Boarder[];
}
export interface Boarder extends Point {
  board: true;
  h: number;
  v: number;
  hx: number;
  hz: number;
  to: [number, number] | null;
  /** Seconds left in the water. */
  swim: number;
  cool: number;
  near: number;
  rest: number;
  gang: Gang;
  side: number;
  back: number;
  /** Who else is on the board, such as "dog2 duck". */
  pals: string;
  /** A shove, dying away. */
  kx: number;
  kz: number;
  /** Jimothy wobbles until this time. */
  wob: number;
  met?: boolean;
}

export interface Gust extends Point {
  r: number;
  /** Strength: 0.2 means 20% more wind in the middle. */
  k: number;
}
export interface Puff extends Gust {
  /** Whose boat it is aimed at. */
  at: Boat;
  on: boolean;
  next: number;
  hit: number;
  gap: number;
}
export interface Gull extends Point {
  /** The board it rides on. */
  p: Boarder;
  mode: 'sit' | 'swoop' | 'flee' | 'back';
  y: number;
  h: number;
  t: number;
  a: number;
  climb: number;
  can: boolean;
  b: Boat | null;
  /** The delivery boat it is after, when it isn't after a sailboat. */
  s: Skiff | null;
}
/** The Canada goose. It flies in, takes somebody's paddle board for a while, and leaves. */
export interface Goose extends Point {
  /** The board it is heading for or sitting on. */
  p: Boarder | null;
  mode: 'away' | 'in' | 'sit' | 'out';
  y: number;
  h: number;
  /** Seconds until it comes, or goes. */
  t: number;
  climb: number;
  /** No more honking at boats until this time. */
  honk: number;
}
export interface Beer extends Point {
  /** Seconds until it is back. 0 = floating there now. */
  gone: number;
  /** Height above the water while a seagull's delivery falls. */
  drop: number;
  fall: number;
  /** Only used for lunch that fell off a delivery boat, so it doesn't come back once somebody has it. */
  spare?: boolean;
}
/** A toy sailboat with a duck at the helm. In the kid friendly version it takes lunch to the committee. Every boat has one. */
export interface Skiff extends Point {
  on: boolean;
  /** Whose lunch it carries. */
  by: Boat;
  h: number;
  v: number;
  /** How many baskets are aboard. */
  n: number;
  /** Seconds until it should be there. */
  t: number;
  /** Which way it zigzags when the committee is upwind: 1 or -1. */
  tack: number;
}
/** A slice of bread. Ducks come for it: on the water they get in everybody's way, and on a boat they slow it down. */
export interface Slice extends Point {
  /** Seconds left before it is gone. Ducks make that quicker. 0 = not thrown yet, or eaten. */
  left: number;
  /** Who threw it, and when. */
  by: Boat | null;
  at: number;
  /** It has come down. */
  down: boolean;
  /** The boat it will land on, unless that boat turns away, and the one it did land on. */
  to: Boat | null;
  on: Boat | null;
}
export interface Courier extends Point {
  on: boolean;
  y: number;
  h: number;
  t: number;
  climb: number;
  can: boolean;
  m: Beer | null;
  wait: number;
  n: number;
}
export interface Plane extends Point {
  mode: 'away' | 'approach' | 'around' | 'run' | 'taxi' | 'dock' | 'out' | 'wait' | 'takeoff';
  t: number;
  y: number;
  h: number;
  v: number;
  held: number;
  /** Lights on: landing or about to take off. */
  hot: boolean;
  hurt: number;
  ok?: boolean;
  told?: boolean;
}

// ---- Race nights ----

export type NightId = 'classic' | 'tropical' | 'pirate' | 'toga' | 'july4' | 'halloween' | 'holiday' | 'newyear';
/** Sky, water and light for a night. */
export interface NightLook {
  sky: Tint[];
  cloud: Tint[];
  deep: Tint[];
  haze: Tint;
  sun: Tint;
  light: Tint;
  power: number;
  ambient: Tint;
  disc: Tint;
  orb: number;
  glow: Tint;
  stars: number;
  dark: number;
  more: number;
  snow: number;
}
export interface NightInfo {
  name: string;
  group: 'theme' | 'event';
  line: string;
  pitch: string;
  /** First and last day as [month, day]. */
  when?: [[number, number], [number, number]];
  /** What the start page says between those days, when another night is picked. */
  hint?: string;
}
export interface Night extends NightInfo, NightLook {
  id: NightId;
}

export interface Gift extends Point {
  gone?: boolean;
  /** Wrapping paper, for Santa's presents. */
  c?: number;
}
export interface Shot extends Point {
  x0: number;
  z0: number;
  t: number;
  len: number;
  at: Boat;
  done?: boolean;
}
interface Visitor extends Point {
  on: boolean;
  h: number;
  gifts: Gift[];
  /** How far away other boats steer clear. 0 = they don't. */
  reach: number;
  step(dt: number): void;
  /** For long visitors: distance to the closest part, and where that is. */
  near?(b: Point): [d: number, x: number, z: number];
  /** Seconds to midnight. */
  count?: number;
  /** Whose turn it is to be visited, for one that comes to somebody. */
  who?: Boat | null;
}
export interface Flamingo extends Visitor {
  kind: 'flamingo';
  spin: number;
  next: number;
  sx: number;
  sz: number;
  t: number;
}
export interface Galleon extends Visitor {
  kind: 'galleon';
  v: number;
  way: number;
  sail: boolean;
  next: number;
  fire: number;
  shots: Shot[];
  dropped: boolean;
  near(b: Point): [d: number, x: number, z: number];
}
export interface Neptune extends Visitor {
  kind: 'neptune';
  up: number;
  next: number;
  t: number;
}
export interface Ghost extends Visitor {
  kind: 'ghost';
  fade: number;
  v: number;
  next: number;
  t: number;
}
export interface Santa extends Visitor {
  kind: 'santa';
  v: number;
  i: number;
  cool: number;
  wet: number;
}
export interface Show extends Visitor {
  kind: 'show';
  show: number;
  next?: number;
  done?: boolean;
  year?: boolean;
}
export type Guest = Flamingo | Galleon | Neptune | Ghost | Santa | Show;

// ---- Events: what just happened, for sounds, messages and the score ----

/** Racing rules 10 to 13, and 21 for boats doing penalty spins. */
export type Rule = 10 | 11 | 12 | 13 | 18 | 21;

export type RaceEvent =
  | { type: 'tick'; s: number }
  | { type: 'gun' | 'takeoff' | 'touch' }
  | { type: 'puff'; b: Boat; from: number }
  | { type: 'lights'; landing: boolean }
  | { type: 'brace'; b: Boat; landing: boolean }
  | { type: 'delivery' | 'plop'; m: Beer }
  | { type: 'bump'; a: Boat; b: Boat; fault: Boat | null; rule: Rule; hard: boolean; shut: number }
  | { type: 'cut'; b: Boat; o: Boat; rule: Rule }
  | { type: 'again'; b: Boat; o: Boat }
  /** by = whose bread it was after, if any. */
  | { type: 'duck'; b: Boat; d: Duck; by: Boat | null }
  | { type: 'bread'; b: Boat; s: Slice }
  /** Bread landed on boat b. */
  | { type: 'crumbs'; b: Boat; s: Slice }
  /** rollAt on the boat says how well it went. */
  | { type: 'roll'; b: Boat }
  /** A person got away from a computer boat that was defending. */
  | { type: 'eluded'; b: Boat; o: Boat }
  | { type: 'splash'; b: Boat; p: Boarder; more: boolean }
  | { type: 'jimothy'; b: Boat; p: Boarder }
  /** The goose took a board. No boat had anything to do with it. */
  | { type: 'evict'; p: Boarder }
  | { type: 'plane'; b: Boat; why: PlaneTrouble }
  | { type: 'bribe'; b: Boat; n: number; all: boolean }
  /** Kid friendly: lunch has set off for the committee. The bribe comes when it arrives. */
  | { type: 'sent'; b: Boat; n: number; all: boolean }
  /** The seagull is after the lunch that b sent. */
  | { type: 'spotted'; b: Boat }
  /** The seagull ate it. owed = the penalty is back. */
  | { type: 'eaten'; b: Boat; owed: boolean }
  /** o sailed over it, and the baskets are floating about. */
  | { type: 'spilled'; b: Boat; o: Boat; owed: boolean }
  | { type: 'aground'; b: Boat; what: Bank }
  | { type: 'mark' | 'wrongway'; b: Boat; m: Mark }
  | {
      type:
        | 'started'
        | 'early'
        | 'finish'
        | 'owing'
        | 'cleared'
        | 'sorry'
        | 'beer'
        | 'gull'
        | 'honk'
        | 'goose'
        | 'sighting'
        | 'flat'
        | 'rode'
        | 'mended'
        | 'hoist'
        | 'drop'
        | 'full'
        | 'shrimp';
      b: Boat;
    }
  // Race nights
  | { type: 'flamingo' | 'pirates' | 'chest' | 'neptune' | 'sank' | 'present' | 'show' | 'eve' | 'tock' }
  | { type: 'cannon'; at: Boat }
  | { type: 'midnight'; n: number }
  | { type: 'blessed'; b: Boat; owed: boolean }
  | { type: 'shaken'; b: Boat; full: boolean }
  | {
      type: 'boing' | 'soaked' | 'missed' | 'boarded' | 'ghost' | 'treasure' | 'spooked' | 'gift' | 'naughty';
      b: Boat;
    };
export type PlaneTrouble = 'hit' | 'close' | 'ram' | 'around' | 'waiting';
export type EventType = RaceEvent['type'];
/** What an event carries, without its type. */
export type EventData<K extends EventType> = Omit<EventOf<RaceEvent, K>, 'type'>;
type EventOf<E extends RaceEvent, K> = E extends unknown ? (K extends E['type'] ? E : never) : never;
export type Emit = <K extends EventType>(type: K, data: EventData<K>) => void;

// ---- The race itself ----

export interface Duty {
  give: Boat;
  stand: Boat;
  rule: Rule;
}
export interface Approach {
  /** Seconds until the two are closest. */
  t: number;
  /** How close that will be. */
  gap: number;
  now: number;
}
export interface Lookout extends Approach, Duty {
  o: Boat;
  score: number;
  turn?: 'left' | 'right';
}

export interface RaceOptions {
  seed?: number;
  /** Slower computer boats. */
  easy?: boolean;
  night?: NightId;
  /** Seconds of Fowl Play. 0 or missing = a normal race. */
  free?: number;
  /** Kid friendly, normal or advanced. Missing = normal. */
  level?: Level;
  /** How many other people are sailing. They take the place of computer boats. */
  friends?: number;
}

export interface Race {
  /** Seconds since the start signal. Negative during the countdown. */
  t: number;
  free: number;
  /** Advanced turns on stolen wind, room at the buoys, wind shifts, roll tacks and rivals that defend. */
  level: Level;
  /** The kid friendly level: fish and chips instead of beer, and a toy sailboat that delivers them. */
  kids: boolean;
  /** The player on this device is always boats[0]. */
  boats: Boat[];
  ducks: Duck[];
  boarders: Boarder[];
  gangs: Gang[];
  gusts: Gust[];
  puff: Puff;
  /** Beer, or baskets of fish and chips. */
  beers: Beer[];
  /** Two for each person. */
  slices: Slice[];
  /** One for each boat in the kid friendly version, otherwise none. */
  skiffs: Skiff[];
  gull: Gull;
  goose: Goose;
  mail: Courier;
  plane: Plane;
  night: NightId;
  guest: Guest | null;
  /** What has happened since the events were last read. main.ts empties it. */
  events: RaceEvent[];
  results: Boat[];
  windDir: number;
  T: Tuning;
  COURSE: Course;

  step(dt: number): void;
  /** Boats from first to last. */
  order(): Boat[];
  windAt(x: number, z: number): number;
  /** How much of b's wind boat o takes, from 0 to 1. */
  cover(o: Boat, b: Point): number;
  target(b: Boat): Target;
  /** Fowl Play: when someone last scored by hitting this boat, or 0. */
  got(by: Boat, b: Boat): number;
  duty(a: Boat, b: Boat): Duty;
  approach(a: Boat, b: Boat, turn?: number): Approach;
  lookout(b: Boat): Lookout | null;
  guide(b: Boat): { want: number; off: number };
  laneFor(b: Boat): boolean;
  clearRudder(b: Boat): number;
  canHoist(b: Boat): boolean;
  hoist(b: Boat, on: boolean): boolean;
  price(b: Boat): number;
  bribe(b: Boat): boolean;
  apologise(b: Boat): void;
  /** Has bread and is free to throw it, if somebody is ahead. */
  armed(b: Boat): boolean;
  canToss(b: Boat): boolean;
  /** Throws a slice of bread at a point on the lake, or in front of the nearest boat ahead. */
  toss(b: Boat, at?: Point): boolean;
  /** Where a boat will be when bread thrown now comes down, if it holds its course. */
  meets(b: Boat): Point;
  /** The nearest boat ahead that bread can reach, or null. */
  prey(b: Boat): Boat | null;
  /** Turning through the wind, and the crew hasn't rolled the boat yet. */
  canRoll(b: Boat): boolean;
  /** Steering hard right now would be a perfect roll. */
  rollNow(b: Boat): boolean;
}

export interface Tuning {
  wind: number;
  shift: number;
  speedUp: number;
  polar: [deg: number, knots: number][];
  noGo: number;
  turn: number;
  spin: number;
  gain: number;
  lose: number;
  turnDrag: number;
  autoTrim: number;
  duckScare: number;
  duckWarn: number;
  bump: number;
  clear: number;
  crash: number;
  countdown: number;
  laps: number;
  boarders: number[];
  boardScare: number;
  beers: number;
  crate: number;
  grab: number;
  /** How far off the seagull notices a delivery boat. */
  smell: number;
  kite: number;
  roll: number;
  mend: number;
  /** The nearest to yourself that bread can be thrown, in metres. */
  near: number;
  /** Seconds that bread is in the air. */
  toss: number;
  /** How near a boat it has to land to end up on deck, in metres. */
  deck: number;
  /** Seconds it takes ducks to eat a slice on a deck. */
  munch: number;
  /** The share of its speed that a boat loses to a crowd of ducks. */
  mob: number;
  bread: number;
  crumbs: number;
  /** Bread, in metres: how far ahead a boat can be, how far in front of it a slice lands, and how close ducks must be to swim over. */
  throw: number;
  lead: number;
  swim: number;
  /** Stolen wind: the most that a boat can take, and how far downwind it reaches, in metres. */
  steal: number;
  reach: number;
  /** Computer boats that defend: seconds to notice a turn, the fewest seconds between two turns, how many they copy, and seconds of rest after being fooled. */
  notice: number;
  breath: number;
  copies: number;
  sulk: number;
}

// ---- Baked scenery ----

export interface ShoreData {
  /** Steps around the lake, and rings going back from the shore. */
  na: number;
  no: number;
  step: number;
  off: number;
  /** Ground height at each step and ring. */
  hill: number[];
  /** Buildings and trees, packed as base64. seattle.ts unpacks them. */
  b: string;
  t: string;
}
export interface RainierData {
  n: number;
  r: number[];
  top: number;
  h: number[];
}
