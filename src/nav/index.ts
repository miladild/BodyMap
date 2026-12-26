import * as THREE from 'three';
import type { AppApi } from '../app-api';
import type { Part, Vec3 } from '../types';
import { reduceMotion } from '../viewer';
import type { Spot } from './classify';
import { clearDistance, NEAR_ORBIT, Swing } from './clearance';
import { ViewHistory } from './history';
import { createMap } from './map';
import { axes, azimuth, distance, forward, half, lookedUpon, move, nearestPreset, orbit, pivotDepth, rayThrough, retarget, solid, strayed, surface, turnSpeed, wholeBody, zoomAbout, type Pose, type Preset } from './pivot';
import { regionAt, regionName, regionView } from './regions';
import { createWheel } from './wheel';

// Getting around the figure: zoom to the pointer, a pivot that follows what is in view, double click, body map, view history, keys, help.
export interface Nav {
  tap(part: Part | undefined, e: PointerEvent, open: (p: Part) => void): void; // a click or tap on the figure that was not a drag
  cover(on: boolean): void; // a card or an exercise wants the figure: on a narrow page the body map closes, and opens again after
}

const svg = (d: string) => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`;
const BUTTONS: [act: string, label: string, icon: string][][] = [
  [['in', 'Zoom in (+)', svg('M8 3v10M3 8h10')], ['out', 'Zoom out (−)', svg('M3 8h10')]],
  [['back', 'Previous view (Backspace)', svg('M7 3.5L2.5 8L7 12.5M2.5 8h11')], ['next', 'Next view', svg('M9 3.5L13.5 8L9 12.5M13.5 8h-11')], ['whole', 'Whole body (0)', svg('M8 1.6a1.6 1.6 0 1 0 0 3.2a1.6 1.6 0 1 0 0-3.2zM3.5 6.6H12.5M8 6.6v3.6M8 10.2L5.8 14.6M8 10.2l2.2 4.4')]],
  [['map', 'Body map', svg('M2 3.6l4-1.4 4 1.4 4-1.4v10.2l-4 1.4-4-1.4-4 1.4zM6 2.2v10.2M10 3.6v10.2')], ['help', 'Help with the controls (?)', svg('M5.6 6.1a2.4 2.4 0 1 1 3.5 2.1c-.8.4-1.1.8-1.1 1.6M8 12.3v.6')]],
];
const HELP = `<button type="button" class="x" aria-label="Close help">×</button><h3 id="nav-help-h">Getting around</h3>
<table><thead><tr><td></td><th scope="col">Mouse</th><th scope="col">Touch</th><th scope="col">Keys</th></tr></thead><tbody>
<tr><th scope="row">Rotate</th><td>drag</td><td>one finger</td><td><kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd></td></tr>
<tr><th scope="row">Move</th><td>right-drag or <kbd>Shift</kbd> + drag</td><td>two fingers</td><td><kbd>Shift</kbd> + arrows</td></tr>
<tr><th scope="row">Zoom</th><td>scroll; it zooms to the pointer</td><td>pinch</td><td><kbd>+</kbd> <kbd>−</kbd></td></tr>
<tr><th scope="row">Go to a part</th><td>double-click it</td><td>double-tap it</td><td><kbd>Tab</kbd> to the body map</td></tr>
<tr><th scope="row">Whole body</th><td>double-click beside it</td><td>double-tap beside it</td><td><kbd>0</kbd> <kbd>Home</kbd></td></tr>
<tr><th scope="row">Previous view</th><td colspan="2">arrow button</td><td><kbd>Backspace</kbd></td></tr>
<tr><th scope="row">What you looked at before</th><td>‹ › at the top, or the side buttons</td><td>‹ › at the top</td><td><kbd>Alt</kbd> + <kbd>←</kbd> <kbd>→</kbd></td></tr>
<tr><th scope="row">Front, back, left, right, ¾</th><td colspan="2">buttons below the figure</td><td><kbd>1</kbd> to <kbd>5</kbd></td></tr>
<tr><th scope="row">Peel layers</th><td colspan="2">buttons below the figure</td><td><kbd>[</kbd> <kbd>]</kbd></td></tr>
<tr><th scope="row">Search everything</th><td colspan="2">box at the top: movements, muscles, nerves, lines, fascia, bones</td><td><kbd>/</kbd></td></tr>
<tr><th scope="row">Fascial connections</th><td colspan="2">“Fascia map” above the figure</td><td></td></tr>
<tr><th scope="row">Close, clear</th><td colspan="2">× on the card</td><td><kbd>Esc</kbd></td></tr>
</tbody></table><p>The figure turns around what is in the middle of the view. On a trackpad, scroll with two fingers or pinch to zoom. The arrow keys work after you drag the figure or click beside it.</p>`;
const PRESET_KEYS: Preset[] = ['front', 'back', 'left', 'right', 'q'], STORE = 'bodymap.map', DOUBLE_MS = 350;

export function createNav(api: AppApi): Nav {
  const { V, canvas } = api, { camera, controls } = V, view = canvas.parentElement!, hist = new ViewHistory();
  const ready = () => api.parts().length > 0 && !V.paused, narrow = () => window.matchMedia('(max-width:900px)').matches;
  const pose = (): Pose => ({ eye: camera.position.toArray() as Vec3, target: controls.target.toArray() as Vec3 }), lens = () => ({ fov: camera.fov, aspect: camera.aspect });
  function apply(p: Pose) { if (![...p.eye, ...p.target].every(Number.isFinite)) return; camera.position.set(...p.eye); controls.target.set(...p.target); camera.lookAt(controls.target); V.request(); }

  /* ---- controls: direct rather than floaty; wheel zoom is done here, pinch and middle drag by OrbitControls ---- */
  controls.minDistance = 0.16; controls.maxPolarAngle = Math.PI * 0.8; controls.panSpeed = 1; controls.dampingFactor = 0.2; controls.zoomToCursor = true; controls.enableZoom = false; if (reduceMotion) controls.enableDamping = false;
  // dirty: the view moved off its pivot; free: the view may have left the figure. Neither after a flight, whose target was chosen on purpose
  let dirty = false, free = false, held = false, zoomLeft = 0, anchor: Vec3 = [0, 0, 0], anchorAt = [0, 0], lastInput = -1e9, own = true, timer = 0, loosed = 0, finger = [0, 0];
  let due = false, flightAt = -1e9, stepping = false; // due: the picture still moved when it was time to settle; stepping: the flight goes through the history
  function repivot() { dirty = false; const p = pose(); apply(retarget(p, pivotDepth(api.parts(), api.morph(), p), controls.minDistance, controls.maxDistance)); }
  function loose() { dirty = free = true; loosed = performance.now(); }
  function takeOver() { if (V.flying()) { V.cancelFlight(); loose(); } api.stopPlay(); own = true; } // a flight that is cut short leaves its pivot in mid-air
  view.addEventListener('pointerdown', e => { // before OrbitControls sees it
    if (e.target !== canvas) return;
    const touch = e.pointerType === 'touch', moves = (touch && !e.isPrimary) || e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey;
    controls.enableZoom = touch || e.button === 1; controls.zoomSpeed = touch ? 1 : 8; controls.dampingFactor = touch ? 0.32 : 0.2;
    zoomLeft = 0; if (!ready()) return; if (V.flying()) takeOver();
    if (touch && !e.isPrimary) aim((finger[0] + e.clientX) / 2, (finger[1] + e.clientY) / 2); else if (moves) aim(e.clientX, e.clientY); else if (dirty) repivot();
    finger = [e.clientX, e.clientY]; if (moves) loose();
  }, true);
  view.addEventListener('pointermove', e => { if (e.pointerType === 'touch' && e.isPrimary) finger = [e.clientX, e.clientY]; }, { capture: true, passive: true });
  controls.addEventListener('start', () => { held = true; own = true; });
  controls.addEventListener('end', () => { held = false; rest(); });

  /* ---- zoom ---- */
  function rayAt(p: Pose, cx: number, cy: number) { const r = canvas.getBoundingClientRect(); return rayThrough(p, lens(), (cx - r.left) / (r.width || 1) * 2 - 1, 1 - (cy - r.top) / (r.height || 1) * 2); }
  function pointUnder(cx: number, cy: number): Vec3 {
    const p = pose(), d = rayAt(p, cx, cy), t = lookedUpon(api.parts(), api.morph(), p.eye, d)?.front ?? distance(p); return p.eye.map((v, i) => v + d[i] * t) as Vec3;
  }
  // Zoom and pan steps follow the distance to the pivot: put it as deep as the body is under the pointer, or between two fingers
  function aim(cx: number, cy: number): Vec3 {
    const at = pointUnder(cx, cy), p = pose(), f = forward(p); apply(retarget(p, at.reduce((s, v, i) => s + (v - p.eye[i]) * f[i], 0), controls.minDistance, controls.maxDistance)); return at;
  }
  function zoom(by: number, at: Vec3) { // by: natural log of the distance ratio, negative = closer
    takeOver(); anchor = at; loose(); zoomLeft = Math.sign(by) === -Math.sign(zoomLeft) ? by : Math.max(-2.2, Math.min(2.2, zoomLeft + by)); V.request();
  }
  function zoomMiddle(by: number) { if (!ready()) return; takeOver(); if (!zoomLeft && dirty) repivot(); zoom(by, pose().target); }
  const wheel = createWheel();
  view.addEventListener('wheel', e => {
    if (e.target !== canvas || !ready()) return; e.preventDefault(); controls.enableZoom = false;
    const by = wheel.step(e, performance.now()); if (!by || flightAt > wheel.since) { e.stopPropagation(); return; } // sideways, or the tail of a flick from before a flight: it must not stop the flight
    if (!zoomLeft || Math.hypot(e.clientX - anchorAt[0], e.clientY - anchorAt[1]) > 2) {
      takeOver(); anchorAt = [e.clientX, e.clientY]; anchor = aim(e.clientX, e.clientY);
    }
    zoom(by, anchor);
  }, { capture: true, passive: false });
  let spread = 1; // Safari on a Mac reports a trackpad pinch this way; with fingers on the screen the pointer events already do the work
  for (const t of ['gesturestart', 'gesturechange']) view.addEventListener(t, ev => {
    const e = ev as MouseEvent & { scale: number }; if (e.target !== canvas) return; e.preventDefault(); if (held || !ready() || !(e.scale > 0)) return;
    if (t === 'gesturechange' && e.scale !== spread) { takeOver(); zoom(1.6 * Math.log(spread / e.scale), aim(e.clientX, e.clientY)); } spread = e.scale;
  }, { passive: false });

  /* ---- turning close up: keep clear of the neighbour ---- */
  let swing: Swing | null = null, turning = false, states = 0, was = { target: [0, 0, 0] as Vec3, dir: [0, 0, 1] as Vec3, d: 0 }; // was: the view of the last frame
  const stateOf = () => api.parts().reduce((h, p) => (h * 31 + (solid(p) ? 1 : 2)) | 0, 0), near = (a: Vec3, b: Vec3, eps: number) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < eps;
  function look() { const p = pose(), f = forward(p); return { target: p.target, dir: [-f[0], -f[1], -f[2]] as Vec3, d: distance(p) }; }
  function reach(v: { target: Vec3; dir: Vec3; d: number }, d: number) { v.d = d; camera.position.set(v.target[0] + v.dir[0] * d, v.target[1] + v.dir[1] * d, v.target[2] + v.dir[2] * d); }
  function makeSwing(v: typeof was, d = v.d, start = v.dir) { states = stateOf(); return new Swing(api.parts(), api.morph(), v.target, d, start); }
  // Moving sideways close up: the camera backs off before a part that comes nearer than the one it left, and returns to the user's distance after it
  let slide: { d: number; from: Vec3; slack: number } | null = null, easing = false; // d: the distance the user chose, slack: what was already too near where the move began
  const roomAt = (target: Vec3, dir: Vec3, d: number) => clearDistance(api.parts(), api.morph(), target, dir, d) - d;
  function sidestep(v: typeof was, old: typeof was, still: boolean, dt: number): boolean {
    if (zoomLeft || !near(v.dir, old.dir, 1e-5) || Math.abs(v.d / old.d - 1) > 1e-3) { slide = null; return false; } // turned, zoomed or given a new pivot
    if (!slide && !still && old.d < NEAR_ORBIT) slide = { d: old.d, from: old.target, slack: roomAt(old.target, old.dir, old.d) };
    if (!slide) return false; const s = slide, step = v.target.map((c, i) => c - old.target[i]) as Vec3, ahead = Math.min(10, 0.12 / (Math.hypot(...step) || 1));
    let room = 0; for (const k of still ? [0] : [0, ahead / 2, ahead]) room = Math.max(room, roomAt(v.target.map((c, i) => c + step[i] * k) as Vec3, v.dir, s.d));
    const gone = Math.hypot(...v.target.map((c, i) => c - s.from[i])), want = s.d + Math.max(0, room - s.slack * Math.exp(-((gone / 0.06) ** 2))); if (Math.abs(want / v.d - 1) < 5e-4) return false;
    reach(v, v.d + (want - v.d) * (1 - Math.exp(-dt * (want > v.d ? 14 : 5)))); return true; // out quickly, back in gently
  }
  function clear(dt: number): boolean {
    const v = look(), old = was, still = near(v.target, old.target, 1e-6), turned = still && !near(v.dir, old.dir, 1e-5); was = v; easing = sidestep(v, old, still, dt);
    controls.panSpeed = slide ? slide.d / v.d : 1; // a pixel stays worth what it was where the move began, however far the camera has backed off: there and back ends where it started
    if (easing) { swing = null; return true; }
    if (turning) turning = false; else if (swing && !(still && Math.abs(v.d / old.d - 1) < 1e-3)) swing = null; // zoomed, moved or flown: the distance is the user's choice again
    if (turned && v.d < NEAR_ORBIT && !swing) swing = makeSwing(old); else if (turned && swing && states !== stateOf()) swing = makeSwing(v, swing.d, swing.start);
    if (!swing) return false; const want = swing.at(v.dir); if (Math.abs(want / v.d - 1) < 5e-4) return false;
    reach(v, v.d + (want - v.d) * (1 - Math.exp(-dt * 12))); return true;
  }
  let shape = api.morph();
  function follow(m: number) { // the female form is shorter: keep looking at the same place while the figure changes
    if (m === shape) return; const y = controls.target.y * ((1 - 0.045 * m) / (1 - 0.045 * shape) - 1); shape = m; swing = null;
    if (ready() && !V.flying()) { controls.target.y += y; camera.position.y += y; if (distance(pose()) < 1.5) dirty = true; rest(); }
  }
  V.frameHooks.push(dt => {
    follow(api.morph()); if (female !== api.morph() > 0.5) lookedAt();
    if (free && !held && performance.now() - loosed > 3000) free = false; // whatever happens, the picture comes to rest
    if (V.flying()) { due = true; onTheWay(); return false; }
    if (due && ready() && !held && !zoomLeft && !easing) { due = false; rest(); }
    dt = Math.min(dt, 1 / 30); let keep = ready() && clear(dt); if (!(zoomLeft || free)) return keep; let p = pose();
    if (zoomLeft) {
      const by = Math.abs(zoomLeft) < 0.004 ? zoomLeft : zoomLeft * (1 - Math.exp(-dt * (reduceMotion ? 24 : 14))), d = distance(p); // always glides, for a tenth of a second at least: jumps of a fifth lose the eye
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
    if (!ready() || V.flying() || held || zoomLeft || easing) { due = true; return; } // the frame that ends it asks again: no timer runs while nothing is drawn
    if (free) { if (Math.hypot(...strayed(pose(), api.parts(), api.morph(), lens())) > 1e-3) { due = true; V.request(); return; } free = false; }
    if (dirty) repivot();
    hist.note(pose(), own); own = true; lookedAt(); buttons();
    const p = pose(), fit = wholeBody(lens(), api.morph()), near = nearestPreset(azimuth(p)); // a preset button is on only while the figure is seen that way
    const on = near.off < 0.12 && Math.abs(distance(p) / fit.d - 1) < 0.08 && Math.hypot(p.target[0], p.target[1] - fit.y) < 0.06 && Math.abs(forward(p)[1]) < 0.2;
    document.querySelectorAll<HTMLElement>('[data-cam]').forEach(b => b.setAttribute('aria-pressed', String(on && b.dataset.cam === near.name)));
  }
  // Every flight of the app goes through here, so that the view it leaves can be returned to
  const fly = V.flyTo; let rise = { t0: 0, ms: 0, by: 0 };
  function depart(target: THREE.Vector3, pos: THREE.Vector3, ms = 1100) {
    // a long way close to the skin is a blur: rise on the way, until much of it is in the picture
    const far = controls.target.distanceTo(target), by = Math.min(1.3 * far, wholeBody(lens(), api.morph()).d) - (camera.position.distanceTo(controls.target) + pos.distanceTo(target)) / 2;
    rise = { t0: performance.now(), ms: 0, by: Math.max(0, by) }; if (by > 0.1 && ms > 100 && !reduceMotion) rise.ms = ms *= 1 + 0.35 * Math.min(1, by);
    zoomLeft = 0; dirty = free = turning = stepping = false; easing = false; swing = null; flightAt = rise.t0; fly(target, pos, ms); rest();
  }
  function onTheWay() { // the flight has just placed the camera for this frame
    const k = rise.ms ? (performance.now() - rise.t0) / rise.ms : 1, v = look();
    if (turning && swing) { reach(v, swing.at(v.dir)); was = v; } else if (k < 1) reach(v, v.d + rise.by * Math.sin(Math.PI * k) ** 2);
  }
  V.flyTo = (target, pos, ms) => {
    if (ready() && !V.flying()) hist.note(pose()); own = performance.now() - lastInput < 1200; // playing a line flies on its own: those views replace each other
    depart(target, pos, ms);
  };
  function flyPose(p: Pose, ms: number) { V.flyTo(new THREE.Vector3(...p.target), new THREE.Vector3(...p.eye), ms); }
  function travel(step: 'back' | 'forward') {
    if (!ready()) return; const away = V.flying() && !stepping; if (!V.flying()) hist.note(pose());
    const p = away && step === 'back' ? hist.here : hist[step](); if (!p) { api.announce(step === 'back' ? 'No earlier view' : 'No later view'); return; } // away: still leaving a view, so back means that one
    takeOver(); depart(new THREE.Vector3(...p.target), new THREE.Vector3(...p.eye), 700); stepping = true; buttons(); api.announce(step === 'back' ? 'Previous view' : 'Next view');
  }
  for (const t of ['pointerdown', 'pointerup', 'keydown', 'input']) window.addEventListener(t, () => { lastInput = performance.now(); }, { capture: true, passive: true });

  /* ---- flights ---- */
  function whole() { if (!ready()) return; api.stopPlay(); api.camPreset(nearestPreset(azimuth(pose())).name); api.announce('Whole body'); }
  // The info card may lie over the middle of the picture, on a phone over most of it: what was asked for then goes into the middle of what is left
  function clearOfCard(p: Pose): Pose {
    const k = document.querySelector('.card.on')?.getBoundingClientRect(); if (!k?.width) return p;
    const r = view.getBoundingClientRect(), W = r.width || 1, H = r.height || 1, sheet = k.width > W * 0.6, left = sheet ? 0 : k.right - r.left, low = sheet ? k.top - r.top : H;
    if (left < W / 2 - 40 && low > H / 2 + 40) return p; // the middle is free: leave it there, turning then keeps it there
    const m = map.el.hidden ? null : map.el.getBoundingClientRect(), end = !sheet && m?.width && m.width < W * 0.35 ? m.left - r.left : W, fw = Math.max(0.35, (end - left) / W), fh = Math.max(0.25, low / H);
    const l = lens(), d = Math.min(controls.maxDistance, distance(p) * Math.max(1, Math.min(1, l.aspect) / Math.min(fh, fw * l.aspect))), [right, up, f] = axes(p); // smaller room: from farther away
    const x = ((left + end) / W - 1) * half(l) * l.aspect * d, y = (1 - low / H) * half(l) * d, target = p.target.map((v, i) => v - right[i] * x - up[i] * y) as Vec3;
    return { target, eye: target.map((v, i) => v - f[i] * d) as Vec3 };
  }
  function flyToPart(p: Part, cam: Pose, cx: number, cy: number) { // cam: the view in which the part was clicked
    const m = api.morph(), l = lens(), dir = rayAt(cam, cx, cy); if (!solid(p)) p = surface(api.parts(), m, cam.eye, dir, solid)?.part ?? p; // a ghost was hit, the solid part behind it was meant
    const c = p.c.map((v, i) => v + (p.cf[i] - v) * m), s = surface([p], m, cam.eye, dir), w = s ? Math.max(0, Math.min(1, (p.r - 0.04) / 0.12)) : 0, depth = s ? s.front + Math.min(0.03, (s.back - s.front) / 2) : 0;
    const target = c.map((v, i) => v + (cam.eye[i] + dir[i] * depth - v) * w) as Vec3; // small parts: their centre, long ones: the place that was clicked
    const now = distance(cam), wish = Math.max(Math.min(0.32, now), Math.min(1.5, p.r / (0.6 * half(l) * Math.min(1, l.aspect)) + p.r, now * 0.7)), f = forward(cam);
    const d = Math.max(wish, Math.min(now, clearDistance(api.parts(), m, target, [-f[0], -f[1], -f[2]], wish)));
    api.stopPlay(); flyPose(clearOfCard({ target, eye: target.map((v, i) => v - f[i] * d) as Vec3 }), 750); api.announce((p.grp === 'b' ? p.n : p.row) + (p.s === 'C' ? '' : p.s === 'L' ? ', left side' : ', right side') + ', in view');
  }
  function goRegion(s: Spot, back: boolean) {
    if (!ready()) return; api.stopPlay(); flyPose(clearOfCard(regionView(s, back, api.morph(), lens())), 900);
    api.announce(regionName(s) + (back ? ', from behind' : ', from the front')); if (narrow()) { restore = false; openMap(false); }
  }
  function turn() {
    if (!ready()) return; if (V.flying()) takeOver(); if (dirty) repivot(); const v = look(), az = Math.atan2(v.dir[0], v.dir[2]), side = Math.cos(az) * v.target[0] < 0 ? -1 : 1; // around the outside of a limb, not through the trunk
    const s = v.d < NEAR_ORBIT ? swing ?? makeSwing(v) : null, to = orbit([0, 0, 0], az + side * (Math.PI - 0.01), Math.asin(v.dir[1]), 1).eye, d = s ? s.at(to) : v.d;
    api.stopPlay(); flyPose({ target: v.target, eye: v.target.map((c, i) => c + to[i] * d) as Vec3 }, 900); if (s) { swing = s; turning = true; }
    api.announce(Math.cos(az) > 0 ? 'Seen from behind' : 'Seen from the front');
  }

  /* ---- click, double click ---- */
  let last: { t: number; x: number; y: number; part: Part | undefined; cam: Pose } | null = null, opening = 0;
  function tap(part: Part | undefined, e: PointerEvent, open: (p: Part) => void) {
    const t = performance.now(), touch = e.pointerType === 'touch', first = last; clearTimeout(opening);
    if (first && ready() && t - first.t < DOUBLE_MS && Math.hypot(e.clientX - first.x, e.clientY - first.y) < (touch ? 28 : 8)) {
      last = null; const p = first.part ?? part; if (p) flyToPart(p, first.cam, first.x, first.y); else whole(); return; // the first click may have opened the card, which already moves the camera
    }
    last = { t, x: e.clientX, y: e.clientY, part, cam: pose() }; if (!part) return;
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
  function openMap(on: boolean) { if (!on && map.el.contains(document.activeElement)) btn('map').focus({ preventScroll: true }); map.el.hidden = !on; view.classList.toggle('mapped', on); btn('map').setAttribute('aria-expanded', String(on)); if (on) lookedAt(); }
  let covered = false, restore = false; // restore: the map was closed to make room
  function cover(on: boolean) {
    if (on === covered) return; covered = on;
    if (on) { restore = narrow() && !map.el.hidden; if (restore) openMap(false); } else if (restore) { restore = false; openMap(true); }
  }
  function openHelp(on: boolean) { if (on === !help.hidden) return; help.hidden = !on; btn('help').setAttribute('aria-expanded', String(on)); (on ? help.querySelector<HTMLElement>('.x')! : btn('help')).focus({ preventScroll: true }); }
  btn('map').setAttribute('aria-controls', 'nav-map'); btn('help').setAttribute('aria-controls', 'nav-help'); btn('help').setAttribute('aria-expanded', 'false');
  const acts: Record<string, () => void> = {
    in: () => zoomMiddle(-0.45), out: () => zoomMiddle(0.45), back: () => travel('back'), next: () => travel('forward'), whole, help: () => openHelp(!!help.hidden),
    map: () => { const on = !!map.el.hidden; restore = false; openMap(on); try { localStorage.setItem(STORE, on ? '1' : '0'); } catch { /* storage may be blocked */ } },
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
  let pressed = 0;
  function arrow(dx: number, dy: number, pan: boolean, repeat: boolean) { // one press: a step; held down: a steady speed, whatever the repeat rate of the keyboard. The damping of the controls smooths both
    takeOver(); if (dirty) repivot(); const now = performance.now(), n = repeat ? Math.min(100, now - pressed) / 80 : 1; pressed = now;
    if (pan) { const px = 0.12 * canvas.clientHeight * n * controls.panSpeed; loose(); controls.pan(-dx * px, dy * px); return; }
    const s = 0.13 * n * turnSpeed(distance(pose())) / turnSpeed(9); if (dx) controls.rotateLeft(-dx * s); if (dy) controls.rotateUp(dy * s);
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
    else if (a) { if (on === canvas || on.closest('.nav-btns')) arrow(a[0], a[1], e.shiftKey, e.repeat); else used = false; }
    else if (e.key === '+' || e.key === '=') zoomMiddle(-0.13); else if (e.key === '-' || e.key === '_') zoomMiddle(0.13);
    else if (e.key === '0' || (e.key === 'Home' && (on === document.body || view.contains(on)))) whole();
    else if (e.key === 'Backspace') travel('back');
    else if (n) { api.stopPlay(); api.camPreset(n); }
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  return { tap, cover };
}
