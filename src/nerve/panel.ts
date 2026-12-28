// Nerves: the Nerves tab, the nerve supply in the muscle card and the nerves of a movement. The model has no nerves:
// their courses on the figure are schematic, and every place that shows them says so.
import { DATA } from '../train/data';
import { citations, sourceGroups, studied } from '../train/index-data';
import { leftPart } from '../muscle/rows';
import { ALSO, branchesOf, feelsOnly, GROUPS, isCord, isCranial, isLevel, levelName, levelsUsed, musclesOf, nerveIds, nerveOf, nerveSources, nervesForMuscles, noLevel, pathToCord, rootsText, searchNerves, suppliedBy, supplyOf, withBranches, type NerveRow } from './model';
import type { AppApi } from '../app-api';
import type { Exercise, MuscleKey, Source } from '../info/schema';
import type { Line } from '../types';
import { h, type Kid } from '../dom';
import { createFolds } from '../ui/fold';
import { showFacts, toHeading } from '../ui/layout';
import { scroller } from '../ui/places';

/** What is drawn of the nerves. ids: these bright, null = all alike; the layer (render.ts) lights their way to the spinal cord by itself. over: over what is on the figure now; otherwise on their own, with the muscles lit and the rest faded. to: only the branches to these muscles, with what leads there; without it the whole nerves. */
export interface NerveView { key: string; title: string; ids: readonly string[] | null; muscles: readonly string[]; over: boolean; to?: readonly string[]; layer?: true } // layer: the whole network as one of the layers of the figure, over everything and until it is switched off; not a page that Back leads to
export interface NerveFigure {
  show(v: NerveView | null): void;                  // draws them, or takes them away; calls sync()
  shown(): NerveView | null;
  preview(muscles: readonly string[] | null): void; // muscles lit while an entry of a list is hovered or focused
}
export interface NerveHooks {
  body: HTMLElement;                                // the empty section of the tab
  figure: NerveFigure;
  linesOf(muscle: string): Line[];                  // fascial lines drawn through it
  musclesOn(line: Line): string[];                  // and the other way round: the muscles of a line
  alone?(): void;                                   // for the whole network: whatever else is on the figure makes room, and all of the body is in view
  selectTab(id: string): void;
  showStage(): void;                                // on small screens: scroll up to the figure
  openMovement(ex: Exercise): void;
  seen(id: string): void;                           // a nerve is being looked at, or with the id of ALL_NERVES the whole network: for Back, Forward and the URL
  seenLevel?(levels: string): void;                 // the same for root levels, such as "C5-C6"
  star?(id: string): HTMLElement;                   // its favourite button
}
export interface NerveUI {
  open(id: string): void;                           // the page of a nerve, also on the figure; the id of ALL_NERVES: the list with the whole network
  level(q: string): void;                           // the nerves and muscles of root levels, such as "C6" or "C5 C6", also on the figure
  tab(): void;                                      // the tab is in front now
  list(focus?: boolean): void;                      // the list instead of the page of one nerve, what is on the figure stays; focus: the row of that nerve gets it
  listed(): boolean;                                // the list is there
  sync(): void;                                     // what is drawn of the nerves changed
  loaded(): void;                                   // the model has arrived
  cardSection(muscle: string): Node[];              // "Nerve supply" for the muscle card
  lineSection(line: Line): HTMLElement[];           // the nerves of the muscles on a fascial line
  atWork(ex: Exercise, before: () => void): HTMLElement[]; // the nerves of an exercise's muscles; before: puts the exercise on the figure
}
export const ALL_NERVES: NerveView = { key: 'all', title: 'Whole nerve network', ids: null, muscles: [], over: true };
export const SCHEMATIC = 'Schematic course: the model has no nerves. This one is placed by landmarks on its bones and muscles, drawn thicker than it is, and the real path varies from person to person.';
/** What the marks on the figure mean, each with a sample drawn like it. */
const KEY = { all: [['trunk', 'Thick: trunks and nerves'], ['branch', 'Thin: branches to the muscles'], ['enters', 'Violet dot: where a branch enters its muscle']], one: [['trunk', 'The nerve and its branches'], ['way', 'Its way to the spinal cord, in dashes'], ['muscle', 'The muscles it supplies'], ['enters', 'Where a branch enters its muscle']] };
const key = (of: string[][]) => h('ul', 'nvkey', ...of.map(([mark, text]) => { const i = h('i', mark); i.setAttribute('aria-hidden', 'true'); return h('li', '', i, text); }));
const APART = 'The lines follow the Anatomy Trains model, which is about fascia: muscles on one line need not share a nerve, and a nerve does not follow a line.';
const FOLD = 5, MOVES = 6; // rows before "Show all"; movements listed for a nerve
const STORE = 'bodymap.card.nerves';

function btn(cls: string, act: (b: HTMLButtonElement) => void, ...kids: Kid[]) { const b = h('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', () => act(b)); return b; }
const get = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;
/** Root levels, read out as "C5 to C7". */
function roots(rs: readonly string[], cls = '') {
  const text = rootsText(rs); if (!text.includes('–')) return h('small', cls, text);
  const seen = h('span', '', text); seen.setAttribute('aria-hidden', 'true'); return h('small', cls, seen, h('span', 'sr', rootsText(rs, ' to ')));
}

export function initNerves(api: AppApi, hooks: NerveHooks): NerveUI {
  const { figure } = hooks, panel = get('aside.panel');
  let shown: string | null = null, listTop = 0; // the nerve whose page is open; where the list was scrolled to
  const nameOf = (id: string) => nerveOf(id)?.name ?? id;
  const rows = () => [...api.rows().values()];

  /* ---------------- on the figure ---------------- */
  const takeOff = () => { figure.show(null); api.canvas.focus({ preventScroll: true }); api.announce('Nerves taken off the figure'); };
  const barName = h('b'), bar = h('div', 'trainbar nvbar', barName, h('span', 'nvs', 'schematic course'), btn('x', takeOff, 'Take off'));
  bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'Nerves shown on the figure'); bar.querySelector('.x')!.setAttribute('aria-label', 'Take off the nerves'); bar.hidden = true;
  get('#viewport').append(bar);

  /** The bar of a movement or a comparison gets a button for the nerves over it: seen where this bar has no room under that one (movements.css). */
  const offButtons = new Map<Element, HTMLElement>();
  function inOtherBars(on: boolean) {
    document.querySelectorAll('.trainbar .off').forEach(off => {
      let b = offButtons.get(off); if (!b) { b = btn('x nvoff', takeOff, 'Nerves off'); b.setAttribute('aria-label', 'Nerves off the figure'); off.append(b); offButtons.set(off, b); }
      b.hidden = !on;
    });
  }

  /** Each nerve with its way to the spinal cord. */
  const viewOf = (id: string): NerveView => ({ key: 'nerve ' + id, title: nameOf(id), ids: withBranches(id), muscles: musclesOf(id), over: false });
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
  function sync() {
    const v = figure.shown(), at = document.activeElement;
    if (!v && bar.contains(at)) api.canvas.focus({ preventScroll: true });
    marks.hidden = v?.key !== ALL_NERVES.key; bar.hidden = !v; inOtherBars(!!v); barName.textContent = v?.title ?? '';
    document.querySelectorAll<HTMLElement>('button[data-nv]').forEach(press);
  }

  let pointed = false; // a click or tap also moves the focus; only the keyboard's focus lights a muscle
  document.addEventListener('pointerdown', () => { pointed = true; }, true); document.addEventListener('keydown', () => { pointed = false; }, true);
  function lights<E extends HTMLElement>(b: E, muscles: readonly string[]): E {
    b.addEventListener('pointermove', () => figure.preview(muscles)); b.addEventListener('focus', () => { if (!pointed) figure.preview(muscles); });
    for (const off of ['pointerleave', 'blur']) b.addEventListener(off, () => figure.preview(null));
    return b;
  }

  /* ---------------- shared pieces ---------------- */
  const moved = (id: string) => musclesOf(id).filter(m => !feelsOnly(m)); // without the fascia and tendons it only feels
  const feeling = (muscles: readonly string[]) => muscles.every(feelsOnly) && h('small', '', 'feeling only');
  function openMuscle(muscle: string, from: HTMLElement) {
    const r = rows().find(x => x.name === muscle); if (!r) { api.announce(`${muscle} is not on the figure yet`); return; }
    api.openCard(leftPart(r.parts), from);
  }
  const muscleChip = (muscle: string, withRoots = true) => lights(btn('nvm', b => openMuscle(muscle, b), muscle, withRoots && roots(supplyOf(muscle)?.roots ?? []), feeling([muscle])), [muscle]);
  const nerveButton = (id: string, cls = 'nvn') => { const b = btn(cls, () => open(id), nameOf(id), roots(nerveOf(id)?.roots ?? [])); b.dataset.nerve = id; return b; };
  const levelButton = (level: string) => { const b = btn('nvl', () => findLevel(level), level); b.setAttribute('aria-label', `Nerves and muscles of root level ${level}`); return b; };
  const link = (s: Source, label: string) => { const a = h('a', '', label); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.title = `${s.title}. ${s.ref}`; return a; };
  const studies = (ss: Source[]) => h('ul', 'tstud', ...ss.map((s, i) => h('li', '', link(s, citations(ss)[i]), studied(s))));
  /** One row per nerve: its button, then what it supplies. */
  function nerveRows(list: NerveRow[], chips: (r: NerveRow) => HTMLElement[]): HTMLElement[] {
    const lis = list.map(r => { const ms = chips(r); return h('li', '', nerveButton(r.id), ms.length > 0 && h('div', 'mvms', ...ms)); }), cut = lis.length > FOLD + 1 ? lis.slice(FOLD) : [];
    cut.forEach(li => li.hidden = true);
    const all = cut.length > 0 && btn('mvall', b => { cut.forEach(li => li.hidden = false); b.hidden = true; cut[0].querySelector('button')!.focus(); }, `Show all ${lis.length} nerves`);
    return [h('ul', 'nvrows', ...lis), ...(all ? [all] : [])];
  }
  const muscleRows = (list: NerveRow[], withRoots = true) => nerveRows(list, r => r.muscles.map(m => muscleChip(m, withRoots)));

  /* ---------------- the list and the search ---------------- */
  const title = h('h2', '', 'Nerves'), input = h('input'), results = h('div', 'nvlist'); title.tabIndex = -1;
  input.type = 'search'; input.id = 'nv-find'; input.placeholder = 'Radial, C6, hamstrings'; input.autocomplete = 'off';
  const FIND = 'Find by nerve, root level or muscle', findLabel = h('label', 'flabel', FIND); findLabel.htmlFor = input.id; input.setAttribute('aria-label', FIND);
  const marks = key(KEY.all); marks.hidden = true; // while the whole network is drawn
  const browse = h('div', '', h('div', 'ph', title, h('div', 'mini', drawButton('', 'Show the whole network', ALL_NERVES, hooks.alone, () => hooks.seen(ALL_NERVES.key)))), marks,
    h('p', 'mvnote', 'Which nerve supplies which muscle. The courses on the figure are schematic: the model has no nerves.'),
    findLabel, input, results);
  const page = h('div', 'nvpage'); page.hidden = true;
  hooks.body.replaceChildren(browse, page);

  const about = () => { const of = new Map(rows().map(r => [r.name, { key: r.key, group: api.nameOf(r.key) }])); return (m: string) => of.get(m); };
  const hits = () => searchNerves(input.value, about());
  function row(id: string) {
    const n = nerveOf(id)!, supplies = moved(id).length;
    const b = btn('trow', () => open(id), h('span', 'tn', n.name), h('span', 'tm', roots(n.roots), n.roots.length > 0 && ' · ', supplies ? count(supplies, 'muscle') : 'no muscle of the model')); b.dataset.nerve = id;
    return h('li', '', b);
  }
  const group = (name: string, ids: string[]) => ids.length ? [h('h3', 'mreg', name, h('span', '', String(ids.length))), h('ul', 'tlist', ...ids.map(row))] : [];
  const folds = createFolds('bodymap.nerves.open'), listed = new Set(GROUPS.flatMap(g => g[1])), OTHERS = 'Others';
  const groups = () => [...GROUPS, [OTHERS, nerveIds().filter(id => !listed.has(id))] as const].map(([name, ids]) => [name, ids.filter(nerveOf)] as const).filter(([, ids]) => ids.length);
  function renderList() {
    if (!input.value.trim()) {
      const used = levelsUsed();
      results.replaceChildren(...(used.length ? [h('details', 'mvmore', h('summary', '', 'Find by root level'), h('div', 'nvlevels', ...used.map(levelButton)))] : []),
        ...folds.draw(groups().map(([name, ids]) => ({ name, note: String(ids.length), body: h('ul', 'tlist', ...ids.map(row)) })), false, 'groups'));
      return;
    }
    const f = hits(), out: Kid[] = [];
    if (f.badLevel) out.push(h('p', 'mvnote', noLevel(f.badLevel)));
    else if (!f.nerves.length && !f.rows.length) out.push(h('p', 'mvnote', f.levels.length ? `No nerve of the atlas carries ${f.levels.join(' and ')}.` : 'No nerve, root level or muscle matches. Try radial, L4 or deltoid.'));
    if (f.close && (f.nerves.length || f.rows.length)) out.push(h('p', 'mvnote', 'No exact match. Closest names:'));
    if (f.levels.length && f.rows.length) out.push(h('h3', 'mreg', `Nerves that carry ${f.levels.join(' and ')} and their muscles that name ${f.levels.length > 1 ? 'them' : 'it'}`), h('p', 'mvnote', 'Root levels differ a little between people and between books.'));
    out.push(...group('Nerves', f.nerves));
    if (!f.levels.length && f.rows.length) out.push(h('h3', 'mreg', 'Nerves of matching muscles'));
    if (f.rows.length) out.push(...muscleRows(f.rows));
    results.replaceChildren(...out.filter((k): k is Node => k instanceof Node));
  }
  function sayHits() {
    if (!input.value.trim()) { api.announce('All nerves listed', 600); return; }
    const f = hits(), n = new Set([...f.nerves, ...f.rows.map(r => r.id)]).size;
    api.announce(f.badLevel ? `There is no root level ${f.badLevel}` : n ? `${f.close ? 'No exact match. ' : ''}${count(n, 'nerve')} listed` : 'No match', 600);
  }
  input.addEventListener('input', () => { renderList(); sayHits(); });
  input.addEventListener('keydown', e => { // the best nerve; a root level has no best one
    if (e.key !== 'Enter') return; e.preventDefault(); const f = hits(), first = f.levels.length ? undefined : f.nerves[0] ?? f.rows[0]?.id; if (first) open(first);
  });
  function toList() { page.hidden = true; browse.hidden = false; shown = null; }
  function findLevel(level: string) {
    toList(); input.value = level; renderList(); hooks.selectTab('nerves'); panel.scrollTop = 0; showFacts(); title.focus({ preventScroll: true }); sayHits();
    const { levels, rows: carry } = hits(), name = levelName(level); if (!name) return;
    figure.show({ key: 'level ' + levels.join('-'), title: name, ids: carry.map(r => r.id).filter(id => !isCord(id)), muscles: [...new Set(carry.flatMap(r => r.muscles))].filter(m => !feelsOnly(m)), over: false });
    hooks.seenLevel?.(levels.join('-'));
  }
  function back(focus = true) {
    if (!shown) return; const was = shown; toList(); scroller().scrollTop = listTop; if (!focus) return;
    const b = results.querySelector<HTMLElement>(`[data-nerve="${was}"]`); if (b && !b.closest('[hidden]')) { b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest' }); } else title.focus({ preventScroll: true });
  }

  /* ---------------- one nerve ---------------- */
  const part = (name: string, ...kids: Kid[]): Kid[] => kids.some(Boolean) ? [h('h3', '', name), ...kids] : [];
  function chain(id: string): Kid[] {
    const path = pathToCord(id), end = path[path.length - 1];
    if (isCord(id)) return [];
    const steps = path.length > 1 && h('ol', 'nvchain', ...path.map((x, i) => {
      if (i) return h('li', isCord(x) ? 'cord' : '', nerveButton(x));
      const li = h('li', 'here', h('span', 'nvn', nameOf(x), roots(nerveOf(x)!.roots))); li.setAttribute('aria-current', 'true'); return li;
    }));
    return part(isCord(end) ? 'Its way to the spinal cord' : 'Where it comes from', steps,
      isCranial(id) && h('p', '', 'It is a cranial nerve: it comes from the brain, not from the spinal cord.'));
  }
  function supplies(id: string): Kid[] {
    const own = suppliedBy(id), below = withBranches(id).slice(1).map(b => ({ id: b, muscles: suppliedBy(b) })).filter(r => r.muscles.length);
    if (!own.length && !below.length) return part('Muscles', h('p', '', 'The atlas lists no muscle of the model for this nerve.'));
    return part('Muscles it supplies', own.length > 0 && h('div', 'mvms', ...own.map(m => muscleChip(m))),
      below.length > 0 && h('p', 'mvnote', own.length ? 'And through its branches:' : 'Through its branches:'), ...muscleRows(below));
  }
  /** Movements whose main muscles this nerve supplies, those that need the least besides first. */
  function movements(muscles: string[]): Kid[] {
    const mine = new Set(muscles), keys = new Set(rows().filter(r => mine.has(r.name)).map(r => r.key)), share = (ex: Exercise) => ex.primary.filter(k => keys.has(k)).length / ex.primary.length;
    const list = DATA.exercises.filter(ex => ex.pattern !== 'Mobility' && share(ex) > 0).sort((a, b) => share(b) - share(a) || a.level - b.level).slice(0, MOVES);
    return part('Movements with these as main muscles', list.length > 0 && h('div', 'tbtns words', ...list.map(ex => btn('', () => hooks.openMovement(ex), ex.name))));
  }
  function lines(id: string, muscles: string[]): Kid[] {
    const all = [...new Map(muscles.flatMap(hooks.linesOf).map(l => [l.id, l])).values()]; if (!all.length) return [];
    return part('Fascial lines through these muscles', h('div', 'tbtns words', ...all.map(l => {
      const b = btn('tline', () => { api.selectLine(l.id); figure.show({ ...viewOf(id), title: `${nameOf(id)} with the ${l.name}`, muscles: [], over: true }); hooks.selectTab('lines'); toHeading(get('#detail h2')); }, h('b', '', l.id), l.name); b.style.setProperty('--lc', l.color); return b;
    })), h('p', 'mvnote', `Opens the line with the nerve drawn over it. ${APART}`));
  }
  function sources(id: string): Kid[] {
    const own = nerveSources(nerveOf(id)!.sources), rest = nerveSources(suppliedBy(id).flatMap(m => supplyOf(m)!.sources)).filter(s => !own.includes(s));
    return [...sourceGroups(own).flatMap(([name, ss]) => part(name, studies(ss))), rest.length > 0 && h('details', 'mvmore', h('summary', '', `Sources for its muscles (${rest.length})`), studies(rest))];
  }
  function renderPage(id: string) {
    const n = nerveOf(id)!, muscles = moved(id), head = h('h2', '', n.name), branches = branchesOf(id); head.tabIndex = -1;
    const play = btn('play', () => { figure.show(viewOf(id)); hooks.showStage(); }, 'Show on figure'); play.dataset.nv = 'nerve ' + id; press(play);
    page.replaceChildren(...[
      h('div', 'tnav', btn('', () => back(), '‹ All nerves'), btn('', () => { figure.show(null); api.announce('Nerves taken off the figure'); }, 'Clear')), head,
      ALSO[id] && h('p', 'tm', 'Also called: ' + ALSO[id]),
      n.summary && h('p', 'nvsay', n.summary),
      h('div', 'playrow', play, hooks.star?.(id)),
      key(KEY.one.filter(([mark]) => mark !== 'way' || isCord(pathToCord(id).at(-1)!) && !isCord(id))),
      h('p', 'nvschem', SCHEMATIC),
      ...part('Root levels', n.roots.length > 0 && h('div', 'nvlevels', ...n.roots.map(r => isLevel(r) ? levelButton(r) : h('span', '', r)))),
      ...chain(id),
      ...part('Branches', branches.length > 0 && h('div', 'nvbranches', ...branches.map(b => nerveButton(b)))),
      ...supplies(id),
      ...part('Skin and joints it feels', n.feels && h('p', '', n.feels)),
      ...(isCord(id) ? [] : [...movements(muscles), ...lines(id, muscles)]), // for the cord that would be nearly all of them
      ...sources(id),
    ].filter((k): k is HTMLElement => !!k));
  }
  /** The whole network on the figure, the list of all nerves beside it. */
  function network() {
    toList(); hooks.selectTab('nerves'); hooks.alone?.(); figure.show(ALL_NERVES); hooks.seen(ALL_NERVES.key); panel.scrollTop = 0; showFacts(); title.focus({ preventScroll: true });
    api.announce(`${ALL_NERVES.title}${api.parts().length ? ' on the figure, as schematic courses' : ''}`);
  }
  function open(id: string) {
    if (id === ALL_NERVES.key) { network(); return; } if (!nerveOf(id)) return;
    if (!browse.hidden && !hooks.body.closest('[hidden]')) listTop = scroller().scrollTop;
    folds.reveal(groups().find(([, ids]) => ids.includes(id))![0]); // back at the list, its row is there
    shown = id; renderPage(id); browse.hidden = true; page.hidden = false; hooks.selectTab('nerves'); figure.show(viewOf(id)); panel.scrollTop = 0;
    showFacts(); page.querySelector('h2')!.focus({ preventScroll: true });
    const n = moved(id).length; api.announce(`${nameOf(id)}${api.parts().length ? ', schematic course on the figure' : ''}. ${n ? `Supplies ${count(n, 'muscle')}` : 'No muscle of the model listed'}.`);
  }

  /* ---------------- in the muscle card ---------------- */
  let sectionOpen = true; try { sectionOpen = localStorage.getItem(STORE) !== 'closed'; } catch { /* no storage here */ }
  function cardSection(muscle: string): Node[] {
    const s = supplyOf(muscle), ids = s?.nerves.filter(nerveOf) ?? []; if (!s || !ids.length) return [h('p', 'end', 'Nerve supply: the atlas lists no nerve for it.')];
    const ways = ids.map(id => pathToCord(id).slice(1).map(nameOf)).filter(w => w.length), srcs = nerveSources(s.sources);
    const d = h('details', 'sec', h('summary', '', h('h4', '', 'Nerve supply'), roots(s.roots)),
      h('ul', 'chips', ...ids.map(id => h('li', '', nerveButton(id, 'go lit nerve')))),
      ...[...new Set(ways.map(w => w.join(' → ')))].map(w => h('p', 'end', 'On to: ' + w)),
      s.note && h('p', 'end', s.note),
      h('div', 'nvdraw', drawButton('', ids.every(isCranial) ? 'Draw its path from the brain' : 'Draw its path to the spinal cord', { key: 'muscle ' + muscle, title: `Nerve supply: ${muscle}`, ids, muscles: [], over: true, to: [muscle] }), h('small', '', 'schematic course')),
      srcs.length > 0 && h('p', 'end', 'Sources: ', ...srcs.flatMap((x, i) => [i ? ', ' : null, link(x, citations(srcs)[i])])));
    d.dataset.sec = 'nerves'; d.open = sectionOpen;
    d.addEventListener('toggle', () => { if (d.open === sectionOpen) return; sectionOpen = d.open; try { localStorage.setItem(STORE, d.open ? 'open' : 'closed'); } catch { /* kept for this visit only */ } });
    return [d];
  }

  /* ---------------- under a fascial line ---------------- */
  function lineSection(line: Line): HTMLElement[] {
    const on = hooks.musclesOn(line), list = nervesForMuscles(on); if (!list.length) return [];
    const felt = [...new Set(on.filter(m => !feelsOnly(m)).flatMap(m => supplyOf(m)?.roots ?? []))].filter(isLevel);
    return [h('div', 'kv ltrain', h('h2', '', 'Nerves along this line'),
      h('div', 'nvdraw', drawButton('', 'Draw them on the figure', { key: 'line ' + line.id, title: `Nerves: ${line.name}`, ids: list.map(r => r.id), muscles: [], over: true, to: on }), h('small', '', 'schematic courses')),
      ...muscleRows(list, false), ...(felt.length ? [h('p', 'mvnote', 'Root levels of its muscles: ', roots(felt))] : []), h('p', 'mvnote', APART))];
  }

  /* ---------------- in a movement ---------------- */
  /** Muscles an exercise lists, as groups: a group of which a nerve supplies only some muscles is named by those. */
  function atWork(ex: Exercise, before: () => void): HTMLElement[] {
    const all = rows().filter(r => supplyOf(r.name)), of = (k: MuscleKey) => all.filter(r => r.key === k).map(r => r.name), keyOf = new Map(all.map(r => [r.name, r.key]));
    const list = nervesForMuscles([...ex.primary, ...ex.secondary].flatMap(of)); if (!list.length) return [];
    const chips = ({ muscles }: NerveRow) => [...new Set(muscles.map(m => keyOf.get(m)!))].flatMap(k => {
      const mine = muscles.filter(m => keyOf.get(m) === k), whole = mine.length === of(k).length;
      return (whole ? [[api.nameOf(k), mine] as const] : mine.map(m => [m, [m]] as const)).map(([name, ms]) => lights(btn(ex.primary.includes(k) ? 'main' : 'assist', b => openMuscle(ms[0], b), name, feeling(ms)), ms));
    });
    const stretch = ex.pattern === 'Mobility', main = [...new Set(ex.primary.flatMap(of).filter(m => !feelsOnly(m)).flatMap(m => supplyOf(m)!.roots))];
    return [h('h3', '', stretch ? 'Nerves of the stretched muscles' : 'Nerves at work'),
      ...nerveRows(list, chips),
      ...(main.length ? [h('p', 'mvnote', `Root levels of the ${stretch ? 'mainly stretched' : 'main'} muscles: `, roots(main))] : []),
      h('div', 'nvdraw', drawButton('', 'Draw them on the figure', { key: 'movement ' + ex.id, title: `Nerves: ${ex.name}`, ids: list.map(r => r.id), muscles: [], over: true, to: [...new Set(list.flatMap(r => r.muscles))] }, before), h('small', '', 'schematic courses')),
      h('p', 'mvnote', 'Which nerve supplies each muscle listed, from anatomy. It does not show how active a nerve is in this movement.')];
  }

  renderList();
  return {
    open, level: findLevel, sync, cardSection, lineSection, atWork, list: (focus = false) => back(focus), listed: () => !shown,
    tab() { if (shown) hooks.seen(shown); },
    loaded() { // group names, movements and lines come from the model
      const had = hooks.body.contains(document.activeElement), typing = document.activeElement === input;
      if (input.value.trim()) renderList(); if (shown) renderPage(shown);
      if (had && !typing && !hooks.body.contains(document.activeElement)) (shown ? page.querySelector('h2')! : title).focus({ preventScroll: true });
    },
  };
}
