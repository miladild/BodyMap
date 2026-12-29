// Fingers and pens on the figure: works out what a hand means and says so to src/nav/index.ts. No DOM, so node can check it (tools/verify/fingers.check.mjs).
// One finger or the pen turns, two fingers zoom and move, a tap chooses. The mouse goes its own way, through OrbitControls.
export interface Contact { pointerId: number; pointerType: string; clientX: number; clientY: number; button: number; buttons: number; shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean }
export type Drag = 'turn' | 'move' | 'zoom';                     // move: a pen with its side button held; zoom: a second tap that is held and dragged
export interface Meanings<E> {
  touched(): void;                                               // a finger or the pen came down
  yields?(e: E, x: number, y: number): boolean;                  // it has moved so far that it is no tap, coming from x, y. True: something else takes this finger, and nothing comes of it here
  begin(drag: Drag, x: number, y: number): void;                 // it has moved so far that it is no tap. zoom: x, y are the place that was tapped
  drag(drag: Drag, dx: number, dy: number): void;
  spread(x: number, y: number): void;                            // two fingers are down, with this point between them
  pinch(scale: number, x: number, y: number, dx: number, dy: number): void; // scale: of the distance to the figure, below 1 = closer; x, y: the point between the fingers; dx, dy: how far it has moved
  tap(e: E, second: boolean): void;                              // second: the second one of a double tap
  gone(): void;                                                  // nothing is on the figure any more
}

export const SLOP = { touch: 12, pen: 8 };                       // px that a tap may slip
const DOUBLE = 300, NEAR = 28;                                   // ms from a tap to the next touch, and px between them
const APART = 8, CLOSE = 30;                                     // px: two fingers that move together are never quite steady; closer than CLOSE their distance says nothing
const PALM = 400;                                                // ms after the pen was lifted in which a touch is still the hand that holds it

export function createFingers<E extends Contact>(to: Meanings<E>, now = () => performance.now()) {
  const on = new Map<number, { x: number; y: number; x0: number; y0: number; pen: boolean }>(); // in the order in which they came
  let drag: Drag | null = null, tapping = false, side = false, second = false, zooms = false; // tapping: so far it can still be a tap; side: the pen came down with its side button held
  let mid = { x: 0, y: 0, apart: 1 }, last = { t: -1e9, x: 0, y: 0 }, penAt = -1e9;
  const slop = (pen: boolean) => pen ? SLOP.pen : SLOP.touch;
  function between() { const [a, b] = [...on.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.max(CLOSE, Math.hypot(a.x - b.x, a.y - b.y)) }; }
  function again() { // the number of fingers has changed: go on from where they are now, so that nothing jumps
    drag = null; zooms = false; for (const c of on.values()) { c.x0 = c.x; c.y0 = c.y; }
    if (on.size > 1) { mid = between(); to.spread(mid.x, mid.y); }
  }
  function off(e: E, lifted: boolean) {
    const c = on.get(e.pointerId); if (!c) return;
    if (lifted) move(e); on.delete(e.pointerId); if (c.pen) penAt = now();
    if (on.size) { again(); return; }
    const tap = lifted && tapping && !side, double = second; tapping = second = false; drag = null;
    if (tap) { last = double ? { t: -1e9, x: 0, y: 0 } : { t: now(), x: e.clientX, y: e.clientY }; to.tap(e, double); }
    to.gone();
  }
  function move(e: E) {
    const c = on.get(e.pointerId); if (!c) return; const dx = e.clientX - c.x, dy = e.clientY - c.y;
    if (on.size > 1) {
      c.x = e.clientX; c.y = e.clientY; const was = mid, is = between();
      if (!zooms) { if (Math.abs(is.apart - was.apart) > APART) zooms = true; else is.apart = was.apart; to.pinch(1, is.x, is.y, is.x - was.x, is.y - was.y); }
      else to.pinch(was.apart / is.apart, is.x, is.y, is.x - was.x, is.y - was.y);
      mid = is; return;
    }
    if (drag) { c.x = e.clientX; c.y = e.clientY; if (dx || dy) to.drag(drag, dx, dy); return; }
    c.x = e.clientX; c.y = e.clientY; if (Math.hypot(c.x - c.x0, c.y - c.y0) <= slop(c.pen)) return;
    if (!side && !(tapping && second) && to.yields?.(e, c.x0, c.y0)) { on.delete(e.pointerId); tapping = second = false; to.gone(); return; }
    drag = side || c.pen && e.buttons & 2 || e.shiftKey || e.ctrlKey || e.metaKey ? 'move' : tapping && second ? 'zoom' : 'turn'; tapping = false; if (drag === 'zoom') to.begin(drag, c.x0, c.y0); else to.begin(drag, c.x, c.y); // from here on, without a jump
  }
  return {
    get count() { return on.size; },
    /** False: it is the hand that holds the pen, and nothing comes of it. */
    down(e: E): boolean {
      const pen = e.pointerType === 'pen', t = now(); on.delete(e.pointerId);
      if (!pen && (t - penAt < PALM || [...on.values()].some(c => c.pen))) return false;
      if (pen) on.clear(); // what lay there already was the hand
      on.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, pen }); tapping = on.size === 1; side = pen && e.button === 2;
      second = tapping && !side && t - last.t < DOUBLE && Math.hypot(e.clientX - last.x, e.clientY - last.y) < NEAR; to.touched(); again(); return true;
    },
    /** A second touch near the last tap: the tap must not be acted on yet. */
    get second() { return second; },
    move(e: E) { if (e.pointerType === 'pen' && !e.buttons) off(e, false); else move(e); }, // a pen that only hovers: that it was lifted got lost
    up(e: E) { off(e, true); },
    cancel(e: E) { off(e, false); },
  };
}
