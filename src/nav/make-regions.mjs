// Writes region-data.ts: the box of every body region and its outline on the body map, male and female.
//   node src/nav/make-regions.mjs        (only needed after dist/{bones,muscles}.json changed)
// Boxes come from the bounds of the named bones and muscles, outlines from the projected meshes cut up by region.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { build } from 'esbuild';

const HERE = dirname(fileURLToPath(import.meta.url)), pack = k => JSON.parse(readFileSync(join(HERE, '../../dist', k + '.json'), 'utf8'));
const { classify, FRONT, BACK, MIDLINE } = await import('data:text/javascript;base64,' + Buffer.from((await build({ entryPoints: [join(HERE, 'classify.ts')], bundle: true, write: false, format: 'esm' })).outputFiles[0].contents).toString('base64'));
const bonePack = pack('bones'), musclePack = pack('muscles'), bones = bonePack.meta, muscles = musclePack.meta;

// ---------- boxes ----------
function boxesFor(sex) {
  const f = sex === 'm' ? 'b' : 'bf', R = v => Math.round(v * 1000) / 1000;
  const union = (list, test) => {
    const hit = list.filter(p => p.s !== 'R' && test(p)); if (!hit.length) throw new Error('no part matches ' + test);
    return hit.reduce((a, p) => a.map((v, i) => i < 3 ? Math.min(v, p[f][i]) : Math.max(v, p[f][i])), [9, 9, 9, -9, -9, -9]);
  };
  const bone = re => union(bones, p => re.test(p.n)), mus = (...ks) => union(muscles, p => ks.includes(p.k));
  const humerus = bone(/^Humerus$/), clavicle = bone(/^Clavicle$/), patella = bone(/^Patella$/), tibia = bone(/^Tibia$/), hip = bone(/^Hip bone$/);
  const c7 = bone(/^Seventh cervical vertebra$/), t12 = bone(/^Twelfth thoracic vertebra$/), l5 = bone(/^Fifth lumbar vertebra$/), talus = bone(/^Talus$/), sternum = bone(/^(Manubrium|Body of sternum)$/);
  const hand = bone(/phalanx of (thumb|index|middle|ring|little) finger|phalanx of thumb|metacarpal|^(Radius|Ulna)$/), foot = bone(/toe$|metatarsal|^(Talus|Calcaneus)$/);
  const ribs = bone(/ rib$/), costal = bone(/^Seventh costal cartilage$/), arm = mus('biceps', 'triceps', 'brachialis'), deltoid = mus('deltoid'), glutes = mus('gluteMed', 'gluteMax'), belly = mus('extOblique', 'rectusAbd');
  const thigh = mus('rectusFem', 'vastLat', 'vastMed', 'adductorMagnus', 'bicepsFem'), calf = mus('gastrocnemius', 'tibAnt', 'fibularis'), fore = mus('brachioradialis', 'fcr', 'fcu', 'extDigitorum', 'thumbExt'), scalp = mus('galea', 'temporoparietalis', 'facial', 'orbOris'), side = mus('serratus');
  const neck = (c7[1] + clavicle[4]) / 2, armpit = humerus[4] - 0.3 * (humerus[4] - humerus[1]), elbow = humerus[1] + 0.03, kneeTop = patella[4] + 0.03, kneeLow = tibia[4] - 0.05, mid = (ribs[2] + sternum[5]) / 2;
  const out = {
    head: [-scalp[3], neck, scalp[2], scalp[3], scalp[4], scalp[5]],
    shoulder: [(clavicle[0] + clavicle[3]) / 2, armpit, deltoid[2], deltoid[3], neck, deltoid[5]],
    upperArm: [0.7 * humerus[0] + 0.3 * humerus[3], elbow, arm[2], arm[3], armpit, arm[5]],
    forearm: [fore[0], hand[1], fore[2], hand[3], elbow, hand[5]],
    chest: [-side[3], costal[1], mid, side[3], neck, sternum[5]],
    abdomen: [-belly[3], (hip[1] + hip[4]) / 2, mid, belly[3], costal[1], belly[5]],
    upperBack: [-side[3], t12[1], ribs[2], side[3], neck, mid],
    lowerBack: [-belly[3], l5[1], glutes[2], belly[3], t12[4], mid],
    hip: [0, hip[1] - 0.02, glutes[2], glutes[3], glutes[4], hip[5]],
    thigh: [thigh[0], kneeTop, thigh[2], thigh[3], hip[1] + 0.02, thigh[5]],
    knee: [calf[0], kneeLow, tibia[2], calf[3], kneeTop, patella[5]],
    lowerLeg: [calf[0], talus[4], calf[2], calf[3], kneeLow, calf[5]],
    foot: [foot[0], 0, foot[2], foot[3], talus[4], foot[5]],
  };
  for (const k in out) { out[k] = out[k].map(R); for (let i = 0; i < 3; i++) if (!(out[k][i] < out[k][i + 3])) throw new Error(`${sex} ${k}: empty box ${out[k]}`); }
  return out;
}

// ---------- outlines: rasterise the figure seen from the front, give every cell its region, trace each region ----------
const CELL = 0.004, W = 172, H = 416, X0 = -W / 2 * CELL; // cells of 4 mm; map units are cells, y counted down from the top
// Adds every triangle of a mesh pack to the grid (layout: see src/mesh/merge.ts)
function draw(on, { meta, gz }, sex) {
  const buf = gunzipSync(Buffer.from(gz, 'base64')), ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), pad = v => (v + 3) & ~3; let o = 0;
  for (const m of meta) {
    const n = m.nv, q0 = new Uint16Array(ab, o, n * 3); o += n * 6; const q1 = new Uint16Array(ab, o, n * 3); o = pad(o + n * 6); o = pad(o + n); o = pad(o + n);
    const idx = m.i32 ? new Uint32Array(ab, o, m.nf * 3) : new Uint16Array(ab, o, m.nf * 3); o = pad(o + m.nf * (m.i32 ? 12 : 6));
    const q = sex === 'm' ? q0 : q1, b = sex === 'm' ? m.b : m.bf;
    const px = i => (b[0] + q[i * 3] / 65535 * (b[3] - b[0]) - X0) / CELL, py = i => H - (b[1] + q[i * 3 + 1] / 65535 * (b[4] - b[1])) / CELL;
    for (let t = 0; t < idx.length; t += 3) {
      const ax = px(idx[t]), ay = py(idx[t]), bx = px(idx[t + 1]), by = py(idx[t + 1]), cx = px(idx[t + 2]), cy = py(idx[t + 2]), area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (Math.abs(area) < 1e-9) continue;
      for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy))); y <= Math.min(H - 1, Math.max(ay, by, cy)); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx))); x <= Math.min(W - 1, Math.max(ax, bx, cx)); x++) {
        const u = x + 0.5, v = y + 0.5, w0 = ((bx - u) * (cy - v) - (by - v) * (cx - u)) / area, w1 = ((cx - u) * (ay - v) - (cy - v) * (ax - u)) / area;
        if (w0 >= -0.02 && w1 >= -0.02 && w0 + w1 <= 1.02) on[y * W + x] = 1;
      }
    }
  }
}
function silhouette(sex) {
  const bare = new Uint8Array(W * H), on = new Uint8Array(W * H); [bonePack, musclePack].forEach(p => draw(bare, p, sex));
  for (let y = 0; y < H; y++) for (let x = 1; x < W - 1; x++) on[y * W + x] = bare[y * W + x - 1] | bare[y * W + x] | bare[y * W + x + 1] | (y ? bare[y * W + x - W] : 0) | (y < H - 1 ? bare[y * W + x + W] : 0); // 4 mm wider all around: easier to hit, and fingers do not fall apart
  for (let y = 0; y < H; y++) for (let x = 0; x < W / 2; x++) { const a = y * W + x, c = y * W + W - 1 - x; on[a] = on[c] = on[a] | on[c]; } // left and right alike
  const soft = new Uint8Array(W * H); // round off single cells: majority of the 5 x 5 neighbourhood, mirrored at the ground
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let n = 0; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const u = x + i, v = Math.abs(y + j) < H ? Math.abs(y + j) : 2 * H - 1 - y - j; if (u >= 0 && u < W) n += on[v * W + u]; } soft[y * W + x] = n > 12 ? 1 : 0; }
  return soft;
}
// Outline of the largest connected piece of `mask`, walked along the cell edges, as [x, y] corners
function trace(mask) {
  const seen = new Int32Array(W * H); let best = 0, size = 0, label = 0;
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue; const stack = [s]; seen[s] = ++label; let n = 0;
    while (stack.length) { const c = stack.pop(), x = c % W; n++; for (const e of [x > 0 ? c - 1 : -1, x < W - 1 ? c + 1 : -1, c - W, c + W]) if (e >= 0 && e < mask.length && mask[e] && !seen[e]) { seen[e] = label; stack.push(e); } }
    if (n > size) { size = n; best = label; }
  }
  const at = (x, y) => x >= 0 && y >= 0 && x < W && y < H && seen[y * W + x] === best && best > 0;
  const start = seen.indexOf(best); let x = start % W, y = (start - x) / W, dir = 0; const x1 = x, y1 = y, pts = [];
  do { // the piece is always on the right of the walking direction: 0 right, 1 down, 2 left, 3 up
    pts.push([x, y]);
    [x, y] = [[x + 1, y], [x, y + 1], [x - 1, y], [x, y - 1]][dir];
    const right = [at(x, y), at(x - 1, y), at(x - 1, y - 1), at(x, y - 1)][dir], left = [at(x, y - 1), at(x, y), at(x - 1, y), at(x - 1, y - 1)][dir];
    if (left) dir = (dir + 3) % 4; else if (!right) dir = (dir + 1) % 4;
  } while (x !== x1 || y !== y1);
  return pts;
}
// Douglas-Peucker
function simplify(p, tol) {
  const keep = new Uint8Array(p.length); const far = Math.floor(p.length / 2); keep[0] = keep[far] = 1;
  const go = (a, b) => { // a..b, b may be p.length = the first point again
    const [ax, ay] = p[a], [bx, by] = p[b % p.length], l = Math.hypot(bx - ax, by - ay) || 1; let d = tol, k = -1;
    for (let i = a + 1; i < b; i++) { const e = Math.abs((p[i][0] - ax) * (by - ay) - (p[i][1] - ay) * (bx - ax)) / l; if (e > d) { d = e; k = i; } }
    if (k > 0) { keep[k] = 1; go(a, k); go(k, b); }
  };
  go(0, far); go(far, p.length); return p.filter((_, i) => keep[i]);
}
function toPath(p) {
  let [x, y] = p[0], s = `M${x - W / 2} ${y}l`;
  for (let i = 1; i < p.length; i++) { const dx = p[i][0] - x, dy = p[i][1] - y; [x, y] = p[i]; s += (i > 1 && dx >= 0 ? ' ' : '') + dx + (dy >= 0 ? ' ' : '') + dy; }
  return s + 'z';
}
function outlines(sex, back, boxes, mask0) {
  const out = {};
  for (const k of back ? BACK : FRONT) {
    const mask = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) for (let x = MIDLINE.has(k) ? 0 : W / 2; x < W; x++) if (mask0[y * W + x] && classify(X0 + (x + 0.5) * CELL, (H - y - 0.5) * CELL, back, boxes).base === k) mask[y * W + x] = 1;
    if (!mask.includes(1)) throw new Error(`${sex} ${back ? 'back' : 'front'} ${k}: nothing in this region`);
    out[k] = toPath(simplify(trace(mask), 0.9));
  }
  return out;
}

const boxes = { m: boxesFor('m'), f: boxesFor('f') }, map = {};
for (const s of ['m', 'f']) { const mask = silhouette(s); map[s] = { front: outlines(s, false, boxes[s], mask), back: outlines(s, true, boxes[s], mask) }; }
const table = o => '{\n' + Object.entries(o).map(([k, v]) => `    ${k}: ${typeof v === 'string' ? `'${v}'` : JSON.stringify(v).replaceAll(',', ', ')},`).join('\n') + '\n  }';
writeFileSync(join(HERE, 'region-data.ts'), `// Generated by make-regions.mjs from dist/{bones,muscles}.json: do not edit.
import type { Base, BoxTable } from './classify';

// metres, min xyz then max xyz; limbs: the figure's left side
export const BOXES: Record<'m' | 'f', BoxTable> = {
  m: ${table(boxes.m)},
  f: ${table(boxes.f)},
};
// SVG outlines as seen from the front, ${CELL * 1000} mm per unit, x = 0 on the midline, y down from ${(H * CELL).toFixed(3)} m; limbs: the figure's left side
export const MAP_W = ${W}, MAP_H = ${H}, MAP_UNIT = ${CELL};
export const MAP: Record<'m' | 'f', Record<'front' | 'back', Partial<Record<Base, string>>>> = {
  m: { front: ${table(map.m.front)}, back: ${table(map.m.back)} },
  f: { front: ${table(map.f.front)}, back: ${table(map.f.back)} },
};
`);
console.log('wrote region-data.ts');
