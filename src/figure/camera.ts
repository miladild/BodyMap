// Where the camera is put: the preset views, the views that frame something, and whether the reader has moved it since. V is null
// without WebGL. The view that faces a line is chosen in main.ts.
import * as THREE from 'three';
import { bestView } from '../muscle/geometry';
import { nearestPreset } from '../nav/pivot';
import { freeArea } from '../ui/layout';
import type { Part, Viewer } from '../types';
import type { AppState, CamName, Pose } from '../state';

interface Camera {
  V: Viewer; canvas: HTMLCanvasElement; S: AppState; muscles(): Part[]; bones(): Part[]; loaded(): boolean;
  dest(d: Pose | null): void; // notes on the open card where the camera was sent for it
  side(k: CamName | null): void; // the preset view that is marked at the figure
}

export function createCamera(o: Camera) {
  const { V, canvas, S } = o;
  const CAMS: Record<CamName, number> = { front: 0, back: 180, left: 90, right: -90, q: 34 };
  function fitDist(h: number) { const fov = V.camera.fov * Math.PI / 180; const a = Math.max(0.3, V.aspect()); const fh = h / 2 / Math.tan(fov / 2); const fw = (h * 0.5) / 2 / Math.tan(fov / 2) / a; return Math.max(fh, fw) * 1.04; }
  function bodyFit() {
    const sc = 1 - 0.045 * S.m, H = 1.66 * sc; const t = Math.tan(V.camera.fov * Math.PI / 360); const a = Math.max(0.2, V.aspect());
    const dh = (H / 0.85) / 2 / t, dw = (0.84 * sc / 0.9) / 2 / t / a;
    return { d: Math.max(dh, dw), cy: H * 0.5 };
  }
  /** Where a view that opened sent it by itself; null once the reader chose a view. Back takes it away again, but not what the reader moved. */
  let sent: (Pose & { flight: number; again?: () => void }) | null = null; // again: goes there anew, when the picture has got another shape
  function sendTo(target: THREE.Vector3, pos: THREE.Vector3, ms: number, again?: () => void) { V.flyTo(target, pos, ms); sent = { target: target.clone(), pos: pos.clone(), flight: V.flights, again }; }
  /** By eye and direction: the pivot may have moved along the line of sight (src/nav does that after the form changed). */
  const standsAt = (d: Pose) => V.camera.position.distanceTo(d.pos) < 0.02 && V.controls.target.clone().sub(V.camera.position).angleTo(d.target.clone().sub(d.pos)) < 0.01;
  const wasSent = () => !!sent && (V.flying() ? V.flights === sent.flight : standsAt(sent));
  function camPreset(k: CamName, instant?: boolean) {
    sent = null;
    o.dest(null); // chosen by the reader: closing the card leaves it
    const az = CAMS[k] * Math.PI / 180; const { d, cy } = bodyFit();
    const el = k === 'q' ? 0.10 : 0.03; const tgt = new THREE.Vector3(0, cy, 0);
    const pos = new THREE.Vector3(Math.sin(az) * Math.cos(el) * d, cy + Math.sin(el) * d, Math.cos(az) * Math.cos(el) * d);
    o.side(k);
    if (instant) { V.controls.target.copy(tgt); V.camera.position.copy(pos); V.controls.update(); V.request(); }
    else V.flyTo(tgt, pos, 1000);
  }
  function frameBox(box: THREE.Box3, preferAz: number | null) {
    const c = box.getCenter(new THREE.Vector3()); const sz = box.getSize(new THREE.Vector3());
    const h = Math.max(sz.y, sz.x * 1.2, 0.35) * 1.32;
    const d = fitDist(h) * 1.05;
    const cur = new THREE.Vector3().subVectors(V.camera.position, V.controls.target);
    let az = preferAz != null ? preferAz : Math.atan2(cur.x, cur.z);
    const pos = new THREE.Vector3(Math.sin(az) * d * 0.99, c.y + d * 0.1, Math.cos(az) * d * 0.99).add(new THREE.Vector3(c.x, 0, c.z));
    sendTo(c, pos, 1100, () => frameBox(box, az));
    o.side(null);
  }
  /** The whole body from the side it is seen from now, if the view is closer than that. */
  function wholeFigure(force: boolean) {
    if (!V || !o.loaded()) return; const { d, cy } = bodyFit(), c = V.camera.position, t = V.controls.target;
    if (force || c.distanceTo(t) < 0.85 * d || Math.abs(t.y - cy) > 0.15) camPreset(nearestPreset(Math.atan2(c.x - t.x, c.z - t.z)).name);
  }
  /** Turn the camera to where the parts can be seen best. main: one side of one muscle; all: everything that is lit. */
  function frame(main: Part[], all?: Set<number>) {
    const MUSP = o.muscles(), BONEP = o.bones();
    const both = all ? MUSP.filter(p => all.has(p.gid)) : main, ps = both.length && both.every(p => Math.abs(p.c[0]) < 0.07) ? both : main;
    const box = new THREE.Box3(); ps.forEach(p => { const at = (k: number) => p.b[k] + (p.bf[k] - p.b[k]) * S.m; box.expandByPoint(new THREE.Vector3(at(0), at(1), at(2))); box.expandByPoint(new THREE.Vector3(at(3), at(4), at(5))); });
    const c = box.getCenter(new THREE.Vector3()), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const cur = new THREE.Vector3().subVectors(V.camera.position, V.controls.target).normalize(), dir = cur.clone();
    if (main[0].grp === 'm') { dir.set(...bestView(main, MUSP, BONEP, S.m, BONEP.filter(p => S.mus?.solid.has(p.gid))).dir); if (dir.lengthSq() < 0.01) dir.copy(cur); dir.normalize(); dir.y = Math.max(-0.6, Math.min(0.75, dir.y)); dir.normalize(); } // the controls do not go far below the figure
    const right = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(right), across = (v: THREE.Vector3) => Math.abs(v.x) * half.x + Math.abs(v.y) * half.y + Math.abs(v.z) * half.z;
    // the facts and the buttons cover the sides, on a narrow page nothing: the muscle goes into the free part
    const { W, H, left, right: end, low } = freeArea(canvas);
    const t = Math.tan(V.camera.fov * Math.PI / 360), d = across(dir) + Math.max(0.4, 1.55 * Math.max(across(up) * H / low, across(right) * H / (end - left)) / t), unit = 2 * d * t / H; // metres per pixel at the muscle
    const target = c.clone().addScaledVector(right, -((left + end - W) / 2) * unit).addScaledVector(up, -((H - low) / 2) * unit), pos = target.clone().addScaledVector(dir, d);
    o.dest({ target, pos });
    sendTo(target, pos, 1100, () => frame(main, all));
    o.side(null);
  }
  return {
    bodyFit, camPreset, frame, frameBox, sendTo, standsAt, wasSent, wholeFigure,
    /** What a view sent is the reader's own from here on. */
    forget() { sent = null; },
    /** Goes there anew, if the view that sent the camera can. */
    again() { sent!.again?.(); },
  };
}
