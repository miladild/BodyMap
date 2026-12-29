// The phone's search results: the app's own search (src/search/find.ts, findAll) put in the phone's order, with the everyday words of
// search-aliases.json added. Pure: no DOM. The controller calls findHits with the typed text and maps each hit to a row or a view.
import { findAll, isFascia, type Atlas, type Found, type Target } from '../../search/find';
import aliases from './search-aliases.json';
import { lineInfo } from './lines';

export type HitKind = 'muscle' | 'fascia' | 'line' | 'station' | 'nerve' | 'movement' | 'bone' | 'level';
/** name: the app's own name. latin: the quiet second line the atlas gives it (its region, roots, the lines it belongs to); not always Latin. */
export interface Hit { kind: HitKind; id: string; name: string; latin?: string }

// The phone's order: muscles, lines and nerves first; then movements, bones, fascia and root levels. Labels are findAll's group labels.
const ORDER = ['Muscles', 'Fascial lines', 'Stations of the lines', 'Nerves', 'Movements', 'Bones', 'Fascia', 'Root levels'];

/** Lower case, no accents or punctuation, and a plural s taken off each word: "Quads" and "quad" are the same search. */
const norm = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').trim().split(/\s+/).map(w => w.replace(/s$/, '')).filter(Boolean).join(' ');
const ALIAS = new Map(Object.entries(aliases as Record<string, string[]>).map(([word, keys]) => [norm(word), keys] as const));

/** The hit for one found thing. The label says the kind when the target alone does not (fascia and muscles share a target kind). */
function hitOf(label: string, f: Found): Hit {
  const t: Target = f.target;
  switch (t.kind) {
    case 'muscle': return { kind: label === 'Fascia' ? 'fascia' : 'muscle', id: t.id, name: f.text, latin: f.sub };
    case 'map': return { kind: 'line', id: 'map', name: f.text, latin: f.sub };
    case 'line': return { kind: 'line', id: t.id, name: f.text, latin: f.sub };
    // a stop is listed as its line (DESIGN.md section 8: a search of a stop's name finds the line it is on, and the line lists its stops)
    case 'station': { const info = lineInfo(t.id); return { kind: 'line', id: t.id, name: info.name, latin: info.fromTo }; }
    case 'nerve': return { kind: 'nerve', id: t.id, name: f.text, latin: f.sub };
    case 'movement': return { kind: 'movement', id: t.id, name: f.text, latin: f.sub };
    case 'bone': return { kind: 'bone', id: String(t.part.gid), name: f.text, latin: f.sub };
    case 'level': return { kind: 'level', id: t.id, name: f.text, latin: f.sub };
  }
}

/** Everything the atlas finds for the typed text, in the phone's order, the best first inside each kind. Empty for nothing typed. */
export function findHits(q: string, atlas: Atlas): Hit[] {
  const groups = new Map(findAll(q, atlas).map(g => [g.label, g.list] as const));
  const rows = [...atlas.rows], out: Hit[] = [], seen = new Set<string>();
  const add = (x: Hit) => { const k = x.kind + ' ' + x.id; if (!seen.has(k)) { seen.add(k); out.push(x); } };
  // an everyday word that names one muscle or a few: those muscles come first (search-aliases.json)
  for (const key of ALIAS.get(norm(q)) ?? []) for (const r of rows) if (r.key === key && !isFascia(r)) add({ kind: 'muscle', id: r.id, name: r.name, latin: r.region });
  for (const label of ORDER) for (const f of groups.get(label) ?? []) add(hitOf(label, f));
  return out;
}
