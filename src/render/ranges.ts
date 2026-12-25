// Which parts each pass draws, as ranges of the shared index buffer. Pure typed-array code, so node can check it.
// The rules mirror the conditions in the vertex shaders of materials.ts; both read the same state texture bytes:
// row 0: g ghost, b visible   row 1: g fade, a not pickable   (written by writePart in main.ts)

export const PASS = { solid: 0, ghost: 1, ghostDepth: 2, pick: 3, label: 4 } as const;
export type Pass = (typeof PASS)[keyof typeof PASS];

/** Does this pass draw the part? `sd` holds two rows of `w` RGBA texels. A byte b is b/255 in the shader. */
export function drawsPart(sd: Uint8Array, w: number, gid: number, pass: Pass): boolean {
  const o = gid * 4, o1 = o + w * 4;
  if (sd[o + 2] < 128) return false;                                // st.b > 0.5
  const ghost = sd[o + 1] > 127, pickable = sd[o1 + 3] < 128;       // st.g > 0.5, pe.a <= 0.5
  switch (pass) {
    case PASS.solid: return !ghost;
    case PASS.ghost: return ghost;
    case PASS.ghostDepth: return ghost && pickable && sd[o1 + 1] <= 5;   // pe.g <= 0.02
    case PASS.pick: return pickable;
    case PASS.label: return pickable && !ghost;
  }
}

export interface PartBox { b: ArrayLike<number>; bf: ArrayLike<number> }
/** Bounds that hold a part at any male/female blend: min and max xyz per part. */
export function partBoxes(parts: readonly PartBox[]): Float32Array {
  const o = new Float32Array(parts.length * 6);
  parts.forEach(({ b, bf }, i) => { for (let k = 0; k < 3; k++) { o[i * 6 + k] = Math.min(b[k], bf[k]); o[i * 6 + k + 3] = Math.max(b[k + 3], bf[k + 3]); } });
  return o;
}

/** The six planes (a, b, c, d; inside is positive, length normalised) of a column-major view-projection matrix. */
export function frustumPlanes(m: ArrayLike<number>, out: Float32Array): Float32Array {
  for (let i = 0; i < 6; i++) {
    const r = i >> 1, s = i & 1 ? -1 : 1; let l = 0;
    for (let k = 0; k < 4; k++) { const v = m[k * 4 + 3] + s * m[k * 4 + r]; out[i * 4 + k] = v; if (k < 3) l += v * v; }
    l = Math.sqrt(l) || 1; for (let k = 0; k < 4; k++) out[i * 4 + k] /= l;
  }
  return out;
}
/** True when box i, grown by `pad`, is completely outside one plane. Never true for a box that can be seen. */
export function outside(planes: Float32Array, boxes: Float32Array, i: number, pad: number): boolean {
  const o = i * 6;
  for (let p = 0; p < 24; p += 4) {
    const a = planes[p], b = planes[p + 1], c = planes[p + 2];
    const d = a * boxes[a > 0 ? o + 3 : o] + b * boxes[b > 0 ? o + 4 : o + 1] + c * boxes[c > 0 ? o + 5 : o + 2] + planes[p + 3];
    if (d < -pad * (Math.abs(a) + Math.abs(b) + Math.abs(c))) return true;
  }
  return false;
}

/** Index ranges in index buffer order; neighbouring parts share one range. */
export class RangeList {
  readonly starts: Int32Array; readonly counts: Int32Array; n = 0; total = 0;   // total: indices in all ranges
  constructor(max: number) { this.starts = new Int32Array(max); this.counts = new Int32Array(max); }
  clear() { this.n = 0; this.total = 0; }
  add(start: number, count: number) {
    const i = this.n - 1; this.total += count;
    if (i >= 0 && this.starts[i] + this.counts[i] === start) this.counts[i] += count;
    else { this.starts[this.n] = start; this.counts[this.n++] = count; }
  }
}
