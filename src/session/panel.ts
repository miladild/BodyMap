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
import type { Line, LineId } from '../types';
import { asExercise, cleanIds, coverage, linkHash, readLink, SESSION_ID, stationMarks, type Coverage, type CoverageData, type LineCover, type MuscleStatus, type Suggestion } from './coverage';
import { h, type Kid } from '../dom';
import { isWide } from '../ui/layout';

export interface SessionHooks { lines: readonly Line[]; train: TrainUI; selectTab(id: string): void; nerves?(ex: Exercise, before: () => void): HTMLElement[] }
export interface SessionUI {
  button(ex: Exercise): HTMLButtonElement; // adds or removes one exercise, for the page of a movement
  open(shared?: string): void;             // shared: the list of a session link
  tab(): void;                             // its tab is in front now
  loaded(): void;                          // the model has arrived
}
const KEY = 'bodymap.session', FOUND = 6, SHARED_ID = 'shared-session';
const ALIASES = aliasData as unknown as Aliases;

function btn(cls: string, act: (b: HTMLButtonElement) => void, ...kids: Kid[]) { const b = h('button', cls, ...kids); b.type = 'button'; b.addEventListener('click', () => act(b)); return b; }
const get = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;

export function initSession(api: AppApi, hooks: SessionHooks): SessionUI {
  const { train } = hooks;
  const data: CoverageData = { exercises: DATA.exercises, lines: hooks.lines, stations: STATIONS as unknown as CoverageData['stations'], aside: k => REGION[k] === 'Head & neck' };
  const byId = new Map(DATA.exercises.map(e => [e.id, e]));
  const tab = get('#t-session'), sheet = get('#tab-session'), panel = get('aside.panel');
  const intro = get('#tab-session .mvnote'); // only while the session is empty: after that its movements stand there
  const input = get<HTMLInputElement>('#ses-find'), found = get('#ses-found'), msg = get('#ses-msg'), body = get('#ses-body');

  let ids: string[] = [], before: string[] | null = null, due = ''; // before: the set as it was until the last removal; due: what to say when the hidden panel is drawn
  try { ids = cleanIds(JSON.parse(localStorage.getItem(KEY) || '[]'), DATA.exercises); } catch { /* no storage, or not ours: starts empty */ }
  let offer: string[] | null = null, linkText = ''; // offer: a link's movements, not yet taken; linkText: the link to copy by hand
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(ids)); } catch { /* kept for this visit */ } };
  const count = () => `${ids.length} movement${ids.length === 1 ? '' : 's'}`;

  /* ---------------- changing the set ---------------- */
  function change(next: string[], said: string, undoable: boolean, light = false) { // light: on the figure too, also when it was not there
    const line = drawnLine();
    before = undoable ? ids : null; ids = next; linkText = ''; save();
    if (light || train.lit()?.id === SESSION_ID) { show(); if (line && train.lit()?.id === SESSION_ID) draw(line); } // the figure follows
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

  /** The movements of a link, while the reader has not said what to do with them. Under a name of their own: they are not in "My session". */
  function showOffer() { const ex = offer && asExercise(coverage(offer, data)); if (ex) train.light({ ...ex, id: SHARED_ID, name: 'Shared session' }); }
  /** What is on the figure needs no button that shows it. */
  function showButtons() {
    for (const [key, id] of [['show', SESSION_ID], ['offer-show', SHARED_ID]]) {
      const b = body.querySelector<HTMLElement>(`[data-f="${key}"]`); if (!b) continue;
      const had = b === document.activeElement; b.hidden = train.lit()?.id === id; if (had && b.hidden) b.parentElement!.querySelector<HTMLElement>('button:not([hidden])')?.focus({ preventScroll: true }); // it stays in its row, which is in view
    }
  }
  train.watch(showButtons);

  /** The line drawn over the session on the figure. */
  const drawnLine = () => train.lit()?.id === SESSION_ID ? api.chain()?.focus ?? null : null;
  function draw(id: LineId) {
    const ex = asExercise(coverage(ids, data)); if (!ex) return;
    if (train.lit()?.id !== SESSION_ID) train.light(ex);
    api.showChain({ draw: [id], focus: id, marks: stationMarks(ex, data.stations[id] ?? []), step: -1 });
  }
  const pressed = () => body.querySelectorAll<HTMLElement>('button[data-line]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.line === drawnLine())));
  function tapLine(l: Line) {
    if (drawnLine() === l.id) { show(); api.announce(`${l.name} taken off the figure`); }
    else { draw(l.id); train.showStage(); api.announce(`${l.name} drawn over your session`); }
    pressed();
  }
  // the figure's own close button or a key can put the line away
  for (const type of ['click', 'keyup'] as const) document.addEventListener(type, () => { if (!sheet.hidden) pressed(); });

  /* ---------------- links ---------------- */
  function say(text: string) { render(text); api.announce([offer && 'A shared session: choose whether to add it to yours.', text].filter(Boolean).join(' ')); }
  /** A link never overwrites the saved session by itself: it fills an empty one (with Undo), otherwise it asks. The figure shows its movements at once. */
  function take(raw: string) {
    const { ids: theirs, unknown } = readLink(raw, DATA.exercises);
    const left = unknown ? `${unknown} name${unknown === 1 ? '' : 's'} in the link ${unknown === 1 ? 'is' : 'are'} not in the atlas and ${unknown === 1 ? 'was' : 'were'} left out.` : '';
    offer = null; before = null;
    if (!theirs.length) say('The link names no exercise of this atlas. Your session is unchanged.');
    else if (!ids.length) change(theirs, `Opened a shared session. ${left}`.trim(), true, true);
    else if (theirs.length === ids.length && theirs.every(x => ids.includes(x))) { show(); say(`Your session already has the movements of this link. ${left}`.trim()); }
    else { offer = theirs; showOffer(); say(left); }
  }
  function takeOffer(next: string[] | null, said: string) {
    const lit = train.lit()?.id === SHARED_ID; offer = null;
    if (next) change(next, said, true, lit); else { if (lit) api.setTrain(null); keepFocus(() => say(said)); }
  }
  function offerBox() {
    if (!offer) return null;
    const theirs = offer, names = theirs.map(id => byId.get(id)!.name).join(', ');
    return h('div', 'sesoffer',
      h('p', '', `A shared link has ${theirs.length} movement${theirs.length === 1 ? '' : 's'}: ${names}. Your saved session is unchanged.`),
      h('div', 'playrow',
        keyed(btn('frame', () => takeOffer([...new Set([...ids, ...theirs])], 'Added the shared movements.'), 'Add to mine'), 'offer-add'),
        ids.length > 0 && keyed(btn('frame', () => takeOffer(theirs, 'Replaced your session with the shared one.'), 'Replace mine'), 'offer-replace'),
        keyed(btn('frame', () => takeOffer(null, 'Left your session as it was.'), 'Ignore the link'), 'offer-keep'),
        keyed(btn('frame', () => { showOffer(); train.showStage(); }, 'Show on figure'), 'offer-show')));
  }
  /** The desktop app shows the page from an address inside itself, which opens nowhere else. */
  const shareable = () => { try { return !/^0\.0\.0\.\d$/.test(location.hostname); } catch { return true; } };
  async function copyLink() {
    before = null; // an Undo beside "Link copied" would seem to belong to it
    let page = ''; try { page = location.href.split('#')[0]; } catch { /* no address: the hash alone */ }
    const link = page + linkHash(ids);
    const late = new Promise<never>((_, no) => setTimeout(no, 1500)); late.catch(() => {}); // a browser that asks for permission may never answer; without a clipboard nothing waits for it
    try { await Promise.race([navigator.clipboard.writeText(link), late]); linkText = ''; keepFocus(() => say('Link copied.')); }
    catch { // refused, not answered, or no clipboard here: the text is there to copy by hand
      linkText = link; say('The link could not be copied for you. Select it below and copy it.');
      const box = body.querySelector<HTMLInputElement>('.sescopy'); box?.focus(); box?.select?.();
    }
  }
  function linkBox() {
    if (!linkText) return null;
    const box = keyed(h('input', 'sescopy'), 'link'); box.type = 'text'; box.readOnly = true; box.value = linkText;
    box.addEventListener('focus', () => box.select?.());
    return h('label', 'seslink', 'Link to this session', box);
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
    const s = c.lines.get(l.id)!, name = keyed(btn('sesline', () => tapLine(l), h('b', '', l.id), h('span', '', l.name)), 'line-' + l.id);
    name.dataset.line = l.id; name.setAttribute('aria-pressed', String(drawnLine() === l.id));
    const li = h('li', s.status, name, h('span', 'ev ' + (l.ev === 'moderate' ? 'partial' : l.ev), EVIDENCE_LABEL[l.ev]), h('small', '', lineWords(s))); li.style.setProperty('--lc', l.color); return li;
  }));
  function suggestion(s: Suggestion, key: string) {
    const list = (ks: MuscleKey[]) => ks.map(api.nameOf).join(', ');
    return h('li', '', keyed(btn('', () => add(s.ex), `Add ${s.ex.name}`), key), h('small', '', [s.main.length && `New as main: ${list(s.main)}`, s.assist.length && `New as assisting: ${list(s.assist)}`].filter(Boolean).join('. ') || 'Adds no new muscle'));
  }

  function render(said = '') {
    tab.textContent = ids.length ? `My session (${ids.length})` : 'My session';
    document.querySelectorAll<HTMLElement>('button[data-ses]').forEach(label);
    if (sheet.hidden) { due = said || ' '; return; } // drawn when it is opened
    due = ''; intro.hidden = !!ids.length; const c = coverage(ids, data), ex = asExercise(c);
    msg.replaceChildren(...(said.trim() ? [h('span', '', said)] : []), ...(before ? [keyed(btn('mvall', () => change(before!, 'Restored.', false), 'Undo'), 'undo')] : []));
    if (!ids.length) { body.replaceChildren(...[offerBox(), h('h3', '', 'Nothing added yet: start with one of these'),
      h('div', 'sesgap sesstart', h('ul', '', ...c.missing.map(m => h('li', '', keyed(btn('', () => add(m.suggestions[0].ex), `Add ${m.suggestions[0].ex.name}`), 'gap-' + m.suggestions[0].ex.id), h('small', '', m.pattern))))), h('p', 'mvnote', '“+ My session” on the page of a movement adds it too.')].filter((k): k is NonNullable<typeof k> => !!k)); showButtons(); return; }
    const of = (s: MuscleStatus) => [...c.muscles.values()].filter(x => x === s).length;
    const stretches = c.chosen.filter(e => e.pattern === 'Mobility').length;
    body.replaceChildren(...[
      offerBox(),
      h('h3', '', `Movements (${ids.length})`),
      h('ul', 'seslist', ...c.chosen.map(ex => h('li', '',
        keyed(btn('ses-ex', () => train.open(ex), ex.name, h('small', '', ex.pattern)), 'ex-' + ex.id),
        (() => { const b = keyed(btn('ses-rm', () => remove(ex), 'Remove'), 'rm-' + ex.id); b.setAttribute('aria-label', `Remove ${ex.name}`); return b; })()))),
      h('div', 'playrow', keyed(btn('frame', () => { show(); train.showStage(); }, 'Show on figure'), 'show'), shareable() && keyed(btn('frame', () => void copyLink(), 'Copy link'), 'copy'), keyed(btn('frame', () => change([], 'Cleared.', true), 'Clear all'), 'clear')),
      linkBox(),
      stretches > 0 && h('p', 'mvnote', stretches === ids.length ? 'Only mobility exercises: the figure shows what they stretch.' : 'Mobility exercises stretch their muscles; on the figure and in the counts below those are not worked.'),
      h('h3', '', 'Muscles'),
      h('p', '', `${of('main')} main, ${of('assist')} assisting, ${of('stretch')} stretched only, ${of('none')} not listed, of the ${c.muscles.size} muscles that the atlas’s exercises name. A muscle that helps a little may be missing from an exercise’s list.`),
      h('p', 'mvnote', 'This counts lists. It is not a training prescription and does not measure volume or effort.'),
      c.parts.length > 0 && h('p', 'mvnote', PARTS_NOTE),
      ...areas(c),
      ...(ex && hooks.nerves?.(ex, show) || []),
      h('h3', '', 'Fascial lines'), h('p', 'mvnote', 'Tap a line to draw it over your session on the figure.'), lineList(c), h('p', 'mvnote', 'The words beside a line say how well studies support the line itself. The lines are the Anatomy Trains model, not settled anatomy, and which exercise is listed for which line is this atlas’s own judgement.'),
      h('h3', '', 'Movement patterns not in the set'),
      h('p', 'mvnote', 'Each exercise counts under one pattern. Suggestions go by the muscles that an exercise would add, not counting the head and neck.'),
      ...(c.missing.length ? c.missing.map(m => h('div', 'sesgap', h('h4', '', m.pattern), h('ul', '', ...m.suggestions.map(s => suggestion(s, `gap-${s.ex.id}`)))))
        : [h('p', 'mvnote', 'Squat, hinge, lunge, push, pull, core and carry are each there.')]),
      ...(c.fill.length ? [h('h3', '', c.missing.length ? 'Others that add the most muscles' : 'Would add the most muscles'), h('div', 'sesgap', h('ul', '', ...c.fill.map(s => suggestion(s, `fill-${s.ex.id}`))))] : []),
    ].filter((k): k is HTMLElement => !!k));
    showButtons();
  }

  function openPanel() {
    hooks.selectTab('session'); panel.scrollTop = 0;
    if (panel.getBoundingClientRect().top < 0 || !isWide()) panel.scrollIntoView({ block: 'start' });
    get('#tab-session h2').focus({ preventScroll: true });
  }
  render();
  return {
    button(ex) {
      const b = btn('sesadd', () => toggle(ex)); b.dataset.ses = ex.id; label(b); return b;
    },
    open(shared) { openPanel(); if (shared) take(shared); },
    loaded() { if (ids.length) keepFocus(() => render()); },
    tab() { if (due) { render(due); results(); } api.views?.seen({ kind: 'session', id: '' }); },
  };
}
