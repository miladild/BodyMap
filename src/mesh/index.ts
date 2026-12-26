import workerSource from './mesh.worker.ts?worker';
import { fetchPack, LoadError } from './decode';
import { boneCloud, makeDrawn, shared, startDrawn, surroundings, type BoneCloud, type Drawn, type PackKind } from './detail';
import { drape } from './detail/drape';
import { boneSamples, centroids, liftDirections } from './lift';
import { attachViews, mergePack, type MergedPack, type PackData } from './merge';
import type { FromWorker, ToWorker } from './mesh.worker';

export type { DecodedPart, MergedPack } from './merge';
export type { Drawn, DrawnPart } from './detail';
export type PackName = PackKind;
// lift: 3 per muscle part, unit vector. drawn: what the GPU gets, the muscles in several pieces
export type Body = Record<PackName, MergedPack> & { lift: Float32Array; drawn: Record<PackName, Drawn[]> };
const ID_BASE: Record<PackName, number> = { muscles: 0, bones: 512, skin: 1000 };

// Fetch, decode and merge the three packs off the main thread, one worker each, and make the geometry to draw from them with a few more; falls
// back to the main thread per step. fine: with extra vertices for round outlines close up.
export async function loadBody(urls: Record<PackName, string>, onProgress: (pack: PackName, fraction: number) => void, fine = true): Promise<Body> {
  const src = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })); const workers: MeshWorker[] = [];
  const start = () => { try { const w = new MeshWorker(src); workers.push(w); return w; } catch (e) { console.warn('Mesh worker unavailable, using the main thread:', e); return null; } };
  const load = async (k: PackName): Promise<{ data: PackData; cloud?: BoneCloud; w: MeshWorker | null }> => {
    let last = -1; const progress = (f: number) => { if (f > last) onProgress(k, last = f); }; // never backwards, also when falling back
    const url = new URL(urls[k], document.baseURI).href, w = start(); // a Blob worker has no usable base URL
    try {
      const m = await w?.ask({ url, shown: urls[k], kind: k, idBase: ID_BASE[k] }, progress);
      if (m && 'pack' in m && m.pack) return { data: m.pack, cloud: m.cloud, w };
    } catch (e) { if (e instanceof LoadError) throw e; console.warn('Mesh worker unavailable, using the main thread:', e); }
    return { data: mergePack(await fetchPack(url, progress, urls[k]), ID_BASE[k]), w: null };
  };
  const failed = (e: unknown) => console.warn('Mesh worker failed, using the main thread:', e);
  const draw = async (k: 'skin' | 'bones', { data, w }: { data: PackData; w: MeshWorker | null }): Promise<Drawn> => {
    try { const m = await w?.ask({ draw: k, fine }); if (m && 'drawn' in m) return m.drawn; } catch (e) { failed(e); }
    return makeDrawn(k, data, { fine });
  };
  try {
    const spare = Array.from({ length: Math.max(0, Math.min(5, (navigator.hardwareConcurrency || 4) - 4)) }, start); // started now, so that they are ready when the packs are
    const loading = { skin: load('skin'), muscles: load('muscles'), bones: load('bones') };
    const skinDrawn = loading.skin.then(x => draw('skin', x)); skinDrawn.catch(() => {}); // reported by loading.skin below
    const [skin, muscles, bones] = await Promise.all([loading.skin, loading.muscles, loading.bones]);
    const c = centroids(muscles.data), cloud = bones.cloud ?? boneCloud(bones.data), helpers = [muscles.w, ...spare].filter(w => w !== null);
    const getLift = async () => { try { const m = await bones.w?.ask({ centroids: c }); if (m && 'lift' in m) return m.lift; } catch { /* computed here */ } return liftDirections(c, boneSamples(bones.data)); };
    const lift = await getLift(), bonesDrawn = draw('bones', bones), given = drape(shared(muscles.data), cloud); // lift takes a millisecond; a worker answers one question at a time
    const n = Math.max(1, helpers.length), ranges = shares(muscles.data, Math.max(6, n)); // at least six pieces, so that no buffer is too large to send to the GPU in one go
    const mine = Array.from({ length: n }, (_, i) => ranges.filter((_r, j) => Math.floor(j * n / ranges.length) === i));
    helpers.forEach((w, i) => { if (i || n === 1) w.tell({ share: given, bones: cloud, ranges: mine[i], fine }); }); // the first one fills the space around the muscles, the others start with their share
    const getRoom = async () => { try { const m = await helpers[0]?.ask({ around: given, bones: cloud }); if (m && 'room' in m) return m.room; } catch (e) { failed(e); } return surroundings('muscles', given, cloud); };
    const room = await getRoom(); if (n > 1) helpers[0].tell({ share: given, bones: cloud, ranges: mine[0], fine });
    const pieces = await Promise.all(mine.map(async (r, i) => {
      try { const m = await helpers[i]?.ask({ room }); if (m && 'pieces' in m) return m.pieces; } catch (e) { failed(e); }
      return r.map(([from, to]) => startDrawn('muscles', given, { bones: cloud, from, to, fine })(room));
    }));
    return { skin: attachViews(skin.data), muscles: attachViews(muscles.data), bones: attachViews(bones.data), lift, drawn: { skin: [await skinDrawn], muscles: pieces.flat(), bones: [await bonesDrawn] } };
  } finally { workers.forEach(w => w.stop()); URL.revokeObjectURL(src); }
}

// Neighbouring parts, about the same number of vertices in each share
function shares({ parts }: PackData, n: number): [from: number, to: number][] {
  const total = parts.reduce((s, p) => s + p.nv, 0), out: [number, number][] = []; let from = 0, sum = 0;
  parts.forEach((p, i) => { sum += p.nv; if (sum >= total * (out.length + 1) / n || i === parts.length - 1) { out.push([from, i + 1]); from = i + 1; } });
  return out;
}

// Request/response wrapper. Rejects with LoadError when the file itself is the problem, any other error means "do it on the main thread".
class MeshWorker {
  private w: Worker;
  constructor(src: string) { this.w = new Worker(src); }
  /** A message without an answer. An error in it comes back as the answer to the next question. */
  tell(m: ToWorker) { this.w.onerror = e => { e.preventDefault(); }; this.w.postMessage(m); }
  ask(m: ToWorker, onProgress?: (f: number) => void): Promise<FromWorker> {
    return new Promise((resolve, reject) => {
      this.w.onmessage = ({ data }: MessageEvent<FromWorker>) => {
        if ('progress' in data) onProgress?.(data.progress);
        else if ('error' in data) reject(data.final ? new LoadError(data.error) : new Error(data.error));
        else resolve(data);
      };
      this.w.onerror = e => { e.preventDefault(); reject(new Error(e.message || 'worker failed to start')); };
      this.w.onmessageerror = () => reject(new Error('worker message could not be read'));
      this.w.postMessage(m);
    });
  }
  stop() { this.w.terminate(); }
}
