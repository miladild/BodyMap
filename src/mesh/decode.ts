import type { PartMeta } from '../types';
import { MAGIC, unpack } from './unpack';

// Fetch + inflate packed part files. No DOM and no three.js: runs in the worker and, as a fallback, on the main thread.
export interface RawPack { meta: PartMeta[]; buf: ArrayBuffer; base: number } // base: byte offset of the payload in buf
export class LoadError extends Error {} // the file is missing or unusable: trying again on the main thread cannot help

export async function fetchPack(url: string, onProgress: (f: number) => void, shown = url): Promise<RawPack> {
  const res = await fetch(url);
  if (!res.ok) throw new LoadError('HTTP ' + res.status + ' for ' + shown);
  const packed = new URL(url, 'http://x/').pathname.endsWith('.bin');
  const bytes = await readBody(res, onProgress, packed ? shown : null);
  return packed ? unpack(bytes) : parseJson(bytes);
}

// packed: name of a binary pack, null for JSON. A binary pack starts with its own length: content-length is the compressed size
// when the host compresses in transit, and is missing when it does so on the fly.
async function readBody(res: Response, onProgress: (f: number) => void, packed: string | null): Promise<Uint8Array<ArrayBuffer>> {
  let total = +(res.headers.get('content-length') || 0), known = packed === null;
  if (!res.body || (known && !total)) { const all = new Uint8Array(await res.arrayBuffer()); if (packed !== null) packLength(all, packed, true); onProgress(1); return all; }
  const reader = res.body.getReader(); let all = new Uint8Array(total || 65536), got = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    if (got + value.length > all.length) all = resize(all, got, Math.max(all.length * 2, got + value.length));
    all.set(value, got); got += value.length;
    if (!known && got >= 8) {
      try { total = packLength(all.subarray(0, got), packed!); } catch (e) { reader.cancel().catch(() => {}); throw e; }
      known = true; if (all.length !== total) all = resize(all, got, Math.max(total, got));
    }
    if (known) onProgress(Math.min(1, got / total));
  }
  all = all.subarray(0, got); if (packed !== null) packLength(all, packed, true);
  return all;
}
function resize(a: Uint8Array<ArrayBuffer>, used: number, size: number) { const b = new Uint8Array(size); b.set(a.subarray(0, used)); return b; }

// Checks the start of a binary pack and returns the length of the whole file
function packLength(b: Uint8Array<ArrayBuffer>, name: string, whole = false): number {
  const magic = String.fromCharCode(...b.subarray(0, 4)), total = b.length < 8 ? 0 : new DataView(b.buffer, b.byteOffset).getUint32(4, true);
  if (/^BMP./.test(magic) && magic !== MAGIC) throw new LoadError(`${name} has mesh format ${magic}, but this version of the app reads ${MAGIC}. Rebuild the mesh packs.`);
  if (magic !== MAGIC) throw new LoadError(`${name} is not a mesh pack.`);
  if (whole && b.length !== total) throw new LoadError(`${name} is incomplete (${b.length} of ${total} bytes).`);
  return total;
}

// { meta, bytes, gz }: gz is the gzipped payload in base64
async function parseJson(all: Uint8Array<ArrayBuffer>): Promise<RawPack> {
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser cannot decompress the model data (DecompressionStream missing).');
  const text = new TextDecoder().decode(all); const at = text.indexOf('"gz":"');
  let meta: PartMeta[], gz: string;
  // gz is normally the last key: cut it out instead of running megabytes of base64 through JSON.parse
  if (at > 0 && text.indexOf('"', at + 6) === text.length - 2 && !text.includes('\\', at)) { gz = text.slice(at + 6, -2); meta = JSON.parse(text.slice(0, at) + '"gz":""}').meta; }
  else ({ meta, gz } = JSON.parse(text));
  const ds = new Blob([fromBase64(gz)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return { meta, buf: await new Response(ds).arrayBuffer(), base: 0 };
}

function fromBase64(s: string): Uint8Array<ArrayBuffer> {
  const native = (Uint8Array as unknown as { fromBase64?: (s: string) => Uint8Array<ArrayBuffer> }).fromBase64;
  if (native) return native.call(Uint8Array, s);
  const b = atob(s), n = b.length, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = b.charCodeAt(i);
  return out;
}
