// The phone's controller: it puts the bottom card (shell.ts) over the figure and implements the Sheet contract main.ts calls. Off the phone it does
// nothing at all; on the phone the old sheet is not run. It owns the card's state (the tab, the added layers, what the card shows), moves the
// app's own panels into the card while they are shown (and back when they are not), and drives the phone camera (camera.ts).
// Phone view only. The look is in index.ts; the cards in cards/*.ts; the view objects in views.ts.
import { isPhone, PHONE, useSheet } from '../ui/layout';
import { reduceMotion } from '../viewer';
import type { Viewer, SideChoice } from '../types';
import type { Atlas } from '../search/find';
import { createPhoneCamera, type PhoneCamera } from './camera';
import { createShell } from './shell';
import type { LineId } from './content/lines';
import type { Hit } from './content/find';
import { gridView, layersView, searchView, type PhoneDeps } from './views';
import type { CardView, Shell, Sheet, SheetState, Tab } from './types';

/** What main.ts gives the controller: the app's own actions and reads. Every function is the app's; the controller only calls them. */
export interface PhoneApp {
  V: Viewer | null;
  stage: HTMLElement;                                  // the element the card goes into (position: absolute, the whole screen)
  atlas(): Atlas;
  nameOf(key: string): string;
  what(key: string): string;
  group(key: string): string;
  linesOf(key: string): LineId[];
  shown(key: string): boolean;
  openMuscle(key: string, side: SideChoice): void;
  openLine(id: LineId): void;
  openStop(id: LineId, station: number): void;
  defaultStop(id: LineId): number;
  openNerve(id: string): void;
  openOther(hit: Hit): void;
  rest(): void;                                        // nothing chosen, lines and nerves off, the layers as they are (no camera move)
  factsOpen(): boolean; factsEl(): HTMLElement; factsTitle(): string; closeFacts(): void;
  openPlace(id: string): void;                         // the app's own page: the panel with that id becomes visible
  panel(id: string): HTMLElement | null;               // the app's panel for a page: lines, nerves, move, session, learn
  help(): void;
  helpEl(): HTMLElement | null;                        // the help page, which is parked in the card while it is open
  before(): string | null; back(): void;               // the app's own trail (src/history): the label and the step back
  peel(): number; setPeel(n: number): void;
  sex(): 'm' | 'f'; setSex(s: 'm' | 'f'): void;
  about(): void;
  layersAdded(tab: Tab): Tab[];                        // the layers added to a main layer (drawn by the later steps)
  setLayerAdded(main: Tab, add: Tab, on: boolean): void;
  covered(bottom: number): void;                       // px of the screen the card covers from the bottom (the camera keeps the picture above it)
}

const TITLE: Record<string, string> = { lines: 'Fascial lines', nerves: 'Nerves', move: 'Movements', session: 'My session', learn: 'Learn', help: 'Help' };
const MORE: [label: string, id: string][] = [['Movements', 'move'], ['My session', 'session'], ['Learn', 'learn'], ['Help', 'help']];
const DOUBLE_MS = 400;                                 // two taps on the ground within this time: the rest view

export function createPhoneSheet(app: PhoneApp): Sheet {
  let on = false, shell: Shell | null = null, cam: PhoneCamera | null = null;
  let tabNow: Tab = 'mus', mode = 'rest', prev = 'rest', searching = false, query = '', beforeSearch = 'rest', lastTap = -1e9;
  let parked: { el: HTMLElement; mark: Comment }[] = [], lastKey = '', lastFacing: 'front' | 'back' | null | undefined;

  /* ---- the app's panels: a panel is moved into the card while the card shows it, and goes back to its place after ---- */
  function park(el: HTMLElement): HTMLElement {
    if (!parked.some(p => p.el === el)) { const mark = document.createComment('card'); el.before(mark); parked.push({ el, mark }); }
    return el;
  }
  function unpark() { for (const { el, mark } of parked.splice(0)) if (mark.parentNode) mark.replaceWith(el); }

  /* ---- what the card shows ---- */
  const deps = (): PhoneDeps => ({
    atlas: app.atlas(), nameOf: app.nameOf, what: app.what, group: app.group, linesOf: app.linesOf, shown: app.shown,
    regions: [], recent: () => [],
    openMuscle: app.openMuscle, openLine: app.openLine, openStop: app.openStop, closeStops: () => show('fas'), defaultStop: app.defaultStop,
    openNerve: app.openNerve, openOther: app.openOther,
    layers: {
      main: () => tabNow, added: t => app.layersAdded(tabNow).includes(t), setAdded: (t, v) => { app.setLayerAdded(tabNow, t, v); render(); },
      inMuscles: () => tabNow === 'mus', depth: app.peel, setDepth: n => app.setPeel(n), sex: app.sex, setSex: s => app.setSex(s),
      about: app.about, more: MORE.map(([label, id]) => ({ label, go: () => more(id) })),
    },
  });
  function more(id: string) {
    if (id === 'help') { app.help(); mode = 'page:help'; } else { mode = 'page:' + id; app.openPlace(id); }
    render();
  }
  function viewOf(): CardView {
    if (searching) return searchView(deps(), query);
    if (mode === 'facts') return { kind: 'page', title: app.factsTitle(), body: park(app.factsEl()) };
    if (mode === 'grid') return gridView(deps());
    if (mode === 'layers') return layersView(deps());
    if (mode.startsWith('page:')) {
      const id = mode.slice(5), el = id === 'help' ? app.helpEl() : app.panel(id);
      if (el) return { kind: 'page', title: TITLE[id] ?? id, body: park(el) };
    }
    return { kind: 'rest' };
  }
  /** The key of what the card shows: the card is built again only when this changes (the app calls sync often). */
  const keyNow = () => [mode, searching, query, tabNow, app.factsOpen() ? app.factsTitle() : '', app.layersAdded(tabNow).join()].join('|');
  function paint() {
    if (!shell) return;
    shell.dock(tabNow, app.layersAdded(tabNow));
    const custom = app.layersAdded(tabNow).length > 0 || app.peel() > 0 || app.sex() === 'f';
    shell.layersOn(custom);
    const b = !searching && mode !== 'rest' ? app.before() : null;
    shell.back(b);
  }
  function render() {
    if (!shell) return;
    unpark();
    const view = viewOf();
    shell.show(view);
    paint();
    app.covered(shell.height());
    lastKey = keyNow();
    guard();
  }
  function show(t: Tab) { tabNow = t; mode = t === 'fas' ? 'grid' : t === 'nerve' ? 'page:nerves' : 'rest'; render(); }

  /* ---- the camera: the rest view, and which side faces the person ---- */
  function restCamera(animate: boolean) { cam?.rest(animate); }
  const sideOf = (): 'front' | 'back' | null => cam?.facing() ?? null;

  const hooks = {
    tab(t: Tab | 'search') {
      if (t === 'search') { if (!searching) beforeSearch = mode; searching = true; query = ''; render(); return; }
      searching = false;
      if (t === 'mus') { app.rest(); restCamera(!reduceMotion); }
      else if (t === 'fas') app.rest();
      else app.openPlace('nerves');
      show(t);
    },
    hold(t: Tab) { // a held tab adds its layer; no card opens (the drawing of the layers is step 6)
      if (t === tabNow) return; const now = app.layersAdded(tabNow).includes(t); app.setLayerAdded(tabNow, t, !now); paint(); lastKey = keyNow();
    },
    back() { app.back(); paint(); },
    face(side: 'front' | 'back') { cam?.face(side); },
    layers() {
      if (mode === 'layers') { mode = prev; render(); restCamera(!reduceMotion); return; }
      prev = mode; mode = 'layers'; render();
      cam?.wholeBody(shell?.height() ?? 0, 1, null); // the whole body, its feet above the card (DESIGN.md section 4, Layers)
    },
    query(q: string) { query = q; render(); },
    closeSearch() { searching = false; query = ''; mode = beforeSearch; render(); },
    swipe() { /* the swipes of the card come in step 7 */ },
  };

  /* ---- the Sheet contract ---- */
  const sheet: Sheet = {
    on: () => on,
    state: (): SheetState => ({ at: 'half', page: mode === 'facts' ? 'place' : 'menu' }),
    restore() { /* history: the card is not restored from an address */ },
    open(p) { if (p === 'key' && on) hooks.layers(); },
    reveal() { if (on && app.factsOpen()) { mode = 'facts'; render(); } },
    show() { sheet.reveal(); },
    uncover() { /* the card never covers the picked thing: the camera keeps it above the card */ },
    beside() {
      if (!on) return false;
      const now = performance.now(), double = now - lastTap < DOUBLE_MS; lastTap = now;
      if (mode !== 'rest' || searching || double) { if (searching) hooks.closeSearch(); app.rest(); mode = 'rest'; render(); restCamera(!reduceMotion); return true; }
      return false;
    },
    quiet(f) { f(); },
    take: () => false,
    step() {
      if (!on) return false;
      if (searching) { hooks.closeSearch(); return true; }
      if (mode === 'rest') return false;
      if (mode === 'facts') { app.closeFacts(); }
      mode = 'rest'; render(); return true;
    },
    away() { if (!on) return; mode = 'rest'; searching = false; render(); },
    sync() { if (!on || !shell) return; if (keyNow() !== lastKey) { if (mode === 'facts' && !app.factsOpen()) mode = 'rest'; render(); } else paint(); },
    arrange() { /* the app's menu parts stay where they are: the card is its own */ },
    rest() { restCamera(!reduceMotion); },
  };

  /* ---- the browser's back gesture: while the card holds something, a back gesture closes that first (the Android app sends bodymap:back itself) ---- */
  type Watcher = EventTarget & { destroy(): void }; const Watch = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher; let watcher: Watcher | null = null;
  function guard() {
    if (!Watch || 'goBack' in window) return; const need = on && (mode !== 'rest' || searching);
    if (!need) { watcher?.destroy(); watcher = null; } else if (!watcher) { watcher = new Watch(); watcher.addEventListener('close', () => { watcher = null; document.dispatchEvent(new CustomEvent('bodymap:back', { cancelable: true, detail: {} })); guard(); }); }
  }

  /* ---- entering and leaving the phone ---- */
  function enter() {
    on = true;
    cam = app.V ? createPhoneCamera(app.V, { canvasHeight: () => app.stage.clientHeight, morph: () => 0 }) : null;
    shell = createShell(app.stage, hooks);
    tabNow = 'mus'; mode = 'rest'; searching = false; query = '';
    cam?.rest(false);
    render();
  }
  function leave() {
    on = false; watcher?.destroy(); watcher = null; unpark(); cam?.dispose(); cam = null; shell?.destroy(); shell = null; lastFacing = undefined; app.covered(0);
  }
  const mq = window.matchMedia(PHONE);
  const change = () => { const phone = isPhone(); if (phone !== on) phone ? enter() : leave(); };
  mq.addEventListener('change', change);
  // the card's own facing: read in the app's frame, written only when it changes
  app.V?.frameHooks.push(() => { if (!cam || !shell) return false; const f = sideOf(); if (f !== lastFacing) { lastFacing = f; shell.facing(f); } return false; });
  useSheet({ on: () => on, show: () => sheet.show(), uncover: () => sheet.uncover() });
  if (isPhone()) enter();
  return sheet;
}
