import { fetchPack, LoadError } from './decode';
import { boneSamples, liftDirections } from './lift';
import { mergePack, type PackData } from './merge';

// One worker per pack. The bones worker stays alive to compute the lift directions once the muscle centroids are known.
export type ToWorker = { url: string; shown: string; idBase: number; samples: boolean } | { centroids: Float64Array };
export type FromWorker = { progress: number } | { pack: PackData } | { lift: Float32Array } | { error: string; final: boolean };

const scope = self as unknown as { onmessage: (e: MessageEvent<ToWorker>) => void; postMessage(m: FromWorker, transfer?: Transferable[]): void };
let bones: Float32Array;

scope.onmessage = async ({ data }) => {
  try {
    if ('centroids' in data) { const lift = liftDirections(data.centroids, bones); scope.postMessage({ lift }, [lift.buffer as ArrayBuffer]); return; }
    let sent = 0;
    const raw = await fetchPack(data.url, f => { if (f - sent >= 0.01 || (f === 1 && sent < 1)) { sent = f; scope.postMessage({ progress: f }); } }, data.shown);
    const pack = mergePack(raw, data.idBase);
    if (data.samples) bones = boneSamples(pack);
    scope.postMessage({ pack }, Object.values(pack).filter(ArrayBuffer.isView).map(a => a.buffer as ArrayBuffer));
  } catch (e) { scope.postMessage({ error: e instanceof Error ? e.message : String(e), final: e instanceof LoadError }); }
};
