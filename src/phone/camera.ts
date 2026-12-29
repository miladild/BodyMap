// The phone camera (DESIGN.md sections 4, 6 and 7): the rest view, the framed moves, the whole body at a scale, and turning around the
// picked thing so that it keeps its place on the screen. Its moves are one frame hook of the viewer (no frame loop of its own).
//
// How the pivot works. OrbitControls turns the camera around controls.target and looks at it, so the target sits in the middle of the
// screen. The picked thing must sit above the card instead, so the target is set a little below it: `pivot - up * lift`, where `lift` is
// half the covered height in px, converted to metres at the current distance. Every turn is then a turn around the pivot, and the
// pivot keeps its place on the screen. OrbitControls writes the camera during update(); the 'change' event fires at the end of that, so
// the target and camera are put back from there, before the frame is drawn. Pans and zooms that move controls.target by themselves
// move the pivot by the same amount.
import * as THREE from 'three';
import { reduceMotion } from '../viewer';
import { isPhone } from '../ui/layout';
import type { Viewer } from '../types';

export interface PhoneCameraOptions { canvasHeight(): number; morph(): number }
export interface PhoneCamera {
  rest(animate: boolean): void;
  frame(box: THREE.Box3, coveredBottomPx: number, yawDeg: number | null, maxZoomPx?: number): void;
  wholeBody(coveredBottomPx: number, scale: number, yawDeg: number | null): void;
  flyToPoint(p: THREE.Vector3, coveredBottomPx: number, zoom: number, yawDeg: number | null): void;
  facing(): 'front' | 'back' | null;
  face(side: 'front' | 'back'): void;
  setPivot(p: THREE.Vector3 | null, coveredBottomPx?: number): void;
  pivot(): THREE.Vector3 | null;
  busy(): boolean;
  dispose(): void;
}

const PITCH = 4 * Math.PI / 180;                     // the camera looks this far down
const TILT = 30 * Math.PI / 180;                     // turning up or down at most this far from the pitch
const FIGURE = 687 / 844, BODY = 1.654;              // the figure is 687 px tall on an 844 px screen, for a 1.654 m model
const FEET = 92;                                     // px: the feet stand this far above the bottom of the screen (card 82 + 10)
const MOVE = 600;                                    // ms of one move
const MARGIN = 1.08;                                 // a box framed this much larger than it is, so it does not touch the edges
const MIN_HALF = 0.2;                                // metres: a tiny muscle is never framed closer than this
const FEET_SIDE = 40;                                // px: the same, on a phone turned sideways (the card is at the right)
// Sideways phone (DESIGN.md section 3): the card sits at the right, so the free part of the screen is the left one. Same media query as shell.css.
export const sideways = () => isPhone() && window.matchMedia('(orientation: landscape) and (max-height: 500px)').matches;

// cubic-bezier(x1, y1, x2, y2) as a function of time: find the x, read the y
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const X = (s: number) => 3 * (1 - s) * (1 - s) * s * x1 + 3 * (1 - s) * s * s * x2 + s * s * s;
  const Y = (s: number) => 3 * (1 - s) * (1 - s) * s * y1 + 3 * (1 - s) * s * s * y2 + s * s * s;
  return (x: number) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (X(m) < x) lo = m; else hi = m; } return Y((lo + hi) / 2); };
}
const ease = bezier(0.22, 0.8, 0.24, 1);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
// the short way round, from a to b
const turn = (a: number, b: number, k: number) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
// direction from the target to the camera: yaw 0 is the front (+Z), 180 the back
const dirOf = (az: number, el: number, out = new THREE.Vector3()) => out.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));

/** A camera state: the pivot, how far above the middle of the screen it sits (px), the distance from the camera to the target, the direction. */
interface Orbit { c: THREE.Vector3; lift: number; r: number; az: number; el: number }

export function createPhoneCamera(V: Viewer, o: PhoneCameraOptions): PhoneCamera {
  const cs = V.controls, cam = V.camera;
  const H = () => o.canvasHeight() || 844;
  const W = () => V.renderer.domElement.clientWidth || 390;
  const tanF = () => Math.tan(cam.fov * Math.PI / 360);
  const bodyM = () => BODY * (1 - 0.045 * o.morph());  // the figure's height in metres (the shape changes it by up to 4.5 %)
  const visibleM = () => bodyM() / FIGURE;              // metres that the height of the screen shows at the rest distance
  const restDist = () => visibleM() / (2 * tanF());
  const restTargetY = () => (0.5 - (sideways() ? FEET_SIDE : FEET) / H()) * visibleM();
  /** px of the screen the card covers from the right (its width, its margin and a gap); 0 in portrait. */
  const coveredRight = () => { if (!sideways()) return 0; const c = document.querySelector<HTMLElement>('.ph-card'); return c ? Math.max(0, W() - c.getBoundingClientRect().left + 20) : 0; };
  /** Metres per px at distance r, times px: the sideways shift of the pivot to the middle of the free part (0 in portrait). */
  const sideM = (r: number) => coveredRight() / 2 * 2 * r * tanF() / H();

  let pv: THREE.Vector3 | null = null, lift = 0;      // the pivot, and how far above the middle of the screen it is kept (px)
  let tw: { t0: number; ms: number; from: Orbit; to: Orbit } | null = null;
  const last = cs.target.clone();                      // where the target was put last; a change from elsewhere is a pan or a zoom
  // the polar limits: the camera may tilt 30 degrees either way from its pitch (OrbitControls measures the angle from the top)
  const savedPolar = [cs.minPolarAngle, cs.maxPolarAngle] as const;
  cs.minPolarAngle = Math.PI / 2 - PITCH - TILT; cs.maxPolarAngle = Math.PI / 2 - PITCH + TILT;

  /** The camera from an orbit state. The target sits `lift` px below the pivot, so the pivot shows that far above the middle. */
  const UP = new THREE.Vector3(0, 1, 0), tmpB = new THREE.Vector3(), tmpR = new THREE.Vector3(), tmpU = new THREE.Vector3(), tmpT = new THREE.Vector3(); // place() runs every frame of a move
  function place(v: Orbit) {
    const B = dirOf(v.az, v.el, tmpB), right = tmpR.copy(UP).cross(B).normalize(), up = tmpU.copy(B).cross(right);
    const lm = v.lift * 2 * v.r * tanF() / H();       // metres per px at distance r, times the px
    const T = tmpT.copy(v.c).addScaledVector(up, -lm).addScaledVector(right, sideM(v.r)); // sideways: the pivot sits in the free part, left of the card
    cs.target.copy(T); cam.position.copy(T).addScaledVector(B, v.r); cam.lookAt(T); last.copy(T);
  }
  /** The state the camera is in now. Without a pivot, the orbit centre is the target. */
  function current(): Orbit {
    const B = cam.position.clone().sub(cs.target), r = B.length() || 1; B.divideScalar(r);
    // without a pivot the target itself sits sideways of the orbit centre: take that shift back off
    const c = pv ? pv.clone() : cs.target.clone().addScaledVector(new THREE.Vector3(0, 1, 0).cross(B).normalize(), -sideM(r));
    return { c, lift: pv ? lift : 0, r, az: Math.atan2(B.x, B.z), el: Math.asin(Math.max(-1, Math.min(1, B.y))) };
  }
  /** One move: from the state now to `to`, over MOVE ms (cut with reduced motion). */
  function go(to: Orbit, ms: number) {
    V.cancelFlight();
    if (!ms || reduceMotion) { tw = null; pv = to.c.clone(); lift = to.lift; place(to); V.request(); return; }
    tw = { t0: performance.now(), ms, from: current(), to }; V.request();
  }
  /** The frame hook: while a move runs, it writes the camera itself. Its update of the camera is not drawn until the next frame. */
  function step(): boolean {
    if (!tw) return false;
    const { t0, ms, from: a, to: b } = tw, k = Math.min(1, (performance.now() - t0) / ms), e = ease(k);
    const v: Orbit = { c: a.c.clone().lerp(b.c, e), lift: lerp(a.lift, b.lift, e), r: lerp(a.r, b.r, e), az: turn(a.az, b.az, e), el: lerp(a.el, b.el, e) };
    pv = v.c; lift = v.lift; place(v);
    if (k >= 1) { tw = null; pv = b.c.clone(); lift = b.lift; }
    return true;
  }
  V.frameHooks.push(step);

  /** OrbitControls has turned the camera around its target. Put the pivot back on its place on the screen, and follow a pan or zoom. */
  function onChange() {
    if (!pv || tw || V.flying()) { last.copy(cs.target); return; }
    const d = cs.target.clone().sub(last); if (d.lengthSq() > 1e-14) pv.add(d);
    place(current());
  }
  cs.addEventListener('change', onChange);

  const pitched = (c: THREE.Vector3, px: number, r: number, az: number | null): Orbit => ({ c, lift: px, r, az: az ?? current().az, el: PITCH });

  return {
    /** Front, pitched 4 degrees down, the figure 687 px tall with its feet above the card. */
    rest(animate) {
      const c = new THREE.Vector3(0, restTargetY(), 0);
      go(pitched(c, 0, restDist(), 0), animate ? MOVE : 0);
    },
    /** The box in the space above the card, from `yawDeg` (or the current yaw). maxZoomPx: the box is never drawn taller or wider than this. */
    frame(box, coveredBottomPx, yawDeg, maxZoomPx) {
      const c = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
      const az = yawDeg == null ? current().az : yawDeg * Math.PI / 180;
      const B = dirOf(az, PITCH), R = new THREE.Vector3(0, 1, 0).cross(B).normalize(), U = B.clone().cross(R);
      // half the box's extent on the screen, in metres
      const ext = (v: THREE.Vector3) => Math.abs(v.x) * half.x + Math.abs(v.y) * half.y + Math.abs(v.z) * half.z;
      const hx = Math.max(MIN_HALF, ext(R)), hy = Math.max(MIN_HALF, ext(U));
      const cov = Math.min(coveredBottomPx, H() - 50), h = H(), w = W(), t = tanF();
      // the distance at which the box fits the free part (centred on it) with a margin, and no closer than maxZoomPx allows
      let r = Math.max(hy * MARGIN * h / (t * (h - cov)), hx * MARGIN * h / (t * (w - coveredRight())));
      if (maxZoomPx) r = Math.max(r, Math.max(hx, hy) * h / (t * maxZoomPx));
      go(pitched(c, cov / 2, r, az), MOVE);
    },
    /** The whole figure at `scale` of its rest size, its middle in the space above the card. */
    wholeBody(coveredBottomPx, scale, yawDeg) {
      const c = new THREE.Vector3(0, bodyM() / 2, 0);
      go(pitched(c, Math.min(coveredBottomPx, H() - 50) / 2, restDist() / scale, yawDeg == null ? null : yawDeg * Math.PI / 180), MOVE);
    },
    /** To one point (a stop), `zoom` times the rest size of the figure, the point in the space above the card. */
    flyToPoint(p, coveredBottomPx, zoom, yawDeg) {
      go(pitched(p.clone(), Math.min(coveredBottomPx, H() - 50) / 2, restDist() / zoom, yawDeg == null ? null : yawDeg * Math.PI / 180), MOVE);
    },
    facing() { // every frame: the azimuth of the camera from its target, without the orbit state current() builds
      const a = Math.abs(wrap(Math.atan2(cam.position.x - cs.target.x, cam.position.z - cs.target.z)));
      return a < Math.PI / 4 ? 'front' : a > 3 * Math.PI / 4 ? 'back' : null;
    },
    /** Turns round the current pivot the short way to the side, the elevation and distance kept. */
    face(side) { const v = current(); go({ ...v, az: side === 'front' ? 0 : Math.PI }, MOVE); },
    /** The point that stays on its place while the body turns. coveredBottomPx sets how far above the middle it is kept (half the cover). */
    setPivot(p, coveredBottomPx) {
      if (coveredBottomPx != null) lift = Math.min(coveredBottomPx, H() - 50) / 2;
      tw = null;
      if (!p) { pv = null; last.copy(cs.target); return; }
      pv = p.clone(); place(current()); V.request();
    },
    pivot: () => (pv ? pv.clone() : null),
    busy: () => !!tw,
    dispose() {
      tw = null; pv = null;
      cs.removeEventListener('change', onChange);
      const i = V.frameHooks.indexOf(step); if (i >= 0) V.frameHooks.splice(i, 1);
      cs.minPolarAngle = savedPolar[0]; cs.maxPolarAngle = savedPolar[1];
      V.request();
    },
  };
}
