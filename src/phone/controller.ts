// The phone's controller: it puts the bottom card (shell.ts) over the figure and implements the Sheet contract main.ts calls. Off the phone it does
// nothing at all; on the phone the old sheet is not run. It owns the card's state (the tab, the added layers, what the card shows), moves the
// app's own panels into the card while they are shown (and back when they are not), and drives the phone camera (camera.ts).
// Phone view only. The look is in index.ts; the cards in cards/*.ts; the view objects in views.ts.
import { isPhone, PHONE, useSheet } from '../ui/layout';
import { reduceMotion } from '../viewer';
import type { Viewer, SideChoice, Part, SharedUniforms } from '../types';
import type { AppState } from '../state';
import type { Atlas } from '../search/find';
import { createPhoneCamera, type PhoneCamera } from './camera';
import { createShell } from './shell';
import { createPhoneScene, type PhoneScene } from './scene';
import { applyGlass } from './glass';
import { refreshLook, setLookSource } from './index';
import { boxOf, lineCopies, LINE_IDS, nervePaths, NERVE_IDS } from './geometry';
import { muscleMode } from './modes/muscle';
import { fasciaMode, type FasciaArg, type FasciaMode } from './modes/fascia';
import { nerveMode } from './modes/nerve';
import { searchMode } from './modes/search';
import { NO_LOOK, type ModeCtx, type ModeName, type PhoneMode, type Swipe } from './mode';
import * as LinesData from './content/lines';
import * as NerveData from '../nerve/model';
import type { LineId } from './content/lines';
import type { Hit } from './content/find';
import { gridView, layersView, searchView, type PhoneDeps } from './views';
import type { CardView, Shell, Sheet, SheetState, Tab } from './types';

/** What main.ts gives the controller: the app's own actions and reads. Every function is the app's; the controller only calls them. */
export interface PhoneApp {
  V: Viewer | null;
  stage: HTMLElement;                                  // the element the card goes into (position: absolute, the whole screen)
  S: AppState;                                         // the app's state, read only here: the morph (S.m) and, for now, the muscle card (S.mus)
  shared: SharedUniforms;                              // the shader uniforms the drawn layers read (state texture, morph)
  parts(): Part[];                                     // every muscle and bone, once the model is loaded (empty before)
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
  lineSections(id: LineId): HTMLElement[];             // the app's own blocks for a line, under its stops: Training this line, the nerves of its muscles
  layersAdded(tab: Tab): Tab[];                        // the layers added to a main layer (drawn by the later steps)
  setLayerAdded(main: Tab, add: Tab, on: boolean): void;
  covered(bottom: number): void;                       // px of the screen the card covers from the bottom (the camera keeps the picture above it)
  repaint(): void;                                     // paints the body's look again (main.ts: the phone's fix())
  recentViews(): { text: string; sub: string; view: { kind: string }; run(): void }[]; // favourites, then recent views (src/history): the search before anything is typed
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

  /* ---- the modes (mode.ts): the active one is the tab's, or search while it is open. Each gets this one context. ---- */
  let scene: PhoneScene | null = null, cur: ModeName | null = null, glassOn = false, lastMorph = -1;
  let leaveFns: (() => void)[] = [], trail: { label: string; restore: () => void }[] = [], peelHeld = false;
  const nameNow = (): ModeName => (searching ? 'search' : tabNow === 'fas' ? 'fascia' : tabNow === 'nerve' ? 'nerve' : 'muscle');
  const current = (): PhoneMode | null => (on && cur ? modes[cur] : null);
  /** Puts back what the mode set: the callbacks it registered, the glass, the drawn layers. Then the mode is gone. */
  function endMode() {
    for (const f of leaveFns.splice(0).reverse()) f();
    if (glassOn) { glassOn = false; if (app.V) applyGlass(app.V.scene, false, app.shared); }
    scene?.clear();
  }
  /** Called before every card is built: a change of tab or of search switches the mode, and the old one puts its things back first. */
  // armed: what the next mode is entered with, set by a link (a nerve to show) or the tab (null: afresh). Undefined: nothing.
  let armed: unknown = undefined;
  function syncMode() {
    const next = nameNow(), a = armed; armed = undefined;
    if (next === cur && a === undefined) return;
    if (next !== cur) { if (cur) modes[cur].leave?.(); endMode(); cur = next; }
    modes[next].enter?.(a);
  }
  const ctx: ModeCtx = {
    parts: () => app.parts(),
    pick(x, y) { const gid = app.V?.pick(x, y); return gid == null || gid < 0 ? undefined : app.parts().find(p => p.gid === gid); },
    nearest(x, y) { // the first part found on rings of 3, 6 and 10 px around the point
      for (const r of [0, 3, 6, 10]) for (let k = 0; k < (r ? 8 : 1); k++) { const a = k * Math.PI / 4, p = ctx.pick(x + r * Math.cos(a), y + r * Math.sin(a)); if (p) return p; }
      return undefined;
    },
    boxOf: parts => boxOf(parts, app.S.m),
    morph: () => app.S.m,
    camera: () => cam,
    covered: () => shell?.height() ?? 0,
    get scene() { return scene; },
    glass(on) { if (!app.V || glassOn === on) return; glassOn = on; applyGlass(app.V.scene, on, app.shared); app.V.request(); },
    S: app.S,
    app: () => app,
    deps: () => deps(),
    card: () => ({ mode, searching, query, tab: tabNow }),
    peel: {
      get: () => app.peel(),
      set: n => app.setPeel(n),
      hold(n) { // the level before comes back when the mode is left; a second hold in the same mode keeps the first
        if (!peelHeld) { const before = app.peel(); peelHeld = true; leaveFns.push(() => { peelHeld = false; app.setPeel(before); }); }
        app.setPeel(n);
      },
    },
    lines: LinesData,
    nerves: NerveData,
    trail: {
      push(label, restore) { trail.push({ label, restore }); paint(); },
      top: () => trail.at(-1)?.label ?? null,
      pop() { trail.pop(); paint(); },
    },
    onLeave(fn) { leaveFns.push(fn); },
    render: () => render(),
    search(on, q) { // the search opens with q in its field, or closes to the mode it was opened from (a pick from search, its back trail)
      if (on) { if (!searching) beforeSearch = mode; searching = true; query = q ?? ''; }
      else { searching = false; query = ''; mode = beforeSearch; }
      render();
    },
    request: () => app.V?.request(),
  };
  const fascia: FasciaMode = fasciaMode(ctx);
  const modes: Record<ModeName, PhoneMode> = { muscle: muscleMode(ctx), fascia, nerve: nerveMode(ctx), search: searchMode(ctx) };
  setLookSource(() => current()?.look?.() ?? NO_LOOK);

  /* ---- what the card shows ---- */
  const deps = (): PhoneDeps => ({
    atlas: app.atlas(), nameOf: app.nameOf, what: app.what, group: app.group, linesOf: app.linesOf, shown: app.shown,
    regions: [], recent: () => [],
    openMuscle: app.openMuscle, openLine: id => fasciaTo({ line: id }), openStop: (id, st) => fasciaTo({ line: id, station: st }),
    closeStops: () => show('fas'), defaultStop: id => fascia.defaultStop(id),
    openNerve: id => nerveTo(id), openOther: app.openOther,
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
    const fromMode = current()?.view(); if (fromMode) return fromMode; // a mode's own card; null: the controller's below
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
    const custom = app.layersAdded(tabNow).length > 0 || (tabNow === 'mus' && app.peel() > 0) || app.sex() === 'f'; // Depth is Muscles' own: the fascia mode's depth does not count
    shell.layersOn(custom);
    const ownMuscle = cur === 'muscle' && !!app.S.mus; // a muscle card walks its own trail; the app's facts history is not its back step
    const b = trail.at(-1)?.label ?? (!searching && mode !== 'rest' && mode !== 'grid' && !ownMuscle ? app.before() : null); // the modes' trail first, then the app's own (none on the fascia grid)
    shell.back(b);
  }
  function render() {
    if (!shell) return;
    syncMode();
    refreshLook(); // the mode's lit parts (its look) are written to the body again
    unpark();
    const view = viewOf();
    shell.show(view);
    paint();
    app.repaint();                                     // the body's colours follow the mode that is shown now (the search lights its matches)
    app.covered(shell.height());
    lastKey = keyNow();
    guard();
  }
  function show(t: Tab) { tabNow = t; mode = t === 'fas' ? 'grid' : 'rest'; render(); }
  /** A link to a nerve (the card of a muscle, a chip, a search row): the Nerves tab opens on it. The app's own nerve page is not used on the phone. */
  function nerveTo(id: string) { armed = id; searching = false; tabNow = 'nerve'; mode = 'rest'; render(); }
  /** A line or one of its stops (a search hit, a muscle's link, a line's own list): the Fascia mode opens on it. */
  function fasciaTo(arg: FasciaArg) { armed = arg; searching = false; tabNow = 'fas'; mode = 'grid'; render(); }

  /* ---- the camera: the rest view, and which side faces the person ---- */
  function restCamera(animate: boolean) { cam?.rest(animate); }
  const sideOf = (): 'front' | 'back' | null => cam?.facing() ?? null;

  const hooks = {
    tab(t: Tab | 'search') {
      if (t === 'search') { if (!searching) beforeSearch = mode; searching = true; query = ''; render(); return; }
      searching = false;
      if (t === 'mus') { app.rest(); restCamera(!reduceMotion); }
      else if (t === 'fas') { armed = null; trail = []; app.rest(); } // the Fascia tab: afresh, the grid, no trail of the last line
      else { armed = null; app.rest(); } // the Nerves tab: afresh, nothing chosen, the app's own nerve page stays shut
      show(t);
    },
    hold(t: Tab) { // a held tab adds its layer; no card opens (the drawing of the layers is step 6)
      if (t === tabNow) return; const now = app.layersAdded(tabNow).includes(t); app.setLayerAdded(tabNow, t, !now); paint(); lastKey = keyNow();
    },
    back() { const t = trail.pop(); if (t) { t.restore(); render(); return; } app.back(); paint(); }, // the modes' trail first
    face(side: 'front' | 'back') { cam?.face(side); },
    layers() {
      if (mode === 'layers') { mode = prev; render(); restCamera(!reduceMotion); return; }
      prev = mode; mode = 'layers'; render();
      cam?.wholeBody(shell?.height() ?? 0, 1, null); // the whole body, its feet above the card (DESIGN.md section 4, Layers)
    },
    query(q: string) { query = q; current()?.query?.(q); render(); },
    closeSearch() { searching = false; query = ''; mode = beforeSearch; render(); },
    swipe(dir: Swipe) { current()?.swipe?.(dir); }, // the modes take their own swipes (step 7 builds them)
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
      if (mode !== 'rest' || searching || double || app.S.mus) { if (searching) hooks.closeSearch(); app.rest(); mode = 'rest'; render(); restCamera(!reduceMotion); return true; } // a picked muscle is a card too: ground closes it
      return false;
    },
    quiet(f) { f(); },
    take: (_e: PointerEvent, x: number, y: number) => on && !!current()?.tap?.(x, y), // a mode may keep a finger on the figure; none does yet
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
  /** The drawn layers get the canvas size in CSS px and the pixel ratio: when the window changes, and when the phone view starts. */
  function sizeScene() { const c = app.V?.renderer.domElement; if (c && scene) scene.setSize(c.clientWidth, c.clientHeight, app.V!.renderer.getPixelRatio()); }
  function enter() {
    on = true;
    cam = app.V ? createPhoneCamera(app.V, { canvasHeight: () => app.stage.clientHeight, morph: () => app.S.m }) : null;
    shell = createShell(app.stage, hooks);
    scene = app.V ? createPhoneScene({ V: app.V, shared: app.shared, lineIds: LINE_IDS, nerveIds: NERVE_IDS(), lineCopies: id => lineCopies(app.parts(), id), nervePaths: id => nervePaths(app.parts(), id) }) : null;
    sizeScene(); window.addEventListener('resize', sizeScene); lastMorph = -1;
    tabNow = 'mus'; mode = 'rest'; searching = false; query = '';
    cam?.rest(false);
    render();
  }
  function leave() {
    if (cur) modes[cur].leave?.(); endMode(); cur = null; trail = [];
    on = false; window.removeEventListener('resize', sizeScene); watcher?.destroy(); watcher = null; unpark(); cam?.dispose(); cam = null; shell?.destroy(); shell = null;
    scene?.dispose(); scene = null; lastFacing = undefined; app.covered(0);
  }
  const mq = window.matchMedia(PHONE);
  const change = () => { const phone = isPhone(); if (phone !== on) phone ? enter() : leave(); };
  mq.addEventListener('change', change);
  // the card's own facing: read in the app's frame, written only when it changes
  // the morph goes to the drawn layers; a mode's own frame (a move, a fade) keeps the loop running while it moves
  app.V?.frameHooks.push(() => {
    if (!cam || !shell) return false;
    const f = sideOf(); if (f !== lastFacing) { lastFacing = f; shell.facing(f); }
    if (scene && app.S.m !== lastMorph) { lastMorph = app.S.m; scene.setMorph(lastMorph); }
    return current()?.tick?.() ?? false;
  });
  useSheet({ on: () => on, show: () => sheet.show(), uncover: () => sheet.uncover() });
  if (isPhone()) enter();
  return sheet;
}
