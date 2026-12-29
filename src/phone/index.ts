// The phone view's look and camera (DESIGN.md sections 5 and 6). On a phone, the body is white plaster on a light ground, with nothing lit at
// rest, no floor, no contact shading and no fascial lines or labels. Off the phone, every change made here is taken back.
// Phone mode is decided by the PHONE media query (src/ui/layout.ts) and follows it while the window changes size.
import * as THREE from 'three';
import { PartMesh } from '../render/part-mesh';
import { PASS } from '../render/ranges';
import { isPhone, PHONE } from '../ui/layout';
import type { AppState } from '../state';
import type { Part, SharedUniforms, Viewer } from '../types';
import { plasterMaterial, underlayMaterial } from './look';
import { loadUnderlay, underlayUrl } from './underlay';
import { NO_LOOK, type BodyLook } from './mode';

/** What the body shows: the active mode's look (set by the controller, which knows the modes). Nothing is lit until a mode says so. */
let lookSource: () => BodyLook | null = () => null;
export function setLookSource(f: () => BodyLook | null) { lookSource = f; }
let fixNow: (() => void) | null = null;
/** The controller calls it after a change of what a mode shows: the lit, pale and hidden parts are written to the body. */
export function refreshLook() { fixNow?.(); }
const lookNow = (): BodyLook => lookSource() ?? NO_LOOK;
/** Is anything lit now? The scene draws the lit muscle once more only then (scene.ts). */
export const anyLit = (): boolean => lookNow().lit.size > 0;

const FOV = 16, FOV_DESK = 28;                     // long lens on the phone (degrees); the desktop lens is restored when phone mode ends
const PITCH = 4 * Math.PI / 180;                   // the camera looks this far down
const FIGURE = 687 / 844, BODY = 1.654;            // the figure is 687 px tall on an 844 px screen, for a 1.654 m model
const VISIBLE = BODY / FIGURE;                     // metres that the screen height shows at the rest distance
const FEET = 92;                                   // px: the feet stand this far above the bottom of the screen (the card of step 2 and its margin)
const LEFT_OUT = 'tlf';                             // the thoracolumbar fascia: the look/ reference leaves it out; in plaster it reads as a flat grey diamond on the lower back
const TAKE = 14;                                   // metres: how far one can zoom out on a phone

export interface PhoneHooks {
  V: Viewer; S: AppState; shared: SharedUniforms;
  parts(): Part[];                                  // every muscle and bone
  stateBytes: Uint8Array; stateTex: THREE.DataTexture; // the state the shaders read: row 0, four bytes a part
  /** The app's own rest: lines and labels go or come back. */
  rest(on: boolean): void;
  applyAll(): void;
  canvasHeight(): number;
  camRest?(): void;                                 // the phone camera (camera.ts) runs the rest view when it is there
}

export function createPhone(h: PhoneHooks) {
  const { V, S } = h, cs = V.controls, cam = V.camera;
  const muscleMat = plasterMaterial(h.shared, false), boneMat = plasterMaterial(h.shared, true);
  const saved = new Map<PartMesh, THREE.Material>();
  let on = false, onBefore: (() => void) | null = null;
  // the underlay closes the gaps under the figure: loaded on the first phone visit and kept; not pickable, not labelled, only with nothing peeled
  let under: THREE.Mesh | null = null, underLoading = false;
  function ensureUnder() {
    if (under || underLoading) return; underLoading = true;
    loadUnderlay(underlayUrl()).then(g => { under = new THREE.Mesh(g, underlayMaterial(h.shared)); under.renderOrder = -1; under.visible = false; V.scene.add(under); V.request(); })
      .catch(() => { underLoading = false; }); // a failed load is tried again on the next visit
  }
  /** Shows the underlay while the body is on the phone and nothing is peeled; called by the frame and after every change of the figure. */
  function showUnder() { if (under && under.visible !== (on && S.peel === 0)) { under.visible = on && S.peel === 0; V.request(); } }
  V.frameHooks.push(() => { showUnder(); });
  const desk = { fov: FOV_DESK, maxD: 0, damping: true, zoomCursor: true };  // the polar limits are camera.ts's (it restores them when it is disposed)

  /** The rest view: front, pitched down, the figure in the upper part of the screen, its feet above the card. */
  function placeRest() {
    if (h.camRest) { h.camRest(); return; }
    const H = h.canvasHeight() || 844, ty = (0.5 - FEET / H) * VISIBLE, d = VISIBLE / (2 * Math.tan(FOV * Math.PI / 360));
    V.cancelFlight(); cs.target.set(0, ty, 0);
    cam.position.set(0, ty + Math.sin(PITCH) * d, Math.cos(PITCH) * d); cs.update(); V.request();
  }
  /** Swaps the materials the body is drawn with, and hides what it no longer needs: ghosts, the floor and the contact shading. */
  function dress(phone: boolean) {
    V.scene.children.forEach(o => {
      if (o instanceof PartMesh) {
        if (o.pass === PASS.solid) { if (phone) { saved.set(o, o.material); o.material = o.material.userData.kind === 'bone' ? boneMat : muscleMat; } else if (saved.has(o)) { o.material = saved.get(o)!; saved.delete(o); } }
        else if (o.pass === PASS.ghost || o.pass === PASS.ghostDepth) o.material.visible = !phone;
      }
    });
    V.floor.visible = !phone;
    if (phone) { onBefore = V.onBefore; V.onBefore = null; } else { V.onBefore = onBefore; onBefore = null; }
  }
  function enter() {
    on = true; document.documentElement.classList.add('phone3d');
    desk.fov = cam.fov; desk.maxD = cs.maxDistance; desk.damping = cs.enableDamping; desk.zoomCursor = cs.zoomToCursor; cs.zoomToCursor = false; // nav's zoom to the pointer would move the pivot (camera.ts)
    cam.fov = FOV; cam.updateProjectionMatrix();
    cs.maxDistance = TAKE;
    cs.enableDamping = true; // the glide after a turn; reduced motion turns it off in the frame loop
    V.resize(); V.leave(0, 0); h.rest(true); dress(true); placeRest(); h.applyAll(); fix(); ensureUnder(); // no cover: the sheet's cover would shrink the picture, see main.ts cover(). V.resize first: the media change comes before the canvas is measured, and the lens follows the aspect
  }
  function leave() {
    on = false; document.documentElement.classList.remove('phone3d');
    cam.fov = desk.fov; cam.updateProjectionMatrix();
    cs.maxDistance = desk.maxD; cs.enableDamping = desk.damping; cs.zoomToCursor = desk.zoomCursor;
    V.resize(); dress(false); V.leave(0, 0); h.rest(false); h.applyAll(); showUnder(); V.request(); // the canvas is measured before the desktop view is put back: its framing follows the aspect (figure/camera.ts bodyFit)
  }
  /** Colours the lit parts: the tapped muscle solid, its twin on the other side pale, nothing else lit or ghosted. Called after every change of the app state and every step of an animation. */
  function fix() {
    showUnder();
    if (!on) return;
    const L = lookNow(), sb = h.stateBytes;
    for (const p of h.parts()) {
      const o = p.gid * 4; sb[o] = L.lit.has(p.gid) ? 255 : L.pale.has(p.gid) ? 90 : 0; // row 0, red: 255 lit, 90 pale
      if (L.hidden.has(p.gid) || p.k === LEFT_OUT) sb[o + 2] = 0;                 // hidden: its b byte is 0, so the shaders do not draw it
      if (sb[o + 2] > 127) sb[o + 1] = 0; // what is shown is solid: nothing is ghosted here (the fade of the desktop card is not used on the phone)
    }
    h.stateTex.needsUpdate = true;
  }
  const mq = window.matchMedia(PHONE);
  const change = () => { const phone = isPhone(); if (phone !== on) phone ? enter() : leave(); else if (on && !S.mus) placeRest(); };
  mq.addEventListener('change', change);
  window.addEventListener('resize', () => { if (on && !S.mus) placeRest(); });
  if (isPhone()) enter();
  fixNow = fix;
  return { fix, placeRest, get on() { return on; } };
}
