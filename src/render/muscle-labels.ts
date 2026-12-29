// Muscle name labels, placed from an ID render: largest visible areas first.
import * as THREE from 'three';
import type { Part, Viewer } from '../types';

type Rect = [x0: number, y0: number, x1: number, y1: number];
export interface MuscleLabelHooks {
  V: Viewer;                              // null without WebGL
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;                     // the muscles drawn in their part ids
  lineLabels: HTMLElement;                // the station chips, which the names keep clear of
  ids: number;                            // part ids are below this
  wanted(): boolean;                      // the names are switched on
  loaded(): boolean;
  muscles(): Part[];
  covers(): { W: number; H: number; rects: Rect[]; over?: Rect };
}

/** Returns queue(ms): places the names once the view has been quiet for that long, or takes them away when switched off. */
export function createMuscleLabels(hooks: MuscleLabelHooks) {
  const { V, canvas, scene: labelScene, lineLabels, ids, wanted } = hooks;
  const mlab = document.querySelector<HTMLElement>('#mlabels-layer')!; const MLMAX = 20; let mlTimer = 0;
  const labRT = new THREE.WebGLRenderTarget(1, 1); let labBuf: Uint8Array | null = null; const labSum = new Float64Array((ids + 1) * 3);
  function queue(ms = 220) { clearTimeout(mlTimer); if (!wanted()) { if (mlab.firstChild) mlab.innerHTML = ''; return; } mlab.classList.add('moving'); mlTimer = setTimeout(compute, ms); }
  if (V) V.controls.addEventListener('change', () => { if (wanted()) { mlab.classList.add('moving'); queue(260); } });
  function compute() {
    if (!wanted() || !hooks.loaded()) return;
    if (V.paused) { queue(); return; }
    const { W, H, rects, over } = hooks.covers(); const sc = 4;
    const w = Math.max(1, Math.round(W / sc)), h = Math.max(1, Math.round(H / sc));
    if (labRT.width !== w || labRT.height !== h) { labRT.setSize(w, h); labBuf = new Uint8Array(w * h * 4); }
    const rd = V.renderer; rd.setRenderTarget(labRT); rd.setClearColor(0, 0); rd.clear(); rd.render(labelScene, V.camera); rd.readRenderTargetPixels(labRT, 0, 0, w, h, labBuf!); rd.setRenderTarget(null); rd.setClearColor(0, 0);
    const acc = new Map<string, { n: number; sx: number; sy: number; name: string }>();
    labSum.fill(0); // per part: pixels, sum of x, sum of y
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const id = (labBuf![i] | labBuf![i + 1] << 8) * 3; if (id && id < labSum.length) { labSum[id]++; labSum[id + 1] += x; labSum[id + 2] += h - 1 - y; } }
    for (const p of hooks.muscles()) {
      const i = (p.gid + 1) * 3; if (!labSum[i] || p.d === 1) continue;
      const key = p.row + '|' + p.s; let a = acc.get(key); if (!a) { a = { n: 0, sx: 0, sy: 0, name: p.row }; acc.set(key, a); }
      a.n += labSum[i]; a.sx += labSum[i + 1]; a.sy += labSum[i + 2];
    }
    const items = [...acc.values()].filter(a => a.n > 6).sort((a, b) => b.n - a.n);
    const placed = over ? [...rects, over] : [...rects], named = new Set<string>(), r = canvas.getBoundingClientRect(); lineLabels.querySelectorAll<HTMLElement>('.lb:not(.hide)').forEach(e => { if (e.dataset.name) named.add(e.dataset.name); const b = e.getBoundingClientRect(); if (b.width) placed.push([b.left - r.left, b.top - r.top, b.right - r.left, b.bottom - r.top]); });
    const seen = new Set<string>(); const out: { x: number; y: number; ax: number; ay: number; name: string; lead: boolean }[] = [];
    for (const a of items) {
      if (out.length >= MLMAX) break;
      const x = a.sx / a.n * sc, y = a.sy / a.n * sc; const tw = a.name.length * 7 + 14, th = 20;
      if (named.has(a.name)) continue; // a selected part and what it touches have their names already
      if (seen.has(a.name) && out.some(o => o.name === a.name && Math.abs(o.ax - x) < 120)) continue;
      let ok: { cx: number; cy: number; rect: Rect } | null = null;
      for (const [dx, dy] of [[0, 0], [0, -22], [0, 22], [tw / 2 + 14, 0], [-tw / 2 - 14, 0], [0, -44], [0, 44], [tw / 2 + 14, -22], [-tw / 2 - 14, 22]]) {
        const cx = x + dx, cy = y + dy; const rect: Rect = [cx - tw / 2 - 2, cy - th / 2 - 2, cx + tw / 2 + 2, cy + th / 2 + 2];
        if (rect[0] < 2 || rect[2] > W - 2 || rect[1] < 2 || rect[3] > H - 2) continue;
        if (placed.some(q => !(rect[2] < q[0] || rect[0] > q[2] || rect[3] < q[1] || rect[1] > q[3]))) continue;
        ok = { cx, cy, rect }; break;
      }
      if (!ok) continue;
      placed.push(ok.rect); seen.add(a.name); out.push({ x: ok.cx, y: ok.cy, ax: x, ay: y, name: a.name, lead: ok.cx !== x || ok.cy !== y });
    }
    mlab.innerHTML = `<svg>${out.filter(o => o.lead).map(o => `<line x1="${o.ax.toFixed(0)}" y1="${o.ay.toFixed(0)}" x2="${o.x.toFixed(0)}" y2="${o.y.toFixed(0)}"/><circle cx="${o.ax.toFixed(0)}" cy="${o.ay.toFixed(0)}" r="2"/>`).join('')}</svg>` +
      out.map(o => `<span class="ml" style="transform:translate(${(o.x).toFixed(0)}px,${(o.y).toFixed(0)}px) translate(-50%,-50%)">${o.name}</span>`).join('');
    mlab.classList.remove('moving');
  }
  return queue;
}
