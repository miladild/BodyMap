import * as THREE from 'three';
import type { AppApi } from '../app-api';
import type { Part, Vec3 } from '../types';
import { reduceMotion } from '../viewer';
import type { Spot } from './classify';
import { clearDistance, NEAR_ORBIT, Swing } from './clearance';
import { createFingers, SLOP } from './fingers';
import { ViewHistory } from './history';
import { createMap } from './map';
import { axes, azimuth, distance, forward, half, lookedUpon, move, nearestPreset, orbit, pivotDepth, rayThrough, retarget, solid, strayed, surface, turnSpeed, wholeBody, wholeFrom, zoomAbout, type Pose, type Preset } from './pivot';
import { regionAt, regionName, regionView } from './regions';
import { createWheel } from './wheel';
import { freeArea, isNarrow, isPhone } from '../ui/layout';

// Getting around the figure: zoom to the pointer, a pivot that follows what is in view, fingers and pens, double click, body map, view history, keys.
export interface Nav {
  tap(part: Part | undefined, e: PointerEvent, open: (p: Part) => void, second?: boolean): void; // a click or tap on the figure that was not a drag. second: known to be the second one of a double tap, or not
}
/** What main.ts does with a finger or pen on the figure. The clicks of a mouse it reads itself. */
export interface Hand { touched(): void; tapped(e: PointerEvent, second: boolean): void; yields?(e: PointerEvent, x: number, y: number): boolean } // yields: see fingers.ts

const BUTTONS: [act: string, word: string, label: string][][] = [
  [['whole', 'Whole', 'Whole body (0)'], ['back', 'Previous', 'Previous view (Backspace)'], ['next', 'Next', 'Next view']],
  [['map', 'Body map', 'Body map: pick a region to go to']],
];
const PRESET_KEYS: Preset[] = ['front', 'back', 'left', 'right', 'q'], STORE = 'bodymap.map', DOUBLE_MS = 350;

export function createNav(api: AppApi, hand?: Hand): Nav {
  const { V, canvas } = api, { camera, controls } = V, view = canvas.parentElement!, hist = new ViewHistory();
  const ready = () => api.parts().length > 0 && !V.paused, narrow = isNarrow;
  const pose = (): Pose => ({ eye: camera.position.toArray() as Vec3, target: controls.target.toArray() as Vec3 }), lens = () => ({ fov: camera.fov, aspect: camera.aspect });
  function apply(p: Pose) { if (![...p.eye, ...p.target].every(Number.isFinite)) return; camera.position.set(...p.eye); controls.target.set(...p.target); camera.lookAt(controls.target); V.request(); }

  /* ---- controls: direct rather than floaty; wheel zoom, fingers and pens are done here, the mouse buttons by OrbitControls ---- */
  controls.minDistance = 0.16; controls.maxPolarAngle = Math.PI * 0.8; controls.panSpeed = 1; controls.dampingFactor = 0.2; controls.zoomToCursor = true; controls.enableZoom = false; if (reduceMotion) controls.enableDamping = false;
  // dirty: the view moved off its pivot; free: the view may have left the figure. Neither after a flight, whose target was chosen on purpose
  let dirty = false, free = false, held = false, zoomLeft = 0, anchor: Vec3 = [0, 0, 0], anchorAt = [0, 0], lastInput = -1e9, own = true, timer = 0, loosed = 0;
  let due = false, flightAt = -1e9, stepping = false; // due: the picture still moved when it was time to settle; stepping: the flight goes through the history
  function repivot() { dirty = false; if (isPhone()) return; const p = pose(); apply(retarget(p, pivotDepth(api.parts(), api.morph(), p), controls.minDistance, controls.maxDistance)); }
  function loose() { dirty = free = true; loosed = performance.now(); }
  function takeOver() { if (V.flying()) { V.cancelFlight(); loose(); } api.stopPlay(); own = true; } // a flight that is cut short leaves its pivot in mid-air
  view.addEventListener('pointerdown', e => { // before OrbitControls sees it
    controls.enabled = e.pointerType === 'mouse'; if (!controls.enabled) { fingerDown(e); return; }
    if (e.target !== canvas) return; const moves = e.button > 0 || e.ctrlKey || e.metaKey || e.shiftKey;
    controls.enableZoom = e.button === 1; controls.zoomSpeed = 8; controls.dampingFactor = 0.2;
    zoomLeft = 0; if (!ready()) return; if (V.flying()) takeOver();
    if (moves) aim(e.clientX, e.clientY); else if (dirty) repivot();
    if (moves) loose();
  }, true);
  controls.addEventListener('start', () => { held = true; own = true; });
  controls.addEventListener('end', () => { held = false; rest(); });

  /* ---- zoom ---- */
  function rayAt(p: Pose, cx: number, cy: number) { const r = canvas.getBoundingClientRect(), { w, h } = V.free(); return rayThrough(p, lens(), (cx - r.left) / w * 2 - 1, 1 - (cy - r.top) / h * 2); }
  function pointUnder(cx: number, cy: number): Vec3 {
    const p = pose(), d = rayAt(p, cx, cy), t = lookedUpon(api.parts(), api.morph(), p.eye, d)?.front ?? distance(p); return p.eye.map((v, i) => v + d[i] * t) as Vec3;
  }
  // Zoom and pan steps follow the distance to the pivot: put it as deep as the body is under the pointer, or between two fingers
  function aim(cx: number, cy: number): Vec3 {
    if (isPhone()) return pose().target; // the phone's camera keeps its pivot (src/phone/camera.ts)
    const at = pointUnder(cx, cy), p = pose(), f = forward(p); apply(retarget(p, at.reduce((s, v, i) => s + (v - p.eye[i]) * f[i], 0), controls.minDistance, controls.maxDistance)); return at;
  }
  function zoom(by: number, at: Vec3) { // by: natural log of the distance ratio, negative = closer
    takeOver(); anchor = at; loose(); zoomLeft = Math.sign(by) === -Math.sign(zoomLeft) ? by : Math.max(-2.2, Math.min(2.2, zoomLeft + by)); V.request();
  }
  function zoomMiddle(by: number) { if (!ready()) return; takeOver(); if (!zoomLeft && dirty) repivot(); zoom(by, pose().target); }
  const wheel = createWheel();
  view.addEventListener('wheel', e => {
    if (!ready()) return; e.preventDefault(); if (e.target !== canvas) { e.stopPropagation(); canvas.dispatchEvent(new WheelEvent('wheel', e)); return; } // over a name or a note
    controls.enableZoom = false;
    const by = wheel.step(e, performance.now()); if (!by || flightAt > wheel.since) { e.stopPropagation(); return; } // sideways, or the tail of a flick from before a flight: it must not stop the flight
    if (!zoomLeft || Math.hypot(e.clientX - anchorAt[0], e.clientY - anchorAt[1]) > 2) {
      takeOver(); anchorAt = [e.clientX, e.clientY]; anchor = aim(e.clientX, e.clientY);
    }
    zoom(by, anchor);
  }, { capture: true, passive: false });
  let spread = 1; // Safari on a Mac reports a trackpad pinch this way; with fingers on the screen the pointer events already do the work
  for (const t of ['gesturestart', 'gesturechange']) view.addEventListener(t, ev => {
    const e = ev as MouseEvent & { scale: number }; e.preventDefault(); if (held || !ready() || !(e.scale > 0)) return;
    if (t === 'gesturechange' && e.scale !== spread) { takeOver(); zoom(1.6 * Math.log(spread / e.scale), aim(e.clientX, e.clientY)); } spread = e.scale;
  }, { passive: false });

  /* ---- fingers and pens (fingers.ts). OrbitControls never sees them: it cannot tell a palm from a finger and loses count when a touch is cancelled ---- */
  const SPIN = controls.autoRotateSpeed, BUTTON = 'button, a, input, select';
  let parked: PointerEvent | null = null, opening = 0, open: (() => void) | null = null; // parked: a finger on a button over the figure, which only counts once it moves on or a second one comes; open: what a tap opens unless a second one follows
  function hold(on: boolean) { held = on; controls.autoRotateSpeed = on ? 0 : SPIN; }
  function openNow() { clearTimeout(opening); const f = open; open = null; f?.(); }
  function shift(p: Pose, dx: number, dy: number): Pose { // the figure goes with the fingers: at the depth of the pivot a pixel is a pixel
    const [r, u] = axes(p), k = 2 * half(lens()) * distance(p) / V.free().h * controls.panSpeed; return move(p, r.map((v, i) => u[i] * dy * k - v * dx * k) as Vec3);
  }
  /** The point at the depth of the pivot that is seen at a place of the picture. */
  function atPivot(p: Pose, cx: number, cy: number): Vec3 { const d = rayAt(p, cx, cy), f = forward(p), t = distance(p) / d.reduce((s, v, i) => s + v * f[i], 0); return p.eye.map((v, i) => v + d[i] * t) as Vec3; }
  const scaled = (p: Pose, cx: number, cy: number, by: number) => zoomAbout(p, atPivot(p, cx, cy), by, controls.minDistance, controls.maxDistance);
  let from = [0, 0], aimed = false, slid = false; // slid: a finger went from a button to the figure, so the button was not pressed; from: where a one-finger zoom began; aimed: the first finger came down on the figure or a name, not on a note over them
  const fingers = createFingers<PointerEvent>({
    touched() { zoomLeft = 0; if (V.flying()) takeOver(); hold(true); own = true; hand?.touched(); },
    begin(drag, x, y) { controls.dampingFactor = 0.32; if (drag === 'turn') { if (dirty) repivot(); } else { from = [x, y]; aim(x, y); loose(); } },
    drag(drag, dx, dy) {
      if (drag === 'turn') { const { w, h } = V.free(), s = 2 * Math.PI * controls.rotateSpeed / Math.min(h, 1.2 * w); /* across a tall, narrow picture as well */ if (dx) controls.rotateLeft(dx * s); if (dy) controls.rotateUp(dy * s); }
      else apply(drag === 'move' ? shift(pose(), dx, dy) : scaled(pose(), from[0], from[1], Math.exp(-dy * 0.008)));
    },
    yields: (e, x, y) => !!hand?.yields?.(e, x, y),
    spread(x, y) { aim(x, y); loose(); },
    pinch(by, x, y, dx, dy) { apply(shift(scaled(pose(), x - dx, y - dy, by), dx, dy)); },
    tap(e, second) { if (aimed) hand?.tapped(e, second); },
    gone() { hold(false); rest(); },
  });
  function fingerDown(e: PointerEvent) {
    if (!ready()) return; const on = e.target as Element;
    if (!fingers.count && on !== canvas && on.closest(BUTTON)) { parked = parked ?? e; if (parked === e) return; }
    const both = parked && parked !== e ? [parked, e] : [e]; parked = null; letGo();
    const taken = both.filter(f => fingers.down(f)); if (!taken.length) return;
    for (const f of taken) try { canvas.setPointerCapture(f.pointerId); } catch { /* it has just been lifted */ } // names are drawn anew under a finger: the canvas stays
    if (fingers.count === 1) aimed = on === canvas || !!on.closest('.lb');
    if (fingers.second) { clearTimeout(opening); open = null; } else openNow();
  }
  /** The finger on a button moves: it means the figure, or the sheet of a phone, and not the button. */
  function unpark(e: PointerEvent) {
    const p = parked; if (!p || p.pointerId !== e.pointerId || steady || Math.hypot(e.clientX - p.clientX, e.clientY - p.clientY) <= SLOP[p.pointerType === 'pen' ? 'pen' : 'touch']) return;
    parked = null; letGo(); if (!fingers.down(p)) return; slid = true; aimed = false; try { canvas.setPointerCapture(p.pointerId); } catch { /* it has just been lifted */ }
  }
  window.addEventListener('pointerdown', () => { slid = false; }, true); window.addEventListener('click', e => { if (slid && e.detail) { e.stopPropagation(); e.preventDefault(); } }, true);
  view.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') return; unpark(e); fingers.move(e); }, { capture: true, passive: true });
  view.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') fingers.up(e); }, true);
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, e => { if ((e as PointerEvent).pointerId === parked?.pointerId) parked = null; }, true);
  view.addEventListener('pointercancel', e => fingers.cancel(e), true);
  view.addEventListener('contextmenu', e => e.preventDefault()); // the side button of a pen, or a finger that rests on a name
  // A page that was enlarged on its text can fill the screen with the figure: two fingers then belong to the page, or there would be no way back
  const eye = window.visualViewport; eye?.addEventListener('resize', () => view.classList.toggle('magnified', eye.scale > 1.02));

  let steady = 0, holding = 0, went = false; // a zoom button that is held down: the direction, the wait for it, and whether its click is used up
  function letGo() { clearTimeout(holding); steady = 0; }

  /* ---- turning close up: keep clear of the neighbour ---- */
  let swing: Swing | null = null, turning = false, flown = false, states = 0, was = { target: [0, 0, 0] as Vec3, dir: [0, 0, 1] as Vec3, d: 0 }; // was: the view of the last frame; flown: a flight lies between the two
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
    if (turned && !swing && !flown && Math.abs(v.dir[1] - old.dir[1]) > 1e-6) { // the whole body in view: it keeps its size on the screen while it is turned to be seen from above
      const at = (y: number) => wholeFrom(lens(), api.morph(), Math.asin(Math.max(-1, Math.min(1, y)))), was = at(old.dir[1]); if (old.d > 0.7 * was) reach(v, v.d * at(v.dir[1]) / was);
    }
    flown = false;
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
    if (V.flying()) { due = flown = true; onTheWay(); return false; }
    if (due && ready() && !held && !zoomLeft && !easing) { due = false; rest(); }
    dt = Math.min(dt, 1 / 30); if (steady) zoomMiddle(steady * dt * 1.1); let keep = ready() && clear(dt); if (!(zoomLeft || free)) return keep; let p = pose();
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
    zoomLeft = 0; dirty = free = turning = stepping = false; easing = false; swing = null; flown = true; flightAt = rise.t0; fly(target, pos, ms); rest();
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
  // The facts lie over a side of the picture: what was asked for goes into the middle of what they leave
  function clearOfCard(p: Pose): Pose {
    const { W, H, left, right: end, low } = freeArea(canvas);
    if (left < W / 2 - 40 && end > W / 2 + 40 && low > H / 2 + 40) return p; // the middle is free: leave it there, turning then keeps it there
    const fw = Math.max(0.35, (end - left) / W), fh = Math.max(0.25, low / H);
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
    api.announce(regionName(s) + (back ? ', from behind' : ', from the front'));
  }
  function turn() {
    if (!ready()) return; if (V.flying()) takeOver(); if (dirty) repivot(); const v = look(), az = Math.atan2(v.dir[0], v.dir[2]), side = Math.cos(az) * v.target[0] < 0 ? -1 : 1; // around the outside of a limb, not through the trunk
    const s = v.d < NEAR_ORBIT ? swing ?? makeSwing(v) : null, to = orbit([0, 0, 0], az + side * (Math.PI - 0.01), Math.asin(v.dir[1]), 1).eye, d = s ? s.at(to) : v.d;
    api.stopPlay(); flyPose({ target: v.target, eye: v.target.map((c, i) => c + to[i] * d) as Vec3 }, 900); if (s) { swing = s; turning = true; }
    api.announce(Math.cos(az) > 0 ? 'Seen from behind' : 'Seen from the front');
  }

  /* ---- click, double click ---- */
  let last: { t: number; x: number; y: number; part: Part | undefined; cam: Pose } | null = null;
  function tap(part: Part | undefined, e: PointerEvent, show: (p: Part) => void, second?: boolean) {
    const t = performance.now(), touch = e.pointerType !== 'mouse', first = last; clearTimeout(opening); open = null;
    if (first && ready() && !isPhone() && (second === undefined ? t - first.t < DOUBLE_MS && Math.hypot(e.clientX - first.x, e.clientY - first.y) < (touch ? 28 : 8) : second && t - first.t < 2000)) {
      last = null; const p = first.part ?? part; if (p) flyToPart(p, first.cam, first.x, first.y); else whole(); return; // the first click may have opened the card, which already moves the camera
    }
    last = { t, x: e.clientX, y: e.clientY, part, cam: pose() }; if (!part) return;
    if (touch) { open = () => show(part); opening = window.setTimeout(openNow, DOUBLE_MS); } else show(part); // the page may scroll to the facts and take the figure from under a second tap: wait for it first
  }

  /* ---- buttons, map, help ---- */
  const el = document.createElement('div'); el.className = 'nav';
  el.innerHTML = `<div class="nav-btns" role="group" aria-label="Move around the figure">${BUTTONS.map(g => `<div class="nav-seg">${g.map(([a, w, l]) => `<button type="button" data-nav="${a}" title="${l}">${w}</button>`).join('')}</div>`).join('')}</div>`;
  const map = createMap(goRegion, turn); el.appendChild(map.el); (document.querySelector('#nav-here') ?? view).appendChild(el); // in the key (src/index.html)
  // Zoom in sight at the figure: a pen has one point, and not every hand can pinch. A press is a step, held down it goes on
  const zoomer = document.createElement('div'); zoomer.className = 'zoom'; zoomer.setAttribute('role', 'group'); zoomer.setAttribute('aria-label', 'Zoom');
  zoomer.innerHTML = '<button type="button" data-nav="in" aria-label="Zoom in" title="Zoom in (+)">+</button><button type="button" data-nav="out" aria-label="Zoom out" title="Zoom out (−)">−</button>'; view.appendChild(zoomer);
  zoomer.addEventListener('pointerdown', e => {
    const a = (e.target as Element).closest<HTMLElement>('[data-nav]')?.dataset.nav; letGo(); went = false; if (!a || e.button) return;
    holding = window.setTimeout(() => { if (!ready()) return; went = true; steady = a === 'in' ? -1 : 1; V.request(); }, 350);
  });
  for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, letGo, true); zoomer.addEventListener('pointerleave', letGo);
  const btn = (a: string) => el.querySelector<HTMLElement>(`[data-nav="${a}"]`)!;
  function buttons() { btn('back').setAttribute('aria-disabled', String(!hist.canBack)); btn('next').setAttribute('aria-disabled', String(!hist.canForward)); }
  function openMap(on: boolean) { if (!on && map.el.contains(document.activeElement)) btn('map').focus({ preventScroll: true }); map.el.hidden = !on; btn('map').setAttribute('aria-expanded', String(on)); if (on) lookedAt(); }
  btn('map').setAttribute('aria-controls', 'nav-map');
  const acts: Record<string, () => void> = {
    in: () => zoomMiddle(-0.45), out: () => zoomMiddle(0.45), back: () => travel('back'), next: () => travel('forward'), whole,
    map: () => { const on = !!map.el.hidden; openMap(on); if (on) map.el.scrollIntoView?.({ block: 'nearest' }); try { localStorage.setItem(STORE, on ? '1' : '0'); } catch { /* storage may be blocked */ } },
  };
  for (const x of [el, zoomer]) x.addEventListener('click', e => { const a = (e.target as Element).closest<HTMLElement>('[data-nav]')?.dataset.nav, done = went; went = false; if (a && !done) acts[a](); });

  let female = false, behind = false, seenAt = 0;
  function lookedAt() { // follow the camera on the map
    const p = pose(), c = Math.cos(azimuth(p)), m = api.morph(); female = m > 0.5; if (Math.abs(c) > 0.12) behind = c < 0; seenAt = performance.now();
    if (!map.el.hidden) map.show(distance(p) > 0.62 * wholeBody(lens(), m).d ? null : regionAt(p.target, m, behind), behind, female);
  }
  controls.addEventListener('change', () => { controls.rotateSpeed = turnSpeed(controls.getDistance()); if (performance.now() - seenAt > 90) lookedAt(); rest(); });
  let stored: string | null = null; try { stored = localStorage.getItem(STORE); } catch { /* storage may be blocked */ }
  openMap(stored === '1'); buttons();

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
      if (narrow() && !map.el.hidden && (map.el.contains(on) || on === btn('map'))) { openMap(false); btn('map').focus({ preventScroll: true }); } else return;
      e.preventDefault(); e.stopPropagation(); return;
    }
    if (on.closest('input, textarea, select')) return;
    const n = PRESET_KEYS[+e.key - 1], a = ARROWS[e.key]; let used = true;
    if (!ready()) used = false;
    else if (a) { if (on === canvas || on.closest('.nav-btns, .zoom')) arrow(a[0], a[1], e.shiftKey, e.repeat); else used = false; }
    else if (e.key === '+' || e.key === '=') zoomMiddle(-0.13); else if (e.key === '-' || e.key === '_') zoomMiddle(0.13);
    else if (e.key === '0' || (e.key === 'Home' && (on === document.body || view.contains(on)))) whole();
    else if (e.key === 'Backspace') travel('back');
    else if (n) { api.stopPlay(); api.camPreset(n); }
    else used = false;
    if (used) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  return { tap };
}
