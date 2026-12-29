// What can really be seen from here: the solid parts drawn small, each in its id, and read back. The names of the lines ask it, so that none points
// at a place behind the body.
import * as THREE from 'three';
import type { Viewer } from '../types';

export interface Sight {
  look(W: number, H: number): boolean;                // takes the picture for a canvas of this size; false when nothing can be drawn now
  sees(gid: number, x: number, y: number): boolean;   // the part lies open there, or within a few pixels, in the picture that was taken last
}
const NEAR = 2; // pixels of the small picture

/** scene: the solid parts in their ids (idMaterial). */
export function createSight(V: Viewer, scene: THREE.Scene): Sight {
  const target = new THREE.WebGLRenderTarget(1, 1); let w = 0, h = 0, step = 2, ids = new Uint8Array(4), any = false; // any: something was drawn at all
  return {
    look(W, H) {
      if (!V || V.paused || V.lost) return false; step = H > 420 ? 2 : 1;
      const w1 = Math.max(1, Math.round(W / step)), h1 = Math.max(1, Math.round(H / step)); if (w1 !== w || h1 !== h) { target.setSize(w = w1, h = h1); ids = new Uint8Array(w * h * 4); }
      const r = V.renderer; r.setRenderTarget(target); r.setClearColor(0, 0); r.clear(); r.render(scene, V.camera); r.readRenderTargetPixels(target, 0, 0, w, h, ids); r.setRenderTarget(null);
      any = ids.some(v => v > 0); return true;
    },
    sees(gid, x, y) {
      if (!any) return true; const cx = Math.round(x / step), cy = h - 1 - Math.round(y / step), id = gid + 1;
      for (let j = Math.max(0, cy - NEAR); j <= Math.min(h - 1, cy + NEAR); j++) for (let i = Math.max(0, cx - NEAR); i <= Math.min(w - 1, cx + NEAR); i++) { const o = (j * w + i) * 4; if ((ids[o] | ids[o + 1] << 8) === id) return true; }
      return false;
    },
  };
}
