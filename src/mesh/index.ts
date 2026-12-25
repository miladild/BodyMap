import workerSource from './mesh.worker.ts?worker';
import { fetchPack, LoadError } from './decode';
import { boneSamples, centroids, liftDirections } from './lift';
import { attachViews, mergePack, type MergedPack, type PackData } from './merge';
import type { FromWorker, ToWorker } from './mesh.worker';

export type { DecodedPart, MergedPack } from './merge';
export type PackName = 'skin' | 'muscles' | 'bones';
export type Body = Record<PackName, MergedPack> & { lift: Float32Array }; // lift: 3 per muscle part, unit vector
const ID_BASE: Record<PackName, number> = { muscles: 0, bones: 512, skin: 1000 };

// Fetch, decode and merge the three packs off the main thread, one worker each; falls back to the main thread per pack.
export async function loadBody(urls: Record<PackName, string>, onProgress: (pack: PackName, fraction: number) => void): Promise<Body> {
  const src = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' })); const workers: MeshWorker[] = [];
  const load = async (k: PackName): Promise<{ data: PackData; w: MeshWorker | null }> => {
    let last = -1; const progress = (f: number) => { if (f > last) onProgress(k, last = f); }; // never backwards, also when falling back
    const url = new URL(urls[k], document.baseURI).href; // a Blob worker has no usable base URL
    try {
      const w = new MeshWorker(src); workers.push(w);
      const m = await w.ask({ url, shown: urls[k], idBase: ID_BASE[k], samples: k === 'bones' }, progress);
      if ('pack' in m) { if (k !== 'bones') w.stop(); return { data: m.pack, w }; }
    } catch (e) { if (e instanceof LoadError) throw e; console.warn('Mesh worker unavailable, using the main thread:', e); }
    return { data: mergePack(await fetchPack(url, progress, urls[k]), ID_BASE[k]), w: null };
  };
  try {
    const [skin, muscles, bones] = await Promise.all([load('skin'), load('muscles'), load('bones')]);
    const c = centroids(muscles.data); let lift: Float32Array | undefined;
    try { const m = await bones.w?.ask({ centroids: c }); if (m && 'lift' in m) lift = m.lift; } catch { /* computed below */ }
    lift ??= liftDirections(c, boneSamples(bones.data));
    return { skin: attachViews(skin.data), muscles: attachViews(muscles.data), bones: attachViews(bones.data), lift };
  } finally { workers.forEach(w => w.stop()); URL.revokeObjectURL(src); }
}

// Request/response wrapper. Rejects with LoadError when the file itself is the problem, any other error means "do it on the main thread".
class MeshWorker {
  private w: Worker;
  constructor(src: string) { this.w = new Worker(src); }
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
