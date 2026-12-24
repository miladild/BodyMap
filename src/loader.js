// Fetch + inflate + decode packed part files
export async function fetchPack(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + url);
  const total = +res.headers.get('content-length') || 0;
  let text;
  if (res.body && total) {
    const reader = res.body.getReader(); const chunks = []; let got = 0;
    for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onProgress && onProgress(got / total); }
    const all = new Uint8Array(got); let o = 0; for (const c of chunks) { all.set(c, o); o += c.length; }
    text = new TextDecoder().decode(all);
  } else { text = await res.text(); onProgress && onProgress(1); }
  const j = JSON.parse(text);
  const bin = Uint8Array.from(atob(j.gz), c => c.charCodeAt(0));
  let raw;
  if (typeof DecompressionStream !== 'undefined') {
    const ds = new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'));
    raw = await new Response(ds).arrayBuffer();
  } else throw new Error('This browser cannot decompress the model data (DecompressionStream missing).');
  return decode(j.meta, raw);
}
function decode(meta, buf) {
  let o = 0; const pad = () => { o = (o + 3) & ~3; };
  return meta.map(m => {
    const n = m.nv, q0 = new Uint16Array(buf, o, n * 3); o += n * 6;
    const q1 = new Uint16Array(buf, o, n * 3); o += n * 6; pad();
    const t = new Uint8Array(buf, o, n); o += n; pad();
    const ao = new Uint8Array(buf, o, n); o += n; pad();
    const idx = m.i32 ? new Uint32Array(buf, o, m.nf * 3) : new Uint16Array(buf, o, m.nf * 3); o += m.nf * 3 * (m.i32 ? 4 : 2); pad();
    const deq = (q, b) => { const p = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = b[k] + q[i * 3 + k] / 65535 * (b[k + 3] - b[k]); return p; };
    return { ...m, pm: deq(q0, m.b), pf: deq(q1, m.bf), t, ao, idx };
  });
}
