// Things the page may find on window.
import type { Music } from './music.ts';
import type { Scene } from './scene.ts';
import type { NightId, Race } from './types.ts';

declare global {
  /** The day and code of the last change in this copy of the game. Filled in by vite.config.ts. */
  const __VERSION__: string;
  /** One saved item in the shared store. */
  interface SharedDoc {
    id: string;
    data(): unknown;
  }
  /** Where shared scores live: Claude's database when the page runs inside Claude, or cloud.ts on the Cloudflare site. */
  interface SharedStore {
    /** Asks for the latest scores. Claude's database sends them by itself. */
    refresh?(): void;
    doc(path: string): { set(value: object): Promise<void> };
    collection(name: string): {
      onSnapshot(
        next: (snapshot: { docs: SharedDoc[]; metadata: { fromCache: boolean } }) => void,
        error: (why?: unknown) => void,
      ): void;
    };
  }
  /** Says whether the page may read the tilt sensor. */
  interface ClaudePermissions {
    state(what: 'motion'): Promise<string | { state?: string }>;
    request(what: 'motion'[]): Promise<unknown>;
  }
  /** iPhones and iPads: the page has to ask before it can read the sensor. */
  interface AsksFirst {
    requestPermission?(): Promise<'granted' | 'denied'>;
  }
  interface Window {
    DeviceOrientationEvent?: AsksFirst;
    DeviceMotionEvent?: AsksFirst;
    /** Only there when the game runs as a Claude artifact. */
    claude?: {
      use(what: 'db'): Promise<SharedStore | null>;
      use(what: 'permissions'): Promise<ClaudePermissions | null>;
    };
    /** Older Safari. */
    webkitAudioContext?: typeof AudioContext;
    /** For poking at a race from the browser's console. */
    duck: { S: Race; scene: Scene };
    duckMusic: Music;
    duckNight: (id: NightId) => void;
  }
  interface Navigator {
    /** Safari: which channel the sound goes to. */
    audioSession?: { type: string };
  }
}
