// The .bin packs served by the .NET hosts, read with the app's own loader (src/mesh/decode.ts), hold what dist/*.json holds:
// the same metadata and vertices, and per part the same triangles. The packer may only change the order of the triangles.
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { packBin } from '../pack-bin.mjs';
import { bundle, need, root, sameTriangles } from './lib.mjs';

export const name = 'packs';
const ATLAS = join(root, 'app/BodyMap.Shared/wwwroot/atlas');

/** The arrays of every part in an inflated payload (layout: pipeline/pack.py). */
function split(meta, buf, base) {
  let o = base; const take = (n) => { const a = new Uint8Array(buf, o, n); o += n; return a; }, pad = () => { o = base + ((o - base + 3) & ~3); };
  const parts = meta.map((m) => { const p = {}; p['male positions'] = take(m.nv * 6); p['female positions'] = take(m.nv * 6); pad(); p.t = take(m.nv); pad(); p.occlusion = take(m.nv); pad();
    const i = take(m.nf * 3 * (m.i32 ? 4 : 2)); pad(); p.idx = m.i32 ? new Uint32Array(buf, i.byteOffset, m.nf * 3) : new Uint16Array(buf, i.byteOffset, m.nf * 3); return p; });
  return { parts, end: o - base };
}
const equal = (a, b) => Buffer.compare(a, b) === 0;

export async function run() {
  const { fetchPack } = await bundle(`export { fetchPack } from './mesh/decode';`), tmp = mkdtempSync(join(tmpdir(), 'verify-packs-'));
  const load = (file) => { globalThis.fetch = async () => { const b = readFileSync(file); return new Response(b, { headers: { 'content-length': String(b.length) } }); }; return fetchPack('http://local/x.bin', () => {}); };
  try {
    const missing = []; let reordered = 0, bytes = 0;
    for (const k of ['skin', 'muscles', 'bones']) {
      const json = JSON.parse(readFileSync(join(root, 'dist', k + '.json'), 'utf8')), payload = new Uint8Array(gunzipSync(Buffer.from(json.gz, 'base64')));
      need(payload.length === json.bytes, `dist/${k}.json: the payload is ${payload.length} bytes, "bytes" says ${json.bytes}`);
      const was = split(json.meta, payload.buffer, 0); need(was.end === payload.length, `dist/${k}.json: the metadata describes ${was.end} bytes, the payload has ${payload.length}`);
      const fresh = join(tmp, k + '.bin'), built = join(ATLAS, k + '.bin');
      await packBin(join(root, 'dist', k + '.json'), fresh);
      const got = await load(fresh); need(JSON.stringify(got.meta) === JSON.stringify(json.meta), `${k}.bin: metadata differs from dist/${k}.json`);
      split(got.meta, got.buf, got.base).parts.forEach((p, i) => {
        const w = was.parts[i], who = `${k}.bin: ${json.meta[i].n}`;
        for (const f of Object.keys(w)) if (f !== 'idx') need(equal(p[f], w[f]), `${who}: ${f} differ from dist/${k}.json`);
        if (equal(new Uint8Array(p.idx.buffer, p.idx.byteOffset, p.idx.byteLength), new Uint8Array(w.idx.buffer, w.idx.byteOffset, w.idx.byteLength))) return;
        need(sameTriangles(p.idx, w.idx), `${who}: the triangles differ from dist/${k}.json`); reordered++;
      });
      if (!existsSync(built)) { missing.push(k + '.bin'); continue; }
      const a = readFileSync(built); bytes += a.length;
      need(a.equals(readFileSync(fresh)), `app/BodyMap.Shared/wwwroot/atlas/${k}.bin is not what tools/pack-bin.mjs makes of dist/${k}.json now: run npm run build`);
    }
    return `3 packs hold the same data as their JSON${reordered ? ' (triangles in another order)' : ''}` + (missing.length ? `; not built yet: ${missing.join(', ')}` : `, ${(bytes / 1e6).toFixed(1)} MB built`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}
