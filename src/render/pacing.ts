// Decides which display refreshes get a new frame. Pure (no DOM, no three.js), so node can check it.
// A frame is drawn on every n-th refresh with a fixed n, never on "whenever 16 ms have passed": frames then stay evenly
// spaced and nothing judders. 60 and 75 Hz: every refresh, 120 and 144 Hz: every 2nd, 165 Hz: every 3rd, 240 Hz: every 4th.

export type Keep = boolean | 'ambient';   // what still moves: true = camera or figure, 'ambient' = only decoration such as the flowing dashes
export const moreOf = (a: Keep, b: Keep | void): Keep => (a === true || b === true ? true : a || b || false);

const FULL_FPS = 77, AMBIENT_FPS = 38.5;   // upper limits; the slack above 60 and 30 lets a 75 Hz display use every refresh
const SAMPLES = 24;

/** Refreshes from one frame to the next for a refresh interval in ms. */
export const refreshesPerFrame = (refresh: number, ambient: boolean) => Math.max(1, Math.ceil(1000 / refresh / (ambient ? AMBIENT_FPS : FULL_FPS)));

export function createPacer() {
  const gaps = new Float64Array(SAMPLES); let count = 0, refresh = 1000 / 60, last = -Infinity, drawn = -Infinity;
  // a short gap is about one refresh; count how many each gap spans (refreshes get missed under load) and average, which evens out timestamps in whole ms
  function measure() {
    const s = gaps.slice(0, Math.min(count, SAMPLES)).sort(), one = s[s.length >> 2]; let sum = 0, n = 0;
    for (const g of s) { sum += g; n += Math.max(1, Math.round(g / one)); }
    refresh = sum / n;
  }
  return {
    get refresh() { return refresh; },
    /** Call on every animation frame with its timestamp. True = draw now. */
    tick(t: number, ambient: boolean) {
      const gap = t - last; last = t;
      if (gap > 1 && gap < 60) { gaps[count++ % SAMPLES] = gap; if (count <= SAMPLES || count % 8 === 0) measure(); }
      if (Math.round((t - drawn) / refresh) < refreshesPerFrame(refresh, ambient)) return false;
      drawn = t; return true;
    },
  };
}
