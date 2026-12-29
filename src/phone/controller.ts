// The phone's controller: it puts the bottom card (shell.ts) over the figure and implements the Sheet contract main.ts calls. Off the phone it does
// nothing at all; on the phone the old sheet is not run. It owns the card's state (the tab, the added layers, what the card shows), moves the
// app's own panels into the card while they are shown (and back when they are not), and drives the phone camera (camera.ts).
// The back trail (one list for every path): a tab change starts a fresh trail; a link (a chip, a row, a search hit, a stop, a black line or
// nerve) first pushes where the person stands (the mode's here(), or the search); a body tap pushes the muscle it leaves. The back pill, the
// browser's back and Escape walk it. Restores use the `go` openers, which push nothing.
// Phone view only. The look is in index.ts; the cards in cards/*.ts; the view objects in views.ts.
import { isPhone, PHONE, useSheet } from '../ui/layout';
import { h } from '../dom';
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
import { addedFor, addedLook, type AddedDeps, type Picked } from './added';
import { NO_LOOK, type ModeCtx, type ModeName, type PhoneMode, type Go, type Step, type Swipe } from './mode';
import * as LinesData from './content/lines';
import * as NerveData from '../nerve/model';
import type { LineId } from './content/lines';
import type { Hit } from './content/find';
import { gridView, layersView, searchView, type PhoneDeps } from './views';
import type { CardView, Shell, Sheet, SheetState, Tab } from './types';
import type { ScenePick } from './scene';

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
  before(): string | null; back(): void;               // the app's own trail (src/history): the label and the step back (the phone no longer uses it)
  peel(): number; setPeel(n: number): void;
  sex(): 'm' | 'f'; setSex(s: 'm' | 'f'): void;
  about(): void;
  lineSections(id: LineId): HTMLElement[];             // the app's own blocks for a line, under its stops: Training this line, the nerves of its muscles
  layersAdded(tab: Tab): Tab[];                        // the layers added to a main layer (drawn by the later steps)
  setLayerAdded(main: Tab, add: Tab, on: boolean): void;
  covered(bottom: number): void;                       // px of the screen the card covers from the bottom (the camera keeps the picture above it)
  repaint(): void;                                     // paints the body's look again (main.ts: the phone's fix())
  recentViews(): { text: string; sub: string; view: { kind: string; id: string; side?: string }; run(): void }[]; // favourites, then recent views (src/history): the search before anything is typed
  record(kind: 'line' | 'nerve', id: string): void; // the phone opened a line or nerve: the app's recent views (src/history) note it, as on the desktop
}

const TITLE: Record<string, string> = { lines: 'Fascial lines', nerves: 'Nerves', move: 'Movements', session: 'My session', learn: 'Learn', help: 'Help' };
const MORE: [label: string, id: string][] = [['Movements', 'move'], ['My session', 'session'], ['Learn', 'learn'], ['Help', 'help']];
const PANEL: Record<string, string> = { move: 'train' }; // the Movements page is the app's list (#tab-train); its #tab-move is one movement's page, shown instead of the list when a movement is opened
const DOUBLE_MS = 400;                                 // two taps on the ground within this time: the rest view
const TAB_NAME: Record<Tab, string> = { mus: 'Muscles', fas: 'Fascia', nerve: 'Nerves' };
const PROMPT: Record<Tab, string> = { mus: 'Tap a muscle to see what it connects to.', fas: 'Tap a muscle to see what it connects to.', nerve: 'Tap a nerve to see what it works.' };
const LAYERS_SCALE = 430 / 687;                        // the layers card's figure is 430 px tall on the 390 x 844 reference (screens/8-view.png); the rest is 687

export function createPhoneSheet(app: PhoneApp): Sheet {
  let on = false, shell: Shell | null = null, cam: PhoneCamera | null = null;
  let tabNow: Tab = 'mus', mode = 'rest', prev = 'rest', searching = false, query = '', beforeSearch = 'rest', lastTap = -1e9;
  let parked: { el: HTMLElement; mark: Comment }[] = [], lastKey = '', lastFacing: 'front' | 'back' | null | undefined;
  let helpShown = false;                               // the help dialog is parked in the card (its page); it is put away when the page is left
  let rendering = false, again = false;                // render() is not re-entered: a change made while it runs (a peel restore, a sync) runs once more after it

  /* ---- the app's panels: a panel is moved into the card while the card shows it, and goes back to its place after ---- */
  function park(el: HTMLElement): HTMLElement {
    if (!parked.some(p => p.el === el)) { const mark = document.createComment('card'); el.before(mark); parked.push({ el, mark }); }
    return el;
  }
  function unpark() { for (const { el, mark } of parked.splice(0)) if (mark.parentNode) mark.replaceWith(el); }

  /* ---- the modes (mode.ts): the active one is the tab's, or search while it is open. Each gets this one context. ---- */
  let scene: PhoneScene | null = null, cur: ModeName | null = null, glassOn = false, glassReq = false, lastMorph = -1;
  let fasTouched = false, pageFrom: 'layers' | null = null; // Fascia starts with Muscles added (until the person changes it); a page opened from the layers card goes back there
  let leaveFns: (() => void)[] = [], trail: Step[] = [], peelHeld = false;
  const nameNow = (): ModeName => (searching ? 'search' : tabNow === 'fas' ? 'fascia' : tabNow === 'nerve' ? 'nerve' : 'muscle');
  const current = (): PhoneMode | null => (on && cur ? modes[cur] : null);
  /** Puts back what the mode set: the callbacks it registered, the glass, the drawn layers. Then the mode is gone. */
  function endMode() {
    for (const f of leaveFns.splice(0).reverse()) f();
    glassReq = false; setGlass(false);
    scene?.clear();
  }
  function setGlass(want: boolean) { if (!app.V || glassOn === want) return; glassOn = want; applyGlass(app.V.scene, want, app.shared); app.V.request(); }
  /** The layers added to a main layer. Fascia starts with Muscles on (DESIGN.md section 4): the person's choice is kept once they make one. */
  const addedOf = (main: Tab): Tab[] => (main === 'fas' && !fasTouched ? ['mus'] : app.layersAdded(main));
  const defaultAdded = (main: Tab): Tab[] => (main === 'fas' ? ['mus'] : []);
  /** The layers card's change of an added layer: the same as a held tab. */
  function setAdded(main: Tab, add: Tab, on: boolean) {
    if (main === 'fas' && !fasTouched) { fasTouched = true; for (const d of defaultAdded('fas')) app.setLayerAdded('fas', d, true); } // the default becomes the stored choice
    app.setLayerAdded(main, add, on);
  }
  /** The glass body: the nerve mode's, unless Muscles is added there; a fascial line over glass muscles when Muscles is off. */
  function syncGlass() {
    const adds = addedOf(tabNow);
    const want = on && !searching && (cur === 'nerve' ? glassReq && !adds.includes('mus') : cur === 'fascia' ? !!scene?.picked().line && !adds.includes('mus') : false);
    setGlass(want);
  }
  /** What is picked, for the added layers: the blue line or nerve (the scene's), and the muscle or bone the muscle card shows. */
  function pickedNow(): Picked {
    const x = app.S.mus, p = x?.main[0], muscle = p && p.grp === 'm' && p.d !== 1 ? p.k : null;
    return { ...(scene?.picked() ?? { line: null, nerve: null }), muscle, bone: !!p && !muscle };
  }
  let atlasKeys: Map<string, string> | null = null;
  const addDeps: AddedDeps = {
    nameOf: key => app.nameOf(key),
    keyOf(name) { if (!atlasKeys) { atlasKeys = new Map(); for (const r of app.atlas().rows) atlasKeys.set(r.name, r.key); } return atlasKeys.get(name) ?? name; },
  };
  /** The lines and nerves the added layers draw now (the scene asks when it draws a mode's spec). Nothing while the search is open. */
  const addedSpec = (p: { line: string | null; nerve: string | null }) => (searching || !on ? {} : addedFor(tabNow, addedOf(tabNow), { ...pickedNow(), line: p.line, nerve: p.nerve }, addDeps));
  /** Called before every card is built: a change of tab or of search switches the mode, and the old one puts its things back first. */
  // armed: what the next mode is entered with, set by a link (a nerve to show) or the tab (null: afresh). Undefined: nothing.
  let armed: unknown = undefined;
  function syncMode() {
    const next = nameNow(), a = armed; armed = undefined;
    if (next === cur && a === undefined) return;
    if (next !== cur) { if (cur) modes[cur].leave?.(); endMode(); cur = next; }
    modes[next].enter?.(a);
  }

  /* ---- the back trail ---- */
  /** Where the person stands now, as a step: the mode's own (its here()), the search's, or the tab's rest. Pushed before a link leaves it. */
  function hereNow(): Step | null {
    if (!on) return null;
    if (searching) { const q = query; return { label: 'Search', restore: () => go.search(q) }; }
    return current()?.here?.() ?? { label: TAB_NAME[tabNow], restore: () => show(tabNow) };
  }
  /** A link: the step for where the person stands goes on the trail, then the link opens its thing (which pushes nothing itself). */
  function linked() { const s = hereNow(); if (s) trail.push(s); }
  /** One step back: the top step is taken off and run. False: the trail is empty. */
  function walk(): boolean { const s = trail.pop(); if (!s) return false; s.restore(); return true; }

  /** The openers without a step: the restores of the trail, and what a link does after its step. */
  const go: Go = {
    muscle(k, side) { tabNow = 'mus'; searching = false; query = ''; app.openMuscle(k, side); mode = 'rest'; render(); },
    line(id, station) { searching = false; query = ''; fasciaTo(station === undefined ? { line: id } : { line: id, station }); },
    nerve(id) { searching = false; query = ''; nerveTo(id); },
    grid() { searching = false; query = ''; armed = null; show('fas'); }, // armed: the fascia mode starts afresh (its line goes)
    search(q) { searching = true; query = q; beforeSearch = 'rest'; render(); },
    page(id) { searching = false; query = ''; pageFrom = mode === 'layers' ? 'layers' : null; if (id === 'help') { app.help(); helpShown = true; mode = 'page:help'; } else { mode = 'page:' + id; app.openPlace(PANEL[id] ?? id); } render(); }, // a page of the More list, as its link opens it (no step)
  };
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
    glass(on) { glassReq = on; syncGlass(); },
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
      clear() { trail = []; },
    },
    go,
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
  setLookSource(() => addedLook(current()?.look?.() ?? NO_LOOK, tabNow, searching ? [] : addedOf(tabNow)));

  /* ---- what the card shows ---- */
  // The links: each pushes where the person stands, then opens the thing. The modes' cards use these (through ctx.deps()).
  const deps = (): PhoneDeps => ({
    atlas: app.atlas(), nameOf: app.nameOf, what: app.what, group: app.group, linesOf: app.linesOf, shown: app.shown,
    regions: [], recent: () => [],
    openMuscle: (k, s) => { linked(); go.muscle(k, s); }, openLine: id => { linked(); app.record('line', id); go.line(id); }, openStop: (id, st) => { linked(); app.record('line', id); go.line(id, st); },
    closeStops: () => show('fas'), defaultStop: id => fascia.defaultStop(id),
    openNerve: id => { linked(); app.record('nerve', id); go.nerve(id); }, openOther: hit => { linked(); app.openOther(hit); },
    layers: {
      main: () => tabNow, added: t => addedOf(tabNow).includes(t), setAdded: (t, v) => { setAdded(tabNow, t, v); render(); },
      inMuscles: () => tabNow === 'mus', depth: app.peel, setDepth: n => app.setPeel(n), sex: app.sex, setSex: s => app.setSex(s),
      about: app.about, more: MORE.map(([label, id]) => ({ label, go: () => more(id) })),
    },
  });
  function more(id: string) { go.page(id); } // from the layers card its back pill goes back there (go.page)
  let holdEl: HTMLElement | null = null;
  /** A hidden place off the card, for the app's elements that a card above is about to replace. */
  function holder(): HTMLElement { if (!holdEl) { holdEl = h('div'); holdEl.hidden = true; app.stage.append(holdEl); } return holdEl; }
  function viewOf(): CardView {
    const fromMode = current()?.view() ?? null;       // asked every time: a mode's steps and camera move with its card, even when the card below is shown
    const over = mode === 'layers' || mode.startsWith('page:');
    if (over) for (const n of (fromMode as { more?: Node[] } | null)?.more ?? []) if (n instanceof HTMLElement) holder().append(n); // the muscle's facts wait out of the card's way (replacing the card would detach them)
    if (mode === 'layers') return layersView(deps()); // the layers card and the app's pages stand over a picked muscle, line or nerve
    if (mode.startsWith('page:')) {
      const id = mode.slice(5), el = id === 'help' ? app.helpEl() : app.panel(id === 'move' && movementOpen() ? 'move' : PANEL[id] ?? id);
      if (el) return { kind: 'page', title: TITLE[id] ?? id, body: park(el) };
    }
    if (fromMode) return fromMode; // a mode's own card; null: the controller's below
    if (searching) return searchView(deps(), query);
    if (mode === 'facts') return { kind: 'page', title: app.factsTitle(), body: park(app.factsEl()) };
    if (mode === 'grid') return gridView(deps());
    return { kind: 'rest' };
  }
  /** The key of what the card shows: the card is built again only when this changes (the app calls sync often). */
  const keyNow = () => [mode, searching, query, tabNow, app.factsOpen() ? app.factsTitle() : '', addedOf(tabNow).join(), pageFrom].join('|');
  function paint() {
    if (!shell) return;
    shell.dock(tabNow, app.layersAdded(tabNow));       // the dot: only what the person added (the Fascia default of Muscles has none)
    const custom = addedOf(tabNow).join() !== defaultAdded(tabNow).join() || (tabNow === 'mus' && app.peel() > 0) || app.sex() === 'f'; // Depth is Muscles' own: the fascia mode's depth does not count
    shell.layersOn(custom);
    const picked = pickedNow().muscle;
    // the pill: the layers card names what is picked; a page from the layers card goes back there; otherwise the trail's top step, if any
    const b = mode === 'layers' ? (picked ? app.nameOf(picked) : null) : mode === 'page:move' && movementOpen() ? 'Movements' : mode.startsWith('page:') && pageFrom ? 'Layers' : searching ? null : trail.at(-1)?.label ?? null;
    shell.back(b);
  }
  /** The prompt of the rest card: it names what to tap in the tab (the Nerves tab has no nerve chosen at rest). */
  function paintPrompt() { const p = app.stage.querySelector<HTMLElement>('.ph-prompt'); if (p) p.textContent = PROMPT[tabNow]; }
  /** Builds the card: once at a time. A change made meanwhile (a peel restore that syncs, a sync from the app) runs once more after it. */
  function render() {
    if (!shell || !on) return;
    if (rendering) { again = true; return; }
    rendering = true;
    try {
      for (let n = 0; n < 4; n++) {
        again = false; renderOnce();
        if (!again || !shell || !on) break;
      }
    } finally { rendering = false; }
  }
  function renderOnce() {
    if (!shell) return;
    if (helpShown && mode !== 'page:help') helpAway();
    syncMode(); syncGlass();
    if (!mode.startsWith('page:')) pageFrom = null;
    scene?.refresh();   // the added layers follow the picked thing and the tab
    refreshLook(); // the mode's lit parts (its look) are written to the body again
    unpark();
    const view = viewOf();
    shell.show(view);
    paintPrompt();
    paint();
    app.repaint();                                     // the body's colours follow the mode that is shown now (the search lights its matches)
    app.covered(shell.height());
    lastKey = keyNow();
    guard();
  }
  /** The help dialog closes with its own Close button (src/ui/help.ts): left shown, it would cover the screen. */
  /** A movement is open in the app's own page (#tab-move, from a row of the list): the card shows that page, and its back goes to the list. */
  const movementOpen = () => { const m = app.panel('move'); return !!m && !m.hidden; };
  function helpAway() { helpShown = false; app.helpEl()?.querySelector<HTMLElement>('.x')?.click(); }
  function show(t: Tab) { tabNow = t; mode = t === 'fas' ? 'grid' : 'rest'; render(); }
  /** A link to a nerve (the card of a muscle, a chip, a search row): the Nerves tab opens on it. The app's own nerve page is not used on the phone. */
  function nerveTo(id: string) { armed = id; searching = false; tabNow = 'nerve'; mode = 'rest'; render(); }
  /** A line or one of its stops (a search hit, a muscle's link, a line's own list): the Fascia mode opens on it. */
  function fasciaTo(arg: FasciaArg) { armed = arg; searching = false; tabNow = 'fas'; mode = 'grid'; render(); }

  /* ---- the camera: the rest view, and which side faces the person ---- */
  function restCamera(animate: boolean) { cam?.rest(animate); }
  /** The layers card closed: a picked muscle goes back to its framing; otherwise the rest view. */
  function closeLayersCamera() { if (!framePick()) restCamera(!reduceMotion); }
  /** The picked muscle framed again in what the card leaves free; false when none is picked. */
  function framePick(): boolean {
    const x = app.S.mus, parts = x && !x.quiet && x.main.length ? ctx.parts().filter(p => x.sel.has(p.gid)) : [];
    if (!parts.length || !cam) return false;
    cam.frame(ctx.boxOf(parts), ctx.covered(), null, undefined); app.V?.request();
    return true;
  }
  /** A finger went down on the figure over a black line or nerve (not the blue one): a tap on it picks it, on the release. A drag still turns the body. */
  let ribbonDown: { x: number; y: number; hit: ScenePick } | null = null;
  function ribbonDownEv(e: PointerEvent) {
    const V = app.V, onControl = (e.target as Element).closest?.('button,input,.ph-card,.ph-shoulder,.ph-prompt'); // a press on a control is no tap on the body
    const hit = e.button === 0 && V && !onControl && scene && !searching ? scene.pickRibbon(e.clientX, e.clientY, V.camera) : null;
    ribbonDown = hit && hit.id !== (hit.kind === 'line' ? scene!.picked().line : scene!.picked().nerve) ? { x: e.clientX, y: e.clientY, hit } : null;
  }
  function ribbonUp(e: PointerEvent) {
    const d = ribbonDown; ribbonDown = null;
    if (!d || !on || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return;
    e.stopPropagation(); // the line is the pick: the muscle under it is not picked too
    pickRibbon(d.hit);
  }
  /** A black line or nerve is picked: it turns blue and its tab becomes the main layer; the back pill leads to what was there. */
  function pickRibbon(pick: ScenePick) {
    linked();
    if (pick.kind === 'line') { app.record('line', pick.id); fasciaTo({ line: pick.id as LineId }); } else { app.record('nerve', pick.id); nerveTo(pick.id); }
  }
  const sideOf = (): 'front' | 'back' | null => cam?.facing() ?? null;

  const hooks = {
    tab(t: Tab | 'search') {
      trail = [];                                      // a tab starts a fresh trail
      if (t === 'search') { if (!searching) beforeSearch = mode; searching = true; query = ''; render(); return; }
      searching = false;
      if (t === 'mus') { app.rest(); restCamera(!reduceMotion); }
      else { armed = null; app.rest(); }              // the Fascia tab (the grid) and the Nerves tab (nothing chosen): afresh
      show(t);
    },
    hold(t: Tab) { // a held tab adds its layer; no card opens
      if (t === tabNow) return; const now = addedOf(tabNow).includes(t); setAdded(tabNow, t, !now); render();
    },
    back() {
      if (mode === 'page:move' && movementOpen()) { app.openPlace('train'); render(); return; } // a movement's page: back to the list of movements
      if (mode === 'layers') { hooks.layers(); return; }  // the pill names what is picked: it closes the card back to it
      if (mode.startsWith('page:') && pageFrom) { mode = 'layers'; render(); return; } // a page from the layers card: back to the layers card
      if (walk()) { render(); return; }
      paint();
    },
    face(side: 'front' | 'back') { cam?.face(side); },
    layers() {
      if (mode === 'layers') { mode = prev; render(); closeLayersCamera(); return; } // back to what was there, the pick's framing too
      prev = mode; mode = 'layers'; render();
      cam?.wholeBody(shell?.height() ?? 0, LAYERS_SCALE, null); // the whole body, its feet above the card (DESIGN.md section 4, Layers; 8-view: 430 px tall)
    },
    query(q: string) { query = q; current()?.query?.(q); render(); },
    closeSearch() { searching = false; query = ''; mode = beforeSearch; render(); },
    resized() { // the figure moves into the room the card now leaves
      if (!shell) return;
      app.covered(shell.height());
      if (mode === 'layers' || mode.startsWith('page:') || framePick()) return;
      const at = cam?.pivot(); if (at) cam!.setPivot(at, shell.height());
    },
    swipe(dir: Swipe) { if (mode === 'layers') { if (dir === 'down') hooks.layers(); return; } current()?.swipe?.(dir); }, // the layers card closes downwards // the modes take their own swipes (DESIGN.md section 7)
  };

  /* ---- the Sheet contract ---- */
  const sheet: Sheet = {
    on: () => on,
    state: (): SheetState => ({ at: 'half', page: mode === 'facts' ? 'place' : 'menu' }),
    restore() { /* history: the card is not restored from an address */ },
    open(p) { if (p === 'key' && on) hooks.layers(); },
    reveal() { if (on && app.factsOpen() && mode !== 'layers' && !mode.startsWith('page:')) { mode = 'facts'; render(); } else if (on && app.factsOpen()) render(); }, // a pick under the layers card or a page: it stays
    show() { sheet.reveal(); },
    uncover() { /* the card never covers the picked thing: the camera keeps it above the card */ },
    beside() {
      if (!on) return false;
      const now = performance.now(), double = now - lastTap < DOUBLE_MS; lastTap = now;
      if (mode !== 'rest' || searching || double || app.S.mus) { if (searching) hooks.closeSearch(); trail = []; app.rest(); mode = 'rest'; render(); restCamera(!reduceMotion); return true; } // a picked muscle is a card too: ground closes it, and the trail with it
      return false;
    },
    quiet(f) { f(); },
    take: (_e: PointerEvent, x: number, y: number) => on && !!current()?.tap?.(x, y), // a mode may keep a finger on the figure
    step() { // Escape, the browser's back: the same walk as the pill; then the card closes; then the pick goes
      if (!on) return false;
      if (searching) { hooks.closeSearch(); return true; }
      if (mode === 'layers' || mode.startsWith('page:')) { if (mode.startsWith('page:') && !pageFrom) { mode = 'rest'; render(); return true; } hooks.back(); return true; }
      if (trail.length) { hooks.back(); return true; }
      if (mode === 'facts') { app.closeFacts(); mode = 'rest'; render(); return true; }
      if (mode !== 'rest' || app.S.mus || app.factsOpen()) { trail = []; app.rest(); mode = 'rest'; render(); restCamera(!reduceMotion); return true; }
      return false;
    },
    away() { if (!on) return; trail = []; mode = 'rest'; searching = false; render(); },
    sync() { if (!on || !shell) return; if (keyNow() !== lastKey) { if (mode === 'facts' && !app.factsOpen()) mode = 'rest'; render(); } else paint(); },
    arrange() { /* the app's menu parts stay where they are: the card is its own */ },
    rest() { restCamera(!reduceMotion); },
  };

  /* ---- the browser's back gesture: while the card holds something, a back gesture closes that first (the Android app sends bodymap:back itself) ---- */
  type Watcher = EventTarget & { destroy(): void }; const Watch = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher; let watcher: Watcher | null = null;
  function guard() {
    if (!Watch || 'goBack' in window) return; const need = on && (mode !== 'rest' || searching || trail.length > 0 || !!app.S.mus);
    if (!need) { watcher?.destroy(); watcher = null; } else if (!watcher) { watcher = new Watch(); watcher.addEventListener('close', () => { watcher = null; document.dispatchEvent(new CustomEvent('bodymap:back', { cancelable: true, detail: {} })); guard(); }); }
  }

  /* ---- entering and leaving the phone ---- */
  /** The drawn layers get the canvas size in CSS px and the pixel ratio: when the window changes, and when the phone view starts. */
  function sizeScene() { const c = app.V?.renderer.domElement; if (c && scene) scene.setSize(c.clientWidth, c.clientHeight, app.V!.renderer.getPixelRatio()); }
  /** A tap in the Movements page may open a movement in the app's own page: the card is drawn again after the tap, to show that page. */
  const onStageTap = () => { if (on && mode === 'page:move') setTimeout(render, 0); };
  function enter() {
    on = true; app.stage.addEventListener('click', onStageTap, true);
    cam = app.V ? createPhoneCamera(app.V, { canvasHeight: () => app.stage.clientHeight, morph: () => app.S.m }) : null;
    shell = createShell(app.stage, hooks);
    scene = app.V ? createPhoneScene({ V: app.V, shared: app.shared, lineIds: LINE_IDS, nerveIds: NERVE_IDS(), lineCopies: id => lineCopies(app.parts(), id), nervePaths: id => nervePaths(app.parts(), id), added: addedSpec }) : null;
    sizeScene(); window.addEventListener('resize', sizeScene); window.addEventListener('pointerdown', ribbonDownEv, true); window.addEventListener('pointerup', ribbonUp, true); lastMorph = -1;
    tabNow = 'mus'; mode = 'rest'; searching = false; query = ''; pageFrom = null; trail = [];
    cam?.rest(false);
    render();
  }
  function leave() {
    on = false; app.stage.removeEventListener('click', onStageTap, true);                                        // first: a peel restore below may call render(), which now does nothing
    if (helpShown) helpAway();
    if (cur) modes[cur].leave?.(); endMode(); cur = null; trail = [];
    window.removeEventListener('resize', sizeScene); window.removeEventListener('pointerdown', ribbonDownEv, true); window.removeEventListener('pointerup', ribbonUp, true); ribbonDown = null; watcher?.destroy(); watcher = null; unpark(); cam?.dispose(); cam = null; shell?.destroy(); shell = null;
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
