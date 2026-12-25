import * as THREE from 'three';

// The pattern of the tissues, computed at start instead of loaded: a cube that repeats in every direction, filled with rounded cells of random
// size (a cut through a bundle of cords looks like that). The shaders read it at the place where a fibre crosses the belly, so that every cell
// becomes a cord along the muscle. rgb: slope of the height, for the light; a: height, 0 in the grooves.
// The mip levels average both, so the pattern fades out with the distance instead of flickering.
const N = 48, CELLS = 8;
export function tissueData(): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(N * N * N * 4), at = new Float32Array(CELLS ** 3 * 3), size = N / CELLS; let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  for (let i = 0; i < at.length; i++) at[i] = 0.12 + 0.76 * random();
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
    const fx = (x + 0.5) / size, fy = (y + 0.5) / size, fz = (z + 0.5) / size, cx = Math.floor(fx), cy = Math.floor(fy), cz = Math.floor(fz); let a = 9, b = 9, ax = 0, ay = 0, az = 0;
    for (let k = -1; k < 2; k++) for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
      const c = (((cz + k + CELLS) % CELLS) * CELLS + (cy + j + CELLS) % CELLS) * CELLS * 3 + ((cx + i + CELLS) % CELLS) * 3, dx = fx - (cx + i + at[c]), dy = fy - (cy + j + at[c + 1]), dz = fz - (cz + k + at[c + 2]), d = dx * dx + dy * dy + dz * dz;
      if (d < a) { b = a; a = d; ax = dx; ay = dy; az = dz; } else if (d < b) b = d;
    }
    const near = Math.sqrt(a), edge = Math.sqrt(b) - near, h = Math.min(1, edge * 1.5) * (1 - 0.45 * a), s = Math.min(1, 0.6 + 0.6 * Math.max(0, 1 - edge * 0.6)) * Math.min(1, 1 / near); // round on top, steep at the groove
    out[o] = 128 - ax * 127 * s; out[o + 1] = 128 - ay * 127 * s; out[o + 2] = 128 - az * 127 * s; out[o + 3] = Math.max(0, h) * 255;
  }
  return out;
}
export function tissueTexture(): THREE.Data3DTexture {
  const t = new THREE.Data3DTexture(tissueData(), N, N, N);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}
