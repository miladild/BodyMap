import type { PartMeta } from '../types';

// Fetch + inflate packed part files. No DOM and no three.js: runs in the worker and, as a fallback, on the main thread.
export interface RawPack { meta: PartMeta[]; buf: ArrayBuffer; base: number } // base: byte offset of the payload in buf
export class HttpError extends Error {}

export async function fetchPack(url: string, onProgress: (f: number) => void, shown = url): Promise<RawPack> {
  const res = await fetch(url);
  if (!res.ok) throw new HttpError('HTTP ' + res.status + ' for ' + shown);
  const bytes = await readBody(res, onProgress);
  return new URL(url, 'http://x/').pathname.endsWith('.bin') ? parseBin(bytes) : parseJson(bytes);
}

async function readBody(res: Response, onProgress: (f: number) => void): Promise<Uint8Array<ArrayBuffer>> {
  const total = +(res.headers.get('content-length') || 0);
  if (!res.body || !total) { const all = new Uint8Array(await res.arrayBuffer()); onProgress(1); return all; }
  // content-length is the compressed size when the host compresses in transit, so the buffer may have to grow
  const reader = res.body.getReader(); let all = new Uint8Array(total), got = 0;
  for (;;) {
    const { done, value } = await reader.read(); if (done) break;
    if (got + value.length > all.length) { const grown = new Uint8Array(Math.max(all.length * 2, got + value.length)); grown.set(all.subarray(0, got)); all = grown; }
    all.set(value, got); got += value.length; onProgress(Math.min(1, got / total));
  }
  return all.subarray(0, got);
}

// 'BMPK', uint32 metaLength, meta JSON padded with spaces, payload
function parseBin(all: Uint8Array<ArrayBuffer>): RawPack {
  const view = new DataView(all.buffer, all.byteOffset, all.byteLength);
  if (all.length < 8 || view.getUint32(0, true) !== 0x4b504d42) throw new Error('Not a BMPK mesh pack.');
  const base = 8 + view.getUint32(4, true);
  return { meta: JSON.parse(new TextDecoder().decode(all.subarray(8, base))), buf: all.buffer, base: all.byteOffset + base };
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
