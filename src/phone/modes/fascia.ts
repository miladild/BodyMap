// The Fascia mode (DESIGN.md sections 4, 6 and 7; screens 2-fascia, 3-line, 4-stops). Three states: the grid of eleven figures (it covers the
// body), one line as a blue ribbon with its muscles pale (camera: the whole body at 0.79, from the line's best view), and its list of stops
// (white beads, the camera flies to the current stop at 1.55). This file owns the state (which line, which stop, the list open or closed),
// the ribbon and the look that go with it. The cards are built by views.ts and cards/line.ts. Phone view only.
import * as THREE from 'three';
import { gridView, lineView, stopsView } from '../views';
import { gridStep, lineInfo, nearestStop, type LineId } from '../content/lines';
import { lineCopies } from '../geometry';
import { NO_LOOK, type BodyLook, type ModeCtx, type PhoneMode, type Swipe } from '../mode';
import type { PhoneDeps } from '../views';
import type { CardView } from '../types';
import type { StopsWithMore } from '../cards/line';
import type { Part } from '../../types';

/** What the controller passes on entering: a line to open, and a station to open its stops at (none: the line). */
export interface FasciaArg { line: LineId; station?: number }
export interface FasciaMode extends PhoneMode { defaultStop(id: LineId): number }

const DEEP = 'DFL';                 // the Deep Front Line: the skeleton and its own muscles, the superficial and middle layers hidden (DESIGN.md section 5)
const DEEP_LEVEL = 1;               // the app's peel level for it: the Second layer and up are hidden, the line's muscles stay
const ZOOM_LINE = 0.79, ZOOM_STOP = 1.55;   // DESIGN.md section 6
const SIDE: Record<'front' | 'back' | 'side', number> = { front: 0, back: 180, side: 90 }; // the yaw of each best view, degrees
const BODY_M = 1.654, FIG = 687 / 844;     // the model's height in metres, and the figure's share of the screen at rest (camera.ts)
const BODY_C = new THREE.Vector3(0, BODY_M / 2 + 0.05, 0); // the middle of the figure, metres (the figure stands on y = 0; a little high: the stops of the chest)

export function fasciaMode(ctx: ModeCtx): FasciaMode {
  let line: LineId | null = null, open = false, station = 0;
  let pendingMove: (() => void) | null = null;   // a camera move, run in the next frame: the card, and so the cover, is drawn first
  let lookFor: LineId | null = null, lookPale = new Set<number>();

  /** The camera moves once the card has been drawn (its height is what the camera keeps clear). */
  const moveNext = (f: () => void) => { pendingMove = f; ctx.request(); };
  /** The muscle parts of a line: the muscles named in its stops (lines.json; the prototype's lineMuscles), both sides, the parts the body shows. */
  function linePieces(id: LineId): Part[] {
    const keys = new Set(lineInfo(id).stops.flatMap(s => s.muscles));
    return ctx.parts().filter(p => p.grp === 'm' && keys.has(p.k));
  }
  /** The point the line's camera looks at: the middle of the figure, lifted so that its feet stand on the top edge of the card (DESIGN.md section 4, Line). */
  function lineFocus(covered: number): THREE.Vector3 {
    const H = ctx.app().stage.clientHeight || 844, body = ZOOM_LINE * FIG * H, free = H - covered;
    const up = (free / 2 - body / 2) / (body / BODY_M);        // metres the middle sits above the centre of the free part of the screen
    return new THREE.Vector3(0, BODY_M / 2 + up, 0);
  }
  /** The whole figure at the line's zoom, from the line's best view. */
  function frameLine(id: LineId) { ctx.camera()?.flyToPoint(lineFocus(ctx.covered()), ctx.covered(), ZOOM_LINE, SIDE[lineInfo(id).bestView]); }
  /** Where a station is on the body now, metres: the primary copy of the line, at the current form. */
  function stopPoint(id: LineId, si: number): THREE.Vector3 | null {
    const copy = lineCopies(ctx.parts(), id).find(c => c.primary), s = copy?.stations.find(x => x.si === si);
    return s ? s.male.clone().lerp(s.female, ctx.morph()) : null;
  }

  /* ---- the trail: the back pill says "Fascial lines" and walks back to the grid, or from the stops to the line ---- */
  const trailLine = () => ctx.trail.push('Fascial lines', () => toGrid());
  const trailStops = () => ctx.trail.push('Fascial lines', () => closeStops(true));

  /** What the figure shows now: the ribbon (and the beads on the stop), the peel the line needs. Nothing at the grid. */
  function apply() {
    ctx.peel.hold(line === DEEP ? DEEP_LEVEL : 0);   // holds the depth the person had; it comes back when the mode is left
    ctx.scene?.setSpec(line ? { blueLine: { id: line, station: open ? station : null } } : {});
  }
  function toGrid() { line = null; open = false; apply(); ctx.render(); }
  function openLine(to: LineId) {
    if (line === null) trailLine();
    line = to; open = false; apply(); ctx.render();
    moveNext(() => frameLine(to));
  }
  function openStop(id: LineId, st: number) {
    if (line === null) { line = id; trailLine(); }
    if (!open) trailStops();
    line = id; open = true; station = st; apply(); ctx.render();
    moveNext(() => { const p = stopPoint(id, st); if (p) ctx.camera()?.flyToPoint(p, ctx.covered(), ZOOM_STOP, null); });
  }
  /** The list closes: back to the line, the whole body again. From the back pill the trail has already been walked (`fromTrail`). */
  function closeStops(fromTrail = false) {
    if (!open || !line) return;
    if (!fromTrail) ctx.trail.pop();
    const id = line; open = false; apply(); ctx.render();
    moveNext(() => frameLine(id));
  }

  /** The station the list opens on: the one nearest the middle of the screen, among those facing the person (prototype defaultStop). */
  function defaultStop(id: LineId): number {
    const V = ctx.app().V;
    if (!V) return 0;
    V.camera.updateMatrixWorld();
    const eye = V.camera.position.clone().sub(BODY_C);
    return nearestStop(id, si => {
      const p = stopPoint(id, si); if (!p) return null;
      const n = p.clone().project(V.camera);
      // facing: the stations lie on the middle of the limbs, so only a station well behind the middle of the body is left out (metres)
      return { y: (1 - n.y) / 2, visible: p.clone().sub(BODY_C).dot(eye) > -0.6 };
    });
  }

  /** The views read the app through the controller's deps, with this mode's own moves for the lines and stops. */
  const deps = (): PhoneDeps => ({
    ...ctx.deps(), openLine, openStop, defaultStop, closeStops: () => closeStops(false),
  });

  return {
    enter(arg?: unknown) {
      const a = arg as FasciaArg | undefined;
      line = null; open = false; station = 0;
      if (!a) { apply(); return; }                  // the Fascia tab: the grid
      line = a.line; open = a.station !== undefined; station = a.station ?? 0;
      trailLine(); if (open) trailStops();
      apply();
      moveNext(() => {
        if (open) { const p = stopPoint(a.line, station); if (p) ctx.camera()?.flyToPoint(p, ctx.covered(), ZOOM_STOP, null); }
        else frameLine(a.line);
      });
    },
    leave() { line = null; open = false; pendingMove = null; },
    view(): CardView | null {
      const d = deps();
      if (!line) return gridView(d);                // the grid: the body is covered by it
      if (!open) return lineView(d, line);
      const v: StopsWithMore = { ...stopsView(d, line, station), more: ctx.app().lineSections(line) };
      return v;
    },
    look(): BodyLook | null {
      if (!line) return NO_LOOK;
      if (lookFor !== line && ctx.parts().length) { lookFor = line; lookPale = new Set(linePieces(line).map(p => p.gid)); } // not kept while the model loads
      const hidden = new Set<number>();
      // the Deep Front Line shows the skeleton and only its own muscles: every other muscle is hidden
      if (line === DEEP) for (const p of ctx.parts()) if (p.grp === 'm' && !lookPale.has(p.gid)) hidden.add(p.gid);
      return { lit: new Set(), pale: lookPale, hidden };
    },
    swipe(dir: Swipe) {
      if (!line) return;
      if (open) { // a drag down closes the list only at its top: above that it is the list scrolling back up
        const list = document.querySelector<HTMLElement>('.ph .ph-line-scroll');
        if (dir === 'down' && (!list || list.scrollTop <= 0)) closeStops(false);
        return;
      }
      if (dir === 'left') openLine(gridStep(line, 1));
      else if (dir === 'right') openLine(gridStep(line, -1));
      else if (dir === 'up') openStop(line, defaultStop(line));
    },
    tick() { const f = pendingMove; pendingMove = null; f?.(); return false; },
    defaultStop,
  };
}
