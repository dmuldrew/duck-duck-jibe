// Sound for the watch page when people play on it: their phones are controllers and stay quiet.
import { createAmbience } from './ambience.ts';
import { createEffects } from './effects.ts';
import type { Speaker } from './effects.ts';
import { createMusic } from './music.ts';
import type { Music } from './music.ts';
import { createQuack } from './quack.ts';
import type { Boat, NightId, Race, RaceEvent } from './types.ts';

export function createSpeaker() {
  let on: (Speaker & { gain: GainNode; music: Music; lake: ReturnType<typeof createAmbience> }) | null = null;
  let muted = false;
  let night: NightId = 'classic';
  let kids = false;
  const { cue, firework } = createEffects(
    () => on,
    () => kids,
  );
  return {
    /** Browsers only allow sound after a press, so call this from one. */
    wake() {
      if (!on) {
        try {
          const ac = new AudioContext();
          const gain = ac.createGain();
          gain.gain.value = muted ? 0 : 0.7;
          gain.connect(ac.destination);
          const music = createMusic(ac, gain);
          on = { ac, out: gain, gain, music, lake: createAmbience(ac, gain), birds: createQuack(ac) };
          music.setNight(night);
        } catch {
          return; // no sound here, and the race goes on without it
        }
      }
      if (on.ac.state !== 'running') on.ac.resume().catch(() => {});
    },
    mute(v: boolean) {
      muted = v;
      if (on) on.gain.gain.value = v ? 0 : 0.7;
    },
    /** Plays this night's tunes. */
    setNight(id: NightId) {
      if (id === night) return;
      night = id;
      on?.music.setNight(id);
    },
    /** A firework has gone off, d metres away. */
    boom(d: number) {
      if (on?.music.playing) firework(d);
    },
    /** d = how far off a visitor is. */
    hear(e: RaceEvent, d: number) {
      if (!on) return;
      cue(e, d);
      if (e.type === 'gun') on.music.takeLead();
      if (e.type === 'finish' && e.b.human) on.music.finale();
    },
    /** Call it every frame of a race. b = the boat to listen from. */
    play(S: Race, b: Boat) {
      kids = S.kids;
      if (!on || on.ac.state !== 'running') return;
      const { music, lake } = on;
      if (!music.playing && !b.finish) music.start(S.t >= 0);
      music.speed = b.owe ? 1.2 : !S.free && b.leg >= 3 ? 1.07 : 1;
      music.turn(b.owe > 0 && !b.finish);
      music.tick();
      lake.set(!b.finish);
      lake.tick(b.wind, (b.v / S.T.speedUp) * 2);
    },
    stop() {
      on?.music.stop();
      on?.lake.set(false);
    },
  };
}
