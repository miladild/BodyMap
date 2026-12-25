// Movement search: the box in the page header and the result that says which muscles work and how the model links them.
import aliasData from './aliases.json';
import { searchMovements, missingMovement, splitVersus, type Aliases, type MatchReason, type SearchHit } from './search';
import { compareMovements, COMPARE_NOTE, type Comparison, type JointSide } from './compare';
import { analyseMovement, CAVEATS, type LineAnalysis, type MovementAnalysis, type Station, type WorkedMuscle } from './analyse';
import { contacts, type Contact } from './contact';
import { jointActions, type JointAction } from './actions';
import { PARTS_NOTE, partsBasis, rests, withParts } from '../info/parts';
import { DATA } from '../train/data';
import { citations, sourceGroups, sourcesOf, studied, STUDIES_NOTE } from '../train/index-data';
import type { TrainUI } from '../train';
import type { AppApi } from '../app-api';
import type { Exercise, MuscleKey, Source } from '../info/schema';
import type { Line, LineId, Part } from '../types';

export interface MoveHooks { lines: readonly Line[]; lines3d: Readonly<Record<string, { hl: readonly number[] }>>; train: TrainUI; selectTab(id: string): void; sessionButton?(ex: Exercise): HTMLButtonElement }
export interface MoveUI {
  open(ex: Exercise): void;  // show the result for one exercise
  compare(a: Exercise, b: Exercise): void;
  tab(): void;               // its tab is in front now
  sync(): void;              // the highlight, the drawn lines or the station changed
  loaded(): void;            // the model has arrived: the lines can be worked out now
}
export const EXAMPLES = ['chest press', 'squat', 'pull up'];
const SHOWN = 7, PAIRS = 3, PARTNERS = 3, OFF = 3; // suggestions; rows, partners per row and muscles off the lines before "Show all"
const ALIASES = aliasData as unknown as Aliases;

type Kid = Node | string | null | undefined | false;
// All text goes in as text nodes.
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k): k is Node | string => !!k)); return e;
}
function btn(cls: string, act: (b: HTMLButtonElement) => void, ...kids: Kid[]) { const b = h('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', () => act(b)); return b; }
const get = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;

const STATUS = { main: 'main muscle', assist: 'assisting muscle', passes: 'passes through' } as const;
const STRETCH_STATUS = { main: 'stretched', assist: 'also stretched', passes: 'passes through' } as const;
const EV_CLASS = { strong: 'strong', partial: 'partial', moderate: 'partial', none: 'none', na: 'na' } as const;
interface Option { text: string; sub: string; run(): void }
interface Suggestions { options: Option[]; note: string }

export function initMovement(api: AppApi, hooks: MoveHooks): MoveUI {
  const { train } = hooks;
  const input = get<HTMLInputElement>('#mv-q'), listEl = get('#mv-list'), body = get('#mv-body'), tab = get('#t-move'), panel = get('aside.panel');
  const byId = new Map(DATA.exercises.map(e => [e.id, e]));
  const find = (q: string) => searchMovements(q, DATA.exercises, ALIASES, api.nameOf);

  let other: Exercise | null = null; // the second exercise while two are compared; current is the first
  let current: Exercise | null = null, result: MovementAnalysis | null = null, touching: Contact[] = [], focus: LineId | null = null, query = '', others: SearchHit[] = [];

  /* ---------------- the search boxes ---------------- */
  function why(r: MatchReason | undefined, ex: Exercise, typedText: string) {
    const typed = !r || r.kind === 'name' || (r.kind === 'alias' && r.matched === typedText.trim().toLowerCase()); // repeating what was typed says nothing: name the muscles
    const t = typed ? ex.primary.slice(0, 2).map(api.nameOf).join(', ') + (ex.primary.length > 2 ? ' …' : '') : r.kind === 'alias' ? `for “${r.matched}”` : r.kind === 'muscle' ? `${r.role === 'main' ? 'main' : 'assists'}: ${r.matched}` : r.matched;
    return r?.typo ? t + ' · spelling' : t;
  }
  /** A field with a list of suggestions under it. leave: Escape when the list is closed and the field empty. */
  function combo(input: HTMLInputElement, listEl: HTMLElement, id: string, suggestions: (q: string) => Suggestions, submit: (q: string) => void, leave?: () => void) {
    let options: Option[] = [], active = -1;
    const shut = () => { listEl.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
    const pick = (o: Option) => { shut(); o.run(); };
    function suggest() {
      const q = input.value.trim(), found = suggestions(q), note = found.note; options = found.options;
      active = -1; input.removeAttribute('aria-activedescendant');
      const hint = h('div', 'msnote', note); hint.setAttribute('aria-hidden', 'true'); // not an option, and it is announced
      listEl.replaceChildren(...(note ? [hint] : []), ...options.map((o, i) => {
        const b = h('div', 'msopt', h('span', '', o.text), h('small', '', o.sub)); b.id = id + i; b.setAttribute('role', 'option'); b.setAttribute('aria-selected', 'false');
        b.addEventListener('click', () => pick(o));
        return b;
      }));
      listEl.hidden = false; input.setAttribute('aria-expanded', 'true');
      if (q) api.announce(options.length ? `${options.length} suggestion${options.length === 1 ? '' : 's'}${note ? '. ' + note : ''}` : note, 600);
    }
    function mark(i: number) {
      active = i;
      listEl.querySelectorAll<HTMLElement>('.msopt').forEach((o, n) => { o.setAttribute('aria-selected', String(n === i)); o.classList.toggle('on', n === i); if (n === i) o.scrollIntoView({ block: 'nearest' }); });
      if (i >= 0) input.setAttribute('aria-activedescendant', id + i); else input.removeAttribute('aria-activedescendant');
    }
    input.addEventListener('input', suggest);
    input.addEventListener('focus', suggest);
    input.addEventListener('click', () => { if (listEl.hidden) suggest(); });
    input.addEventListener('blur', shut);
    listEl.addEventListener('mousedown', e => e.preventDefault()); // also on its scrollbar: the field keeps the focus
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (listEl.hidden) suggest();
        const n = options.length; if (n) mark(e.key === 'ArrowDown' ? (active + 1) % n : (active <= 0 ? n : active) - 1);
      } else if (e.key === 'Enter') {
        e.preventDefault(); if (!listEl.hidden && options[active]) pick(options[active]); else submit(input.value);
      } else if (e.key === 'Escape' && (leave || !listEl.hidden || input.value)) { // first the list, then the text; the figure stays
        e.preventDefault(); e.stopPropagation(); if (!listEl.hidden) shut(); else if (input.value) input.value = ''; else leave!();
      }
    });
    return { shut };
  }

  const hitOption = (id: string, sub: string, q: string): Option => { const ex = byId.get(id)!; return { text: ex.name, sub, run: () => choose(ex, q, find(q)) }; };
  /** Exercises to set against a, best first. With nothing typed: others of the same pattern. */
  const seconds = (a: Exercise, q: string): { ex: Exercise; sub: string }[] => q
    ? find(q).filter(x => x.id !== a.id).slice(0, SHOWN).map(x => ({ ex: byId.get(x.id)!, sub: why(x.why[0], byId.get(x.id)!, q) }))
    : DATA.exercises.filter(e => e.pattern === a.pattern && e.id !== a.id).slice(0, 5).map(ex => ({ ex, sub: ex.pattern }));
  const noMatch = (q: string) => { const m = missingMovement(q, ALIASES); return m ? `“${m.name}” is not in the atlas.` : q.length < 2 ? 'Type a little more' : 'No exercise matches. Try a movement or a muscle.'; };
  function versusSuggestions([x, y]: [string, string]): Suggestions {
    const first = find(x)[0]; if (!first) return { options: [], note: noMatch(x) };
    const a = byId.get(first.id)!, list = seconds(a, y);
    return { options: list.map(s => ({ text: `${a.name} vs ${s.ex.name}`, sub: 'compare', run: () => compare(a, s.ex) })), note: list.length ? y ? '' : 'Type the second movement' : y ? noMatch(y) : 'Type the second movement' };
  }
  function suggestions(q: string): Suggestions {
    const mine = q ? [] : (api.views?.mine() ?? []).map(({ text, sub, run }) => ({ text, sub, run })); // favourites and recently viewed
    if (!q) return { options: [...mine, ...EXAMPLES.map(x => ({ text: x, sub: 'example', run: () => submit(x) }))], note: 'Type a movement or a muscle' };
    const vs = splitVersus(q); if (vs) return versusSuggestions(vs);
    const hits = find(q), missing = hits.length ? null : missingMovement(q, ALIASES);
    if (missing) return { options: missing.closest.filter(id => byId.has(id)).map(id => hitOption(id, byId.get(id)!.pattern, byId.get(id)!.name)), note: `“${missing.name}” is not in the atlas. Closest:` };
    return { options: hits.slice(0, SHOWN).map(x => hitOption(x.id, why(x.why[0], byId.get(x.id)!, q), q)), note: hits.length ? '' : noMatch(q) };
  }
  /** Enter, or an example: the best exercise for what was typed, or what to say when there is none. */
  function submit(text: string) {
    const q = text.trim(); if (!q) return;
    input.value = q; box.shut();
    const vs = splitVersus(q);
    if (vs && vs[1]) {
      const first = find(vs[0])[0]; if (!first) return notFound(vs[0]);
      const second = find(vs[1]); if (!second.length) return notFound(vs[1]);
      const a = byId.get(first.id)!;
      if (second[0].id !== a.id) return compare(a, byId.get(second[0].id)!);
      choose(a, vs[0], find(vs[0])); return api.announce(`Both sides are ${a.name}. Pick another movement to compare with.`);
    }
    const one = vs ? vs[0] : q, hits = find(one);
    if (hits.length) choose(byId.get(hits[0].id)!, one, hits); else notFound(one);
  }
  const box = combo(input, listEl, 'mv-opt-', suggestions, submit);
  document.querySelectorAll<HTMLElement>('.mschips button[data-q]').forEach(b => b.addEventListener('click', () => submit(b.dataset.q!)));
  document.addEventListener('keydown', e => { // "/" from anywhere
    const at = e.target as Element | null;
    if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || (at && ['INPUT', 'TEXTAREA', 'SELECT'].includes(at.tagName))) return;
    e.preventDefault(); input.focus(); input.select?.();
  });

  /** A button that opens a second search box, for the movement to set against a. */
  function picker(a: Exercise, label: string): [HTMLButtonElement, HTMLElement] {
    const field = h('input'); field.type = 'search'; field.id = 'mv-cmp-q'; field.autocomplete = 'off'; field.spellcheck = false; field.placeholder = 'Second movement, e.g. push up';
    for (const [k, v] of [['role', 'combobox'], ['aria-autocomplete', 'list'], ['aria-expanded', 'false'], ['aria-controls', 'mv-cmp-list']]) field.setAttribute(k, v);
    const list = h('div', 'mslist'); list.id = 'mv-cmp-list'; list.hidden = true; list.setAttribute('role', 'listbox'); list.setAttribute('aria-label', 'Movements to compare with');
    const name = h('label', 'sr', `Compare ${a.name} with`); name.htmlFor = field.id;
    const wrap = h('div', 'mvpick', name, h('div', 'msfield', field), list); wrap.hidden = true;
    const close = () => { wrap.hidden = true; open.setAttribute('aria-expanded', 'false'); field.value = ''; };
    const open = btn('frame', () => {
      if (!wrap.hidden) return close();
      wrap.hidden = false; open.setAttribute('aria-expanded', 'true'); field.focus();
    }, label);
    open.classList.add('cmpopen'); open.setAttribute('aria-expanded', 'false');
    const second = combo(field, list, 'mv-cmp-opt-', q => {
      const found = seconds(a, q);
      return { options: found.map(s => ({ text: s.ex.name, sub: s.sub, run: () => compare(a, s.ex) })), note: found.length ? q ? '' : 'Type a movement or a muscle' : q ? noMatch(q) : 'Type a movement or a muscle' };
    }, q => {
      const text = q.trim(); if (!text) return;
      const hit = find(text)[0];
      if (hit && hit.id !== a.id) { second.shut(); compare(a, byId.get(hit.id)!); } else api.announce(hit ? `That is ${a.name} already. Pick another movement.` : noMatch(text));
    }, () => { close(); open.focus(); });
    return [open, wrap];
  }

  /* ---------------- on the figure ---------------- */
  const shownHere = () => !!current && train.lit()?.id === current.id;
  const line = () => result?.lines.find(l => l.id === focus) || null;
  const marks = (l: LineAnalysis) => l.stations.map(s => s.status);
  function draw() {
    const l = line(); if (!l || !shownHere()) return;
    api.showChain({ draw: [...new Set([...result!.lines.filter(x => x.listed).map(x => x.id), l.id])], focus: l.id, marks: marks(l), step: -1 });
  }
  function show() { if (!current) return; if (other) return paint(); if (!shownHere()) { train.light(current); draw(); } else if (!api.chain()) draw(); }
  const firstWorked = (l: LineAnalysis) => Math.max(0, l.stations.findIndex(s => s.status !== 'passes'));
  function walk(i: number) {
    const l = line(); if (!l) return; show();
    api.walkChain(Math.max(0, Math.min(l.stations.length - 1, i))); train.showStage();
  }
  const stepBy = (d: number) => { const c = api.chain(), l = line(); if (c && l) walk(c.step < 0 ? firstWorked(l) : c.step + d); };

  // the step buttons over the figure, so that the chain can be walked without looking away
  const where = h('span', 'n');
  const barPrev = btn('', () => stepBy(-1), '‹'), barNext = btn('', () => stepBy(1), '›');
  const barStep = h('span', 'walk', barPrev, where, barNext);
  barPrev.setAttribute('aria-label', 'Previous station'); barNext.setAttribute('aria-label', 'Next station'); barStep.hidden = true;
  document.querySelector('.trainbar .tkeys')?.after(barStep); // before the close button

  const key = (cls: string, letter: string, ...text: Kid[]) => h('span', 'tk', h('i', cls, letter), ...text);
  const cmpBar = h('div', 'trainbar cmpbar', h('span', 'tkeys', key('ca', 'A', 'only'), key('cab', 'AB', 'both'), key('cb', 'B', 'only')),
    btn('x', () => { if (current) choose(current, query, others); api.canvas.focus({ preventScroll: true }); }, '×'));
  cmpBar.setAttribute('role', 'group'); cmpBar.querySelector('.x')!.setAttribute('aria-label', 'Leave the comparison'); cmpBar.hidden = true;
  get('#viewport').append(cmpBar);

  function sync() {
    const comparing = !!other && api.comparing();
    cmpBar.hidden = !comparing;
    const c = shownHere() ? api.chain() : null, l = line(), on = !!c && !!l && c.focus === l.id, step = on ? c.step : -1, n = l?.stations.length ?? 0;
    barStep.hidden = step < 0; const play = body.querySelector<HTMLElement>('.play'); if (play) play.hidden = shownHere() || comparing; // it is there already
    keepFocus(cmpBar, barStep, play);
    where.textContent = step < 0 ? '' : `${step + 1} / ${n}`;
    for (const [prev, next] of [[barPrev, barNext], ...(stepper ? [[stepper.prev, stepper.next]] : [])]) { // not `disabled`: that drops the keyboard focus
      prev.setAttribute('aria-disabled', String(step <= 0)); next.setAttribute('aria-disabled', String(step >= n - 1));
    }
    if (!stepper) return;
    stepper.at.textContent = step < 0 ? '' : `Station ${step + 1} of ${n}: ${l!.stations[step].name}`;
    stepper.prev.hidden = stepper.next.hidden = step < 0; keepFocus(stepper.prev, stepper.next);
    stepper.go.textContent = step < 0 ? 'Walk the chain' : 'Start again';
    body.querySelectorAll<HTMLElement>('.mvchain > li').forEach((li, i) => { li.classList.toggle('on', i === step); const b = li.querySelector('button')!; if (i === step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
  }
  let stepper: { go: HTMLElement; prev: HTMLElement; next: HTMLElement; at: HTMLElement } | null = null; // in the result
  /** A button that just went away must not take the keyboard focus with it. */
  function keepFocus(...gone: (HTMLElement | null)[]) {
    const at = document.activeElement, el = gone.find(e => e?.hidden && e.contains(at)); if (!el) return;
    (body.contains(el) ? body.querySelector<HTMLElement>('h2')! : api.canvas).focus({ preventScroll: true });
  }

  /* ---------------- the result ---------------- */
  const link = (s: Source, label: string) => { const a = h('a', '', label); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.title = `${s.title}. ${s.ref}`; return a; };
  const studies = (ids: string[]) => { const ss = sourcesOf(DATA, ids); return h('ul', 'tstud', ...ss.map((s, i) => h('li', '', link(s, citations(ss)[i]), studied(s)))); };
  const refs = (ids?: string[]) => sourceGroups(sourcesOf(DATA, ids || [])).map(([title, ss]) => h('p', 'trefs', title + ': ', ...ss.flatMap((s, i) => [i ? ', ' : null, link(s, citations(ss)[i])])));
  const muscle = (key: MuscleKey, cls: string, parts: readonly string[] = []) => { // parts: the ones an exercise names, of any muscle
    const b = btn(cls, x => train.showMuscle(key, x), withParts(api.nameOf(key), key, new Set(parts))); b.dataset.k = key; tagParts(b, parts); return b;
  };
  const tagParts = (b: HTMLElement, parts: readonly string[]) => { const mine = parts.filter(x => x.startsWith(b.dataset.k + '.')); if (mine.length) b.dataset.parts = mine.join(' '); };
  const muscles = (ws: WorkedMuscle[]) => h('span', 'mvms', ...ws.map(w => muscle(w.key, w.role)));
  const exButtons = (ids: string[]) => h('div', 'tbtns', ...ids.filter(id => byId.has(id)).map(id => btn('', () => choose(byId.get(id)!, query, others), byId.get(id)!.name)));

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
  /** The button that brings out what was folded away. */
  const showAll = (label: string, hidden: HTMLElement[], gone: HTMLElement[] = []) => hidden.length > 0 && btn('mvall', b => {
    hidden.forEach(x => x.hidden = false); gone.forEach(x => x.remove()); b.hidden = true;
    (hidden[0].tagName === 'BUTTON' ? hidden[0] : hidden[0].querySelector('button'))?.focus();
  }, label);

  function movesSection(ex: Exercise): HTMLElement[] {
    const rank = (j: JointAction) => j.holds ? 2 : j.muscles.some(k => ex.primary.includes(k)) ? 0 : 1; // what the main muscles move comes first, what is held last
    const moves = jointActions(ex.id).sort((a, b) => rank(a) - rank(b)); if (!moves.length) return [];
    const role = (k: MuscleKey) => ex.primary.includes(k) ? 'main' : ex.secondary.includes(k) ? 'assist' : 'passes';
    return [h('h3', '', 'What moves'), h('ul', 'mvjoints', ...moves.map(j => lights(h('li', j.holds ? 'holds' : '',
      h('p', '', h('b', '', j.joint), ' ', j.action, j.holds && h('small', '', 'holding')),
      h('div', 'mvms', ...j.muscles.map(k => muscle(k, role(k), ex.parts)))), k => k ? [k] : j.muscles)))];
  }

  function station(l: LineAnalysis, s: Station, stretch: boolean) {
    const onFigure = new Set(api.parts().map(p => p.k));
    const chips = [...s.worked.map(w => muscle(w.key, w.role)), ...(s.worked.length ? [] : s.keys.filter(k => onFigure.has(k)).map(k => muscle(k, 'passes')))];
    const go = btn('mvst', () => walk(s.index), h('span', 'dot', String(s.index + 1)), h('span', 't', s.name), h('small', '', (stretch ? STRETCH_STATUS : STATUS)[s.status]));
    go.title = s.note;
    const from = l.connections.find(c => c.from === s.index), inside = l.connections.some(c => c.from <= s.index && s.index < c.to);
    const later = l.stations.some(x => x.index > s.index && x.worked.length);
    const join = from ? `Follows on to ${l.stations[from.to].name}${from.via.length ? ' through ' + from.via.join(', ') : ''}`
      : s.worked.length && later && !inside ? 'No link to the next marked station: a muscle this exercise does not list lies between' : '';
    return h('li', [s.status, inside ? 'link' : ''].filter(Boolean).join(' '), go, chips.length > 0 && h('div', 'mvms', ...chips), join && h('p', 'mvjoin', join));
  }

  // which of the muscles lie against each other: one row per muscle, each pair once
  function touchSection(ex: Exercise): (HTMLElement | false)[] {
    const keys = [...ex.primary, ...ex.secondary]; if (keys.length < 2) return [];
    const role = (k: MuscleKey) => ex.primary.includes(k) ? 'main' : 'assist', named = (k: MuscleKey, bones: string[]) => { const b = muscle(k, role(k), ex.parts); if (bones.length) { b.append(h('small', '', bones.length > 3 ? `${bones.slice(0, 2).join(', ')} +${bones.length - 2}` : bones.join(', '))); b.title = `Both are fixed to: ${bones.join(', ')}`; } return b; };
    const found = keys.map(a => ({ a, with: touching.filter(c => c.a === a).sort((x, y) => y.share - x.share) })).filter(x => x.with.length);
    const hidden: HTMLElement[] = [], counts: HTMLElement[] = [];
    const fold = (els: HTMLElement[], max: number) => els.length - max > 1 ? els.slice(max) : []; // one more takes no more room than the button
    const rows = found.map(x => {
      const partners = x.with.map(c => named(c.b, c.bones)), cut = fold(partners, PARTNERS), group = h('span', 'mvms', ...partners);
      if (cut.length) { const n = h('span', 'n', `+${cut.length}`); cut.forEach(b => b.hidden = true); hidden.push(...cut); counts.push(n); group.append(n); }
      return lights(h('li', '', muscle(x.a, role(x.a), ex.parts), h('span', 'w', 'touches'), group), k => !k || k === x.a ? [x.a, ...x.with.map(c => c.b)] : [x.a, k]);
    });
    const rest = fold(rows, PAIRS); rest.forEach(li => li.hidden = true); hidden.unshift(...rest);
    return [h('h3', '', 'Muscles that touch'), ...(rows.length ? [h('ul', 'mvtouch', ...rows), showAll(`Show all ${touching.length} touching pairs`, hidden, counts),
      h('p', 'mvnote', 'Thin layers of fascia part muscles that lie against each other. Small print: bones both are fixed to. Measured on this model; it does not show that one pulls on the other.')]
      : [h('p', 'mvnote', 'None of them lie against each other on this model.')])];
  }

  function chainSection(r: MovementAnalysis): HTMLElement[] {
    const out: HTMLElement[] = [h('h3', '', 'Along the fascial lines')], l = line();
    const caveats = r.caveats.filter(c => c !== CAVEATS.stretch).map(c => h('p', 'mvnote', c)); // the stretch note stands at the top
    if (!r.lines.length || !l) {
      out.push(...caveats);
      return out;
    }
    if (r.lines.length > 1) {
      const [mine, crossed] = [true, false].map(listed => r.lines.filter(x => x.listed === listed).map(x => {
        const b = btn('', () => { focus = x.id; draw(); render(); body.querySelector<HTMLElement>(`[data-l="${x.id}"]`)?.focus({ preventScroll: true }); api.announce(`${x.name}. Evidence: ${x.evidenceLabel}.`); }, x.name);
        b.dataset.l = x.id; b.style.setProperty('--lc', x.color); b.setAttribute('aria-pressed', String(x.id === focus)); return b;
      }));
      for (const [tabs, word] of [[mine, ''], [crossed, mine.length ? 'Also crosses:' : 'Crosses:']] as const) {
        if (!tabs.length) continue;
        const g = h('div', 'mvlines', word && h('span', '', word), ...tabs); g.setAttribute('role', 'group'); g.setAttribute('aria-label', word || 'Fascial line'); out.push(g);
      }
    }
    const full = btn('mvline', () => { api.selectLine(l.id); hooks.selectTab('lines'); panel.scrollTop = 0; const t = get('#detail h2'); t.tabIndex = -1; t.focus({ preventScroll: true }); }, 'Open line');
    full.title = 'Open it in the Lines tab'; full.setAttribute('aria-label', `Open the ${l.name}`);
    const head = h('div', 'mvhead', h('b', '', l.name), h('span', 'ev ' + EV_CLASS[l.evidence], l.evidenceLabel)); head.style.setProperty('--lc', l.color);
    const chain = h('ol', 'mvchain', ...l.stations.map(s => station(l, s, r.stretch))); chain.style.setProperty('--lc', l.color);
    const at = stepper = { go: btn('go', () => walk(firstWorked(l)), 'Walk the chain'), prev: btn('', () => stepBy(-1), '‹ Previous'), next: btn('', () => stepBy(1), 'Next ›'), at: h('span', 'mvat') };
    out.push(head, h('p', 'mvev', l.evidenceText));
    if (!l.listed) out.push(h('p', 'mvnote', 'This exercise does not list the line; two or more of its muscles lie on it.'));
    out.push(h('div', 'mvwalk', at.go, at.prev, at.next, full, at.at),
      h('p', 'mvkey', h('i', 'main'), r.stretch ? 'stretched' : 'main', h('i', 'assist'), r.stretch ? 'also stretched' : 'assisting', h('i', 'passes'), 'the line only passes through'), chain);
    if (l.offStation.length) out.push(h('p', 'mvoff', 'Also on this line, at none of its stations: ', muscles(l.offStation)));
    if (r.notOnLines.length) {
      const off = r.notOnLines.map(w => h('li', '', muscle(w.key, w.role), w.on.length ? ` lies on the ${w.on.join(' and the ')}` : ' lies on no line of the model'));
      const cut = off.length - OFF > 1 ? off.slice(OFF) : []; cut.forEach(li => li.hidden = true);
      out.push(h('div', 'mvoff', r.lines.length > 1 ? 'On none of these lines:' : 'Not on this line:', h('ul', '', ...off), showAll(`Show all ${off.length}`, cut)));
    }
    out.push(...caveats);
    if (l.trainingEvidence) out.push(h('details', 'mvmore', h('summary', '', 'What research shows about training this line'), h('p', '', l.trainingEvidence), ...refs(l.sources)));
    return out;
  }

  function render() {
    if (other) return renderCompare();
    const ex = current!, r = result; stepper = null; api.light(null);
    const title = h('h2', '', ex.name); title.tabIndex = -1;
    const more = others.filter(x => x.id !== ex.id && x.score > others[0].score * 0.7).slice(0, 4).map(x => x.id);
    const stretch = ex.pattern === 'Mobility';
    const workedBlock = (label: string, keys: MuscleKey[], cls: 'main' | 'assist') => keys.length > 0 && lights(h('div', 'mvrole', h('span', 'w ' + cls, label), h('span', 'mvms', ...keys.map(k => chip(k, cls, ex.parts)))), own);
    const [versus, versusBox] = picker(ex, 'Compare with…');
    body.replaceChildren(...[
      title,
      h('p', 'tm', [ex.pattern, ex.equipment.join(', '), query && query.toLowerCase() !== ex.name.toLowerCase() && `best match for “${query}”`].filter(Boolean).join(' · ')),
      more.length > 0 && h('div', 'mvalso', h('span', '', 'Also:'), exButtons(more)),
      stretch && h('p', 'mvnote', CAVEATS.stretch),
      h('div', 'playrow', btn('play', () => { show(); train.showStage(); }, 'Show on figure'), versus, hooks.sessionButton?.(ex), api.views?.star({ kind: 'movement', id: ex.id })),
      versusBox,
      h('h3', '', stretch ? 'Muscles it stretches' : 'Muscles that work'),
      workedBlock(r?.mainLabel || (stretch ? 'Mainly stretched' : 'Main muscles'), ex.primary, 'main'),
      workedBlock(r?.assistLabel || (stretch ? 'Also stretched' : 'Assisting muscles'), ex.secondary, 'assist'),
      ex.parts?.length ? h('p', 'mvnote', `${PARTS_NOTE} ${partsBasis(ex, api.nameOf)}`) : null,
      ...movesSection(ex),
      ...(r ? [...touchSection(ex), ...chainSection(r)] : [h('h3', '', 'How they connect'), h('p', 'mvnote', api.V ? 'This is worked out from the 3D model. It appears once the figure has loaded.' : 'This is worked out from the 3D model, which is not available here.')]),
      h('h3', '', 'How to do it'), h('ol', 'thow', ...ex.how.map(s => h('li', '', s))),
      h('h3', '', stretch ? 'Where to feel the stretch' : 'Where to feel it'), h('p', '', ex.feel),
      h('h3', '', 'Avoid'), h('p', '', ex.avoid),
      ...(ex.sources?.length ? [h('h3', '', 'Related studies'), h('p', 'trefs', STUDIES_NOTE), studies(ex.sources)] : []),
      h('div', 'playrow', btn('frame', () => train.open(ex), 'Open in the Train tab')),
    ].filter((k): k is HTMLElement => !!k));
    sync();
  }

  /* ---------------- two exercises ---------------- */
  const lineIds = (ex: Exercise) => onModel(ex)?.lines.map(l => l.id) ?? ex.lines.filter(id => hooks.lines.some(l => l.id === id));
  const comparison = () => compareMovements(current!, other!, lineIds(current!), lineIds(other!));
  /** Only A, both and only B on the figure. */
  function paint() {
    const c = comparison();
    if (train.lit()) api.setTrain(null); // the Train tab's bar names one exercise: it has to go
    const a = current!, b = other!;
    api.setTrain({ primary: new Set([...c.aOnly.main, ...c.aOnly.assist]), secondary: new Set([...c.bOnly.main, ...c.bOnly.assist]), both: new Set(c.both.map(x => x.key)), parts: new Set(c.parts), partsOf: c.partsOf, note: p => sides(a, b, p) });
  }
  /** For the card of a muscle of a comparison: which side it is on, in the letters of the figure, and its role in each. */
  function sides(a: Exercise, b: Exercise, p: Part) {
    const [x, y] = [a, b].map(ex => {
      const stretch = ex.pattern === 'Mobility', k = p.k as MuscleKey;
      const role = ex.primary.includes(k) ? stretch ? 'stretched' : 'main' : ex.secondary.includes(k) ? stretch ? 'also stretched' : 'assisting' : '';
      const other = !!role && rests(new Set(ex.parts), p);
      return { in: !!role && !other, text: `${ex.name}: ${role ? role + (other ? ', another part named' : '') : 'not listed'}` };
    });
    const head = x.in && y.in ? 'Both A and B' : x.in ? 'A only' : y.in ? 'B only' : '';
    return `${head ? head + '. ' : ''}A, ${x.text}. B, ${y.text}.`;
  }
  const chip = (key: MuscleKey, cls: string, parts?: readonly string[], note?: string) => {
    const b = muscle(key, cls, parts);
    if (note) b.append(h('small', '', note));
    return b;
  };
  /** Three columns: only A, both, only B. */
  const columns = (cells: (Kid | Kid[])[]) => h('div', 'mvcmp', ...([['ca', 'A only'], ['cab', 'Both'], ['cb', 'B only']] as const).map(([cls, title], i) => {
    const kids = [cells[i]].flat().filter((k): k is Node | string => !!k);
    const col = h('div', cls, h('h4', '', title), ...(kids.length ? kids : [h('p', 'none', 'none')])); col.setAttribute('role', 'group'); col.setAttribute('aria-label', title);
    return col;
  }));
  const own = (k?: MuscleKey) => k ? [k] : []; // lights the muscle under the pointer only
  const group = (label: string, chips: HTMLElement[]) => chips.length > 0 && lights(h('div', 'mvrole', h('span', 'w', label), h('span', 'mvms', ...chips)), own);
  function muscleColumns(a: Exercise, b: Exercise, c: Comparison) {
    const words = (ex: Exercise) => ex.pattern === 'Mobility' ? ['Stretched', 'Also stretched'] as const : ['Main', 'Assisting'] as const;
    const side = (ex: Exercise, s: Comparison['aOnly'], cls: string) => [group(words(ex)[0], s.main.map(k => chip(k, cls, ex.parts))), group(words(ex)[1], s.assist.map(k => chip(k, cls, ex.parts)))];
    const shared = (k: MuscleKey) => { // the part of it each one names, when they differ
      const [x, y] = [a, b].map(ex => withParts(api.nameOf(k), k, new Set(ex.parts)));
      return x === y ? { parts: a.parts, lit: a.parts, note: '' } : { parts: [], lit: x !== api.nameOf(k) && y !== api.nameOf(k) ? [...a.parts!, ...b.parts!] : [], note: [x !== api.nameOf(k) && `A: ${x.slice(api.nameOf(k).length + 2, -1)}`, y !== api.nameOf(k) && `B: ${y.slice(api.nameOf(k).length + 2, -1)}`].filter(Boolean).join(', ') };
    };
    const inBoth = (pick: (s: Comparison['both'][number]) => boolean, note: (s: Comparison['both'][number]) => string) =>
      c.both.filter(pick).map(s => { const p = shared(s.key); const el = chip(s.key, 'cab', p.parts, [note(s), p.note].filter(Boolean).join(' · ')); tagParts(el, p.lit ?? []); return el; });
    const mixed = a.pattern === 'Mobility' || b.pattern === 'Mobility';
    return columns([
      side(a, c.aOnly, 'ca'),
      [group(mixed ? 'Main in both lists' : 'Main in both', inBoth(s => s.a === 'main' && s.b === 'main', () => '')), group('Main in one', inBoth(s => s.a !== s.b, s => `main in ${s.a === 'main' ? 'A' : 'B'}`)), group(mixed ? 'Second in both lists' : 'Assisting in both', inBoth(s => s.a === 'assist' && s.b === 'assist', () => ''))],
      side(b, c.bOnly, 'cb'),
    ]);
  }
  function jointList(c: Comparison): Kid[] {
    const say = (letter: 'A' | 'B', l: JointSide[]) => h('div', letter === 'A' ? 'ca' : 'cb', h('i', '', letter), ...(l.length ? l.map(e => h('p', '', e.action, e.holds && h('small', '', 'holding'))) : [h('p', 'none', 'not listed')]));
    return [h('h3', '', 'Joint actions that differ'),
      c.jointsDiffer.length ? h('ul', 'mvjoints mvdiff', ...c.jointsDiffer.map(j => lights(h('li', '', h('p', '', h('b', '', j.joint)), say('A', j.a), say('B', j.b)), () => j.muscles))) : h('p', 'mvnote', 'None in the atlas’s lists.'),
      c.jointsSame.length > 0 && h('p', 'mvnote', `Listed alike for both: ${c.jointsSame.join(', ')}.`)];
  }
  function lineColumns(c: Comparison): Kid[] {
    const names = (ids: LineId[]) => ids.length > 0 && h('ul', 'mvcmpl', ...ids.map(id => { const l = hooks.lines.find(x => x.id === id)!; const li = h('li', '', l.name); li.style.setProperty('--lc', l.color); return li; }));
    return [h('h3', '', 'Fascial lines'), columns([names(c.lines.aOnly), names(c.lines.both), names(c.lines.bOnly)]),
      h('p', 'mvnote', onModel(current!) ? 'Lines each exercise names, or that hold two or more of its muscles.' : 'Only the lines each exercise names. The rest is worked out once the 3D figure has loaded.'),
      h('p', 'mvnote', CAVEATS.model)];
  }
  function renderCompare() {
    const a = current!, b = other!, c = comparison();
    const title = h('h2', '', `${a.name} vs ${b.name}`); title.tabIndex = -1;
    const [again, pickB] = picker(a, 'Change B');
    const stretched = [a, b].filter(ex => ex.pattern === 'Mobility');
    body.replaceChildren(...[
      title,
      h('p', 'mvnote', COMPARE_NOTE),
      stretched.length > 0 && h('p', 'mvnote', `${stretched.map(x => x.name).join(' and ')}: a mobility exercise, its muscles are stretched, not trained.`),
      h('div', 'mvcmpkey', key('ca', 'A', a.name), key('cb', 'B', b.name)),
      h('div', 'playrow', btn('play', () => { show(); train.showStage(); }, 'Show on figure'), btn('frame', () => { choose(a, query, others); body.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }); }, `Back to ${a.name}`), again),
      pickB,
      h('h3', '', 'Muscles'), muscleColumns(a, b, c),
      c.parts.length > 0 && h('p', 'mvnote', PARTS_NOTE),
      ...jointList(c),
      ...lineColumns(c),
    ].filter((k): k is HTMLElement => !!k));
    sync();
  }
  function compare(a: Exercise, b: Exercise) {
    current = a; other = b; query = ''; others = []; result = focus = stepper = null; api.light(null);
    input.value = `${a.name} vs ${b.name}`; box.shut();
    paint(); renderCompare(); reveal(); train.showStage();
    api.announce(`Comparing ${a.name} with ${b.name}. On the figure: only ${a.name}, both, and only ${b.name} each have a colour.`);
  }

  let packOf: Part[] | null = null, parts: Part[] = [];
  /** The exercise on the lines of the model; null until the model has loaded. */
  function onModel(ex: Exercise): MovementAnalysis | null {
    const all = api.parts(); if (!all.length) return null;
    if (packOf !== all) { packOf = all; parts = all.filter(p => p.grp === 'm'); } // in pack order, which lines3d counts in; kept: contacts() needs the same array each time
    return analyseMovement(ex, { lines: hooks.lines, lines3d: hooks.lines3d, parts, nameOf: api.nameOf, training: DATA.lines });
  }
  function analyse(ex: Exercise): MovementAnalysis | null {
    const r = onModel(ex); if (r) touching = contacts([...ex.primary, ...ex.secondary], parts, api.morph());
    return r;
  }
  const defaultLine = (r: MovementAnalysis | null) => (r?.lines.find(l => l.stations.some(s => s.status !== 'passes')) || r?.lines[0])?.id ?? null;

  function reveal() {
    tab.hidden = false; hooks.selectTab('move'); panel.scrollTop = 0;
    body.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }
  function choose(ex: Exercise, q: string, hits: SearchHit[]) {
    other = null; current = ex; query = q; others = hits; result = analyse(ex); focus = defaultLine(result);
    input.value = ex.name; box.shut();
    train.light(ex); draw(); render(); reveal(); train.showStage();
  }
  function notFound(q: string) {
    const missing = missingMovement(q, ALIASES);
    if (shownHere() || api.comparing()) api.setTrain(null); // the figure must not look like an answer
    other = current = result = focus = stepper = null; query = q; others = []; api.light(null);
    const title = h('h2', '', missing ? `“${missing.name}” is not in the atlas` : `Nothing matches “${q}”`); title.tabIndex = -1;
    body.replaceChildren(...[title,
      h('p', 'mvnote', missing ? missing.note : 'Try the name of a movement (row, hinge, plank) or of a muscle (glutes, lats).'),
      h('h3', '', missing ? 'Closest in the atlas' : 'For example'),
      missing ? exButtons(missing.closest) : h('div', 'tbtns', ...EXAMPLES.map(x => btn('', () => submit(x), x))),
    ]);
    sync(); reveal(); api.announce(title.textContent!);
  }

  return {
    open: ex => choose(ex, '', []),
    compare,
    tab() { if (current) api.views?.seen(other ? { kind: 'compare', id: current.id, b: other.id } : { kind: 'movement', id: current.id }); },
    sync,
    loaded() {
      if (!current || result && !other) return;
      const had = body.contains(document.activeElement); // searched before the model was there: the result is drawn again
      if (other) renderCompare(); else { result = analyse(current); focus = defaultLine(result); draw(); render(); }
      if (had && !body.contains(document.activeElement)) body.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    },
  };
}
