// The short lists in the strip across the top of the race: who is ahead, and who has been the worst behaved.
import { $ } from './dom.ts';

export type Row = [rank: string, name: string, value: string, mine?: boolean];
export const three = (id: string, rows: Row[], none: string) => {
  const sig = JSON.stringify(rows) + none;
  if ($(id).dataset.sig === sig) return;
  $(id).dataset.sig = sig;
  $(id).replaceChildren(
    ...(rows.length ? rows : [['', none, ''] as Row]).map(([n, name, v, mine]) => {
      const li = document.createElement('li');
      const s = document.createElement('span');
      if (mine) li.className = 'you';
      s.textContent = name;
      li.style.flexShrink = name.length > 10 ? '1' : '0';
      li.append(n, s, v);
      return li;
    }),
  );
};
