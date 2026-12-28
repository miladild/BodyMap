// What the list, a nerve's page and the sections in other panels are all built from.
import { citations, studied } from '../train/index-data';
import { leftPart } from '../muscle/rows';
import { feelsOnly, nerveOf, rootsText, supplyOf, type NerveRow } from './model';
import type { NerveView } from './view';
import type { NerveFigure } from './panel';
import type { AppApi } from '../app-api';
import type { Source } from '../info/schema';
import { h, btn, sourceLink } from '../dom';

const FOLD = 5; // rows before "Show all"
/** Root levels, read out as "C5 to C7". */
export function roots(rs: readonly string[], cls = '') {
  const text = rootsText(rs); if (!text.includes('–')) return h('small', cls, text);
  const seen = h('span', '', text); seen.setAttribute('aria-hidden', 'true'); return h('small', cls, seen, h('span', 'sr', rootsText(rs, ' to ')));
}
export const nameOf = (id: string) => nerveOf(id)?.name ?? id;

export interface PieceHooks {
  showStage(): void;
  open(id: string): void;
  findLevel(level: string): void;
}
export type NervePieces = ReturnType<typeof createNervePieces>;

export function createNervePieces(api: AppApi, figure: NerveFigure, hooks: PieceHooks) {
  const { open, findLevel } = hooks;
  const rows = () => [...api.rows().values()];

  const drawn = (key?: string) => { const v = figure.shown(); return !!v && v.key === key && !v.layer; };
  const press = (b: HTMLElement) => b.setAttribute('aria-pressed', String(drawn(b.dataset.nv)));
  /** A button that draws nerves over what is on the figure, and takes them away again. */
  function drawButton(cls: string, label: string, view: NerveView, before?: () => void, after?: () => void) {
    const b = btn(cls, () => {
      if (drawn(view.key)) { figure.show(null); api.announce('Nerves taken off the figure'); return; }
      before?.(); figure.show(view); after?.(); hooks.showStage(); api.announce(`${view.title} drawn on the figure, as schematic courses`);
    }, label);
    b.dataset.nv = view.key; press(b); return b;
  }

  let pointed = false; // a click or tap also moves the focus; only the keyboard's focus lights a muscle
  document.addEventListener('pointerdown', () => { pointed = true; }, true); document.addEventListener('keydown', () => { pointed = false; }, true);
  function lights<E extends HTMLElement>(b: E, muscles: readonly string[]): E {
    b.addEventListener('pointermove', () => figure.preview(muscles)); b.addEventListener('focus', () => { if (!pointed) figure.preview(muscles); });
    for (const off of ['pointerleave', 'blur']) b.addEventListener(off, () => figure.preview(null));
    return b;
  }

  const feeling = (muscles: readonly string[]) => muscles.every(feelsOnly) && h('small', '', 'feeling only');
  function openMuscle(muscle: string, from: HTMLElement) {
    const r = rows().find(x => x.name === muscle); if (!r) { api.announce(`${muscle} is not on the figure yet`); return; }
    api.openCard(leftPart(r.parts), from);
  }
  const muscleChip = (muscle: string, withRoots = true) => lights(btn('nvm', b => openMuscle(muscle, b), muscle, withRoots && roots(supplyOf(muscle)?.roots ?? []), feeling([muscle])), [muscle]);
  const nerveButton = (id: string, cls = 'nvn') => { const b = btn(cls, () => open(id), nameOf(id), roots(nerveOf(id)?.roots ?? [])); b.dataset.nerve = id; return b; };
  const levelButton = (level: string) => { const b = btn('nvl', () => findLevel(level), level); b.setAttribute('aria-label', `Nerves and muscles of root level ${level}`); return b; };
  const studies = (ss: Source[]) => h('ul', 'tstud', ...ss.map((s, i) => h('li', '', sourceLink(s, citations(ss)[i]), studied(s))));
  /** One row per nerve: its button, then what it supplies. */
  function nerveRows(list: NerveRow[], chips: (r: NerveRow) => HTMLElement[]): HTMLElement[] {
    const lis = list.map(r => { const ms = chips(r); return h('li', '', nerveButton(r.id), ms.length > 0 && h('div', 'mvms', ...ms)); }), cut = lis.length > FOLD + 1 ? lis.slice(FOLD) : [];
    cut.forEach(li => li.hidden = true);
    const all = cut.length > 0 && btn('mvall', b => { cut.forEach(li => li.hidden = false); b.hidden = true; cut[0].querySelector('button')!.focus(); }, `Show all ${lis.length} nerves`);
    return [h('ul', 'nvrows', ...lis), ...(all ? [all] : [])];
  }
  const muscleRows = (list: NerveRow[], withRoots = true) => nerveRows(list, r => r.muscles.map(m => muscleChip(m, withRoots)));

  return { rows, drawn, press, drawButton, lights, feeling, openMuscle, muscleChip, nerveButton, levelButton, studies, nerveRows, muscleRows };
}
