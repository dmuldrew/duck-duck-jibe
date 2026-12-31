// Leaderboards. Every run is kept on this device; when the page has its shared store, good runs go there too, so other devices see them.
/** Somewhere to keep small bits of text. main.ts passes one backed by localStorage. */
export interface Store {
  get(key: string): string | null;
  set(key: string, value: string): void;
}
export type BoardKind = 'easy' | 'keen' | 'black';
export interface NewRun {
  name: string;
  time: number;
  place: number;
  easy: boolean;
  pts: number;
  why: string;
  night: string;
  /** From Fowl Play. */
  free?: boolean;
}
export interface Run extends NewRun {
  id: string;
  at: number;
  /** Already in the shared store. */
  saved: boolean;
}

const TOP = 10;
const KEY = 'duck-runs';
export function createBoard(store: Store, changed: () => void, cloud: SharedStore | null = null) {
  let local: Run[] = [];
  let shared: Run[] = [];
  let live = false;
  let db: SharedStore | null = null;
  let line: Promise<unknown> = Promise.resolve();
  let refused = false;
  let capped = false; // the shared store has used up its allowance for today
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
  // Runs come from storage, so nothing about them can be trusted
  const clean = (id: unknown, r: any): Run | null =>
    r && typeof r === 'object' && num(r.time) > 60
      ? {
          id: String(id),
          name: String(r.name || '').slice(0, 16) || 'Sailor',
          time: num(r.time),
          place: num(r.place) || 6,
          easy: !!r.easy,
          pts: num(r.pts),
          why: String(r.why || '').slice(0, 90),
          at: num(r.at),
          night: String(r.night || '').slice(0, 12),
          saved: !!r.saved,
          free: !!r.free,
        }
      : null;
  try {
    local = ((JSON.parse(store.get(KEY) ?? 'null') || []) as { id: string }[])
      .map(r => clean(r.id, r))
      .filter(r => r !== null);
  } catch {
    local = [];
  }
  const all = () => (live ? [...shared, ...local.filter(l => !l.saved && !shared.some(s => s.id === l.id))] : local);
  const top = (kind: BoardKind, rows = all()) =>
    (kind === 'black'
      ? rows.filter(r => r.pts > 0).sort((a, b) => b.pts - a.pts || a.at - b.at)
      : rows.filter(r => !r.free && r.easy === (kind === 'easy')).sort((a, b) => a.time - b.time || a.at - b.at)
    ).slice(0, TOP);
  const worthy = (r: Run, rows: Run[]) =>
    (['easy', 'keen', 'black'] as const).some(k => top(k, rows).some(q => q.id === r.id));
  const keep = () => {
    local = local.filter(r => worthy(r, local));
    store.set(KEY, JSON.stringify(local));
  };
  const push = (r: Run) => {
    // one write at a time
    if (!live || refused || !worthy(r, all())) return;
    line = line
      .then(async () => {
        const { id, saved, ...body } = r;
        await db!.doc('races/' + id).set({ ...body });
        r.saved = true;
        keep();
        changed();
      })
      .catch(e => {
        if (e && e.code === 'invalid_argument') refused = true;
        changed();
      });
  };
  const B = {
    top,
    /** Looks for new scores from other people. */
    refresh: () => db?.refresh?.(),
    rank: (kind: BoardKind, id: string) => top(kind).findIndex(r => r.id === id) + 1,
    where: () =>
      live && !refused
        ? 'Scores are shared with everyone who can open this game.'
        : capped
          ? 'The shared leaderboards are closed for the day. Your best scores are kept on this device and will be added later.'
          : 'Scores are kept on this device.',
    add(run: NewRun) {
      const r = clean(Date.now().toString(36) + Math.random().toString(36).slice(2, 7), { ...run, at: Date.now() });
      if (!r) return '';
      local.push(r);
      keep();
      push(r);
      changed();
      return r.id;
    },
    rename(id: string, name: string) {
      const r = local.find(q => q.id === id);
      if (!r || r.name === name) return;
      r.name = name.slice(0, 16) || 'Sailor';
      const s = shared.find(q => q.id === id);
      if (s) s.name = r.name;
      r.saved = false;
      keep();
      push(r);
      changed();
    },
  };
  const join = (d: SharedStore | null) => {
    if (!d) return;
    db = d;
    d.collection('races').onSnapshot(
      s => {
        capped = false;
        shared = s.docs.map(x => clean(x.id, x.data())).filter(r => r !== null);
        if (!s.metadata.fromCache && !live) {
          live = true;
          for (const r of local) if (!r.saved) push(r);
        }
        changed();
      },
      why => {
        live = false;
        capped = why instanceof Error && why.message === 'cap';
        changed();
      },
    );
  };
  if (cloud) join(cloud);
  else if (window.claude?.use)
    window.claude
      .use('db')
      .then(join)
      .catch(() => {});
  return B;
}
