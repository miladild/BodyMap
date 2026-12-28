// The parts the page of a movement and the page of a comparison are built from: muscle buttons, what lights them, studies, folds, columns.
import { withParts } from '../info/parts';
import { DATA } from '../train/data';
import { citations, sourceGroups, sourcesOf, studied } from '../train/index-data';
import type { TrainUI } from '../train';
import type { AppApi } from '../app-api';
import type { MuscleKey } from '../info/schema';
import type { WorkedMuscle } from './analyse';
import { btn, h, sourceLink, type Kid } from '../dom';
import type { Fold } from '../ui/fold';

export const studies = (ids: string[]) => { const ss = sourcesOf(DATA, ids); return h('ul', 'tstud', ...ss.map((s, i) => h('li', '', sourceLink(s, citations(ss)[i]), studied(s)))); };
export const refs = (ids?: string[]) => sourceGroups(sourcesOf(DATA, ids || [])).map(([title, ss]) => h('p', 'trefs', title + ': ', ...ss.flatMap((s, i) => [i ? ', ' : null, sourceLink(s, citations(ss)[i])])));
export const tagParts = (b: HTMLElement, parts: readonly string[]) => { const mine = parts.filter(x => x.startsWith(b.dataset.k + '.')); if (mine.length) b.dataset.parts = mine.join(' '); };
/** The button that brings out what was folded away. */
export const showAll = (label: string, hidden: HTMLElement[], gone: HTMLElement[] = []) => hidden.length > 0 && btn('mvall', b => {
  hidden.forEach(x => x.hidden = false); gone.forEach(x => x.remove()); b.hidden = true;
  (hidden[0].tagName === 'BUTTON' ? hidden[0] : hidden[0].querySelector('button'))?.focus();
}, label);

export const fold = (name: string, note: string, ...body: Kid[]): Fold => ({ name, note, body: h('div', '', ...body) });
export const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
export const key = (cls: string, letter: string, ...text: Kid[]) => h('span', 'tk', h('i', cls, letter), ...text);
/** Three columns: only A, both, only B. */
export const columns = (cells: (Kid | Kid[])[]) => h('div', 'mvcmp', ...([['ca', 'A only'], ['cab', 'Both'], ['cb', 'B only']] as const).map(([cls, title], i) => {
  const kids = [cells[i]].flat().filter((k): k is Node | string => !!k);
  const col = h('div', cls, h('h4', '', title), ...(kids.length ? kids : [h('p', 'none', 'none')])); col.setAttribute('role', 'group'); col.setAttribute('aria-label', title);
  return col;
}));
export const own = (k?: MuscleKey) => k ? [k] : []; // lights the muscle under the pointer only

/** The muscle buttons and the lighting of the figure. Made once: it listens for how the focus moves. */
export function createPieces(api: AppApi, train: TrainUI) {
  const muscle = (key: MuscleKey, cls: string, parts: readonly string[] = []) => { // parts: the ones an exercise names, of any muscle
    const b = btn(cls, x => train.showMuscle(key, x), withParts(api.nameOf(key), key, new Set(parts))); b.dataset.k = key; tagParts(b, parts); return b;
  };
  const muscles = (ws: WorkedMuscle[]) => h('span', 'mvms', ...ws.map(w => muscle(w.key, w.role)));

  let pointed = false; // a click or tap also moves the focus; only the keyboard's focus lights, or a muscle would stay green after "Show all"
  document.addEventListener('pointerdown', () => { pointed = true; }, true); document.addEventListener('keydown', () => { pointed = false; }, true);
  /** Hovering or focusing inside el lights muscles on the figure; pick gets the muscle of the button under the pointer. */
  function lights(el: HTMLElement, pick: (k?: MuscleKey) => MuscleKey[]) {
    const on = (e: Event) => {
      const keys = pick((e.target as Element).closest<HTMLElement>('button[data-k]')?.dataset.k);
      api.light(keys, new Set([...el.querySelectorAll<HTMLElement>('button[data-parts]')].filter(b => keys.includes(b.dataset.k as MuscleKey)).flatMap(b => b.dataset.parts!.split(' '))));
    };
    el.addEventListener('pointermove', on); el.addEventListener('focus', e => { if (!pointed) on(e); }, true);
    el.addEventListener('pointerleave', () => api.light(null)); el.addEventListener('blur', () => api.light(null), true);
    return el;
  }
  const chip = (key: MuscleKey, cls: string, parts?: readonly string[], note?: string) => {
    const b = muscle(key, cls, parts);
    if (note) b.append(h('small', '', note));
    return b;
  };
  const group = (label: string, chips: HTMLElement[]) => chips.length > 0 && lights(h('div', 'mvrole', h('span', 'w', label), h('span', 'mvms', ...chips)), own);
  return { muscle, muscles, chip, lights, group };
}
export type Pieces = ReturnType<typeof createPieces>;
