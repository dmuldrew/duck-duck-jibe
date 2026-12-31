// The shared leaderboards on the Cloudflare site. worker/scores.ts is the other end.
import type { Store } from './board.ts';

/** The site's shared scores, or null when this copy of the game has none, as on itch.io. */
export function findCloud(store: Store): SharedStore | null {
  const url = document.querySelector<HTMLMetaElement>('meta[name="duck-scores"]')?.content;
  return url ? createCloud(url, store) : null;
}

export function createCloud(url: string, store: Store): SharedStore {
  // Proves that a score came from this device, so nobody else can rename it
  let key = store.get('duck-key');
  if (!key) {
    key = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    store.set('duck-key', key);
  }
  let tell: Parameters<ReturnType<SharedStore['collection']>['onSnapshot']> | null = null;
  const refresh = async () => {
    if (!tell) return;
    const [next, error] = tell;
    let runs: { id: string }[];
    try {
      const r = await fetch(url);
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? String(r.status));
      runs = await r.json();
    } catch (e) {
      return error(e);
    }
    next({ docs: runs.map(r => ({ id: r.id, data: () => r })), metadata: { fromCache: false } });
  };
  return {
    refresh,
    doc: path => ({
      async set(value) {
        const r = await fetch(`${url}/${path.split('/').pop()}`, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ...value, key }),
        });
        if (!r.ok) throw new Error(String(r.status));
        await refresh();
      },
    }),
    collection: () => ({
      onSnapshot(next, error) {
        tell = [next, error];
        void refresh();
      },
    }),
  };
}
