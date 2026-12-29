// The seam for the phone's modes. Each mode owns one of the four bottom tabs' work (Muscles, Fascia, Nerves, Search) in its own file under
// src/phone/modes/. The controller (controller.ts) makes one ModeCtx, hands it to every mode, and asks the active mode for its card. The
// modes never import main.ts: everything they need comes through ModeCtx. Phone view only.
//
// HOW EACH BUILDER USES THIS
// - Muscles (modes/muscle.ts): tap to pick: ctx.pick(x, y) (the part under the point) or ctx.nearest(x, y) (within 10 px). Lit and pale
//   parts: return them from look(). Camera: ctx.camera()?.frame(ctx.boxOf(parts), ctx.covered(), yawDeg, maxZoomPx). A deep muscle peels
//   the layers above it: ctx.peel.hold(n) (put back when the mode is left). The card: view() returns a MuscleView (types.ts). Cards of
//   other kinds: return null from view() to let the controller show its own.
// - Fascia (modes/fascia.ts): the grid is view() = gridView(ctx.deps()) (views.ts). A line as a ribbon: ctx.scene?.setSpec({ blueLine:
//   { id, station: null } }). Stops: setSpec with station, camera with ctx.camera()?.flyToPoint(...). The stops list is a LineView/StopsView.
// - Nerves (modes/nerve.ts): glass body: ctx.glass(true) (put back by the controller when the mode is left). One nerve lit:
//   ctx.scene?.setSpec({ blueNerve: id, glass: true }). The card is a NerveView.
// - Search (modes/search.ts): view() = searchView(ctx.deps(), ctx.card().query). Each typed letter: ctx.scene?.setSpec(...) lights the
//   hits. query(q) is called for each change of the field. The controller calls query() before it rebuilds the card.
// - Layers and the back trail: ctx.trail.push(label, restore) puts a step on the back pill (the pill walks the trail, then the app's own).
// - Anything the mode sets that must be undone when it ends: ctx.onLeave(fn). The controller runs those when the mode is left, and the
//   glass, the scene's layers and the look are cleared before that. A mode never needs to restore the app itself.
// - Look: the parts a mode lights or pales come back from look(). index.ts paints them in fix(); no mode writes the state texture itself.
// - Drawing a frame: ctx.request() after a change. A frame hook (the camera, a fade) returns true from tick() while it moves; the controller
//   keeps the loop running for it. Never start your own requestAnimationFrame.
// - Reduced motion: read reduceMotion from ../viewer when a move is animated; never copy the value.
import type * as THREE from 'three';
import type { CardView, Tab } from './types';
import type { PhoneCamera } from './camera';
import type { PhoneScene } from './scene';
import type { PhoneDeps } from './views';
import type { Part, SideChoice } from '../types';
import type { AppState } from '../state';
import type { PhoneApp } from './controller';
import type * as LinesData from './content/lines';
import type { LineId } from './content/lines';
import type * as NerveData from '../nerve/model';

/** One step of the back trail: the name of the place it returns to (the pill's label), and how to get back there (no new step is made). */
export interface Step { label: string; restore(): void }
/** Opens a thing without a new step on the trail: the controller's own, for the modes' restores and for links (which push the step first). */
export interface Go { muscle(key: string, side: SideChoice): void; line(id: LineId, station?: number): void; nerve(id: string): void; grid(): void; search(q: string): void; page(id: string): void }

/** The parts the body shows lit (one blue, 255) or pale (90), and the parts it hides. Gids. Anything not named is plain plaster. */
export interface BodyLook { lit: ReadonlySet<number>; pale: ReadonlySet<number>; hidden: ReadonlySet<number> }
export const NO_LOOK: BodyLook = { lit: new Set(), pale: new Set(), hidden: new Set() };

export type Swipe = 'left' | 'right' | 'up' | 'down';
export type ModeName = 'muscle' | 'fascia' | 'nerve' | 'search';

/** What the controller calls on a mode. Every method is optional except view(), which may return null: the controller then shows its own card. */
export interface PhoneMode {
  view(): CardView | null;                                 // the card for this mode now; null: the controller's own (rest, facts, layers, pages)
  enter?(arg?: unknown): void;                             // the mode is shown; arg is what the caller passed (none yet)
  leave?(): void;                                          // the mode is put away; the controller then runs ctx.onLeave() callbacks
  tap?(clientX: number, clientY: number): boolean;         // a finger on the figure (Sheet.take); true: the mode used it
  swipe?(dir: Swipe): void;                                // a swipe on the card (comes in step 7)
  query?(q: string): void;                                 // the search field changed (search mode only)
  look?(): BodyLook | null;                                // what the body shows lit, pale and hidden now; null: nothing
  tick?(): boolean;                                        // a frame hook: true while the mode moves something
  here?(): Step | null;                                    // where this mode stands now, as a back step (pushed before a link leaves it); null: nothing to go back to
}

/** What a mode can reach. The controller builds it once; the modes keep it. */
export interface ModeCtx {
  /* the figure */
  parts(): Part[];                                         // every muscle and bone (empty until the model is loaded)
  pick(clientX: number, clientY: number): Part | undefined;     // the part under the point (GPU id pass)
  nearest(clientX: number, clientY: number): Part | undefined;  // the nearest part within 10 CSS px, or undefined
  boxOf(parts: readonly Part[]): THREE.Box3;               // the box of these parts at the current male/female morph (body metres)
  morph(): number;                                         // 0 male, 1 female, as the body is now
  /* the camera and the card's room */
  camera(): PhoneCamera | null;                            // null off the phone
  covered(): number;                                       // px of the screen the card covers from the bottom now
  /* drawing */
  scene: PhoneScene | null;                                // the drawn layers: lines, nerves, beads, search marks (null off the phone)
  glass(on: boolean): void;                                // the glass body (glass.ts); the controller turns it off when a mode is left
  /* the app's state and actions */
  S: AppState;                                             // read it; the modes change the app only through app()
  app(): PhoneApp;                                         // the app's actions (openMuscle, openLine, openStop, openNerve, ...)
  deps(): PhoneDeps;                                       // the inputs of the views (views.ts): gridView(deps), searchView(deps, q), muscleView(...)
  card(): { mode: string; searching: boolean; query: string; tab: Tab }; // what the controller shows now (read only)
  peel: {
    get(): number;
    set(n: number): void;
    hold(n: number): void;                                 // set the peel level now; it goes back to the level before when the mode is left
  };
  /* the lines and nerves as data */
  lines: typeof LinesData;
  nerves: typeof NerveData;
  /* the back pill */
  trail: {
    push(label: string, restore: () => void): void;        // one step back: the pill shows label; a tap runs restore
    top(): string | null;
    pop(): void;                                           // drops the top step without running it (a mode that closes its own step, such as the stops list by a swipe)
    clear(): void;                                         // a fresh trail: the ground, a tab
  };
  go: Go;                                                  // the openers without a step (restores; a link pushes its step first, see the controller)
  /* lifetime and frames */
  onLeave(fn: () => void): void;                           // runs when this mode is left
  render(): void;                                          // rebuild the card now (after a change of what it shows)
  search(on: boolean, q?: string): void;                   // the search opens with q in its field, or closes to where the person was (a pick from it, its back trail)
  request(): void;                                         // draw a frame
}

