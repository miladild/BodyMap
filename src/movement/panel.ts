// The page of one movement, in the place "Movements": how to do it and its muscles first, then sections that open: what moves, the fascial lines, what touches, nerves, studies.
// The list it is opened from is src/train/index.ts. Its search is part of the one in the page header (src/search).
import { missingMovement, splitVersus, type SearchHit } from './search';
import { compareMovements, type Comparison } from './compare';
import { analyseMovement, CAVEATS, type LineAnalysis, type MovementAnalysis, type Station } from './analyse';
import { contacts, type Contact } from './contact';
import { jointActions, type JointAction } from './actions';
import { PARTS_NOTE, partsBasis } from '../info/parts';
import { DATA } from '../train/data';
import { LEVELS, roles, STUDIES_NOTE } from '../train/index-data';
import type { TrainUI } from '../train';
import type { AppApi } from '../app-api';
import type { Exercise, MuscleKey } from '../info/schema';
import type { Line, LineId, Part } from '../types';
import { $, btn, h, type Kid } from '../dom';
import { createFolds, type Fold } from '../ui/fold';
import { showFacts, toHeading } from '../ui/layout';
import type { Group, Suggestions } from '../search/combo';
import type { MovementHit } from '../search/find';
import { columns, count, createPieces, fold, key, own, refs, showAll, studies } from './pieces';
import { ALIASES, createSuggest } from './suggest';
import { createComparePage, sides } from './compare-page';

export interface MoveHooks { lines: readonly Line[]; lines3d: Readonly<Record<string, { hl: readonly number[] }>>; train: TrainUI; selectTab(id: string): void; sessionButton?(ex: Exercise): HTMLButtonElement; nerves?(ex: Exercise, before: () => void): HTMLElement[] }
export interface MoveUI {
  open(ex: Exercise): void;  // the page of one exercise, as it was left when it is still there
  compare(a: Exercise, b: Exercise): void;
  tab(): void;               // its page is in front now
  sync(): void;              // the highlight, the drawn lines or the station changed
  loaded(): void;            // the model has arrived: the lines can be worked out now
  /* for the search box */
  hits(q: string): MovementHit[];
  versus(q: string): Suggestions | null;                   // suggestions for "squat vs lunge"; null: it is no such query
  missing(q: string): { note: string; group: Group } | null; // a movement the atlas does not have, with the closest ones
  choose(id: string, q: string): void;                     // the result of a search for q
  submit(q: string): void;                                 // what q says as a movement, or that nothing matches
}
export const EXAMPLES = ['chest press', 'squat', 'pull up'];
const PAIRS = 3, PARTNERS = 3, OFF = 3; // rows, partners per row and muscles off the lines before "Show all"

const STATUS = { main: 'main muscle', assist: 'assisting muscle', passes: 'passes through' } as const;
const STRETCH_STATUS = { main: 'stretched', assist: 'also stretched', passes: 'passes through' } as const;
const EV_CLASS = { strong: 'strong', partial: 'partial', moderate: 'partial', none: 'none', na: 'na' } as const;

export function initMovement(api: AppApi, hooks: MoveHooks): MoveUI {
  const { train } = hooks;
  const input = $<HTMLInputElement>('#mv-q'), body = $('#mv-body'), panel = $('aside.panel');
  const { byId, find, why, versusSuggestions, missing, picker } = createSuggest(api, { choose, compare });

  let other: Exercise | null = null; // the second exercise while two are compared; current is the first
  let current: Exercise | null = null, result: MovementAnalysis | null = null, touching: Contact[] = [], focus: LineId | null = null, query = '', others: SearchHit[] = [], form = -1; // form: male or female, when what touches was measured
  const folds = createFolds('bodymap.movement.open'); // what the reader opens stays open, for the next movement too

  /** The best exercise for what was typed, or what to say when there is none. */
  function submit(text: string) {
    const q = text.trim(); if (!q) return;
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


  const cmpBar = h('div', 'trainbar cmpbar', h('span', 'tkeys', key('ca', 'A', 'only'), key('cab', 'AB', 'both'), key('cb', 'B', 'only')),
    h('span', 'off', btn('x', () => { if (current) choose(current, query, others); api.canvas.focus({ preventScroll: true }); }, 'Leave')));
  cmpBar.setAttribute('role', 'group'); cmpBar.querySelector('.x')!.setAttribute('aria-label', 'Leave the comparison'); cmpBar.hidden = true;
  $('#viewport').append(cmpBar);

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
  /** The way back to the list of all movements. "Clear" also ends the highlight. */
  function toList(clear: boolean) {
    const ex = current; if (clear) { api.setTrain(null); api.announce('Exercise highlight cleared'); }
    hooks.selectTab('train'); train.list(ex);
  }
  const nav = () => h('div', 'tnav', btn('', () => toList(false), '‹ All movements'), btn('', () => toList(true), 'Clear'));
  const exButtons = (ids: string[]) => h('div', 'tbtns words',...ids.filter(id => byId.has(id)).map(id => btn('', () => choose(byId.get(id)!, query, others), byId.get(id)!.name)));

  const { muscle, muscles, chip, lights, group } = createPieces(api, train);
  const comparePage = createComparePage(api, { muscle, muscles, chip, lights, group });

  function movesSection(ex: Exercise): Fold | null {
    const rank = (j: JointAction) => j.holds ? 2 : j.muscles.some(k => ex.primary.includes(k)) ? 0 : 1; // what the main muscles move comes first, what is held last
    const moves = jointActions(ex.id).sort((a, b) => rank(a) - rank(b)); if (!moves.length) return null;
    const role = (k: MuscleKey) => ex.primary.includes(k) ? 'main' : ex.secondary.includes(k) ? 'assist' : 'passes';
    return fold('What moves', count(moves.length, 'joint action'), h('ul', 'mvjoints', ...moves.map(j => lights(h('li', j.holds ? 'holds' : '',
      h('p', '', h('b', '', j.joint), ' ', j.action, j.holds && h('small', '', 'holding')),
      h('div', 'mvms', ...j.muscles.map(k => muscle(k, role(k), ex.parts)))), k => k ? [k] : j.muscles))));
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
  function touchSection(ex: Exercise): Fold | null {
    const keys = [...ex.primary, ...ex.secondary]; if (keys.length < 2) return null;
    const role = (k: MuscleKey) => ex.primary.includes(k) ? 'main' : 'assist', named = (k: MuscleKey, bones: string[]) => { const b = muscle(k, role(k), ex.parts); if (bones.length) { b.append(h('small', '', bones.length > 3 ? `${bones.slice(0, 2).join(', ')} +${bones.length - 2}` : bones.join(', '))); b.title = `Both are fixed to: ${bones.join(', ')}`; } return b; };
    const found = keys.map(a => ({ a, with: touching.filter(c => c.a === a).sort((x, y) => y.share - x.share) })).filter(x => x.with.length);
    const hidden: HTMLElement[] = [], counts: HTMLElement[] = [];
    const over = (els: HTMLElement[], max: number) => els.length - max > 1 ? els.slice(max) : []; // one more takes no more room than the button
    const rows = found.map(x => {
      const partners = x.with.map(c => named(c.b, c.bones)), cut = over(partners, PARTNERS), group = h('span', 'mvms', ...partners);
      if (cut.length) { const n = h('span', 'n', `+${cut.length}`); cut.forEach(b => b.hidden = true); hidden.push(...cut); counts.push(n); group.append(n); }
      return lights(h('li', '', muscle(x.a, role(x.a), ex.parts), h('span', 'w', 'touches'), group), k => !k || k === x.a ? [x.a, ...x.with.map(c => c.b)] : [x.a, k]);
    });
    const rest = over(rows, PAIRS); rest.forEach(li => li.hidden = true); hidden.unshift(...rest);
    return fold('Muscles that touch', touching.length ? count(touching.length, 'pair') : 'none', ...(rows.length ? [h('ul', 'mvtouch', ...rows), showAll(`Show all ${touching.length} touching pairs`, hidden, counts),
      h('p', 'mvnote', 'Thin layers of fascia part muscles that lie against each other. Small print: bones both are fixed to. Measured on this model; it does not show that one pulls on the other.')]
      : [h('p', 'mvnote', 'None of them lie against each other on this model.')]));
  }

  function chainSection(r: MovementAnalysis): Fold {
    const out: HTMLElement[] = [], l = line(), done = () => fold('Along the fascial lines', r.lines.length ? count(r.lines.length, 'line') + ' of the model' : 'none listed', ...out);
    const caveats = r.caveats.filter(c => c !== CAVEATS.stretch).map(c => h('p', 'mvnote', c)); // the stretch note stands at the top
    if (!r.lines.length || !l) {
      out.push(...caveats);
      return done();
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
    const full = btn('mvline', () => toLine(l.id), 'Open the line');
    full.title = 'Its own page, under Lines'; full.setAttribute('aria-label', `Open the line: ${l.name}`);
    const head = h('div', 'mvhead', h('b', '', l.name), h('span', 'ev ' + EV_CLASS[l.evidence], l.evidenceLabel)); head.style.setProperty('--lc', l.color);
    const chain = h('ol', 'mvchain', ...l.stations.map(s => station(l, s, r.stretch))); chain.style.setProperty('--lc', l.color);
    const at = stepper = { go: btn('go', () => walk(firstWorked(l)), 'Walk the chain'), prev: btn('', () => stepBy(-1), '‹ Previous'), next: btn('', () => stepBy(1), 'Next ›'), at: h('span', 'mvat') };
    out.push(head, h('p', 'mvev', l.evidenceText));
    if (!l.listed) out.push(h('p', 'mvnote', 'This exercise does not list the line; two or more of its muscles lie on it.'));
    out.push(h('div', 'mvwalk', at.go, at.prev, at.next, full, at.at),
      h('p', 'mvkey', h('span', '', h('i', 'main'), r.stretch ? 'stretched' : 'main'), h('span', '', h('i', 'assist'), r.stretch ? 'also stretched' : 'assisting'), h('span', '', h('i', 'passes'), 'the line only passes through')), chain);
    if (l.offStation.length) out.push(h('p', 'mvoff', 'Also on this line, at none of its stations: ', muscles(l.offStation)));
    if (r.notOnLines.length) {
      const off = r.notOnLines.map(w => h('li', '', muscle(w.key, w.role), w.on.length ? ` lies on the ${w.on.join(' and the ')}` : ' lies on no line of the model'));
      const cut = off.length - OFF > 1 ? off.slice(OFF) : []; cut.forEach(li => li.hidden = true);
      out.push(h('div', 'mvoff', r.lines.length > 1 ? 'On none of these lines:' : 'Not on this line:', h('ul', '', ...off), showAll(`Show all ${off.length}`, cut)));
    }
    out.push(...caveats);
    if (l.trainingEvidence) out.push(h('details', 'mvmore', h('summary', '', 'What research shows about training this line'), h('p', '', l.trainingEvidence), ...refs(l.sources)));
    return done();
  }
  /** Before the model is there, or without it: the lines the exercise names, each with the way to its page. */
  function linesNamed(ex: Exercise): HTMLElement[] {
    const named = ex.lines.flatMap(id => { const l = hooks.lines.find(x => x.id === id); if (!l) return []; const b = btn('tline', () => toLine(id), h('b', '', id), ' ', l.name); b.style.setProperty('--lc', l.color); return [b]; });
    return [...(named.length ? [h('h3', '', 'Runs along these lines'), h('div', 'tbtns words', ...named), h('p', 'trefs', 'After the Anatomy Trains model. Each line shows how well it is supported.')] : []),
      h('h3', '', 'How they connect'), h('p', 'mvnote', api.V ? 'This is worked out from the 3D model. It appears once the figure has loaded.' : 'This is worked out from the 3D model, which is not available here.')];
  }
  /** The nerves come with their own heading (src/nerve/panel.ts): it becomes the one of the section. */
  function nerveSection(ex: Exercise): Fold | null {
    const [head, ...rest] = hooks.nerves?.(ex, show) ?? []; if (!head) return null;
    return fold(head.textContent!, count(rest.find(e => e.classList.contains('nvrows'))?.childElementCount ?? 0, 'nerve'), ...rest);
  }
  const studySection = (ids: string[] = []) => ids.length ? fold('Related studies', ids.length === 1 ? '1 study' : `${ids.length} studies`, h('p', 'trefs', STUDIES_NOTE), studies(ids)) : null;
  const toLine = (id: LineId) => { api.selectLine(id); hooks.selectTab('lines'); toHeading($('#detail h2')); };

  const about = (ex: Exercise) => [ex.pattern, LEVELS[ex.level], ex.equipment.join(', '), query && query.toLowerCase() !== ex.name.toLowerCase() && `best match for “${query}”`].filter(Boolean).join(' · ');
  function render() {
    if (other) return renderCompare();
    const ex = current!, r = result; stepper = null; api.light(null);
    const title = h('h2', '', ex.name); title.tabIndex = -1;
    const more = others.filter(x => x.id !== ex.id && x.score > others[0].score * 0.7).slice(0, 4).map(x => x.id);
    const stretch = ex.pattern === 'Mobility';
    // the label carries the letter of the key over the figure
    const workedBlock = (label: string, keys: MuscleKey[], cls: 'main' | 'assist') => keys.length > 0 && lights(h('div', 'mvrole', h('span', 'w tk', h('i', cls === 'main' ? '' : 'a', roles(ex)[+(cls !== 'main')][0].toUpperCase()), label), h('span', 'mvms', ...keys.map(k => chip(k, cls, ex.parts)))), own);
    const [versus, versusBox] = picker(ex, 'Compare with…');
    body.replaceChildren(...[
      nav(), title,
      h('p', 'tm', about(ex)),
      more.length > 0 && h('div', 'mvalso', h('span', '', 'Also:'), exButtons(more)),
      stretch && h('p', 'mvnote', CAVEATS.stretch),
      h('div', 'playrow', btn('play', () => { show(); train.showStage(); }, 'Show on figure'), hooks.sessionButton?.(ex), api.views?.star({ kind: 'movement', id: ex.id }), versus),
      versusBox,
      h('h3', '', 'How to do it'), h('ol', 'thow', ...ex.how.map(s => h('li', '', s))),
      h('h3', '', stretch ? 'Where to feel the stretch' : 'Where to feel it'), h('p', '', ex.feel),
      h('h3', '', 'Common mistake'), h('p', '', ex.avoid),
      h('h3', '', stretch ? 'Muscles it stretches' : 'Muscles that work'),
      workedBlock(r?.mainLabel || (stretch ? 'Mainly stretched' : 'Main muscles'), ex.primary, 'main'),
      workedBlock(r?.assistLabel || (stretch ? 'Also stretched' : 'Assisting muscles'), ex.secondary, 'assist'),
      ex.parts?.length ? h('p', 'mvnote', `${PARTS_NOTE} ${partsBasis(ex, api.nameOf)}`) : null,
      ...(r ? [] : linesNamed(ex)),
      ...folds.draw([movesSection(ex), r && chainSection(r), r && touchSection(ex), nerveSection(ex), studySection(ex.sources)].filter((x): x is Fold => !!x)),
    ].filter((k): k is HTMLElement => !!k));
    sync();
  }

  /* ---------------- two exercises ---------------- */
  const lineIds = (ex: Exercise) => onModel(ex)?.lines.map(l => l.id) ?? ex.lines.filter(id => hooks.lines.some(l => l.id === id));
  const comparison = () => compareMovements(current!, other!, lineIds(current!), lineIds(other!));
  /** Only A, both and only B on the figure. */
  function paint() {
    const c = comparison();
    if (train.lit()) api.setTrain(null); // the bar over the figure names one exercise: it has to go
    const a = current!, b = other!;
    api.setTrain({ primary: new Set([...c.aOnly.main, ...c.aOnly.assist]), secondary: new Set([...c.bOnly.main, ...c.bOnly.assist]), both: new Set(c.both.map(x => x.key)), parts: new Set(c.parts), partsOf: c.partsOf, note: p => sides(a, b, p) });
  }
  function lineColumns(c: Comparison): Kid[] {
    const names = (ids: LineId[]) => ids.length > 0 && h('ul', 'mvcmpl', ...ids.map(id => { const l = hooks.lines.find(x => x.id === id)!; const li = h('li', '', l.name); li.style.setProperty('--lc', l.color); return li; }));
    return [h('h3', '', 'Fascial lines'), columns([names(c.lines.aOnly), names(c.lines.both), names(c.lines.bOnly)]),
      h('p', 'mvnote', onModel(current!) ? 'Lines each exercise names, or that hold two or more of its muscles.' : 'Only the lines each exercise names. The rest is worked out once the 3D figure has loaded.'),
      h('p', 'mvnote', CAVEATS.model)];
  }
  function renderCompare() {
    const a = current!, b = other!, c = comparison();
    const [again, pickB] = picker(a, 'Change B');
    const play = [btn('play', () => { show(); train.showStage(); }, 'Show on figure'), btn('frame', () => { choose(a, query, others); body.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }); }, `Back to ${a.name}`), again];
    body.replaceChildren(...comparePage(a, b, c, nav(), play, pickB, lineColumns(c)));
    sync();
  }
  function compare(a: Exercise, b: Exercise) {
    current = a; other = b; query = ''; others = []; result = focus = stepper = null; api.light(null);
    input.value = ''; // the heading says it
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
    const r = onModel(ex); if (r) touching = contacts([...ex.primary, ...ex.secondary], parts, form = api.morph());
    return r;
  }
  const defaultLine = (r: MovementAnalysis | null) => (r?.lines.find(l => l.stations.some(s => s.status !== 'passes')) || r?.lines[0])?.id ?? null;

  function reveal() {
    hooks.selectTab('move'); panel.scrollTop = 0; showFacts();
    body.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
  }
  function choose(ex: Exercise, q: string, hits: SearchHit[]) {
    other = null; current = ex; query = q; others = hits; result = analyse(ex); focus = defaultLine(result);
    input.value = '';
    train.light(ex); draw(); render(); reveal(); train.showStage();
  }
  /** Back at the page that is still there: the chosen line and what was unfolded stay. What an earlier search said about it goes. */
  function again(ex: Exercise) {
    if (query) { query = ''; others = []; body.querySelector('.tm')!.textContent = about(ex); body.querySelector('.mvalso')?.remove(); }
    train.light(ex); draw(); reveal(); train.showStage();
  }
  function notFound(q: string) {
    const missing = missingMovement(q, ALIASES);
    if (shownHere() || api.comparing()) api.setTrain(null); // the figure must not look like an answer
    other = current = result = focus = stepper = null; query = q; others = []; api.light(null);
    const title = h('h2', 'two', missing ? `“${missing.name}” is not in the atlas` : `Nothing matches “${q}”`); title.tabIndex = -1;
    body.replaceChildren(...[nav(), title,
      h('p', 'mvnote', missing ? missing.note : 'Try the name of a movement (row, hinge, plank), a muscle (soleus, lats), a nerve or root level (radial, C6), a fascial line (Spiral Line), a fascia (plantar fascia) or a bone (scapula).'),
      h('h3', '', missing ? 'Closest in the atlas' : 'For example'),
      missing ? exButtons(missing.closest) : h('div', 'tbtns words',...EXAMPLES.map(x => btn('', () => submit(x), x))),
    ]);
    sync(); reveal(); api.announce(title.textContent!);
  }

  return {
    open(ex) { if (ex === current && !other && (!result || form === api.morph())) again(ex); else choose(ex, '', []); },
    compare, missing, submit,
    hits: q => find(q).map(x => { const ex = byId.get(x.id)!; return { id: x.id, name: ex.name, sub: why(x.why[0], ex, q), score: x.score, typo: !!x.why[0]?.typo }; }),
    versus(q) { const vs = splitVersus(q); return vs && versusSuggestions(vs); },
    choose: (id, q) => choose(byId.get(id)!, q, find(q)),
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
