// The muscle rows (left and right merged): how they are made, their sides, the search by name and which names tell a layer.
import { depthOf, REGION, rowName } from '../dissect-data';
import type { Part, Row, SideChoice } from '../types';

/** Gives every part its depth, region and row, and fills `ROWS`. */
export function makeRows(ROWS: Map<string, Row>, MUSP: Part[], BONEP: Part[]) {
  // per-part metadata + rows (left/right merged)
  MUSP.forEach(p => {
    p.depth = depthOf(p); p.region = REGION[p.k] || 'Chest & abdomen'; p.row = rowName(p.n);
    const id = p.row.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (!ROWS.has(id)) ROWS.set(id, { id, name: p.row, region: p.region, depth: p.depth, parts: [], key: p.k, size: 0, side: 'B' });
    const r = ROWS.get(id)!; r.parts.push(p); r.depth = Math.min(r.depth, p.depth); r.size += p.r; p.rowRef = r;
  });
  BONEP.forEach(p => { p.depth = 5; p.row = p.n; });
}
/** The names that tell a layer: the well-known ones first, then the biggest. */
export function topNames(rows: Iterable<Row>, depth: number, n: number) {
  const NOTE = ['pectoralis minor', 'serratus anterior', 'rhomboid major', 'internal oblique', 'rectus abdominis', 'gluteus medius', 'soleus', 'transversus abdominis', 'gluteus minimus', 'piriformis', 'adductor magnus', 'iliocostalis lumborum', 'longissimus thoracis', 'tibialis posterior', 'psoas major', 'iliacus', 'diaphragm', 'quadratus lumborum', 'multifidus', 'external intercostal'];
  const rk = (r: Row) => { const i = NOTE.indexOf(r.name.toLowerCase()); return i < 0 ? 99 : i; };
  const rs = [...rows].filter(r => r.depth === depth && r.parts.some(p => p.d !== 1)).sort((a, b) => rk(a) - rk(b) || b.size - a.size);
  return rs.slice(0, n).map(r => r.name.toLowerCase());
}
export function rowParts(r: Row, side: SideChoice) { return r.parts.filter(p => side === 'B' || p.s === side || p.s === 'C'); }
export function sideTxt(side: SideChoice) { return side === 'L' ? 'left side' : side === 'R' ? 'right side' : 'both sides'; }
export function leftPart(ps: Part[]) { return ps.find(p => p.s === 'L') || ps[0]; }
function lev(a: string, b: string) { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
/** Rows whose name, group or a part matches; from four letters on, the closest names when none does. nameOf: display name of a muscle key. */
export function findRows(rows: Iterable<Row>, q: string, nameOf: (k: string) => string): { hits: Row[]; fuzzy: boolean } {
  const all = [...rows];
  q = q.toLowerCase().trim(); if (!q) return { hits: all, fuzzy: false };
  const hits = all.filter(r => r.name.toLowerCase().includes(q) || nameOf(r.key).toLowerCase().includes(q) || r.parts.some(p => p.n.toLowerCase().includes(q)));
  if (hits.length || q.length < 4) return { hits, fuzzy: false };
  const bag = (w: string) => { const m: Record<string, number> = {}; for (const ch of w) m[ch] = (m[ch] || 0) + 1; return m; };
  const sim = (x: string, y: string) => { const A = bag(x), B = bag(y); let c = 0; for (const k in A) c += Math.min(A[k], B[k] || 0); return 2 * c / (x.length + y.length) - 0.25 * lev(x, y) / Math.max(x.length, y.length) + (x[0] === y[0] ? 0.05 : 0); };
  const sc = all.map(r => { const words = r.name.toLowerCase().split(/\s+/).filter(w => w.length > 2); return { r, s: Math.max(sim(q, r.name.toLowerCase().replace(/\s+/g, '')), ...words.map(w => sim(q, w))) }; }).sort((a, b) => b.s - a.s);
  return { hits: sc.filter(x => x.s > 0.45).slice(0, 6).map(x => x.r), fuzzy: true };
}
