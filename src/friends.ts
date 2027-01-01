// The connection to a race with friends. worker/room.ts is the other end.
import { isLevel } from './levels.ts';
import type { Level } from './levels.ts';
import { isNight } from './nights.ts';
import type { NightId } from './types.ts';
import type { No, ToPlayer, ToRoom } from './wire.ts';

/** Where this site keeps its races, or null when this copy of the game has none, as on itch.io. */
export const findRooms = () => document.querySelector<HTMLMetaElement>('meta[name="duck-rooms"]')?.content ?? null;

/** What the start screen calls playing together. The button itself is in index.html. */
export const PARTY = 'Raft up';

/** The race code in this page's address, when it was opened from a friend's link. */
export const invited = () => /^[a-z]{6}$/.exec(new URLSearchParams(location.search).get('race') ?? '')?.[0] ?? null;
/** The link that joins a race. It is the same from the watch page. */
export const linkTo = (code: string) =>
  `${location.origin}${location.pathname.replace(/watch(\.html)?$/, '')}?race=${code}`;
/** Names in a sentence: "Ann", "Ann and Bo", "Ann, Bo, and Cy". */
export const list = (names: string[]) => new Intl.ListFormat('en-US').format(names);
/** What somebody typed, if it could be a race code. */
export const readCode = (typed: string) => /^[a-z]{6}$/.exec(typed.replace(/\s/g, '').toLowerCase())?.[0] ?? null;
/** The page for a TV or laptop that shows everyone's view at once. */
export const watchPage = () => new URL('watch', location.href.split('?')[0]).href;
/** Puts the race in the page's address, so that reloading comes back to it, or takes it out. */
export const remember = (code: string | null) => {
  try {
    history.replaceState(null, '', code ? linkTo(code) : location.pathname);
  } catch {
    // some frames don't allow it
  }
  try {
    sessionStorage.setItem('duck-race', code ?? '');
  } catch {
    // a reload will ask before joining again
  }
};
/** True when this tab was already in that race before a reload. */
export const wasIn = (code: string) => {
  try {
    return sessionStorage.getItem('duck-race') === code;
  } catch {
    return false;
  }
};

/** Where a device keeps the night picked on its start screen. */
export const NIGHT = 'duck-night';
/** The night picked on this device's start screen. */
export const ownNight = (): NightId => {
  try {
    const id = localStorage.getItem(NIGHT);
    return isNight(id) ? id : 'classic';
  } catch {
    return 'classic'; // private browsing
  }
};

/** Where a device keeps the level picked on its start screen. */
export const LEVEL = 'duck-level';
export const ownLevel = (): Level => {
  try {
    const id = localStorage.getItem(LEVEL);
    return isLevel(id) ? id : 'normal';
  } catch {
    return 'normal'; // private browsing
  }
};

const random = (letters: string, n: number) =>
  Array.from(crypto.getRandomValues(new Uint8Array(n)), b => letters[b % letters.length]).join('');
/** No vowels, so a code never spells anything. */
export const newCode = () => random('bcdfghjkmnpqrstvwxz', 6);

/** Tells the room that this is the same person after a reload. Each tab is its own person, and so is each controller on a TV. */
function ticket(slot: string) {
  let key: string | null = null;
  try {
    key = sessionStorage.getItem('duck-seat' + slot);
  } catch {
    // private browsing
  }
  key ||= random('0123456789abcdef', 32);
  try {
    sessionStorage.setItem('duck-seat' + slot, key);
  } catch {
    // a reload will count as someone new
  }
  return key;
}

const TRIES = 15;
const NAP = 5000; // after this long asleep, a phone's connection may be dead without knowing it

export interface Link {
  code: string;
  send(m: ToRoom): void;
  leave(): void;
}
interface Hopes {
  hear(m: Exclude<ToPlayer, { k: 'no' }>): void;
  /** The room said no, or can't be reached any more. The link is finished. */
  over(why: No | 'lost'): void;
  /** The connection dropped (false) or came back (true). */
  back(on: boolean): void;
}

/** Connects as a player. make = set up a new race, on this night. slot = which of several players on this device. */
export function openLink(
  rooms: string,
  code: string,
  make: NightId | null,
  name: () => string,
  easy: boolean,
  on: Hopes,
  slot = '',
): Link {
  const key = ticket(slot);
  return dial(rooms, code, met => ({ k: 'hi', name: name(), key, easy, back: met, ...fresh(make, met) }), on, true);
}
/** Connects as a screen that only watches. make = set up a new game for others to join, on this night. */
export const openWatch = (rooms: string, code: string, make: NightId | null, on: Hopes) =>
  dial(rooms, code, met => ({ k: 'watch', back: met, ...fresh(make, met) }), on);
/** A room is only set up once, so not after the connection comes back. */
const fresh = (night: NightId | null, met: boolean) =>
  night && !met ? { make: true, night, level: ownLevel() } : { make: false };

/** hello is what to say first. It hears whether the room has let us in before. renew = connect again after the device was asleep. */
function dial(rooms: string, code: string, hello: (met: boolean) => ToRoom, on: Hopes, renew = false): Link {
  let ws: WebSocket;
  let done = false;
  let met = false; // the room has let us in at least once
  let tries = 0;
  let wait: ReturnType<typeof setTimeout> | undefined;
  let resting = false; // stopped trying until somebody looks at this page again
  let hid = Infinity; // when the page was last put away
  const end = () => {
    done = true;
    clearTimeout(wait);
    document.removeEventListener('visibilitychange', look);
  };
  const connect = () => {
    const url = new URL(`${rooms}/${code}`, location.href);
    url.protocol = url.protocol.replace('http', 'ws');
    const mine = (ws = new WebSocket(url));
    mine.onopen = () => mine.send(JSON.stringify(hello(met)));
    mine.onmessage = e => {
      if (done || mine !== ws) return;
      const m: ToPlayer = JSON.parse(e.data);
      if (m.k === 'no') {
        end();
        return on.over(m.why);
      }
      if (tries && met) on.back(true);
      met = true;
      tries = 0;
      on.hear(m);
    };
    mine.onclose = () => {
      if (done || mine !== ws) return;
      if (++tries > (met ? TRIES : 2)) {
        if (met && document.hidden) {
          resting = true; // a locked phone often has no network, and its player is coming back
          return;
        }
        end();
        return on.over('lost');
      }
      if (met && tries === 1) on.back(false);
      wait = setTimeout(connect, tries === 1 ? 200 : 1500);
    };
  };
  function look() {
    if (document.hidden) {
      hid = Date.now();
      return;
    }
    const slept = Date.now() - hid > NAP;
    hid = Infinity;
    if (!resting && !(renew && met && slept)) return;
    resting = false;
    clearTimeout(wait);
    const old = ws;
    tries = 1;
    on.back(false);
    connect();
    old.close();
  }
  document.addEventListener('visibilitychange', look);
  connect();
  const send = (m: ToRoom) => {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(m));
  };
  return {
    code,
    send,
    leave() {
      send({ k: 'bye' });
      end();
      ws.close();
    },
  };
}
