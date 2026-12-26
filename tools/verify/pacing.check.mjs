// How often frames are drawn (src/render/pacing.ts), when the resolution drops (quality.ts), how often the pointer is looked up (hover.ts),
// and that src/viewer.ts uses them: simulated displays from 30 to 360 Hz, a slow graphics card, a hidden page and a lost GL context.
import { bundle, need } from './lib.mjs';
import { fakeGL, fakePage } from './fake-page.mjs';

export const name = 'pacing';
const RATES = [30, 60, 75, 90, 100, 120, 144, 165, 240, 360];
let seed = 3; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

function pacing({ createPacer, refreshesPerFrame }) {
  const seen = [];
  for (const hz of RATES) for (const ambient of [false, true]) for (const [what, stamp] of [['exact', (t) => t], ['jitter', (t) => t + (rnd() - 0.5) * Math.min(0.6, 200 / hz)], ['whole ms', Math.round]]) {
    const p = createPacer(), who = `${hz} Hz${ambient ? ' ambient' : ''}, ${what} timestamps`, frames = [];
    for (let i = 0; i < hz * 3; i++) if (p.tick(stamp(5000 + i * 1000 / hz), ambient)) frames.push(i);
    const late = frames.filter((i) => i > 30), gaps = late.slice(1).map((x, i) => x - late[i]), fps = hz / (gaps.reduce((a, b) => a + b, 0) / gaps.length);
    need(new Set(gaps).size === 1, `${who}: uneven frames, gaps of ${[...new Set(gaps)]} refreshes`); need(gaps[0] === refreshesPerFrame(1000 / hz, ambient), `${who}: unexpected gap ${gaps[0]}`);
    need(ambient ? fps <= 38.6 && fps >= 25 : fps <= 77.1 && fps >= Math.min(hz, 44), `${who}: ${fps.toFixed(1)} frames per second`);
    if (what === 'exact') seen.push(`${hz}→${fps.toFixed(0)}`);
  }
  // a refresh missed now and then costs one frame at most, never two frames in one refresh, and the same timestamp never draws twice
  for (const hz of [60, 144, 240]) { const p = createPacer(), n = refreshesPerFrame(1000 / hz, false); let last = -99; for (let i = 0; i < hz * 3; i++) { if (rnd() < 0.05) continue; const t = 5000 + i * 1000 / hz; if (p.tick(t, false)) { need(i - last >= n || i < 30, `${hz} Hz: ${i - last} refreshes between frames after a missed one`); need(!p.tick(t, false), `${hz} Hz: two frames for one timestamp`); if (i > 30) need(i - last <= n + 2, `${hz} Hz: a gap of ${i - last} refreshes`); last = i; } } }
  return [seen.filter((_, i) => i % 2 === 0), seen.filter((_, i) => i % 2)];
}

/** Drive the controller with frames whose duration depends on the resolution it asks for. */
function quality({ createQuality, restRatio }) {
  const drive = (cost, frames, q = createQuality(), t = 0) => { const scales = []; for (let i = 0; i < frames; i++) { const s = q.frame(t, true); scales.push(s); t += cost(s, i); } return { q, t, scales, last: scales[scales.length - 1], changes: scales.filter((s, i) => i && s !== scales[i - 1]).length }; };
  need(drive(() => 16.7, 2000).changes === 0, 'the resolution drops although 60 fps is reached'); need(drive(() => 22.2, 2000).changes === 0, 'the resolution drops at a steady 45 fps (90 Hz display)');
  need(drive((_, i) => (i % 40 ? 16.7 : 90), 2000).changes === 0, 'single hitches change the resolution');
  const slow = drive((s) => 4 + 36 * s * s, 1500); need(slow.last < 1 && slow.last >= 0.5, `40 ms frames end at ${slow.last}`); need(slow.changes <= 6, `flickers: ${slow.changes} changes in 1500 frames`);
  const { q, t } = slow; need(q.frame(t + 50, false) === slow.last, 'a short stop is redrawn at once'); need(q.frame(t + 400, false) === 1, 'no sharp frame after the motion'); need(q.frame(t + 5000, false) === 1 && q.frame(t + 5016, true) < 1, 'the next motion starts slow again');
  const cpu = drive(() => 40, 4000); need(cpu.last === 1 && cpu.changes <= 8, `lowering does not help, yet it ends at ${cpu.last} after ${cpu.changes} changes`);
  const better = drive((s, i) => (i < 200 ? 4 + 36 * s * s : 10), 1500); need(better.last === 1, 'stays blurred after the card became fast');
  const weak = drive((s) => 10 + 60 * s * s, 60); need(weak.q.slow(weak.t) && weak.q.slow(weak.t + 5000), 'a GPU far too slow keeps the extra passes'); need(cpu.q.slow(cpu.t), 'keeps the extra passes although nothing else helps');
  need(!drive(() => 16.7, 500).q.slow(9000) && !better.q.slow(better.t), 'a quick GPU loses the extra passes');
  for (const [a, w] of [[[1, false, 1000, 800], 1], [[2, false, 900, 800], 2], [[2, false, 1900, 1000], 1.5], [[3, true, 400, 800], 1.5], [[1, false, 3800, 2000], 1], [[1.25, false, 3000, 1600], 1.25], [[0, false, 900, 800], 1]]) need(restRatio(...a) === w, `restRatio(${a}) is ${restRatio(...a)} instead of ${w}`);
}

function hover({ createHover }) {
  let now = 0, busy = false, queue = []; const picks = [], h = createHover({ busy: () => busy, pick: (e) => picks.push([now, e]), now: () => now, later: (f, ms) => queue.push({ f, at: now + ms }) });
  const until = (end, each) => { for (; now < end; now++) { each?.(); const due = queue.filter((x) => x.at <= now); queue = queue.filter((x) => x.at > now); due.forEach((x) => x.f()); } };
  until(1000, () => h.move(now)); until(1100); need(picks.length >= 28 && picks.length <= 32, `${picks.length} lookups in a second of movement`); need(picks[picks.length - 1][1] === 999, 'the last position was not looked up');
  const n = picks.length; busy = true; h.move('a'); until(2000); need(picks.length === n, 'looks up while the camera flies'); busy = false; until(2200); need(picks.length === n + 1, 'no lookup after the flight'); h.move('b'); h.stop(); until(2400); need(picks.length === n + 1, 'looks up after stop()'); need(!queue.length, 'a timer keeps running');
}

async function viewer(page, gl, { createViewer }) {
  let watch; globalThis.IntersectionObserver = class { constructor(f) { watch = f; } observe() {} };
  const V = createViewer(page.canvas), r = V.renderer, render = r.render, ratios = []; let draws = 0, cost = 0;
  r.render = (s, c) => { if (s === V.scene && !r.getRenderTarget()) { draws++; ratios.push(r.getPixelRatio()); } return render.call(r, s, c); };
  let keep = false; V.frameHooks.push(() => keep);
  const seconds = async (s, hz) => { draws = 0; for (const end = page.now + s * 1000; page.now < end;) await page.frame(cost ? Math.max(1000 / hz, cost * r.getPixelRatio() ** 2) : 1000 / hz); return draws / s; };
  await seconds(1, 60);
  for (const [hz, full, calm] of [[60, 60, 30], [144, 72, 36], [240, 60, 34.3]]) {
    keep = true; V.request(); await seconds(0.5, hz); let n = await seconds(2, hz); need(Math.abs(n - full) < 2, `viewer at ${hz} Hz: ${n} frames per second in motion`);
    keep = 'ambient'; await seconds(0.5, hz); n = await seconds(2, hz); need(Math.abs(n - calm) < 2, `viewer at ${hz} Hz: ${n} frames per second for the flowing dashes`);
    n = 0; keep = 'ambient'; draws = 0; for (let i = 0; i < hz; i++) { V.request(); await page.frame(1000 / hz); need(page.waiting <= 1, 'two frames scheduled'); } need(draws <= full + 2, `viewer at ${hz} Hz: ${draws} frames in a second of requests`);
    keep = false; await seconds(0.5, hz); need(!await seconds(1, hz) && !page.waiting, 'the viewer does not come to rest');
  }
  const asleep = async (what, sleep, wake) => { keep = 'ambient'; V.request(); await seconds(0.3, 60); sleep(); await seconds(0.1, 60); V.request(); need(!await seconds(1, 60) && !page.waiting, `draws while ${what}`); wake(); need(await seconds(1, 60) > 20, `does not go on after it was ${what}`); };
  await asleep('hidden', () => { page.document.hidden = true; page.fire(page.document, 'visibilitychange'); }, () => { page.document.hidden = false; page.fire(page.document, 'visibilitychange'); });
  await asleep('scrolled away', () => watch([{ isIntersecting: false }]), () => watch([{ isIntersecting: true }]));
  let lost = 0; V.onLost = () => lost++; const env = V.scene.environment, log = console.log; console.log = () => {};   // three logs both events
  await asleep('without a GL context', () => { page.fire(page.canvas, 'webglcontextlost'); need(V.pick(10, 10) === -1, 'picks without a GL context'); }, () => page.fire(page.canvas, 'webglcontextrestored'));
  console.log = log; need(lost === 1 && V.scene.environment !== env, 'the environment light is not rebuilt after a lost context');
  // slow card: 50 ms per frame at full resolution
  cost = 50; keep = true; V.request(); await seconds(3, 60); need(r.getPixelRatio() < 1, 'the resolution stays full on a slow card'); ratios.length = 0; keep = false; await seconds(0.6, 60);
  need(ratios[ratios.length - 1] === 1 && ratios.filter((x) => x === 1).length === 1, `the motion should end with one sharp frame, drew ratios ${ratios.slice(-4)}`); need(!page.waiting, 'keeps running after the sharp frame');
}

export async function run() {
  const gl = fakeGL(), page = fakePage({ gl }), app = await bundle(`export * from './render/pacing'; export * from './render/quality'; export * from './render/hover'; export { createViewer } from './viewer';`);
  const [full, calm] = pacing(app); quality(app); hover(app); await viewer(page, gl, app);
  return `Hz→fps in motion ${full.join(' ')}, dashes ${calm.join(' ')}, evenly spaced; sleeps when hidden or lost`;
}
