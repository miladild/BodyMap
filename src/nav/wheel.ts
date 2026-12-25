// Turns wheel events into zoom steps (natural log of the distance ratio). One notch of a mouse wheel is 100 px in Chromium, a high-resolution wheel sends the
// same amount in small pieces, a two-finger scroll on a trackpad sends many small events and goes on by itself for a second, and a pinch arrives with ctrlKey set.
const PER_PX = 0.002, PER_PINCH = 0.016, BIGGEST = 240;         // a notch: a fifth closer or farther; a pinch follows the fingers, 1.6 times as fast
const BURST = 300, FLOW = 0.8;                                  // px that pass at once, and px per ms after that: a hard flick must not fly through the figure
const TAIL = 0.25;                                              // what is left of an event that is much weaker than the strongest of its gesture: tails are long
const PAUSE = 150;                                              // ms without events that end a gesture

export function createWheel() {
  let last = -1e9, since = -1e9, room = BURST, before = 0, peak = 0, pinch = false;
  return {
    /** When the current gesture began. The tail of a flick belongs to the gesture that started it. */
    get since() { return since; },
    step(e: Pick<WheelEvent, 'deltaY' | 'deltaMode' | 'ctrlKey'>, now: number): number {
      const raw = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1), size = Math.abs(raw), fresh = now - last > PAUSE;
      if (!raw || !Number.isFinite(raw)) return 0; // sideways
      if (fresh || size > before * 1.5 + 20) { since = now; peak = size; } // a tail only fades, so a stronger event is a new push
      peak = Math.max(size, peak * Math.exp(-(now - last) / 1000));
      pinch = e.ctrlKey && (size < 50 || (pinch && !fresh)); // larger: a mouse wheel with the Ctrl key held
      room = Math.min(BURST, room + (now - last) * FLOW); last = now; before = size;
      if (pinch) return Math.sign(raw) * Math.min(size * PER_PINCH, 0.384);
      const px = Math.min(size * Math.max(TAIL, size / peak), BIGGEST, room); room -= px; return Math.sign(raw) * px * PER_PX;
    },
  };
}
