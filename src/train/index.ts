// Training: the list of movements, the guide inside the muscle card, "Training this line" and the legend on the figure. The page of one movement is src/movement/panel.ts.
import { reduceMotion } from '../viewer';
import { REGION } from '../dissect-data';
import type { AppApi } from '../app-api';
import type { Exercise, MuscleKey, Source } from '../info/schema';
import type { Line, LineId, Part } from '../types';
import { DATA } from './data';
import { withParts } from '../info/parts';
import { buildIndex, citations, EQUIPMENT, exercisesFor, exercisesOnLine, isStretch, LEVELS, PATTERNS, roles, search, sourceGroups, sourcesOf, sourcesUsed } from './index-data';
import { h, type Kid } from '../dom';
import { createFolds, type Fold } from '../ui/fold';
import { isWide, onSheet, showFigure } from '../ui/layout';

export interface TrainHooks { lines: Record<LineId, Line>; selectTab(id: string): void; closeCard(): void; page(ex: Exercise): void } // page: opens that of one exercise, also on the figure
export interface TrainUI {
  light(ex: Exercise): void;                              // show an exercise on the figure, with its legend
  lit(): Exercise | null;                                 // the one shown now
  open(ex: Exercise): void;                               // its page, also on the figure
  showMuscle(key: MuscleKey, from: HTMLElement): void;    // the muscle card; from gets the focus back
  showStage(): void;                                      // on small screens: scroll up to the figure
  roles(): [main: string, other: string];                 // what the two highlight colours mean for the exercise on the figure
  watch(changed: () => void): void;                       // called when something else, or nothing, is on the figure
  ended(): void;                                          // the highlight is gone from the figure (line chosen, Escape, isolate ...)
  cardGuide(p: Part, acts: HTMLElement): void;            // after the card's action buttons were drawn
  lineSection(id: LineId): HTMLElement | null;            // goes under the line detail
  list(focus?: Exercise | null): void;                    // the list is there now, what is on the figure stays; focus: its row gets it
  listed(): boolean;                                      // always: the page of an exercise is a place of its own
}
const MAX_TRAIN = 8, MAX_STRETCH = 4; // buttons in the muscle card before "All ..."

function btn(cls: string, act: (b: HTMLButtonElement) => void, ...kids: Kid[]) { const b = h('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', () => act(b)); return b; }
const get = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;

export function initTrain(api: AppApi, hooks: TrainHooks): TrainUI {
  const ix = buildIndex(DATA, { name: api.nameOf, region: k => REGION[k] || '' });
  const panel = get('aside.panel'), browse = get('#tr-browse'), list = get('#tr-list'), count = get('#tr-count'), clearB = get<HTMLButtonElement>('#tr-clear');
  const find = get<HTMLInputElement>('#tr-find'), pat = get<HTMLSelectElement>('#tr-pat'), eq = get<HTMLSelectElement>('#tr-eq');
  const wide = () => isWide() || onSheet(); // figure and facts side by side
  let lit: Exercise | null = null; const watching: (() => void)[] = [];

  /* ---- on the figure ---- */
  const barName = h('b'), bar = h('div', 'trainbar', barName, h('span', 'tkeys'), h('span', 'off', btn('x', () => { api.setTrain(null); api.canvas.focus({ preventScroll: true }); api.announce('Exercise highlight cleared'); }, 'Clear')));
  bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Exercise shown on the figure'); bar.querySelector('.x')!.setAttribute('aria-label', 'Clear the exercise highlight'); bar.hidden = true;
  get('#viewport').append(bar);
  const keys = (ex: Exercise) => roles(ex).map((w, i) => h('span', 'tk', h('i', i ? 'a' : 'm', w[0].toUpperCase()), w));
  function light(ex: Exercise) {
    lit = ex; api.setTrain({ primary: new Set(ex.primary), secondary: new Set(ex.secondary), parts: new Set(ex.parts) });
    barName.textContent = ex.name; bar.querySelector('.tkeys')!.replaceChildren(...keys(ex)); bar.hidden = false; sync();
    const names = (ks: MuscleKey[]) => ks.map(k => named(ex, k)).join(', ');
    api.announce(`${ex.name} shown on the figure. ${isStretch(ex) ? 'Stretches' : 'Main'}: ${names(ex.primary)}.${ex.secondary.length ? ` ${isStretch(ex) ? 'Also stretches' : 'Assists'}: ${names(ex.secondary)}.` : ''}`);
  }
  function showStage() { // on small screens the figure is above the panel
    if (showFigure()) return;
    const st = get('#stage'), r = st.getBoundingClientRect(), seen = Math.min(r.bottom, innerHeight) - Math.max(r.top, 0);
    if (seen < Math.min(r.height, innerHeight) * 0.6) st.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
  }
  function showMuscle(k: MuscleKey, from: HTMLElement) {
    const ps = api.parts().filter(p => p.grp === 'm' && p.k === k); if (!ps.length) { api.announce(`${api.nameOf(k)} is not on the figure yet`); return; }
    const name = api.nameOf(k).toLowerCase(), named = (p: Part) => +(p.row.toLowerCase() === name);
    const best = [...ps].sort((a, b) => +(a.s === 'R') - +(b.s === 'R') || named(b) - named(a) || b.r - a.r)[0];
    api.focusParts(ps); api.openCard(best, from); showStage();
  }

  /* ---- shared pieces ---- */
  const exBtn = (ex: Exercise, act: (ex: Exercise) => void, role?: string) => btn('', () => act(ex), ex.name, role && h('small', '', role));
  const named = (ex: Exercise, k: MuscleKey) => withParts(api.nameOf(k), k, new Set(ex.parts));
  const link = (s: Source, text: string) => { const a = h('a', '', text); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.title = `${s.title}. ${s.ref}`; return a; };
  const refs = (ids?: string[]) => sourceGroups(sourcesOf(DATA, ids || [])).map(([title, ss]) => h('p', 'trefs', title + ': ', ...ss.flatMap((s, i) => [i ? ', ' : null, link(s, citations(ss)[i])])));
  const block = (title: string, ...body: (HTMLElement | string | null | undefined | false)[]) => { const kids = body.filter((k): k is HTMLElement => !!k); return kids.length ? [h('h3', '', title), ...kids] : []; };
  const para = (t?: string) => t ? h('p', '', t) : null;

  /* ---- list ---- */
  const fill = (s: HTMLSelectElement, all: string[], used: Set<string>) => all.filter(x => used.has(x)).forEach(x => s.append(new Option(x, x)));
  fill(pat, PATTERNS, new Set(DATA.exercises.map(e => e.pattern))); fill(eq, EQUIPMENT, new Set(DATA.exercises.flatMap(e => e.equipment)));
  function row(ex: Exercise, withPattern: boolean, why: string) {
    const b = btn('trow', () => hooks.page(ex), h('span', 'tn', ex.name), h('span', 'tm', [withPattern && ex.pattern, LEVELS[ex.level], ex.equipment.join(', ')].filter(Boolean).join(' · ')), why && h('span', 'tw', (isStretch(ex) ? 'Stretches ' : 'Works ') + why));
    b.dataset.ex = ex.id; return h('li', '', b);
  }
  const folds = createFolds('bodymap.movements.open'), all = DATA.exercises.length;
  // what is chosen in the two fields, under the number it leads to: each comes off with one press, and both together
  const applied = h('div', 'tapplied'); applied.setAttribute('role', 'group'); applied.setAttribute('aria-label', 'Chosen filters'); count.after(applied);
  /** What was pressed goes away: the field that it stood for shows what holds now, over the start of the new list. */
  function unfilter(...fields: HTMLSelectElement[]) { fields.forEach(f => { f.value = ''; }); renderList(); fields[0].focus(); }
  function renderFilters() {
    const on = [pat, eq].filter(f => f.value); applied.hidden = !on.length;
    applied.replaceChildren(...on.map(f => { const b = btn('frame', () => unfilter(f), f.value + ' ', h('span', '', '×')); b.setAttribute('aria-label', `${f.value}: remove this filter`); return b; }), ...(on.length > 1 ? [btn('mvall', () => unfilter(...on), 'Clear filters')] : []));
  }
  function renderList() {
    const { hits, used } = search(ix, { q: find.value, pattern: pat.value, equipment: eq.value }), asked = !!find.value.trim(), filtered = !!(pat.value || eq.value);
    count.textContent = used ? `No exact match. Showing “${used}”: ${hits.length}` : hits.length ? `${hits.length === all ? all : `${hits.length} of ${all}`} exercises` : all ? `No exercise matches. ${[asked && 'Try another word', filtered && 'remove a filter'].filter(Boolean).join(' or ').replace(/^r/, 'R')}.` : 'The exercise list is empty.';
    renderFilters();
    if (asked) list.replaceChildren(h('ul', 'tlist', ...hits.map(x => row(x.ex, true, x.why))));
    else list.replaceChildren(...folds.draw(PATTERNS.flatMap((p): Fold[] => {
      const xs = hits.filter(x => x.ex.pattern === p); if (!xs.length) return [];
      const note = eq.value ? `${xs.length} of ${DATA.exercises.filter(e => e.pattern === p).length} · ${eq.value}` : String(xs.length); // the heading stays in view when the fields do not
      return [{ name: p, note, body: h('ul', 'tlist', ...xs.map(x => row(x.ex, false, ''))) }];
    }), filtered, 'kinds'));
    sync();
  }
  function sync() {
    list.querySelectorAll<HTMLElement>('[data-ex]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ex === lit?.id)));
    clearB.disabled = !lit; watching.forEach(f => f());
  }
  find.addEventListener('input', renderList); pat.addEventListener('change', renderList); eq.addEventListener('change', renderList);
  clearB.addEventListener('click', clear);
  function clear() { const was = lit; api.setTrain(null); focusRow(was); api.announce('Exercise highlight cleared'); }

  /** The place is open: what had the focus may just have gone with the page of an exercise. */
  function toList(focus: Exercise | null = null) { reveal(focus ?? lit); if (focus || document.activeElement?.closest('[hidden]')) focusRow(focus); }
  /** Its kind opens, so that its row can be seen. "My session" is on the figure like an exercise, but is none of the list. */
  function reveal(ex: Exercise | null) { if (ex && ix.byId.has(ex.id)) folds.reveal(ex.pattern); }
  function focusRow(ex: Exercise | null) { // not the search field: on a phone that would open the keyboard
    reveal(ex); const rows = [...list.querySelectorAll<HTMLElement>('[data-ex]')].filter(r => !r.closest('[hidden]'));
    const b = rows.find(r => r.dataset.ex === ex?.id) || rows[0] || list.querySelector<HTMLElement>('.mreg button') || browse.querySelector<HTMLElement>('h2');
    if (b) { if (b.localName === 'h2') b.tabIndex = -1; b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' }); }
  }

  /* ---- guide in the muscle card ---- */
  const guide = h('div', 'guide'); guide.id = 'card-guide'; guide.hidden = true; guide.tabIndex = 0; guide.setAttribute('role', 'region'); guide.setAttribute('aria-label', 'Muscle guide');
  const guideB = btn('', () => { guideOpen = !guideOpen; showGuide(); if (guideOpen) guide.scrollTop = 0; }, 'How to train it'); guideB.setAttribute('aria-controls', 'card-guide');
  let guideOpen = false, guideKey = '';
  function showGuide() { const on = guideOpen && !!guide.childElementCount; guide.hidden = !on; guideB.setAttribute('aria-expanded', String(on)); get('#card').classList.toggle('gopen', on); }
  function fromCard(ex: Exercise) { hooks.closeCard(); hooks.page(ex); if (!wide()) api.canvas.focus({ preventScroll: true }); } // there the figure is what the reader is looking at
  function cardGuide(p: Part, acts: HTMLElement) {
    if (guide.parentElement !== acts.parentElement) acts.after(guide);
    const id = p.grp === 'b' ? '' : p.k + '|' + p.row; if (id !== guideKey) { guideKey = id; guide.replaceChildren(...(id ? guideFor(p.k, p.row) : [])); guide.scrollTop = 0; }
    guideB.textContent = p.d === 1 || !trains(p.k) ? 'About it' : 'How to train it'; // fascia and tendons are not trained by themselves; for some muscles (masseter) the atlas says nothing about it
    if (guide.childElementCount) acts.append(guideB);
    showGuide();
  }
  const trains = (k: MuscleKey) => { const t = exercisesFor(ix, k); return !!DATA.muscles[k]?.train || t.primary.length + t.secondary.length > 0; };
  function guideFor(k: MuscleKey, title: string): Node[] {
    const m = DATA.muscles[k], t = exercisesFor(ix, k), group = api.nameOf(k), n = t.primary.length + t.secondary.length + t.stretch.length + t.alsoStretch.length;
    const pick = (main: Exercise[], other: Exercise[], max: number) => { const l = [...main, ...other].slice(0, max); return l.length ? h('div', 'tbtns words', ...l.map(ex => exBtn(ex, fromCard, roles(ex)[main.includes(ex) ? 0 : 1]))) : null; };
    const out: Node[] = m ? [
      ...block('Attachments', m.origin && h('p', '', h('b', '', 'From '), m.origin), m.insertion && h('p', '', h('b', '', 'To '), m.insertion)),
      ...block('Nerve', para(m.nerve)), ...block('What it does', m.actions?.length ? h('ul', 'tacts', ...m.actions.map(a => h('li', '', a))) : null),
      ...block('In daily life', para(m.daily)), ...block('Feel it', para(m.feel)), ...block('Train it', para(m.train || (t.primary.length ? '' : 'Not trained directly.'))), ...block('Stretch it', para(m.stretch)), ...block('Fascial neighbours', para(m.fascia)),
    ] : [];
    out.push(...block('Trained by', pick(t.primary, t.secondary, MAX_TRAIN)), ...block('Stretched by', pick(t.stretch, t.alsoStretch, MAX_STRETCH)));
    if (n > Math.min(MAX_TRAIN, t.primary.length + t.secondary.length) + Math.min(MAX_STRETCH, t.stretch.length + t.alsoStretch.length)) out.push(h('div', 'tbtns words', btn('more', () => browseFor(group), `All ${n} exercises and stretches`)));
    if (m) out.push(...refs(m.sources));
    if (out.length && group.toLowerCase() !== title.toLowerCase()) out.unshift(h('p', 'trefs', 'About the group: ' + group));
    return out;
  }
  function browseFor(name: string) { // the list, searched for one muscle
    hooks.closeCard(); find.value = name; pat.value = eq.value = ''; renderList(); hooks.selectTab('train');
    panel.scrollTop = 0; if (!wide()) panel.scrollIntoView({ block: 'start' }); focusRow(null);
  }

  /* ---- under the line detail ---- */
  function lineSection(id: LineId) {
    const t = DATA.lines[id], pick = (ids: string[]) => ids.map(x => ix.byId.get(x)).filter((e): e is Exercise => !!e);
    const load = t ? pick(t.load) : exercisesOnLine(ix, id).filter(e => !isStretch(e)), lengthen = t ? pick(t.lengthen) : exercisesOnLine(ix, id).filter(isStretch);
    if (!t && !load.length && !lengthen.length) return null;
    const btns = (es: Exercise[]) => es.length ? h('div', 'tbtns words', ...es.map(e => exBtn(e, hooks.page))) : null;
    return h('div', 'kv ltrain', h('h2', '', 'Training this line'), t && para(t.idea), ...block('Load it', btns(load)), ...block('Lengthen it', btns(lengthen)), ...(t ? block('What research shows', para(t.evidence), ...refs(t.sources)) : []));
  }

  /* ---- sources ---- */
  const used = sourcesUsed(DATA), srcEl = get('#tr-sources');
  srcEl.hidden = !used.length; srcEl.querySelector('summary')!.textContent = `Studies, references and further reading (${used.length})`;
  srcEl.append(...sourceGroups(used).flatMap(([title, ss]) => [h('h3', '', title), h('ul', '', ...ss.map(s => h('li', '', link(s, s.title), ' ' + s.ref)))]),
    h('p', '', 'Most attachments and nerves were compared with StatPearls chapters; the rest follow standard anatomy. The textbooks were not consulted.'));
  renderList();
  // when the highlight ends, the bar goes away and Clear is switched off: neither may keep the focus
  return { light, lit: () => lit, open: hooks.page, showMuscle, showStage, watch: f => { watching.push(f); }, roles: () => lit ? roles(lit) : ['main', 'assists'], ended() { const at = document.activeElement; if (bar.contains(at) || at === clearB) api.canvas.focus({ preventScroll: true }); lit = null; bar.hidden = true; sync(); }, cardGuide, lineSection, list: toList, listed: () => true };
}
