import type { PartMeta } from '../../types';
import { addNormals } from '../merge';
import { toRim } from './fibres';
import type { BoneCloud, Shared } from './index';
import { smooth, topology, type Topology } from './topology';

// Two sheets of the model stop short of the muscles that run into them, which showed as dark gaps; a third, under the foot, is a flat strip wider than the foot: the edge of the lower-back fascia (a made-up
// sheet) hangs up to 2 cm above the muscles, and the front and back edges of the scalp sheet are torn. Here those edges are laid onto the muscles;
// the rest of the sheet stays. The one under the foot is fitted to it: a narrow start at the heel, spreading to the five heads of the metatarsals. Only the copy that is drawn: the pack does not change.
const EDGE = 0.035, ABOVE = 0.0009, MOST = 0.024, CELL = 0.002; // lower back, metres: width of the part that comes down, how far above the muscle it ends, longest way, raster
const TORN = 0.013, UNDER = 0.005, MIDDLE = 0.012;              // scalp: widest gap that is bridged, how far the sheet runs on below the muscle, half width of the strip in which the halves of the sheet are joined
export const SCALP = /^(frontalis|occipitalis|temporoparietalis)$/;

interface Surface { p: Float32Array; index: ArrayLike<number>; from: number; to: number }
/** Height map from behind: the rearmost surface over a raster of x and y. */
function behind(b: PartMeta['b'], surfaces: Surface[]) {
  const [x0, y0] = b, w = Math.ceil((b[3] - x0) / CELL) + 1, h = Math.ceil((b[4] - y0) / CELL) + 1, z = new Float32Array(w * h).fill(Infinity);
  for (const { p, index, from, to } of surfaces) for (let i = from; i < to; i += 3) {
    const a = index[i] * 3, c = index[i + 1] * 3, d = index[i + 2] * 3, ax = (p[a] - x0) / CELL, ay = (p[a + 1] - y0) / CELL, bx = (p[c] - x0) / CELL, by = (p[c + 1] - y0) / CELL, cx = (p[d] - x0) / CELL, cy = (p[d + 1] - y0) / CELL;
    const u0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), u1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))), v0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), v1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy))); if (u0 > u1 || v0 > v1) continue;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(det) < 1e-9) continue;
    for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) {
      const s = ((u - ax) * (cy - ay) - (cx - ax) * (v - ay)) / det, t = ((bx - ax) * (v - ay) - (u - ax) * (by - ay)) / det; if (s < 0 || t < 0 || s + t > 1) continue;
      const at = p[a + 2] + (p[c + 2] - p[a + 2]) * s + (p[d + 2] - p[a + 2]) * t; if (at < z[v * w + u]) z[v * w + u] = at;
    }
  }
  return (x: number, y: number) => z[Math.max(0, Math.min(h - 1, Math.round((y - y0) / CELL))) * w + Math.max(0, Math.min(w - 1, Math.round((x - x0) / CELL)))];
}

export function drape(d: Shared, bones: BoneCloud): Shared {
  const out: Shared = { ...d, position: d.position.slice(), positionF: d.positionF.slice(), normal: d.normal.slice(), normalF: d.normalF.slice(), parts: d.parts.slice() };
  d.parts.forEach((part, k) => {
    if (part.k !== 'tlf' && part.k !== 'galea' && part.k !== 'plantarFascia') return;
    const { vo, nv, io, nf } = part, a = vo * 3, e = a + nv * 3, t = topology(d.index, io, nf, vo, nv), rim = toRim(t, d.position.subarray(a, e), d.normal.subarray(a, e)), own = d.index.slice(io, io + nf * 3).map(v => v - vo);
    const move = part.k === 'tlf' ? (box: 'b' | 'bf') => lay(d, bones, part, t, rim, box) : part.k === 'galea' ? mend(d, part, t, rim) : (box: 'b' | 'bf') => sole(d, part, box);
    const boxes = (['b', 'bf'] as const).map((box): PartMeta['b'] => {
      const m = move(box), p = box === 'b' ? out.position : out.positionF, n = box === 'b' ? out.normal : out.normalF, b = [...part[box]] as PartMeta['b'];
      for (let i = 0; i < m.length; i++) { const c = i % 3, x = p[a + i] += m[i]; if (x < b[c]) b[c] = x; if (x > b[c + 3]) b[c + 3] = x; }
      n.fill(0, a, e); addNormals(p, own, n, a, nv); return b;
    });
    out.parts[k] = { ...part, b: boxes[0], bf: boxes[1] };
  });
  return out;
}

/** Lower back: the way of every vertex to the front until its edge lies on what is there (muscle or bone). The trapezius lies on top of the sheet and does not count. */
function lay(d: Shared, bones: BoneCloud, part: Shared['parts'][number], t: Topology, rim: Float32Array, box: 'b' | 'bf'): Float32Array {
  const p = box === 'b' ? d.position : d.positionF, b = part[box], down = new Float32Array(part.nv), move = new Float32Array(part.nv * 3);
  const near = d.parts.filter(o => o !== part && o.k !== 'trapezius' && o[box][0] < b[3] && o[box][3] > b[0] && o[box][1] < b[4] && o[box][4] > b[1]).map((o): Surface => ({ p, index: d.index, from: o.io, to: o.io + o.nf * 3 }));
  if (box === 'b') near.push({ p: bones.position, index: bones.index, from: 0, to: bones.index.length }); // the cloud has only the male bones
  const at = behind(b, near);
  for (let v = 0, i = part.vo * 3; v < part.nv; v++, i += 3) { const s = Math.max(0, 1 - rim[v] / EDGE), gap = at(p[i], p[i + 1]) - ABOVE - p[i + 2]; down[v] = gap < 1 ? Math.max(0, Math.min(MOST, gap)) * s * s * (3 - 2 * s) : 0; }
  smooth(t, down, 1, 0.5, 2);
  for (let v = 0, i = part.vo * 3; v < part.nv; v++, i += 3) { // where a bone or muscle still comes through between the points of the sheet, it is lifted over it
    let most = Infinity; for (let y = -0.006; y < 0.007; y += 0.003) for (let x = -0.006; x < 0.007; x += 0.003) most = Math.min(most, at(p[i] + x, p[i + 1] + y));
    move[v * 3 + 2] = Math.max(-0.008, Math.min(down[v], most - ABOVE - p[i + 2]));
  }
  return move;
}

/** Sole: from a strip with straight ends to the outline between the heel and the ball of the foot. Shares of the box around the part. */
function sole(d: Shared, part: Shared['parts'][number], box: 'b' | 'bf'): Float32Array {
  const p = box === 'b' ? d.position : d.positionF, b = part[box], w = b[3] - b[0], l = b[5] - b[2], left = b[0] + b[3] > 0, move = new Float32Array(part.nv * 3);
  for (let v = 0, i = part.vo * 3; v < part.nv; v++, i += 3) { // u: heel 0, toes 1; s: from the middle of the body outwards
    const u = Math.max(0, (p[i + 2] - b[2]) / l), s = left ? (p[i] - b[0]) / w : (b[3] - p[i]) / w, in0 = 0.118 * (1 - u), t = Math.max(0, Math.min(1, (s - in0) / (0.43 + 0.57 * u - in0)));
    const to = 0.11 + t * (0.32 + 0.60 * u * Math.sqrt(u)); move[v * 3] = (to - s) * w * (left ? 1 : -1); move[v * 3 + 2] = u * (-0.14 - 0.21 * t) * l;
  }
  return move;
}

/** Scalp: edges that end next to a muscle run on to just below the edge of that muscle, and what is around them follows a little. */
function mend(d: Shared, part: Shared['parts'][number], t: Topology, rim: Float32Array): (box: 'b' | 'bf') => Float32Array {
  const p = d.position, to = new Int32Array(part.nv).fill(-1), JOIN = -2, vo = part.vo,
    turn = (v: number) => Math.atan2(p[(v + vo) * 3 + 1] - part.b[1], p[(v + vo) * 3 + 2] - (part.b[2] + part.b[5]) / 2), strip = Array.from(rim.keys()).filter(v => rim[v] === 0 && Math.abs(p[(v + vo) * 3]) < MIDDLE).map(turn), first = Math.min(...strip) + 0.07, last = Math.max(...strip) - 0.07, // the edge between the halves, as an angle over the head
    innermost = (v: number) => { const a = (v + vo) * 3, x = Math.abs(p[a]) - 0.0015; for (let w = 0, b = vo * 3; w < part.nv; w++, b += 3) if (rim[w] === 0 && Math.abs(p[b]) < x && Math.hypot(p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]) < 0.004) return false; return true; },
    muscles = d.parts.filter(o => SCALP.test(o.k)), mid = [(part.b[0] + part.b[3]) / 2, part.b[1], (part.b[2] + part.b[5]) / 2];
  for (let v = 0, i = part.vo * 3; v < part.nv; v++, i += 3) {
    if (rim[v] > 0) continue; if (Math.abs(p[i]) < MIDDLE) { const a = turn(v); if ((a > first && a < last && Math.abs(p[i]) < MIDDLE / 2) || innermost(v)) to[v] = JOIN; continue; } let best = TORN * TORN;
    for (const m of muscles) for (let w = m.vo, j = w * 3; w < m.vo + m.nv; w++, j += 3) { const x = p[j] - p[i], y = p[j + 1] - p[i + 1], z = p[j + 2] - p[i + 2], s = x * x + y * y + z * z; if (s < best) { best = s; to[v] = w; } }
  }
  return box => {
    const q = box === 'b' ? d.position : d.positionF, out = q.slice(vo * 3, (vo + part.nv) * 3), move = new Float32Array(part.nv * 3), fixed = new Float32Array(part.nv * 3); smooth(t, out, 3, 0.6, 8); // from out to q: away from the middle of the sheet
    for (let v = 0, i = part.vo * 3, o = 0; v < part.nv; v++, i += 3, o += 3) {
      if (to[v] === JOIN) { fixed[o] = -q[i] - 0.0004 * Math.sign(q[i]); continue; } if (to[v] < 0) continue; const j = to[v] * 3, x = q[j] - q[i], y = q[j + 1] - q[i + 1], z = q[j + 2] - q[i + 2], ox = q[i] - out[o], oy = q[i + 1] - out[o + 1], oz = q[i + 2] - out[o + 2], on = UNDER / (Math.sqrt(ox * ox + oy * oy + oz * oz) + 1e-6);
      const ix = mid[0] - q[j], iy = mid[1] - q[j + 1], iz = mid[2] - q[j + 2], l = ABOVE / Math.sqrt(ix * ix + iy * iy + iz * iz); fixed[o] = x + ox * on + ix * l; fixed[o + 1] = y + oy * on + iy * l; fixed[o + 2] = z + oz * on + iz * l;
    }
    for (let r = 0; r < 4; r++) { for (let v = 0; v < part.nv; v++) if (to[v] !== -1) for (let c = v * 3; c < v * 3 + 3; c++) move[c] = fixed[c]; if (r < 3) smooth(t, move, 3, 0.6, 1); }
    return move;
  };
}
