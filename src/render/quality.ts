// Safety net for slow GPUs: lowers the resolution while something moves, never at rest. Pure, so node can check it.

const STEPS = [1, 0.8, 0.65, 0.5];     // share of the normal pixel ratio
const SLOW = 26, FAST = 23;            // ms between frames: a slower median steps down, a faster one may step up, in between nothing happens
const WINDOW = 10;                     // frames per decision, so that one hitch never counts
const SETTLE = 150;                    // ms without motion before the sharp frame, so a short stop during a drag does not flicker
const TRY = 120, TRY_MAX = 1920;       // good frames before trying more pixels again; four times as many whenever that turns out too slow
const GIVE_UP = 60000;                 // ms to leave the resolution alone when lowering it did not help, four times as long each time

/** Pixel ratio at rest for a stage of w x h CSS pixels. */
export function restRatio(dpr: number, touch: boolean, w: number, h: number) {
  const r = Math.min(dpr || 1, touch ? 1.5 : 2);
  return r > 1.5 && w * h * r * r > 4e6 ? 1.5 : r;
}

export function createQuality() {
  let level = 0, lastMove = -Infinity, moved = false, good = 0, tryAfter = TRY, trial = 0, before = 0, giveUp = GIVE_UP, idleUntil = -Infinity; const win: number[] = [];
  const to = (l: number) => { level = l; win.length = 0; good = 0; };
  function sample(gap: number, t: number) {
    if (win.push(gap) > WINDOW) win.shift();
    if (trial) trial--;
    if (win.length < WINDOW) return;
    const med = [...win].sort((a, b) => a - b)[WINDOW >> 1], last = STEPS.length - 1;
    if (med > SLOW) {
      good = 0;
      if (level === last) { if (med > before * 0.9) { idleUntil = t + giveUp; giveUp *= 4; to(0); } return; }   // not limited by pixels
      if (t < idleUntil) return;
      if (!level) before = med;
      if (trial) { tryAfter = Math.min(tryAfter * 4, TRY_MAX); trial = 0; }
      to(Math.min(last, level + (med > SLOW * 2 ? 2 : 1)));
    } else if (med < FAST && level) { if (++good >= tryAfter) { trial = TRY; to(level - 1); } }
    else good = 0;
  }
  return {
    /** Call once per frame before drawing. Returns the share of the rest ratio to draw with. */
    frame(t: number, moving: boolean) {
      if (moving) { if (moved) sample(t - lastMove, t); lastMove = t; }
      moved = moving;
      return moving || t - lastMove < SETTLE ? STEPS[level] : 1;
    },
    /** Also at rest: the GPU did not keep up in the last motion, so leave out what the picture can do without (render/contact.ts). */
    slow: (t: number) => level > 1 || t < idleUntil,
  };
}
