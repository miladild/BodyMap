import * as THREE from 'three';

// Merge decoded parts into one BufferGeometry with morph target (female) + per-vertex attributes.
export function mergeParts(parts, idBase) {
  let nv = 0, ni = 0; for (const p of parts) { nv += p.nv; ni += p.nf * 3; }
  const pos = new Float32Array(nv * 3), posF = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), nrmF = new Float32Array(nv * 3);
  const aSh = new Int8Array(nv * 3); const aPart = new Float32Array(nv), aT = new Uint8Array(nv), aAO = new Uint8Array(nv), aAxis = new Int8Array(nv * 3);
  const index = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
  let vo = 0, io = 0;
  parts.forEach((p, k) => {
    p.gid = idBase + k; p.vo = vo; p.io = io;
    pos.set(p.pm, vo * 3); posF.set(p.pf, vo * 3);
    const nm = normalsFor(p.pm, p.idx), nf = normalsFor(p.pf, p.idx);
    nrm.set(nm, vo * 3); nrmF.set(nf, vo * 3);
    p.nm = nm; p.nfm = nf;
    aPart.fill(p.gid, vo, vo + p.nv); aT.set(p.t, vo); aAO.set(p.ao, vo);
    const ax = p.ax.map(x => Math.round(x * 127));
    for (let i = 0; i < p.nv; i++) { aAxis[(vo + i) * 3] = ax[0]; aAxis[(vo + i) * 3 + 1] = ax[1]; aAxis[(vo + i) * 3 + 2] = ax[2]; }
    for (let i = 0; i < p.idx.length; i++) index[io + i] = p.idx[i] + vo;
    { // inward displacement toward the part's principal axis (for ghost depth hull), never inverting
      let cx = 0, cy = 0, cz = 0; for (let i = 0; i < p.nv; i++) { cx += p.pm[i * 3]; cy += p.pm[i * 3 + 1]; cz += p.pm[i * 3 + 2]; } cx /= p.nv; cy /= p.nv; cz /= p.nv;
      const [ax, ay, az] = p.ax;
      for (let i = 0; i < p.nv; i++) {
        const rx = p.pm[i * 3] - cx, ry = p.pm[i * 3 + 1] - cy, rz = p.pm[i * 3 + 2] - cz; const al = rx * ax + ry * ay + rz * az;
        const px = rx - al * ax, py = ry - al * ay, pz = rz - al * az; const L = Math.hypot(px, py, pz) || 1; const m = Math.min(0.024, 0.65 * L) / L / 0.025 * 127;
        aSh[(vo + i) * 3] = -px * m; aSh[(vo + i) * 3 + 1] = -py * m; aSh[(vo + i) * 3 + 2] = -pz * m;
      }
    }
    // centroid & bounds for camera framing
    const c = [0, 0, 0], cf = [0, 0, 0];
    for (let i = 0; i < p.nv; i++) for (let j = 0; j < 3; j++) { c[j] += p.pm[i * 3 + j]; cf[j] += p.pf[i * 3 + j]; }
    p.c = c.map(x => x / p.nv); p.cf = cf.map(x => x / p.nv);
    p.r = Math.max(p.b[3] - p.b[0], p.b[4] - p.b[1], p.b[5] - p.b[2]) / 2;
    vo += p.nv; io += p.idx.length;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.morphAttributes.position = [new THREE.BufferAttribute(posF, 3)];
  g.morphAttributes.normal = [new THREE.BufferAttribute(nrmF, 3)];
  g.setAttribute('aPart', new THREE.BufferAttribute(aPart, 1));
  g.setAttribute('aT', new THREE.BufferAttribute(aT, 1, true));
  g.setAttribute('aAO', new THREE.BufferAttribute(aAO, 1, true));
  g.setAttribute('aAxis', new THREE.BufferAttribute(aAxis, 3, true)); g.setAttribute('aSh', new THREE.BufferAttribute(aSh, 3, true));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere(); g.boundingSphere.radius *= 1.2;
  return g;
}

function normalsFor(p, idx) {
  const n = new Float32Array(p.length);
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i] * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    n[a] += nx; n[a + 1] += ny; n[a + 2] += nz; n[b] += nx; n[b + 1] += ny; n[b + 2] += nz; n[c] += nx; n[c + 1] += ny; n[c + 2] += nz;
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}
