import * as THREE from 'three';
import type { AppApi } from '../app-api';
import type { Part, Vec3 } from '../types';
import { reduceMotion } from '../viewer';
import type { Spot } from './classify';
import { ViewHistory } from './history';
import { createMap } from './map';
import { axes, azimuth, distance, forward, half, move, nearestDepth, nearestPreset, orbit, pivotDepth, rayThrough, retarget, strayed, surface, turnSpeed, wholeBody, zoomAbout, type Pose, type Preset } from './pivot';
import { regionAt, regionName, regionView } from './regions';

// Getting around the figure: zoom to the pointer, a pivot that follows what is in view, double click, body map, view history, keys, help.
export interface Nav { tap(part: Part | undefined, e: PointerEvent, open: (p: Part) => void): void } // a click or tap on the figure that was not a drag

const svg = (d: string) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const BUTTONS: [act: string, label: string, icon: string][][] = [
  [['in', 'Zoom in (+)', svg('M8 3v10M3 8h10')], ['out', 'Zoom out (−)', svg('M3 8h10')]],
  [['back', 'Previous view (Backspace)', svg('M7 3.5L2.5 8L7 12.5M2.5 8h11')], ['next', 'Next view', svg('M9 3.5L13.5 8L9 12.5M13.5 8h-11')], ['whole', 'Whole body (0)', svg('M8 1.6a1.6 1.6 0 1 0 0 3.2a1.6 1.6 0 1 0 0-3.2zM3.5 6.6H12.5M8 6.6v3.6M8 10.2L5.8 14.6M8 10.2l2.2 4.4')]],
  [['map', 'Body map', svg('M2 3.6l4-1.4 4 1.4 4-1.4v10.2l-4 1.4-4-1.4-4 1.4zM6 2.2v10.2M10 3.6v10.2')], ['help', 'Help with the controls (?)', svg('M5.6 6.1a2.4 2.4 0 1 1 3.5 2.1c-.8.4-1.1.8-1.1 1.6M8 12.3v.6')]],
];
const HELP = `<button type="button" class="x" aria-label="Close help">×</button><h3 id="nav-help-h">Getting around</h3>
<table><thead><tr><td></td><th scope="col">Mouse</th><th scope="col">Touch</th><th scope="col">Keys</th></tr></thead><tbody>
<tr><th scope="row">Rotate</th><td>drag</td><td>one finger</td><td><kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd></td></tr>
<tr><th scope="row">Move</th><td>right-drag</td><td>two fingers</td><td><kbd>Shift</kbd> + arrows</td></tr>
<tr><th scope="row">Zoom</th><td>scroll, to the pointer</td><td>pinch</td><td><kbd>+</kbd> <kbd>−</kbd></td></tr>
<tr><th scope="row">Go to a part</th><td>double-click it</td><td>double-tap it</td><td>body map</td></tr>
<tr><th scope="row">Whole body</th><td>double-click beside it</td><td>double-tap beside it</td><td><kbd>0</kbd> <kbd>Home</kbd></td></tr>
<tr><th scope="row">Previous view</th><td colspan="2">arrow button</td><td><kbd>Backspace</kbd></td></tr>
<tr><th scope="row">Front, back, left, right, ¾</th><td colspan="2">buttons below the figure</td><td><kbd>1</kbd> to <kbd>5</kbd></td></tr>
<tr><th scope="row">Peel layers</th><td colspan="2">buttons below the figure</td><td><kbd>[</kbd> <kbd>]</kbd></td></tr>
<tr><th scope="row">Close, clear</th><td colspan="2">× on the card</td><td><kbd>Esc</kbd></td></tr>
</tbody></table><p>The figure always turns around what is in the middle of the view. The arrow keys work while the figure has the focus: click beside it, or press Tab until it is outlined.</p>`;
const PRESET_KEYS: Preset[] = ['front', 'back', 'left', 'right', 'q'], STORE = 'bodymap.map', DOUBLE_MS = 350;

export function createNav(api: AppApi): Nav {
  const { V, canvas } = api, { camera, controls } = V, view = canvas.parentElement!, hist = new ViewHistory();
  const ready = () => api.parts().length > 0 && !V.paused, narrow = () => window.matchMedia('(max-width:900px)').matches;
  const pose = (): Pose => ({ eye: camera.position.toArray() as Vec3, target: controls.target.toArray() as Vec3 }), lens = () => ({ fov: camera.fov, aspect: camera.aspect });
  function apply(p: Pose) { camera.position.set(...p.eye); controls.target.set(...p.target); camera.lookAt(controls.target); V.request(); }

  /* ---- controls: direct rather than floaty; wheel zoom is done here, pinch and middle drag by OrbitControls ---- */
  controls.minDistance = 0.16; controls.maxPolarAngle = Math.PI * 0.8; controls.panSpeed = 1; controls.dampingFactor = 0.2; controls.zoomToCursor = true; controls.enableZoom = false;
  // dirty: the view moved off its pivot; free: the view may have left the figure. Neither after a flight, whose target was chosen on purpose
  let dirty = false, free = false, held = false, zoomLeft = 0, anchor: Vec3 = [0, 0, 0], anchorAt = [0, 0], lastInput = -1e9, own = true, timer = 0, loosed = 0, finger = [0, 0];
  function repivot() { dirty = false; const p = pose(); apply(retarget(p, pivotDepth(api.parts(), api.morph(), p), controls.minDistance, controls.maxDistance)); }
  function loose() { dirty = free = true; loosed = performance.now(); }
  function takeOver() { V.cancelFlight(); api.stopPlay(); own = true; }
  view.addEventListener('pointerdown', e => { // before OrbitControls sees it
    if (e.target !== canvas) return;
    const touch = e.pointerType === 'touch', moves = (touch && !e.isPrimary) || e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey;
    controls.enableZoom = touch || e.button === 1; controls.zoomSpeed = touch ? 1 : 8; controls.dampingFactor = touch ? 0.32 : 0.2;
    zoomLeft = 0; if (!ready()) return;
    if (touch && !e.isPrimary) aim((finger[0] + e.clientX) / 2, (finger[1] + e.clientY) / 2); else if (dirty) repivot();
    finger = [e.clientX, e.clientY]; if (moves) loose();
  }, true);
  controls.addEventListener('start', () => { held = true; own = true; });
  controls.addEventListener('end', () => { held = false; rest(); });

  /* ---- zoom ---- */
  function pointUnder(cx: number, cy: number): Vec3 {
    const r = canvas.getBoundingClientRect(), p = pose(), d = rayThrough(p, lens(), (cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2), m = api.morph(), ps = api.parts();
    const t = surface(ps, m, p.eye, d)?.front ?? nearestDepth(ps, m, p.eye, d) ?? distance(p); return p.eye.map((v, i) => v + d[i] * t) as Vec3;
  }
  // Zoom and pan steps follow the distance to the pivot: put it as deep as the body is under the pointer, or between two fingers
  function aim(cx: number, cy: number): Vec3 {
    const at = pointUnder(cx, cy), p = pose(), f = forward(p); apply(retarget(p, at.reduce((s, v, i) => s + (v - p.eye[i]) * f[i], 0), controls.minDistance, controls.maxDistance)); return at;
  }
  function zoom(by: number, at: Vec3) { // by: natural log of the distance ratio, negative = closer
    takeOver(); anchor = at; loose(); zoomLeft = Math.sign(by) === -Math.sign(zoomLeft) ? by : Math.max(-2.2, Math.min(2.2, zoomLeft + by)); V.request();
  }
  function zoomMiddle(by: number) { if (!ready()) return; if (!zoomLeft) repivot(); zoom(by, pose().target); }
  view.addEventListener('wheel', e => {
    if (e.target !== canvas || !ready()) return; e.preventDefault(); controls.enableZoom = false;
    if (!zoomLeft || Math.hypot(e.clientX - anchorAt[0], e.clientY - anchorAt[1]) > 2) {
      V.cancelFlight(); anchorAt = [e.clientX, e.clientY]; anchor = aim(e.clientX, e.clientY);
    }
    const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1) * (e.ctrlKey ? 10 : 1); // ctrlKey: pinch on a trackpad
    zoom(Math.max(-240, Math.min(240, px)) * 0.0016, anchor);
  }, { capture: true, passive: false });
  V.frameHooks.push(dt => {
    if (female !== api.morph() > 0.5) lookedAt();
    if (free && !held && performance.now() - loosed > 3000) free = false; // whatever happens, the picture comes to rest
    if (V.flying() || !(zoomLeft || free)) return false;
    dt = Math.min(dt, 1 / 30); let p = pose(), keep = false;
    if (zoomLeft) {
      const by = reduceMotion || Math.abs(zoomLeft) < 0.004 ? zoomLeft : zoomLeft * (1 - Math.exp(-dt * 14)), d = distance(p);
      p = zoomAbout(p, anchor, Math.exp(by), controls.minDistance, controls.maxDistance); zoomLeft = Math.abs(distance(p) / d - 1) < 1e-5 ? 0 : zoomLeft - by; keep = true;
    }
    if (free && zoomLeft >= 0) { // soft edge: a pull back that grows with the distance, so a drag meets resistance
      const by = strayed(p, api.parts(), api.morph(), lens()), l = Math.hypot(...by);
      if (l > 1e-4) { const k = reduceMotion || l < 0.001 ? 1 : 1 - Math.exp(-dt * 9); p = move(p, by.map(v => v * k) as Vec3); keep = true; }
    }
    if (keep) apply(p); return keep;
  });

  /* ---- coming to rest: new pivot, history, map ---- */
  function rest() { clearTimeout(timer); timer = window.setTimeout(settle, 180); }
  function settle() {
    if (!ready() || V.flying() || held || zoomLeft) { rest(); return; }
    if (free) { if (Math.hypot(...strayed(pose(), api.parts(), api.morph(), lens())) > 1e-3) { V.request(); rest(); return; } free = false; }
    if (dirty) repivot();
    hist.note(pose(), own); own = true; lookedAt(); buttons();
    const p = pose(), fit = wholeBody(lens(), api.morph()), near = nearestPreset(azimuth(p)); // a preset button is on only while the figure is seen that way
    const on = near.off < 0.12 && Math.abs(distance(p) / fit.d - 1) < 0.08 && Math.hypot(p.target[0], p.target[1] - fit.y) < 0.06 && Math.abs(forward(p)[1]) < 0.2;
    document.querySelectorAll<HTMLElement>('[data-cam]').forEach(b => b.setAttribute('aria-pressed', String(on && b.dataset.cam === near.name)));
  }
  // Every flight of the app goes through here, so that the view it leaves can be returned to
  const fly = V.flyTo;
  V.flyTo = (target, pos, ms) => {
    if (ready() && !V.flying()) hist.note(pose()); own = performance.now() - lastInput < 1200; // playing a line flies on its own: those views replace each other
    zoomLeft = 0; dirty = free = false; fly(target, pos, ms); rest();
  };
  function flyPose(p: Pose, ms: number) { V.flyTo(new THREE.Vector3(...p.target), new THREE.Vector3(...p.eye), ms); }
  function travel(step: 'back' | 'forward') {
    if (!ready()) return; if (!V.flying() && !zoomLeft) hist.note(pose()); const p = hist[step](); if (!p) return;
    takeOver(); zoomLeft = 0; dirty = free = false; fly(new THREE.Vector3(...p.target), new THREE.Vector3(...p.eye), 700); rest(); buttons(); api.announce(step === 'back' ? 'Previous view' : 'Next view');
  }
  for (const t of ['pointerdown', 'pointerup', 'keydown', 'input']) window.addEventListener(t, () => { lastInput = performance.now(); }, { capture: true, passive: true });

  /* ---- flights ---- */
  function whole() { if (!ready()) return; api.stopPlay(); api.camPreset(nearestPreset(azimuth(pose())).name); api.announce('Whole body'); }
  function flyToPart(p: Part, cx: number, cy: number) {
    const cam = pose(), m = api.morph(), l = lens(), r = canvas.getBoundingClientRect(), dir = rayThrough(cam, l, (cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2);
    const c = p.c.map((v, i) => v + (p.cf[i] - v) * m), s = surface([p], m, cam.eye, dir), w = s ? Math.max(0, Math.min(1, (p.r - 0.04) / 0.12)) : 0, depth = s ? s.front + Math.min(0.03, (s.back - s.front) / 2) : 0;
    const target = c.map((v, i) => v + (cam.eye[i] + dir[i] * depth - v) * w) as Vec3; // small parts: their centre, long ones: the place that was clicked
    const d = Math.max(0.32, Math.min(1.5, p.r / (0.6 * half(l) * Math.min(1, l.aspect)) + p.r, distance(cam) * 0.7)), f = forward(cam);
    api.stopPlay(); flyPose({ target, eye: target.map((v, i) => v - f[i] * d) as Vec3 }, 750); api.announce((p.grp === 'b' ? p.n : p.row) + ' in the middle of the view');
  }
  function goRegion(s: Spot, back: boolean) {
    if (!ready()) return; api.stopPlay(); flyPose(regionView(s, back, api.morph(), lens()), 900);
    api.announce(regionName(s) + (back ? ', from behind' : ', from the front')); if (narrow()) openMap(false);
  }
  function turn() { if (!ready()) return; if (dirty) repivot(); const p = pose(); api.stopPlay(); flyPose(orbit(p.target, azimuth(p) + Math.PI, Math.asin(-forward(p)[1]), distance(p)), 900); }

  /* ---- click, double click ---- */
  let last: { t: number; x: number; y: number; part: Part | undefined } | null = null, opening = 0;
  function tap(part: Part | undefined, e: PointerEvent, open: (p: Part) => void) {
    const t = performance.now(), touch = e.pointerType === 'touch', first = last; clearTimeout(opening);
    if (first && ready() && t - first.t < DOUBLE_MS && Math.hypot(e.clientX - first.x, e.clientY - first.y) < (touch ? 28 : 8)) {
      last = null; const p = first.part ?? part; if (p) flyToPart(p, e.clientX, e.clientY); else whole(); return;
    }
    last = { t, x: e.clientX, y: e.clientY, part }; if (!part) return;
    // the card would cover this place before a second tap: wait for it first
    const r = view.getBoundingClientRect(), under = touch || (e.clientX < r.left + 380 && e.clientY > r.top + r.height * 0.2);
    if (under) opening = window.setTimeout(() => open(part), DOUBLE_MS); else open(part);
  }

  /* ---- buttons, map, help ---- */
  const el = document.createElement('div'); el.className = 'nav';
  el.innerHTML = `<div class="nav-btns" role="group" aria-label="Move around the figure">${BUTTONS.map(g => `<div class="nav-seg">${g.map(([a, l, i]) => `<button type="button" data-nav="${a}" aria-label="${l}" title="${l}">${i}</button>`).join('')}</div>`).join('')}</div>`;
  const map = createMap(goRegion, turn); el.appendChild(map.el); view.appendChild(el);
  const help = document.createElement('div'); help.className = 'nav-help'; help.id = 'nav-help'; help.hidden = true; help.setAttribute('role', 'dialog'); help.setAttribute('aria-labelledby', 'nav-help-h'); help.innerHTML = HELP; view.appendChild(help);
  const btn = (a: string) => el.querySelector<HTMLElement>(`[data-nav="${a}"]`)!;
  function buttons() { btn('back').setAttribute('aria-disabled', String(!hist.canBack)); btn('next').setAttribute('aria-disabled', String(!hist.canForward)); }
  function openMap(on: boolean) { map.el.hidden = !on; view.classList.toggle('mapped', on); btn('map').setAttribute('aria-expanded', String(on)); if (on) lookedAt(); }
  function openHelp(on: boolean) { if (on === !help.hidden) return; help.hidden = !on; btn('help').setAttribute('aria-expanded', String(on)); (on ? help.querySelector<HTMLElement>('.x')! : btn('help')).focus({ preventScroll: true }); }
  btn('map').setAttribute('aria-controls', 'nav-map'); btn('help').setAttribute('aria-controls', 'nav-help'); btn('help').setAttribute('aria-expanded', 'false');
  const acts: Record<string, () => void> = {
    in: () => zoomMiddle(-0.45), out: () => zoomMiddle(0.45), back: () => travel('back'), next: () => travel('forward'), whole, help: () => openHelp(!!help.hidden),
    map: () => { const on = !!map.el.hidden; openMap(on); try { localStorage.setItem(STORE, on ? '1' : '0'); } catch { /* storage may be blocked */ } },
  };
  el.addEventListener('click', e => { const a = (e.target as Element).closest<HTMLElement>('[data-nav]')?.dataset.nav; if (a) acts[a](); });
  help.querySelector('.x')!.addEventListener('click', () => openHelp(false));

  let female = false, behind = false, seenAt = 0;
  function lookedAt() { // follow the camera on the map
    const p = pose(), c = Math.cos(azimuth(p)), m = api.morph(); female = m > 0.5; if (Math.abs(c) > 0.12) behind = c < 0; seenAt = performance.now();
    if (!map.el.hidden) map.show(distance(p) > 0.62 * wholeBody(lens(), m).d ? null : regionAt(p.target, m, behind), behind, female);
  }
  controls.addEventListener('change', () => { controls.rotateSpeed = turnSpeed(controls.getDistance()); if (performance.now() - seenAt > 90) lookedAt(); rest(); });
  let stored: string | null = null; try { stored = localStorage.getItem(STORE); } catch { /* storage may be blocked */ }
  openMap(!narrow() && stored !== '0'); buttons();

  /* ---- keyboard ---- */
  function arrow(dx: number, dy: number, pan: boolean) {
    takeOver(); if (dirty) repivot(); const p = pose(), d = distance(p);
    if (pan) { const [r, u] = axes(p), s = 0.24 * d * half(lens()); loose(); apply(move(p, r.map((v, i) => (v * dx + u[i] * dy) * s) as Vec3)); return; }
    const s = 0.12 * turnSpeed(d) / turnSpeed(9), polar = Math.max(controls.minPolarAngle, Math.min(controls.maxPolarAngle, Math.PI / 2 - Math.asin(-forward(p)[1]) - dy * s)); apply(orbit(p.target, azimuth(p) + dx * s, Math.PI / 2 - polar, d));
  }
  const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return; const on = e.target instanceof Element ? e.target : document.body;
    if (e.key === 'Escape') {
      if (!help.hidden) openHelp(false); else if (narrow() && !map.el.hidden && (map.el.contains(on) || on === btn('map'))) { openMap(false); btn('map').focus({ preventScroll: true }); } else return;
      e.preventDefault(); e.stopPropagation(); return;
    }
    if (on.closest('input, textarea, select')) return;
    const n = PRESET_KEYS[+e.key - 1], a = ARROWS[e.key]; let used = true;
    if (e.key === '?') openHelp(!!help.hidden);
    else if (!ready()) used = false;
    else if (a) { if (on === canvas || on.closest('.nav-btns')) arrow(a[0], a[1], e.shiftKey); else used = false; }
    else if (e.key === '+' || e.key === '=') zoomMiddle(-0.13); else if (e.key === '-' || e.key === '_') zoomMiddle(0.13);
    else if (e.key === '0' || (e.key === 'Home' && (on === document.body || view.contains(on)))) whole();
    else if (e.key === 'Backspace') travel('back');
    else if (n) { api.stopPlay(); api.camPreset(n); }
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  return { tap };
}
