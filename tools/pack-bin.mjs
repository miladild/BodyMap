// Converts a mesh pack from dist/*.json ({meta, bytes, gz}) to the binary format the .NET hosts serve. src/mesh/unpack.ts
// describes the format and reads it. It is lossless except for the order of the triangles inside a part, which is changed so
// that the GPU can reuse more vertices. The file is not compressed itself: its byte streams are laid out for the brotli or
// gzip that the web host applies in transit.
//   node tools/pack-bin.mjs dist/bones.json out/bones.bin
import fs from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const self = fileURLToPath(import.meta.url), reader = path.join(path.dirname(self), '../src/mesh/unpack.ts');
const mtime = f => fs.stat(f).then(s => s.mtimeMs, () => 0);
let codec; // unpack.ts, bundled once
const loadCodec = () => codec ??= build({ entryPoints: [reader], bundle: true, write: false, format: 'esm', target: 'es2022', logLevel: 'silent' })
  .then(r => import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].contents).toString('base64')));
const magicOf = async file => { const f = await fs.open(file).catch(() => null); if (!f) return ''; try { const b = Buffer.alloc(4); await f.read(b, 0, 4, 0); return b.toString('latin1'); } finally { await f.close(); } };

// Returns true when it wrote the file, false when destBin already has the current format and is newer than the source and the scripts.
export async function packBin(srcJson, destBin) {
  const C = await loadCodec(), [src, script, format, dest] = await Promise.all([fs.stat(srcJson).then(s => s.mtimeMs), mtime(self), mtime(reader), mtime(destBin)]);
  if (dest > src && dest > script && dest > format && await magicOf(destBin) === C.MAGIC) return false;
  const { meta, bytes, gz } = JSON.parse(await fs.readFile(srcJson, 'utf8'));
  const raw = gunzipSync(Buffer.from(gz, 'base64'));
  if (raw.length !== bytes) throw new Error(`${srcJson}: payload is ${raw.length} bytes, expected ${bytes}`);
  const parts = readParts(meta, raw); for (const p of parts) p.idx = vertexCacheOrder(p.idx, p.m.nv);
  const file = encode(C, meta, parts); check(srcJson, meta, parts, C.unpack(new Uint8Array(file)));
  await fs.mkdir(path.dirname(destBin), { recursive: true });
  // write next to the target and rename, so a build running at the same time never reads half a file
  const tmp = `${destBin}.${process.pid}.tmp`;
  try { await fs.writeFile(tmp, file); await fs.rename(tmp, destBin); }
  catch (e) { await fs.rm(tmp, { force: true }); throw e; }
  return true;
}

// Layout of the inflated payload, written by pipeline/pack.py
export function readParts(meta, raw, base = 0) {
  const buf = raw instanceof ArrayBuffer ? raw : raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length); let o = base; const pad = () => { o = base + ((o - base + 3) & ~3); };
  return meta.map(m => {
    if (m.i32) throw new Error(`${m.n}: parts with more than 65535 vertices are not supported by the binary format`);
    const n = m.nv, male = new Uint16Array(buf, o, n * 3); o += n * 6; const female = new Uint16Array(buf, o, n * 3); o += n * 6; pad();
    const t = new Uint8Array(buf, o, n); o += n; pad(); const ao = new Uint8Array(buf, o, n); o += n; pad();
    const idx = new Uint16Array(buf, o, m.nf * 3); o += m.nf * 6; pad();
    return { m, male, female, t, ao, idx };
  });
}

/* ---------------- triangle order ---------------- */
// Tom Forsyth's linear-speed vertex cache optimisation: always take the triangle whose corners were used most recently
// and have the fewest triangles left. Whole triangles move; their corners keep their order.
const CACHE = 24, AGE = Array.from({ length: CACHE }, (_, i) => i < 3 ? 0.9 : (1 - (i - 3) / (CACHE - 3)) ** 1.5);
export function vertexCacheOrder(idx, nv) {
  const nt = idx.length / 3, from = new Uint32Array(nv + 1); for (const v of idx) from[v + 1]++; for (let v = 0; v < nv; v++) from[v + 1] += from[v];
  const at = from.slice(), tris = new Uint32Array(idx.length); idx.forEach((v, i) => { tris[at[v]++] = Math.floor(i / 3); });
  const left = new Uint32Array(nv), score = new Float64Array(nv), done = new Uint8Array(nt), out = new Uint16Array(idx.length);
  const rate = (v, age) => left[v] ? (age < CACHE ? AGE[age] : 0) + 2 / Math.sqrt(left[v]) : -1;
  for (let v = 0; v < nv; v++) { left[v] = from[v + 1] - from[v]; score[v] = rate(v, CACHE); }
  const worth = t => score[idx[t * 3]] + score[idx[t * 3 + 1]] + score[idx[t * 3 + 2]];
  let cache = [], best = -1;
  for (let k = 0; k < nt; k++) {
    if (best < 0) { let top = -1; for (let t = 0; t < nt; t++) if (!done[t]) { const w = worth(t); if (w > top) { top = w; best = t; } } }
    const tri = idx.subarray(best * 3, best * 3 + 3); done[best] = 1; out.set(tri, k * 3); for (const v of tri) left[v]--;
    cache = [...new Set([...tri, ...cache])]; cache.forEach((v, i) => { score[v] = rate(v, i); }); cache.length = Math.min(cache.length, CACHE);
    best = -1; let top = -1;
    for (const v of cache) for (let i = from[v]; i < from[v + 1]; i++) { const t = tris[i]; if (!done[t]) { const w = worth(t); if (w > top) { top = w; best = t; } } }
  }
  return out;
}

// Average number of vertex shader runs per triangle with a first-in first-out cache of the given size
export function runsPerTriangle(parts, size) {
  let runs = 0, tris = 0;
  for (const { idx, m } of parts) { const at = new Float64Array(m.nv).fill(-Infinity); let n = 0; for (const v of idx) if (n - at[v] > size) at[v] = n++; runs += n; tris += m.nf; }
  return runs / tris;
}

/* ---------------- streams ---------------- */
const zigzag = d => { d = d << 16 >> 16; return (d << 1 ^ d >> 31) & 65535; };
function encode({ MAGIC, HEAD, STREAMS, guessFemale, guessT, guessWeights }, meta, parts) {
  const S = Object.fromEntries(STREAMS.map(k => [k, []])), put16 = (k, d) => { const z = zigzag(d); S[k + 0].push(z & 255); S[k + 1].push(z >> 8); };
  for (const { m: part, male, female, t, ao, idx } of parts) {
    const n = part.nv, w = guessWeights(part), g = new Uint16Array(3), seen = new Uint8Array(n), m = new Uint16Array(n * 3), f = new Uint16Array(n * 3), o = new Uint8Array(n); // m, f, o: what the reader has so far
    let edges = [], recent = [], used = [], last = -1; // newest first
    const codeOf = v => { if (!seen[v]) { seen[v] = 1; return 0; } const i = recent.indexOf(v); return i < 0 ? 15 : i + 1; };
    // a, b, d, near: as in unpack.ts
    const corner = (v, code, a, b, d, near) => {
      if (code === 0) {
        put16('ID', v - near); if (last < 0) a = b = d = v; // first of the part: guesses from itself, still 0
        for (let c = 0; c < 3; c++) put16('M' + 'XYZ'[c], male[v * 3 + c] - (3 * (m[a * 3 + c] + m[b * 3 + c]) - 2 * m[d * 3 + c] >> 2));
        m.set(male.subarray(v * 3, v * 3 + 3), v * 3); guessFemale(m, f, a * 3, b * 3, d * 3, v * 3, ...w, g, 0);
        for (let c = 0; c < 3; c++) put16('F' + 'XYZ'[c], female[v * 3 + c] - g[c]);
        f.set(female.subarray(v * 3, v * 3 + 3), v * 3); S.AO.push(ao[v] - (o[a] + o[b] >> 1) & 255); o[v] = ao[v];
        last = v; used.unshift(v); if (used.length > 255) used.pop();
      } else if (code === 15) { const i = used.indexOf(v); if (i >= 0) S.FAR.push(i); else { S.FAR.push(255); put16('REF', v - last); } }
      recent.unshift(v); if (recent.length > 14) recent.pop();
    };
    for (let i = 0; i < idx.length; i += 3) {
      let a, b, c, g = -1;
      for (let r = 0; r < 3; r++) { const x = idx[i + r], y = idx[i + (r + 1) % 3], j = edges.findIndex(e => e[0] === x && e[1] === y); if (j >= 0 && (g < 0 || j < g)) { g = j; a = x; b = y; c = idx[i + (r + 2) % 3]; } }
      if (g >= 0) { const code = codeOf(c); S.TRI.push(g << 4 | code); corner(c, code, a, b, edges[g][2], a); }
      else {
        [a, b, c] = idx.subarray(i, i + 3); const p = codeOf(a); S.TRI.push(240 | p); corner(a, p, last, last, last, last + 1);
        const q = codeOf(b); corner(b, q, a, a, a, a); const s = codeOf(c); corner(c, s, a, b, a, a); S.TRI.push(q << 4 | s); edges.unshift([b, a, c]);
      }
      edges.unshift([c, b, a], [a, c, b]); edges.length = Math.min(edges.length, 15);
    }
    if (seen.includes(0)) throw new Error(`${part.n}: a vertex is not used by any triangle`);
    const guess = new Uint8Array(n); let best = Infinity, kind = 0;
    for (const k of [0, 1, 2]) { guessT(male, part, k, guess); let sum = 0; for (let i = 0; i < n; i++) sum += Math.abs(t[i] - guess[i]); if (sum < best) { best = sum; kind = k; } }
    S.TK.push(kind); guessT(male, part, kind, guess); for (let i = 0; i < n; i++) S.T.push(t[i] - guess[i] & 255);
  }
  const json = Buffer.from(JSON.stringify(meta)), body = STREAMS.map(k => Buffer.from(S[k])), head = Buffer.alloc(HEAD + STREAMS.length * 4);
  head.write(MAGIC, 'latin1'); head.writeUInt32LE(body.reduce((s, b) => s + b.length, head.length + json.length), 4); head.writeUInt32LE(json.length, 8);
  body.forEach((b, i) => head.writeUInt32LE(b.length, HEAD + i * 4));
  return Buffer.concat([head, json, ...body]);
}

// Every pack is read back before it is written: vertices exact, same triangles in the same order (their first corner may differ)
function check(name, meta, parts, got) {
  if (JSON.stringify(got.meta) !== JSON.stringify(meta)) throw new Error(`${name}: metadata did not survive packing`);
  readParts(meta, got.buf).forEach((q, i) => {
    const p = parts[i]; for (const k of ['male', 'female', 't', 'ao']) if (Buffer.compare(bytesOf(p[k]), bytesOf(q[k]))) throw new Error(`${name}: ${p.m.n}: ${k} did not survive packing`);
    for (let j = 0; j < p.idx.length; j += 3) { const [a, b, c] = p.idx.subarray(j, j + 3), [x, y, z] = q.idx.subarray(j, j + 3); if (!(a === x && b === y && c === z || a === y && b === z && c === x || a === z && b === x && c === y)) throw new Error(`${name}: ${p.m.n}: triangles did not survive packing`); }
  });
}
const bytesOf = a => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

if (process.argv[1] && path.resolve(process.argv[1]) === self) {
  const [src, dest] = process.argv.slice(2);
  if (!src || !dest) { console.error('usage: node tools/pack-bin.mjs <pack.json> <pack.bin>'); process.exit(1); }
  console.log(await packBin(src, dest) ? `wrote ${dest}` : `${dest} is up to date`);
}
