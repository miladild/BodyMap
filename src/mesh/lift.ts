import type { PackData } from './merge';

// Every 9th vertex of each bone part (male)
export function boneSamples({ parts, position }: PackData): Float32Array {
  let n = 0; for (const p of parts) n += Math.ceil(p.nv / 9);
  const out = new Float32Array(n * 3); let o = 0;
  for (const p of parts) for (let i = p.vo * 3, e = i + p.nv * 3; i < e; i += 27) { out[o++] = position[i]; out[o++] = position[i + 1]; out[o++] = position[i + 2]; }
  return out;
}

export function centroids({ parts }: PackData): Float64Array {
  const out = new Float64Array(parts.length * 3); parts.forEach((p, i) => out.set(p.c, i * 3)); return out;
}

// Lift direction per muscle part: away from the nearest bone point (outward from the skeleton), unit length
export function liftDirections(c: Float64Array, bv: Float32Array): Float32Array {
  const out = new Float32Array(c.length);
  for (let k = 0; k < c.length; k += 3) {
    const cx = c[k], cy = c[k + 1], cz = c[k + 2]; let best = 1e9, bx = 0, by = 0, bz = 0;
    for (let i = 0; i < bv.length; i += 3) { const x = bv[i] - cx, y = bv[i + 1] - cy, z = bv[i + 2] - cz, d = x * x + y * y + z * z; if (d < best) { best = d; bx = bv[i]; by = bv[i + 1]; bz = bv[i + 2]; } }
    let x = cx - bx, y = (cy - by) * 0.3, z = cz - bz; if (x * x + y * y + z * z < 1e-8) { x = cx; y = 0; z = cz - 0.07; }
    const s = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); // reciprocal first, like Vector3.normalize
    out[k] = x * s; out[k + 1] = y * s; out[k + 2] = z * s;
  }
  return out;
}
