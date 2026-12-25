// src/mesh gives exactly the arrays that the original loader.js, body.js and initDissect gave (first commit).
// The .bin packs may hold the triangles of a part in another order. Then the original code gets that order too, because
// the last bits of the normals depend on it, and the triangles themselves have to be the same. Where the triangles around a vertex
// cancel out, its normal is rounding noise and may even flip with the order; no line may hang on such a vertex.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Worker as Thread } from 'node:worker_threads';
import { bundle, home, need, report, root, sameTriangles } from './lib.mjs';

export const name = 'mesh';
const ORIGINAL = 'f0f57eb', PACKS = ['skin', 'muscles', 'bones'], ATLAS = join(root, 'app/BodyMap.Shared/wwwroot/atlas');
const LINES = JSON.parse(readFileSync(join(root, 'src/lines3d.json'), 'utf8')); // anchors: [pack, part, vertex], packs in the order of PACKS
const git = (file) => execFileSync('git', ['-C', home, 'show', `${ORIGINAL}:${file}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 24 });

// fetch that only knows the packs
const files = Object.fromEntries(PACKS.flatMap((k) => [[k + '.json', join(root, 'dist', k + '.json')], [k + '.bin', join(ATLAS, k + '.bin')]]));
const fetchCode = `async (url) => { const { readFileSync } = process.getBuiltinModule('fs'); const f = ${JSON.stringify(files)}[String(url).split('/').pop()];
  if (!f) return new Response('', { status: 404 }); const b = readFileSync(f); return new Response(b, { headers: { 'content-length': String(b.length) } }); }`;

// A browser Worker started from a Blob URL, as a node thread
const blobs = new Map();
class BlobWorker {
  constructor(url) {
    this.ready = blobs.get(url).text().then((source) => {
      this.t = new Thread(`const { parentPort } = require('worker_threads'); globalThis.self = globalThis; globalThis.fetch = ${fetchCode};
        globalThis.postMessage = (m, transfer) => parentPort.postMessage(m, transfer); parentPort.on('message', (data) => globalThis.onmessage({ data }));\n${source}`, { eval: true });
      this.t.on('message', (data) => this.onmessage?.({ data })); this.t.on('error', (e) => this.onerror?.({ message: e.message, preventDefault() {} }));
    });
  }
  postMessage(m) { this.ready.then(() => this.t.postMessage(m)); }
  terminate() { this.ready.then(() => this.t.terminate()); }
}

async function original() {
  let loader, body, main;
  try { [loader, body, main] = ['src/loader.js', 'src/body.js', 'src/main.js'].map(git); } catch { return null; }
  const old = await bundle(`export { fetchPack } from 'old-loader'; export { mergeParts } from 'old-body'; export * as THREE from 'three';`, { stub: { 'old-loader': loader, 'old-body': body } });
  const raw = await Promise.all(PACKS.map((k) => old.fetchPack(k + '.json'))), ID = { muscles: 0, bones: 512, skin: 1000 };
  /** The original result; `order(pack, i)` may give the part-local index list to use for part i. */
  const make = (order) => { const parts = {}, geometry = {}; PACKS.forEach((k, n) => { parts[k] = raw[n].map((p, i) => ({ ...p, idx: order?.(k, i) ?? p.idx })); geometry[k] = old.mergeParts(parts[k], ID[k]); }); return { parts, geometry }; };
  const first = make(), { muscles, bones } = first.parts;
  // initDissect wrote the lift direction into the tint texture; run its own text and note each direction as it is normalised
  const fn = main.match(/^function initDissect\(\) \{[\s\S]*?^\}/m)[0], dirs = [], td = new Uint8Array(1024 * 2 * 4), nothing = () => {};
  class Vector3 extends old.THREE.Vector3 { normalize() { super.normalize(); dirs.push(this.x, this.y, this.z); return this; } }
  new Function('THREE', 'MUSP', 'BONEP', 'ROWS', 'REGION', 'depthOf', 'rowName', 'td', 'STW', 'tintTex', 'renderMuscleList', 'updPeelUI', `${fn}\ninitDissect();`)(
    { Vector3 }, muscles, bones, new Map(), {}, () => 1, (n) => n, td, 1024, {}, nothing, nothing);
  return { ...first, make, lift: Float32Array.from(dirs), td };
}

const same = (a, b) => a.constructor === b.constructor && a.length === b.length && Buffer.compare(Buffer.from(a.buffer, a.byteOffset, a.byteLength), Buffer.from(b.buffer, b.byteOffset, b.byteLength)) === 0;
const where = (a, b) => { if (!b) return 'missing'; if (a.constructor !== b.constructor) return `${b.constructor.name} instead of ${a.constructor.name}`; if (a.length !== b.length) return `${b.length} values instead of ${a.length}`; const i = a.findIndex((x, n) => !Object.is(x, b[n])); return `value ${i} is ${b[i]} instead of ${a[i]}`; };

function compare(how, was, now) {
  const bad = [], arrays = (what, a, b) => { if (!b || !same(a, b)) bad.push(`${how}: ${what}: ${where(a, b)}`); };
  let count = 0;
  for (const k of PACKS) {
    const g = was.geometry[k], d = now[k];
    for (const [f, a] of Object.entries({ position: g.attributes.position, normal: g.attributes.normal, positionF: g.morphAttributes.position[0], normalF: g.morphAttributes.normal[0], aPart: g.attributes.aPart,
      aT: g.attributes.aT, aAO: g.attributes.aAO, aAxis: g.attributes.aAxis, aSh: g.attributes.aSh, index: g.index })) { arrays(`${k}.${f}`, a.array, d[f]); count++; }
    const s = g.boundingSphere; // body.js made the radius 1.2 times larger
    if (d.center.join() !== [s.center.x, s.center.y, s.center.z].join() || d.radius * 1.2 !== s.radius) bad.push(`${how}: ${k}: bounding sphere ${d.center} r ${d.radius * 1.2} instead of ${s.center.toArray()} r ${s.radius}`);
    if (d.parts.length !== was.parts[k].length) { bad.push(`${how}: ${k}: ${d.parts.length} parts instead of ${was.parts[k].length}`); continue; }
    was.parts[k].forEach((p, i) => { for (const [f, v] of Object.entries(p)) {
      if (['idx', 'depth', 'region', 'row', 'rowRef'].includes(f)) continue; // the part-local index list is not kept; the others belong to initDissect
      const w = d.parts[i][f]; count++;
      if (ArrayBuffer.isView(v)) arrays(`${k}.parts[${i}].${f}`, v, w); else if (JSON.stringify(v) !== JSON.stringify(w)) bad.push(`${how}: ${k}.parts[${i}].${f} is ${JSON.stringify(w)} instead of ${JSON.stringify(v)}`);
    } });
  }
  arrays('lift', was.lift, now.lift);
  now.lift.forEach((x, i) => { const o = (1024 + Math.floor(i / 3)) * 4 + i % 3, b = new Uint8Array([(x * 0.5 + 0.5) * 255])[0]; if (b !== was.td[o]) bad.push(`${how}: lift ${i} gives the texture byte ${b} instead of ${was.td[o]}`); });
  return { bad, count: count + 1 };
}

export async function run() {
  globalThis.fetch = new Function('return ' + fetchCode)();
  globalThis.document = { baseURI: 'http://local/' };
  URL.createObjectURL = (b) => { const u = 'blob:' + blobs.size; blobs.set(u, b); return u; }; URL.revokeObjectURL = () => {};
  const worker = await bundle(`import './mesh/mesh.worker';`, { iife: true });
  const [was, { loadBody }] = await Promise.all([original(), bundle(`export { loadBody } from './mesh';`, { stub: { './mesh.worker.ts?worker': `export default ${JSON.stringify(worker)}` } })]);
  if (!was) return { skip: `commit ${ORIGINAL} is not in this clone, so there is nothing to compare with` };

  const urls = (ext) => Object.fromEntries(PACKS.map((k) => [k, `${k}.${ext}`])), bin = PACKS.every((k) => existsSync(files[k + '.bin'])), done = [], bad = []; let count = 0;
  const load = async (how, ext) => {
    const last = {}, now = await loadBody(urls(ext), (k, f) => { if (!(f >= (last[k] ?? 0) && f <= 1)) bad.push(`${how}: progress of ${k} went from ${last[k]} to ${f}`); last[k] = f; });
    for (const k of PACKS) if (last[k] !== 1) bad.push(`${how}: progress of ${k} ended at ${last[k]}`);
    let then = was;
    if (PACKS.some((k) => !same(was.geometry[k].index.array, now[k].index))) {
      const local = (k, i) => { const p = now[k].parts[i], a = now[k].index.subarray(p.io, p.io + p.nf * 3); return was.parts[k][i].idx.constructor.from(a, (v) => v - p.vo); };
      for (const k of PACKS) was.parts[k].forEach((p, i) => { if (ext !== 'bin' || now[k].parts[i]?.nf !== p.nf || !sameTriangles(local(k, i), p.idx)) bad.push(`${how}: ${k}: the triangles of ${p.n} differ`); });
      then = { ...was, ...was.make(local) }; let flipped = 0;
      for (const [f, g] of [['normal', 'attributes'], ['normalF', 'morphAttributes']]) {
        const off = (k, v) => { const a = g === 'attributes' ? was.geometry[k].attributes.normal.array : was.geometry[k].morphAttributes.normal[0].array, b = now[k][f]; return [0, 1, 2].some((c) => Math.abs(a[v * 3 + c] - b[v * 3 + c]) > 1e-5); };
        for (const k of PACKS) for (let v = 0; v < now[k].aPart.length; v++) if (off(k, v)) flipped++;
        for (const [id, line] of Object.entries(LINES)) for (const c of line.copies) for (const [pack, part, v] of c.pts) if (off(PACKS[pack], was.parts[PACKS[pack]][part].vo + v)) bad.push(`${how}: the line ${id} hangs on vertex ${v} of ${was.parts[PACKS[pack]][part].n}, whose ${f} changed`);
      }
      if (flipped > 1000) bad.push(`${how}: ${flipped} normals differ from the JSON packs by more than rounding`); // 954 today
    }
    const r = compare(how, then, now); bad.push(...r.bad); count = r.count; done.push(how);
  };
  let warned = 0; const warn = console.warn; console.warn = (...a) => { if (/worker/i.test(a[0])) warned++; else warn(...a); };
  globalThis.Worker = BlobWorker; await load('worker, json', 'json'); if (bin) await load('worker, bin', 'bin');
  need(!warned, 'the worker did not start, so only the fallback was compared');
  globalThis.Worker = class { constructor() { throw new Error('no workers here'); } }; await load('main thread', bin ? 'bin' : 'json');
  need(warned, 'loadBody did not fall back to the main thread');
  report(bad);
  return `${count} arrays and values identical to the original (${done.join('; ')})`;
}
