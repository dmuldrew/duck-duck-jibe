// What has happened to your boat this race, for the pause screen. It only watches, so nothing here changes the race.
import { pts } from './deeds.ts';
import { thief } from './helm.ts';
import type { Boat, Race, RaceEvent } from './types.ts';

export type Stat = [label: string, value: string];

const mmss = (t: number) => {
  t = Math.max(0, t);
  return `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
};
const nth = (n: number) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');
const secs = (t: number) => (t < 60 ? `${Math.round(t)} s` : mmss(t));

/** How far a boat still has to sail, buoy by buoy, in metres. */
export function left(S: Race, b: Boat) {
  if (b.finish) return 0;
  const { marks, line } = S.COURSE;
  const end = { x: (line.x0 + line.x1) / 2, z: line.z };
  const all = marks.length * S.T.laps;
  const stop = (i: number) => (i < all ? marks[i % marks.length] : end);
  const to = S.target(b);
  let d = Math.hypot(to.x - b.x, to.z - b.z);
  for (let i = b.leg; i < all; i++) d += Math.hypot(stop(i).x - stop(i + 1).x, stop(i).z - stop(i + 1).z);
  return d;
}

export function createStats(S: Race, me: Boat) {
  let top = 0;
  let sum = 0;
  let time = 0;
  let fouls = 0;
  let spinning = 0;
  let robbed = 0;
  let ducks = 0;
  let thrown = 0;
  let hits = 0;
  let rolls = 0;
  let won = 0;
  let stolen = 0;
  // What was aboard between half a second and a second ago, because a friend's race can show a find before the event for it comes
  let before = me.beer;
  let lately = me.beer;
  let next = 0;
  const knots = (v: number) => `${(v / 0.5144 / S.T.speedUp).toFixed(1)} knots`;

  return {
    /** Call it on every frame of the race. */
    watch(dt: number) {
      if ((next -= dt) <= 0) {
        next = 0.5;
        before = lately;
        lately = me.beer;
      }
      if (S.t <= 0 || me.finish) return;
      top = Math.max(top, me.v);
      sum += me.v * dt;
      time += dt;
      if (me.owe > 0 && Math.abs(me.spun) > 15) spinning += dt;
      if (thief(me)) robbed += dt;
    },
    hear(e: RaceEvent) {
      if (e.type === 'bump') {
        if (e.fault === me) fouls++;
        return;
      }
      if (e.type === 'crumbs' && e.s.by === me && e.b !== me) hits++;
      if (!('b' in e) || e.b !== me) return;
      if (e.type === 'duck') ducks++;
      if (e.type === 'bread') thrown++;
      if (e.type === 'roll') rolls++;
      if (e.type === 'beer' || e.type === 'gift' || (e.type === 'shaken' && !e.full)) won++;
      if (e.type === 'treasure' || (e.type === 'blessed' && !e.owed)) won += Math.max(0, S.T.crate - before);
      if (e.type === 'gull') stolen++;
      if (e.type === 'eaten') stolen += S.skiffs.find(s => s.by === me)?.n || 1;
      if (
        ['cut', 'duck', 'goose', 'plane', 'naughty'].includes(e.type) ||
        (e.type === 'splash' && !e.more) // knocking in their friend too costs nothing extra
      )
        fouls++;
    },
    list(): Stat[] {
      const sailed: Stat[] = [
        ['Top speed', time ? knots(top) : '\u2013'],
        ['Average speed', time ? knots(sum / time) : '\u2013'],
      ];
      const bread: Stat = ['Bread hits', `${hits} of ${thrown}`];
      const startled: Stat = ['Ducks startled', `${ducks}`];
      const found: Stat = [S.kids ? 'Lunches won' : 'Beers won', `${won}`];
      const clock: Stat = S.t < 0 ? ['Starts in', mmss(0.99 - S.t)] : ['Time', mmss(me.finish || S.t)];
      if (S.free)
        return [
          ['Points', `${pts(me)}`.replace('-', '\u2212')],
          S.t < 0 ? clock : ['Time left', mmss(me.finish ? 0 : S.free - S.t + 0.99)],
          found,
          ...sailed,
          startled,
          bread,
        ];
      const order = S.order();
      const at = order.indexOf(me);
      const other = order[at ? at - 1 : 1];
      const both = S.t > 0 && me.started && other?.started;
      const far = both ? `${Math.round(Math.abs(left(S, me) - left(S, other)))} m` : '\u2013';
      const gap = !both ? 'Gap ahead' : at ? `Gap to ${other.name}` : `Lead over ${other.name}`;
      const rest: Stat[] = [
        ['Place', `${nth(me.finish ? me.place! : at + 1)} of ${S.boats.length}`],
        ['Lap', `${Math.min(S.T.laps, Math.floor(me.leg / 3) + 1)} of ${S.T.laps}`],
        clock,
        [gap, both && at && other.finish ? 'Finished' : far],
        ...sailed,
        ['Penalties', `${fouls}`],
        ['Time lost spinning', secs(spinning)],
        startled,
        bread,
        found,
        [S.kids ? 'Lunches lost to the seagull' : 'Beers lost to the seagull', `${stolen}`],
      ];
      if (S.level === 'advanced') rest.push(['Good roll tacks', `${rolls}`], ['Time in stolen wind', secs(robbed)]);
      return rest;
    },
  };
}
export type Stats = ReturnType<typeof createStats>;
