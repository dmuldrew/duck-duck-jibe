// Races with friends: a room and two players, joined by a pretend network with a delay. No real clock, so it runs fast.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rolled } from '../src/helm.ts';
import type { Level } from '../src/levels.ts';
import { create, wrap } from '../src/sim.ts';
import { createSync, dressCrew, dressPeople } from '../src/sync.ts';
import type { Sync } from '../src/sync.ts';
import { NIGHTS } from '../src/nights.ts';
import type { Boat, NightId, RaceEvent, Race } from '../src/types.ts';
import { DO, SEATS, WATCHERS, createWire } from '../src/wire.ts';
import type { ToPlayer, ToRoom } from '../src/wire.ts';
import { BEAT, createRoom } from '../worker/room.ts';

/** Sails like a simple player: along the good course, with the odd wobble. */
function helm(b: Boat, sync: Sync, now: number, wobble: number) {
  const { S } = sync;
  const c = S.COURSE.barge;
  const blocked = // the good course goes straight through the committee boat, so turn away and pass below it
    Math.hypot(c.x - b.x, c.z - b.z) < 12 && Math.abs(wrap(Math.atan2(c.x - b.x, b.z - c.z) - b.h)) < 1.2;
  const want =
    b.owe && b.sorry
      ? b.part
        ? S.clearRudder(b)
        : 1
      : blocked
        ? -1
        : Math.max(-1, Math.min(1, S.guide(b).off * 2.5)) + wobble;
  b.rudder += Math.max(-0.1, Math.min(0.1, Math.max(-1, Math.min(1, want)) - b.rudder));
  b.auto = Math.floor(now / 20_000) % 2 === 0;
  if (!b.auto) b.sheet = 0.5 + 0.4 * Math.sin(now / 900);
  b.easing = S.puff.on && b.puff > 0.5;
  if (!b.sorry) sync.act(DO.sorry);
}

function world(delay: number, jitter = 0, n = 7) {
  let now = 1000;
  const dice = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const room = createRoom(dice);
  const post: { at: number; go: () => void }[] = [];
  const later = (free: { at: number }, go: () => void) => {
    // messages on one connection are late together, never out of order
    free.at = Math.max(free.at, now + delay + dice() * jitter);
    post.push({ at: free.at, go });
  };
  function player(key: string, watch = false, make = key === 'Ann', back = false) {
    const up = { at: 0 };
    const down = { at: 0 };
    const p = {
      got: [] as ToPlayer[],
      events: [] as RaceEvent[],
      sync: null as Sync | null,
      asleep: false,
      steer: helm,
      bytes: 0,
      /** What a screen knows about each player's delay. */
      delays: [] as (number | null)[],
      sent: 0,
      send: (m: ToRoom) => {
        const text = JSON.stringify(m);
        p.sent++;
        later(up, () => line.hear(text, now));
      },
      drop: () => line.gone(now),
      now: () => now,
    };
    const line = room.join({
      send: text =>
        later(down, () => {
          const m: ToPlayer = JSON.parse(text);
          p.bytes += text.length;
          if (m.k !== 's') p.got.push(m);
          if (m.k === 'go') {
            const S = create({
              seed: m.seed,
              easy: m.easy,
              night: m.night,
              free: m.free,
              level: m.level,
              friends: m.names.length - 1,
            });
            if (watch) dressPeople(S.boats, m.names);
            else dressCrew(S.boats, m.names, m.you);
            p.sync = createSync(S, m.you, p.send);
          }
          if (m.k === 's') {
            p.sync?.take(m, now);
            if (m.d) p.delays = m.d;
          }
          if (m.k === 'over') p.sync?.over();
        }),
      close: () => {},
    });
    p.send(watch ? { k: 'watch', make } : { k: 'hi', name: key, key: key.padEnd(20, '-'), make, easy: true, back });
    return p;
  }
  let beat = now;
  /** Runs everything for some seconds, at 60 frames a second. */
  const run = (seconds: number, players: ReturnType<typeof player>[], each?: () => void) => {
    for (const end = now + seconds * 1000; now < end;) {
      now += 1000 / 60;
      for (const m of post.filter(m => m.at <= now)) m.go();
      for (let i = post.length; i--;) if (post[i].at <= now) post.splice(i, 1);
      if (now >= beat) {
        room.beat(now);
        beat += BEAT;
      }
      players.forEach((p, i) => {
        if (!p.sync) return;
        const { me, S } = p.sync;
        if (!p.asleep && S.t > -10) p.steer(me, p.sync, now, 0.4 * Math.sin(now / (1500 + 400 * i)));
        p.events.push(...p.sync.frame(now, !p.asleep));
      });
      each?.();
    }
  };
  return { run, player };
}
function start(delay: number, jitter = 0, fowl = false, night: NightId = 'classic', dice = 7, level?: Level) {
  const w = world(delay, jitter, dice);
  const a = w.player('Ann');
  w.run(0.5, []);
  const b = w.player('Bo');
  w.run(1, []);
  if (night !== 'classic') b.send({ k: 'night', night });
  if (level) a.send({ k: 'level', level });
  a.send({ k: 'go', fowl });
  w.run(1, [a, b]);
  assert.ok(a.sync && b.sync);
  return { ...w, a: a as typeof a & { sync: Sync }, b: b as typeof b & { sync: Sync } };
}

test('two friends sail the same race, and each has the red boat', () => {
  const { run, a, b } = start(50, 20);
  assert.equal(a.sync.me.name, 'You');
  assert.equal(a.sync.S.boats.filter(q => q.human).length, 2);
  assert.equal(a.sync.S.boats.length, 6);
  assert.equal(a.sync.me.color, b.sync.me.color);
  const bo = a.sync.S.boats.find(q => q.name === 'Bo')!;
  assert.notEqual(bo.color, a.sync.me.color);
  let apart = 0;
  run(60, [a, b], () => (apart = Math.max(apart, Math.hypot(bo.x - b.sync.me.x, bo.z - b.sync.me.z))));
  assert.ok(apart < 1.5, `Bo was drawn ${apart.toFixed(2)} m from where Bo is`);
});

for (const [delay, jitter] of [
  [20, 5],
  [60, 40],
  [150, 80],
])
  test(`your own boat stays smooth, ${delay} to ${delay + jitter} ms from the server`, () => {
    const { run, a, b } = start(delay, jitter);
    run(14, [a, b]);
    const { me, stats } = a.sync;
    let jerk = 0;
    let was = { x: me.x, z: me.z, h: me.h };
    run(100, [a, b], () => {
      jerk = Math.max(jerk, Math.hypot(me.x - was.x, me.z - was.z), Math.abs(wrap(me.h - was.h)));
      was = { x: me.x, z: me.z, h: me.h };
    });
    const mean = stats.sum / stats.n;
    assert.ok(mean < 0.02, `corrected by ${mean.toFixed(3)} m on average`);
    assert.ok(jerk < 0.35, `moved ${jerk.toFixed(2)} in one frame`); // a boat at full speed moves about 0.1
  });

test('the delay is measured with the messages already being sent, and the TV hears it', () => {
  const w = world(60, 0);
  const tv = w.player('TV', true, true);
  w.run(0.5, []);
  const ann = w.player('Ann', false, false);
  w.run(0.5, []);
  ann.send({ k: 'go' });
  w.run(1, [tv, ann]);
  const was = ann.sent;
  w.run(15, [tv, ann]);
  assert.ok((ann.sent - was) / 15 <= 20); // no more than before
  const delay = ann.sync!.meter.delay()!;
  assert.ok(delay >= 115 && delay <= 160, `${delay} ms for two trips of 60`); // in steps of a frame
  assert.equal(tv.sync!.S.boats.filter(b => b.human).length, 1);
  assert.ok(Math.abs(tv.delays[0]! - delay) <= 20, String(tv.delays));
  // a screen that comes late is told too, and somebody who left has no delay
  const late = w.player('Late', true, false);
  w.run(1, [tv, ann, late]);
  assert.deepEqual(late.delays, tv.delays);
  ann.drop();
  w.run(1, [tv, late]);
  assert.deepEqual(tv.delays, [null]);
});

test('a paused player can keep measuring, and the boat still sails itself', () => {
  const { run, a, b } = start(60);
  run(15, [a, b]);
  const sailing = a.sync.meter.delay()!;
  a.asleep = true;
  run(3, [a, b]);
  const was = a.sent;
  run(5, [a, b]);
  assert.equal(a.sent, was); // nobody is looking at the numbers
  run(20, [a, b], () => a.sync.ask(a.now()));
  assert.ok(a.sent - was >= 4 && a.sent - was <= 5, `${a.sent - was} messages in 20 seconds`);
  assert.ok(Math.abs(a.sync.meter.delay()! - sailing) <= 20, `${a.sync.meter.delay()} and ${sailing}`);
  assert.ok(a.sync.meter.jumps()! < 20 && a.sync.meter.jumps(true)! < 20); // this network is even, apart from the frames
  assert.equal(b.sync.S.boats.find(q => q.name === 'Ann')!.robot, true);
  a.asleep = false;
  run(2, [a, b]);
  assert.equal(b.sync.S.boats.find(q => q.name === 'Ann')!.robot, false);
});

test('both devices agree with the server about the whole race', () => {
  const { run, a, b } = start(40, 0, false, 'classic', 8); // on some lakes, these simple players get stuck behind the committee boat
  for (let i = 0; i < 15 && !(a.sync.me.finish && b.sync.me.finish); i++) run(30, [a, b]);
  for (const p of [a, b]) assert.ok(p.sync.me.finish, 'nobody finished');
  const places = (s: Sync) => s.S.results.map(q => q.color + q.place);
  assert.equal(places(a.sync).length, places(b.sync).length);
  assert.notEqual(a.sync.me.place, b.sync.me.place);
  assert.equal(a.sync.S.boats.find(q => q.name === 'Bo')!.finish, b.sync.me.finish);
  assert.equal(a.events.filter(e => e.type === 'gun').length, 1);
  assert.equal(a.events.filter(e => e.type === 'finish' && e.b.you).length, 1);
  assert.equal(a.events.length, b.events.length);
});

/** Turns the tiller the way a good sailor tacks: gently into the wind, then hard through it. */
function tackGently(me: Boat, S: Race) {
  if (S.rollNow(me)) me.rudder = Math.sign(me.rate);
  else if (S.canRoll(me) && !me.owe) me.rudder = Math.sign(me.rate) * 0.45;
}

test('a roll tack timed on your own device counts as just as good on the server', () => {
  const { run, a, b } = start(80, 40, false, 'classic', 7, 'advanced');
  a.steer = (me, sync, now) => {
    helm(me, sync, now, 0);
    tackGently(me, sync.S);
  };
  run(150, [a, b]);
  const mine = a.events.filter(e => e.type === 'roll' && e.b.you).length;
  assert.ok(mine >= 2, `${mine} rolls`);
  assert.equal(rolled(a.sync.me), 'Perfect roll tack!');
  assert.equal(b.events.filter(e => e.type === 'roll' && e.b.name === 'Ann').length, mine);
});

test('bread and lunch deliveries both reach a friend in the same kid friendly race', () => {
  const { run, player } = world(60, 30);
  const a = player('Ann');
  run(0.5, []);
  const b = player('Bo');
  run(1, []);
  a.send({ k: 'level', level: 'kids' });
  a.send({ k: 'go' });
  run(1, [a, b]);
  for (const p of [a, b])
    p.steer = (me, sync, now, wobble) => {
      helm(me, sync, now, wobble);
      if (sync.S.canToss(me)) sync.act(DO.bread);
    };
  run(240, [a, b]);
  assert.ok(a.sync!.S.kids && b.sync!.S.kids);
  for (const type of ['bread', 'sent'] as const) {
    const [mine, theirs] = [a, b].map(p => p.events.filter(e => e.type === type).length);
    assert.ok(mine > 0, `no ${type}`);
    assert.equal(mine, theirs, type);
  }
  const loaves = (p: typeof a) => p.sync!.S.boats.filter(q => q.human).reduce((n, q) => n + q.bread, 0);
  assert.equal(loaves(a), loaves(b));
});

test('a boat sails itself while its player is away, and comes back with them', () => {
  const { run, a, b } = start(40);
  run(20, [a, b]);
  b.asleep = true;
  run(40, [a, b]);
  const bo = a.sync.S.boats.find(q => q.name === 'Bo')!;
  assert.equal(bo.robot, true);
  assert.ok(bo.v > 1, 'Bo stopped');
  b.asleep = false;
  run(3, [a, b]);
  assert.equal(bo.robot, false);
});

test('a sail held out stays out when the phone freezes for a moment', () => {
  const { run, a, b } = start(50);
  a.steer = me => Object.assign(me, { rudder: 0.3, easing: true, auto: false, sheet: 0.7 });
  const ann = b.sync.S.boats.find(q => q.name === 'Ann')!;
  run(14, [a, b]);
  assert.equal(ann.easing, true);
  run(2, [b]);
  assert.equal(ann.robot, true);
  run(1, [a, b]); // the thumb never moved, so the phone has nothing new to say
  assert.deepEqual([ann.robot, ann.easing, ann.auto, ann.sheet, ann.rudder], [false, true, false, 0.7, 0.3]);
});

test('a boat whose player was slow to arrive still sets off', () => {
  const { run, a, b } = start(40);
  b.asleep = true;
  run(6, [a, b]);
  b.asleep = false;
  run(20, [a, b]);
  assert.ok(b.sync.me.v > 1, 'Bo never got going');
});

test('someone who loses their connection gets the same boat back', () => {
  const { run, player, a, b } = start(40);
  run(20, [a, b]);
  b.drop();
  run(5, [a]);
  const again = player('Bo');
  run(5, [a, again]);
  assert.ok(again.sync);
  const bo = a.sync.S.boats.find(q => q.name === 'Bo')!;
  assert.ok(Math.hypot(bo.x - again.sync.me.x, bo.z - again.sync.me.z) < 1.5);
  assert.equal(bo.robot, false);
});

test('four friends sail the same race, and each keeps clear of the others at the start', () => {
  const w = world(40, 10);
  const crew = ['Ann', 'Bo', 'Cy', 'Di'].map(name => {
    const p = w.player(name);
    w.run(0.5, []);
    return p;
  });
  crew[2].send({ k: 'go' });
  w.run(1, crew);
  const syncs = crew.map(p => p.sync!);
  for (const { me, S } of syncs) {
    assert.equal(me.name, 'You');
    assert.equal(S.boats.filter(b => b.human).length, SEATS);
    assert.equal(S.boats.length, 6);
    assert.equal(new Set(S.boats.map(b => b.color)).size, 6);
    for (const b of S.boats)
      if (b !== me) assert.ok(Math.hypot(b.x - me.x, b.z - me.z) > 9, `${b.name} starts on top of someone`);
  }
  let apart = 0;
  w.run(60, crew, () => {
    const di = syncs[0].S.boats.find(b => b.name === 'Di')!;
    apart = Math.max(apart, Math.hypot(di.x - syncs[3].me.x, di.z - syncs[3].me.z));
  });
  assert.ok(apart < 1.5, `Di was drawn ${apart.toFixed(2)} m from where Di is`);
  console.error(
    'RATE',
    crew.map(p => [p.sent / 63.5, p.bytes / 63.5]),
  );
});

test('a room turns away a fifth person, and a link to an old race', () => {
  const w = world(10);
  const lost = w.player('Cy');
  w.run(1, []);
  assert.deepEqual(lost.got, [{ k: 'no', why: 'gone' }]);
  for (const name of ['Ann', 'Bo', 'Di', 'Ed']) {
    w.player(name);
    w.run(1, []);
  }
  const fifth = w.player('Flo');
  w.run(1, []);
  assert.deepEqual(fifth.got, [{ k: 'no', why: 'full' }]);
});

test('a screen that watches sees both boats where they are, and cannot touch anything', () => {
  const { run, player, a, b } = start(50, 20);
  run(20, [a, b]);
  const tv = player('TV', true);
  tv.asleep = true;
  run(2, [a, b, tv]);
  assert.ok(tv.sync, 'nothing to watch');
  assert.deepEqual(
    tv.sync.S.boats.filter(q => q.you).map(q => q.name),
    ['Ann', 'Bo'],
  );
  const sent = tv.sent;
  const [ann, bo] = tv.sync.S.boats;
  tv.send({ k: 'in', n: 99999, i: [[1, 1, 1, 0, DO.sorry]] });
  tv.send({ k: 'go' });
  tv.send({ k: 'name', name: 'Me' });
  let apart = 0;
  let jerk = 0;
  let was = { x: ann.x, z: ann.z };
  run(60, [a, b, tv], () => {
    apart = Math.max(apart, Math.hypot(ann.x - a.sync.me.x, ann.z - a.sync.me.z));
    apart = Math.max(apart, Math.hypot(bo.x - b.sync.me.x, bo.z - b.sync.me.z));
    jerk = Math.max(jerk, Math.hypot(ann.x - was.x, ann.z - was.z));
    was = { x: ann.x, z: ann.z };
  });
  assert.equal(ann.robot, false);
  assert.ok(apart < 2.5, `a boat was drawn ${apart.toFixed(2)} m from where it is`); // it is a moment behind
  assert.ok(jerk < 0.35, `moved ${jerk.toFixed(2)} in one frame`);
  assert.equal(tv.sent, sent + 3, 'watching sent something');
  const crew = a.got.filter(m => m.k === 'room').at(-1)!;
  assert.deepEqual(
    crew.crew.map(q => q.name),
    ['Ann', 'Bo'],
  );
});

test('watching works before the race, takes no seat and does not keep the room open', () => {
  const w = world(10);
  const early = w.player('TV', true);
  w.run(1, []);
  assert.deepEqual(early.got, [{ k: 'no', why: 'gone' }]);
  const a = w.player('Ann');
  w.run(1, []);
  const tvs = Array.from({ length: WATCHERS + 1 }, () => w.player('TV', true));
  w.run(1, []);
  assert.deepEqual(tvs.pop()!.got, [{ k: 'no', why: 'full' }]);
  const b = w.player('Bo');
  w.run(1, []);
  a.send({ k: 'go' });
  w.run(1, [a, b]);
  for (const p of [a, b, ...tvs]) assert.ok(p.sync, 'someone missed the start');
  a.send({ k: 'bye' });
  b.send({ k: 'bye' });
  w.run(1, []);
  for (const p of tvs) assert.deepEqual(p.got.at(-1), { k: 'no', why: 'gone' });
});

test('a big screen can set up the game, and is still there for the next players', () => {
  const w = world(10);
  const tv = w.player('TV', true, true);
  tv.asleep = true;
  w.run(30, [tv]);
  assert.deepEqual(tv.got, [
    { k: 'room', crew: [], you: -1, racing: false, tv: true, night: 'classic', level: 'normal' },
  ]);
  const again = w.player('TV2', true, true);
  w.run(1, [tv]);
  assert.deepEqual(again.got, [{ k: 'no', why: 'taken' }]);
  const play = () => {
    const a = w.player('Ann', false, false);
    const b = w.player('Bo', false, false);
    w.run(1, [tv]);
    a.send({ k: 'go' });
    w.run(3, [a, b, tv]);
    for (const p of [a, b, tv]) assert.ok(p.sync, 'someone missed the start');
    a.send({ k: 'bye' });
    b.send({ k: 'bye' });
    w.run(1, [tv]);
    assert.ok(tv.got.some(m => m.k === 'over'));
    const last = tv.got.at(-1)!;
    assert.deepEqual(last, {
      k: 'room',
      crew: [],
      you: -1,
      racing: false,
      tv: true,
      night: 'classic',
      level: 'normal',
    });
    tv.got.length = 0;
  };
  play();
  play();
  // Once the screen has gone too, so has the room
  tv.drop();
  w.run(25, []);
  const late = w.player('Cy', false, false);
  w.run(1, []);
  assert.deepEqual(late.got, [{ k: 'no', why: 'gone' }]);
});

test('everyone can play again in the same room, started from the TV or a phone', () => {
  const w = world(10);
  const tv = w.player('TV', true, true);
  tv.asleep = true;
  w.run(1, [tv]);
  tv.send({ k: 'go' });
  w.run(1, [tv]);
  assert.equal(tv.sync, null, 'nobody is here to play');
  const a = w.player('Ann', false, false);
  const b = w.player('Bo', false, false);
  const all = [a, b, tv];
  w.run(1, all);
  const starts = (p: typeof a) => p.got.filter(m => m.k === 'go');
  tv.send({ k: 'go', fowl: true });
  w.run(2, all);
  for (const p of all) assert.equal(starts(p).length, 1);
  tv.send({ k: 'go' });
  w.run(1, all);
  assert.equal(starts(a).length, 1, 'a game that is still going was cut short');

  const over = () => a.got.some((m, i) => m.k === 'room' && !m.racing && i > a.got.findLastIndex(q => q.k === 'go'));
  for (let i = 0; i < 60 && !over(); i++) w.run(10, all);
  assert.ok(over());
  a.send({ k: 'go' });
  tv.send({ k: 'go' }); // both at once is still one game
  w.run(2, all);
  for (const p of all) {
    assert.deepEqual(
      starts(p).map(m => m.free),
      [180, 0],
    );
    assert.deepEqual(starts(p).at(-1)!.names, ['Ann', 'Bo']);
  }
});

test('a phone that slept through the end of a game hears that it is over, and can play the next one', () => {
  const w = world(10);
  const tv = w.player('TV', true, true);
  tv.asleep = true;
  const a = w.player('Ann', false, false);
  w.run(1, [tv]);
  a.send({ k: 'go' });
  w.run(5, [a, tv]);
  a.drop();
  w.run(30, [tv]);
  assert.ok(tv.got.some(m => m.k === 'over'));
  const back = w.player('Ann', false, false, true);
  w.run(1, [tv]);
  assert.ok(back.got.some(m => m.k === 'over'));
  back.send({ k: 'go' });
  w.run(2, [back, tv]);
  assert.ok(back.sync);
});

test('one person can play on a TV, and the TV hears what their phone has to say', () => {
  const w = world(10);
  const a = w.player('Ann');
  w.run(1, []);
  a.send({ k: 'go' });
  w.run(1, [a]);
  assert.equal(a.sync, null, 'with no TV it takes two');

  const v = world(10);
  const tv = v.player('TV', true, true);
  tv.asleep = true;
  v.run(1, [tv]);
  const b = v.player('Bo', false, false);
  v.run(1, [tv, b]);
  b.send({ k: 'go' });
  v.run(2, [tv, b]);
  assert.ok(b.sync && tv.sync);
  assert.equal(b.sync.S.boats.filter(q => q.human).length, 1);
  assert.equal(b.sync.S.boats.length, 6);
  b.send({ k: 'tell', t: 'Turn left.', act: 'x'.repeat(99), bad: true, aim: [12, -30] });
  v.run(1, [tv, b]);
  const told = { k: 'tell', b: 0, t: 'Turn left.', act: 'x'.repeat(40), bad: true, aim: [12, -30] };
  assert.deepEqual(tv.got.at(-1), told);
  tv.drop();
  v.run(1, [b]);
  const last = b.got.at(-1)!;
  assert.ok(last.k === 'room' && !last.tv, 'the phone should know the TV has gone');
  // It comes back to the same words
  const again = v.player('TV', true, false);
  v.run(1, [b]);
  assert.deepEqual(again.got.at(-1), told);
});

test('friends play Fowl Play on one clock, with one score that a late screen sees too', () => {
  const { run, player, a, b } = start(50, 20, true);
  assert.equal(a.sync.S.free, 180);
  // Ann goes for whatever is nearest, and Bo leaves the boat to itself
  b.asleep = true;
  const chase = () => {
    const { S, me } = a.sync;
    const prey = [...S.boats.filter(q => q !== me && !S.got(me, q)), ...S.beers.filter(m => !(m.gone > 0))];
    const [p = S.target(me)] = prey.sort(
      (p, q) => Math.hypot(p.x - me.x, p.z - me.z) - Math.hypot(q.x - me.x, q.z - me.z),
    );
    me.rudder = Math.max(-1, Math.min(1, wrap(Math.atan2(p.x - me.x, me.z - p.z) - me.h) * 2));
  };
  run(100, [a, b], chase);
  const tv = player('TV', true);
  tv.asleep = true;
  run(2, [a, b, tv], chase);
  const score = (s: Sync | null, name: string) => s!.S.boats.find(q => q.name === name)!.pts ?? 0;
  assert.ok(score(a.sync, 'You') > 0, 'Ann never scored');
  assert.equal(score(tv.sync, 'Ann'), score(a.sync, 'You'));
  assert.equal(score(b.sync, 'Ann'), score(a.sync, 'You'));
  assert.equal(score(a.sync, 'Bo'), 0, 'nobody was on board');
  for (let i = 0; i < 20 && !a.sync.me.finish; i++) run(20, [a, b, tv]);
  assert.ok(a.sync.me.finish, 'it never ended');
  assert.equal(a.sync.S.free, b.sync.S.free);
  assert.equal(b.sync.me.finish, a.sync.me.finish);
});

for (const free of [0, 180])
  test(`everything that changes on the lake is sent, ${free ? 'in Fowl Play' : 'in a race'}`, () => {
    const opt = { seed: 3, easy: true, night: 'classic', free, friends: 1, level: 'kids' } as const;
    const here = create(opt);
    const there = create(opt);
    for (const b of here.boats) if (b.human) b.robot = true;
    const wire = createWire(here);
    const other = createWire(there);
    // Left out on purpose: worked out at the other end, or only used by the server
    const skip = /^(near|gang|to|part|thief|room|flung|by|b|at|p|mates|trip|play|rest|t|gap|got|panic|dodge.|wait)$/;
    for (let i = 0; i < 12; i++) {
      for (let k = 0; k < 60 * 20; k++) here.step(1 / 60);
      other.unpack(JSON.parse(JSON.stringify(wire.pack())));
      const lists = (S: typeof here) => [
        S.boats,
        S.ducks,
        S.boarders,
        S.gangs,
        S.gusts,
        S.beers,
        S.slices,
        S.skiffs,
        [S.gull],
        [S.goose],
        [S.plane],
        [S.mail],
      ];
      lists(here).forEach((list, n) =>
        list.forEach((o, j) => {
          const q = lists(there)[n][j] as unknown as Record<string, unknown>;
          if ('room' in o) {
            const names = (room: unknown) => (room as Boat[]).map(b => b.color);
            assert.deepEqual(names(q.room), names(o.room), 'room at the buoy');
          }
          for (const [key, v] of Object.entries(o)) {
            if (skip.test(key)) continue;
            if (typeof v === 'number') assert.ok(Math.abs(v - (q[key] as number)) < 0.001, `${key} of list ${n}`);
            else assert.equal(q[key] ?? null, v ?? null, `${key} of list ${n}`);
          }
        }),
      );
    }
  });

const PARTIES = Object.values(NIGHTS).map(n => n.id);
for (const night of PARTIES.filter(n => n !== 'classic'))
  test(`${NIGHTS[night].name}: friends and the server agree about the visitor`, () => {
    const { run, a, b } = start(50, 20, true, night);
    const [p, q] = [a.sync.S, b.sync.S];
    assert.equal(p.night, night);
    assert.equal(q.night, night);
    let met = 0;
    let apart = 0;
    let jumps = 0;
    let was = { on: false, x: 0, z: 0 };
    a.bytes = 0;
    run(150, [a, b], () => {
      const [g, h] = [p.guest!, q.guest!];
      if (g.on && h.on && g.kind !== 'show') {
        met++;
        apart = Math.max(apart, Math.hypot(g.x - h.x, g.z - h.z));
        if (was.on && Math.hypot(g.x - was.x, g.z - was.z) > 1) jumps++;
      }
      was = { on: g.on, x: g.x, z: g.z };
      for (const list of [g.gifts, ...(g.kind === 'galleon' ? [g.shots] : [])])
        for (const o of list) assert.ok(Number.isFinite(o.x + o.z));
    });
    if (p.guest!.kind !== 'show') assert.ok(met > 100, 'it never came');
    assert.ok(apart < 3, `drawn ${apart.toFixed(1)} m apart`);
    assert.ok(jumps < 3, `it jumped ${jumps} times`);
    const kinds = (list: RaceEvent[]) => list.map(e => e.type).filter(t => t !== 'cannon');
    assert.deepEqual(kinds(a.events).slice(0, 20), kinds(b.events).slice(0, 20));
    assert.ok(a.bytes / 150 / 15 < 2200, `${(a.bytes / 150 / 15) | 0} bytes an update`);
  });

test('everything about a visitor is sent', () => {
  for (const night of PARTIES.filter(n => n !== 'classic')) {
    const opt = { seed: 3, easy: true, night, free: 180, friends: 1 } as const;
    const here = create(opt);
    const there = create(opt);
    for (const b of here.boats) if (b.human) b.robot = true;
    const [wire, other] = [createWire(here), createWire(there)];
    /** What both ends should agree on. The server alone decides when a visitor comes next. */
    const alike = (a: unknown, b: unknown, what: string): void => {
      if (typeof a === 'number' && typeof b === 'number') {
        const low = what.endsWith('.t') ? 0 : -Infinity; // a timer that has run out stops at zero
        assert.ok(Math.abs(Math.max(a, low) - Math.max(b, low)) < 0.01, what);
      } else if (!a || !b || typeof a !== 'object') assert.equal(a ?? null, b ?? null, what);
      else if ('name' in a) assert.equal(a.name, (b as Boat).name, what);
      else
        for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
          if (!/^(next|fire|step|near)$/.test(k))
            alike((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${what}.${k}`);
    };
    for (let i = 0; i < 40; i++) {
      for (let k = 0; k < 60 * 4; k++) here.step(1 / 60);
      const all = JSON.parse(JSON.stringify(wire.pack()));
      const text = JSON.stringify(all);
      other.unpack(all);
      alike(there.guest, here.guest, night);
      for (let k = 0; k < 20; k++) there.step(1 / 60);
      assert.equal(JSON.stringify(all), text, 'guessing ahead changed what the server said');
    }
  }
});

test('anyone in the race can pick the night, and the next race keeps it', () => {
  const { run, player, a, b } = start(20, 0, false, 'pirate');
  const go = (p: typeof a) => p.got.filter(m => m.k === 'go').at(-1)!.night;
  const room = (p: typeof a) => p.got.filter(m => m.k === 'room').at(-1)!.night;
  assert.deepEqual([go(a), go(b)], ['pirate', 'pirate']);

  // One picked during a race is for the next, and somebody who comes back still gets this one
  b.send({ k: 'night', night: 'toga' });
  b.send({ k: 'night', night: 'constructor' as NightId });
  const bo = player('Bo');
  const tv = player('TV', true);
  tv.send({ k: 'night', night: 'holiday' }); // only a screen that set the room up can pick
  run(1, [a]);
  assert.deepEqual([room(a), go(bo as typeof a), go(tv as typeof a)], ['toga', 'pirate', 'pirate']);
});

test('a TV sets up a game on its own night, picks another, and plays again on it', () => {
  const { run, player } = world(20);
  const tv = player('TV', true, true);
  run(1, []);
  const ann = player('Ann', false, false);
  run(1, []);
  tv.send({ k: 'night', night: 'tropical' });
  const nights = () => ann.got.filter(m => m.k === 'go').map(m => m.night);
  for (const n of [1, 2]) {
    tv.send({ k: 'go', fowl: true });
    run(1, []);
    assert.deepEqual(nights(), Array(n).fill('tropical'));
    for (let i = 0; i < 20 && ann.got.filter(m => m.k === 'room').at(-1)!.racing; i++) run(20, []);
  }
});

test('fish and chips or beer is for the whole room, and lunch gets delivered there too', () => {
  const { run, a, b } = start(40);
  assert.equal(a.sync.S.kids, false);
  b.send({ k: 'level', level: 'kids' });
  run(1, [a, b]);
  assert.equal(a.got.filter(m => m.k === 'room').at(-1)!.level, 'kids');
  const w = world(40, 20);
  const ann = w.player('Ann');
  w.run(0.5, []);
  const bo = w.player('Bo');
  ann.send({ k: 'level', level: 'kids' });
  w.run(1, []);
  ann.send({ k: 'go' });
  w.run(200, [ann, bo]);
  assert.ok(ann.sync!.S.kids && bo.sync!.S.kids);
  const lunch = (p: typeof ann) => p.events.map(e => e.type).filter(t => /^(sent|bribe|eaten|spilled)$/.test(t));
  assert.ok(lunch(ann).length > 1, 'nobody sent any lunch');
  assert.deepEqual(lunch(ann), lunch(bo));
});

test('each player can turn off their own kid help, and everyone sees the same awards', () => {
  const w = world(40, 20);
  const ann = w.player('Ann');
  w.run(0.5, []);
  const bo = w.player('Bo');
  ann.send({ k: 'level', level: 'kids' });
  w.run(1, []);
  ann.send({ k: 'go', fowl: true });
  const { steer } = bo;
  bo.steer = (me, ...rest) => {
    me.help = false;
    steer(me, ...rest);
  };
  w.run(20, [ann, bo]);
  const helped = (p: typeof ann, name: string) => p.sync!.S.boats.find(b => b.name === name)!.help;
  assert.deepEqual([helped(ann, 'You'), helped(ann, 'Bo')], [true, false]);
  assert.deepEqual([helped(bo, 'Ann'), helped(bo, 'You')], [true, false]);
  for (let i = 0; i < 25 && !ann.sync!.me.finish; i++) w.run(20, [ann, bo]);
  w.run(1, [ann, bo]);
  const won = (p: typeof ann) => p.sync!.S.boats.map(b => b.award).sort();
  assert.equal(new Set(won(ann)).size, 6);
  assert.ok(won(ann).every(Boolean));
  assert.deepEqual(won(ann), won(bo));
  assert.equal(ann.sync!.me.award, bo.sync!.S.boats.find(b => b.name === 'Ann')!.award);
});
