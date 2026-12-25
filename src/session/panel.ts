// "My session": a set of movements the user builds, and what the atlas's lists say it covers. Saved in this browser.
import aliasData from '../movement/aliases.json';
import STATIONS from '../movement/stations.json';
import { searchMovements, type Aliases } from '../movement/search';
import { REGION, REGIONS } from '../dissect-data';
import { DATA } from '../train/data';
import { PARTS_NOTE, withParts } from '../info/parts';
import { EVIDENCE_LABEL } from '../movement/analyse';
import type { TrainUI } from '../train';
import type { AppApi } from '../app-api';
import type { Exercise, MuscleKey } from '../info/schema';
import type { Line } from '../types';
import { asExercise, cleanIds, coverage, SESSION_ID, type Coverage, type CoverageData, type LineCover, type MuscleStatus, type Suggestion } from './coverage';

export interface SessionHooks { lines: readonly Line[]; train: TrainUI; selectTab(id: string): void }
export interface SessionUI {
  button(ex: Exercise): HTMLButtonElement; // adds or removes one exercise, for a movement result
  open(): void;
  tab(): void;                             // its tab is in front now
}
const KEY = 'bodymap.session', FOUND = 6;
const ALIASES = aliasData as unknown as Aliases;

type Kid = Node | string | null | undefined | false;
// All text goes in as text nodes.
function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter((k): k is Node | string => !!k)); return e;
}
function btn(cls: string, act: (b: HTMLButtonElement) => void, ...kids: Kid[]) { const b = h('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', () => act(b)); return b; }
const get = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;

export function initSession(api: AppApi, hooks: SessionHooks): SessionUI {
  const { train } = hooks;
  const data: CoverageData = { exercises: DATA.exercises, lines: hooks.lines, stations: STATIONS as unknown as CoverageData['stations'], aside: k => REGION[k] === 'Head & neck' };
  const byId = new Map(DATA.exercises.map(e => [e.id, e]));
  const tab = get('#t-session'), sheet = get('#tab-session'), panel = get('aside.panel'), open = get<HTMLButtonElement>('#ses-open');
  const input = get<HTMLInputElement>('#ses-find'), found = get('#ses-found'), msg = get('#ses-msg'), body = get('#ses-body');

  let ids: string[] = [], before: string[] | null = null, due = ''; // before: the set as it was until the last removal; due: what to say when the hidden panel is drawn
  try { ids = cleanIds(JSON.parse(localStorage.getItem(KEY) || '[]'), DATA.exercises); } catch { /* no storage, or not ours: starts empty */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* kept for this visit */ } };
  const count = () => `${ids.length} movement${ids.length === 1 ? '' : 's'}`;

  /* ---------------- changing the set ---------------- */
  function change(next: string[], said: string, undoable: boolean) {
    before = undoable ? ids : null; ids = next; save();
    if (train.lit()?.id === SESSION_ID) show(); // the figure follows
    keepFocus(() => { render(said); results(); });
    api.announce(`${said} ${count()} in your session.`);
  }
  const add = (ex: Exercise) => { if (!ids.includes(ex.id)) change([...ids, ex.id], `Added ${ex.name}.`, false); };
  const remove = (ex: Exercise) => change(ids.filter(x => x !== ex.id), `Removed ${ex.name}.`, true);
  const toggle = (ex: Exercise) => ids.includes(ex.id) ? remove(ex) : add(ex);
  const label = (b: HTMLElement) => { const on = ids.includes(b.dataset.ses!); b.textContent = on ? '✓ My session' : '+ My session'; b.setAttribute('aria-pressed', String(on)); };

  /** Whatever had the focus is drawn anew: it goes to the same control, or to the heading. */
  function keepFocus(draw: () => void) {
    const at = document.activeElement as HTMLElement | null, inside = !!at && get('#tab-session').contains(at), key = at?.dataset.f;
    draw();
    if (!inside || at!.isConnected && !at!.closest('[hidden]')) return;
    (key && get('#tab-session').querySelector<HTMLElement>(`[data-f="${key}"]`) || get('#tab-session h2')).focus({ preventScroll: true });
  }
  const keyed = <E extends HTMLElement>(e: E, key: string) => { e.dataset.f = key; return e; };

  /* ---------------- search ---------------- */
  const hits = () => { const q = input.value.trim(); return q ? searchMovements(q, DATA.exercises, ALIASES, api.nameOf).slice(0, FOUND).map(x => byId.get(x.id)!) : []; };
  function results() {
    const list = hits();
    found.replaceChildren(...list.map(ex => {
      const on = ids.includes(ex.id), b = keyed(btn('', () => toggle(ex), ex.name, h('small', '', on ? 'added · remove' : 'add')), 'hit-' + ex.id);
      b.setAttribute('aria-pressed', String(on)); return b;
    }), ...(input.value.trim() && !list.length ? [h('p', 'mvnote', 'No exercise matches.')] : []));
  }
  input.addEventListener('input', () => { results(); const n = hits().length; if (input.value.trim()) api.announce(n ? `${n} exercise${n === 1 ? '' : 's'} listed` : 'No exercise matches', 600); });
  input.addEventListener('keydown', e => { if (e.key !== 'Enter') return; e.preventDefault(); const first = hits()[0]; if (first) add(first); });

  /* ---------------- on the figure ---------------- */
  function show() {
    const ex = asExercise(coverage(ids, data));
    if (ex) train.light(ex); else if (train.lit()?.id === SESSION_ID) api.setTrain(null);
  }

  /* ---------------- what is covered ---------------- */
  const muscle = (k: MuscleKey, cls: string, parts: ReadonlySet<string>) => keyed(btn(cls, b => train.showMuscle(k, b), withParts(api.nameOf(k), k, parts)), 'm-' + k);
  const WORDS: [MuscleStatus, string, string][] = [['main', 'Main', 'main'], ['assist', 'Assisting', 'assist'], ['stretch', 'Stretched only', 'passes'], ['none', 'Not listed', 'passes']];
  function areas(c: Coverage): HTMLElement[] {
    const parts = new Set<string>(c.parts);
    return REGIONS.flatMap(region => {
      const mine = [...c.muscles.keys()].filter(k => REGION[k] === region).sort((a, b) => api.nameOf(a).localeCompare(api.nameOf(b))); if (!mine.length) return [];
      const rows = WORDS.flatMap(([status, word, cls]) => {
        const ks = mine.filter(k => c.muscles.get(k) === status); if (!ks.length) return [];
        const chips = h('span', 'mvms', ...ks.map(k => muscle(k, cls, parts)));
        return [status === 'none' ? h('details', 'mvmore', h('summary', '', `${word} (${ks.length})`), chips) : h('div', 'sesrow', h('span', 'w', word), chips)];
      });
      const worked = mine.filter(k => c.muscles.get(k) === 'main' || c.muscles.get(k) === 'assist').length;
      return [h('h4', '', region, h('span', '', `${worked} of ${mine.length} worked`)), ...rows];
    });
  }
  const few = (all: string[]) => all.slice(0, 3).join(', ') + (all.length > 3 ? ` and ${all.length - 3} more` : '');
  function lineWords({ status, by, muscles }: LineCover) {
    const on = few(muscles.map(api.nameOf));
    if (status === 'main') return `Listed for ${few(by.map(e => e.name))}`;
    if (status === 'assist') return `Listed for none of them, but worked muscles lie on it: ${on}`;
    if (status === 'stretch') return `Only stretched: ${few(by.map(e => e.name))}`;
    return muscles.length ? `One worked muscle lies on it: ${on}` : 'No worked muscle lies on it';
  }
  const lineList = (c: Coverage) => h('ul', 'seslines', ...hooks.lines.map(l => {
    const s = c.lines.get(l.id)!, li = h('li', s.status, h('b', '', l.name), h('span', 'ev ' + (l.ev === 'moderate' ? 'partial' : l.ev), EVIDENCE_LABEL[l.ev]), h('small', '', lineWords(s))); li.style.setProperty('--lc', l.color); return li;
  }));
  function suggestion(s: Suggestion, key: string) {
    const list = (ks: MuscleKey[]) => ks.map(api.nameOf).join(', ');
    const b = keyed(btn('', () => add(s.ex), h('span', 'add', '+'), s.ex.name), key); b.setAttribute('aria-label', `Add ${s.ex.name}`);
    return h('li', '', b, h('small', '', [s.main.length && `New as main: ${list(s.main)}`, s.assist.length && `New as assisting: ${list(s.assist)}`].filter(Boolean).join('. ') || 'Adds no new muscle'));
  }

  function render(said = '') {
    open.textContent = ids.length ? `My session (${ids.length})` : 'My session';
    document.querySelectorAll<HTMLElement>('button[data-ses]').forEach(label);
    if (sheet.hidden) { due = said || ' '; return; } // drawn when it is opened
    due = ''; const c = coverage(ids, data);
    msg.replaceChildren(...(said.trim() ? [h('span', '', said)] : []), ...(before ? [keyed(btn('mvall', () => change(before!, 'Restored.', false), 'Undo'), 'undo')] : []));
    if (!ids.length) { body.replaceChildren(h('p', 'mvnote', 'Nothing added yet. Search above, or use “+ My session” in a movement result.')); return; }
    const of = (s: MuscleStatus) => [...c.muscles.values()].filter(x => x === s).length;
    const stretches = c.chosen.filter(e => e.pattern === 'Mobility').length;
    body.replaceChildren(...[
      h('h3', '', `Movements (${ids.length})`),
      h('ul', 'seslist', ...c.chosen.map(ex => h('li', '',
        keyed(btn('ses-ex', () => train.open(ex), ex.name, h('small', '', ex.pattern)), 'ex-' + ex.id),
        (() => { const b = keyed(btn('ses-rm', () => remove(ex), '×'), 'rm-' + ex.id); b.setAttribute('aria-label', `Remove ${ex.name}`); return b; })()))),
      h('div', 'playrow', keyed(btn('frame', () => { show(); train.showStage(); }, 'Show on figure'), 'show'), keyed(btn('frame', () => change([], 'Cleared.', true), 'Clear all'), 'clear')),
      stretches > 0 && h('p', 'mvnote', stretches === ids.length ? 'Only mobility exercises: the figure shows what they stretch.' : 'Mobility exercises stretch their muscles; on the figure and in the counts below those are not worked.'),
      h('h3', '', 'Muscles'),
      h('p', '', `${of('main')} main, ${of('assist')} assisting, ${of('stretch')} stretched only, ${of('none')} not listed, of the ${c.muscles.size} muscles that the atlas’s exercises name. A muscle that helps a little may be missing from an exercise’s list.`),
      c.parts.length > 0 && h('p', 'mvnote', PARTS_NOTE),
      ...areas(c),
      h('h3', '', 'Fascial lines'), lineList(c), h('p', 'mvnote', 'The badge is the evidence for the line itself. The lines are the Anatomy Trains model, not settled anatomy, and which exercise is listed for which line is this atlas’s own judgement.'),
      h('h3', '', 'Movement patterns not in the set'),
      h('p', 'mvnote', 'Each exercise counts under one pattern. Suggestions go by the muscles that an exercise would add, not counting the head and neck.'),
      ...(c.missing.length ? c.missing.map(m => h('div', 'sesgap', h('h4', '', m.pattern), h('ul', '', ...m.suggestions.map(s => suggestion(s, `gap-${s.ex.id}`)))))
        : [h('p', 'mvnote', 'Squat, hinge, lunge, push, pull, core and carry are each there.')]),
      ...(c.fill.length ? [h('h3', '', c.missing.length ? 'Others that add the most muscles' : 'Would add the most muscles'), h('div', 'sesgap', h('ul', '', ...c.fill.map(s => suggestion(s, `fill-${s.ex.id}`))))] : []),
    ].filter((k): k is HTMLElement => !!k));
  }

  function openPanel() {
    tab.hidden = false; hooks.selectTab('session'); panel.scrollTop = 0;
    if (panel.getBoundingClientRect().top < 0 || !matchMedia('(min-width:901px)').matches) panel.scrollIntoView({ block: 'start' });
    get('#tab-session h2').focus({ preventScroll: true });
  }
  open.addEventListener('click', openPanel);
  render();
  return {
    button(ex) {
      const b = btn('sesadd', () => toggle(ex)); b.dataset.ses = ex.id; label(b); return b;
    },
    open: openPanel,
    tab() { if (due) { render(due); results(); } api.views?.seen({ kind: 'session', id: '' }); },
  };
}
