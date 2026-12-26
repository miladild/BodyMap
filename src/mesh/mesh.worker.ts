import { fetchPack, LoadError } from './decode';
import { boneCloud, makeDrawn, startDrawn, surroundings, type BoneCloud, type Drawn, type PackKind, type Room, type Shared } from './detail';
import { boneSamples, liftDirections } from './lift';
import { mergePack, type PackData } from './merge';

// One worker per pack: `url` loads one and hands over a copy, then the bones and the skin get their drawn geometry (`draw`). The muscles need the
// bones for theirs, and take the longest: several workers make a share of them each. `share` starts that, without an answer; meanwhile one worker
// fills the space around the muscles (`around`), which the others need for the rest (`room`). The bones worker also computes the lift directions.
export type ToWorker = { url: string; shown: string; kind: PackKind; idBase: number } | { draw: PackKind; fine: boolean } | { centroids: Float64Array } | { around: Shared; bones: BoneCloud } | { share: Shared; bones: BoneCloud; ranges: [from: number, to: number][]; fine: boolean } | { room: Room };
export type FromWorker = { progress: number } | { pack: PackData; cloud?: BoneCloud } | { drawn: Drawn } | { pieces: Drawn[] } | { room: Room } | { lift: Float32Array } | { error: string; final: boolean };

const scope = self as unknown as { onmessage: (e: MessageEvent<ToWorker>) => void; postMessage(m: FromWorker, transfer?: Transferable[]): void };
const buffers = (...o: (object | undefined)[]) => o.flatMap(x => Object.values(x ?? {}).filter(ArrayBuffer.isView).map(a => a.buffer as ArrayBuffer));
let bones: Float32Array, own: PackData | null = null, started: ((room: Room) => Drawn)[] = [];

scope.onmessage = async ({ data }) => {
  try {
    if ('centroids' in data) { const lift = liftDirections(data.centroids, bones); scope.postMessage({ lift }, [lift.buffer as ArrayBuffer]); return; }
    if ('draw' in data) { if (!own) throw new Error('nothing loaded'); const drawn = makeDrawn(data.draw, own, { fine: data.fine }); own = null; scope.postMessage({ drawn }, buffers(drawn)); return; }
    if ('around' in data) { const room = surroundings('muscles', data.around, data.bones); scope.postMessage({ room }); return; }
    if ('share' in data) { const { share, bones, fine } = data; started = data.ranges.map(([from, to]) => startDrawn('muscles', share, { bones, from, to, fine })); return; }
    if ('room' in data) { const pieces = started.map(f => f(data.room)); if (!pieces.length) throw new Error('nothing started'); started = []; scope.postMessage({ pieces }, buffers(...pieces)); return; }
    let sent = 0; const { kind } = data;
    const raw = await fetchPack(data.url, f => { if (f - sent >= 0.01 || (f === 1 && sent < 1)) { sent = f; scope.postMessage({ progress: f }); } }, data.shown);
    const pack = mergePack(raw, data.idBase);
    if (kind === 'muscles') { scope.postMessage({ pack }, buffers(pack)); return; }
    let cloud: BoneCloud | undefined; if (kind === 'bones') { bones = boneSamples(pack); cloud = boneCloud(pack); }
    own = pack; scope.postMessage({ pack, cloud }, buffers(cloud)); // copied: this worker goes on with its own
  } catch (e) { scope.postMessage({ error: e instanceof Error ? e.message : String(e), final: e instanceof LoadError }); }
};
