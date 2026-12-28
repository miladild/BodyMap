// The search over everything the atlas has: movements, muscles, nerves, fascial lines, fascia and bones. Pure, no DOM. Movements, muscles and nerves
// keep their own search (movement/search.ts, muscle/rows.ts, nerve/model.ts); here their hits get ranks that can be compared, and the rest is matched.
import { ALIASES, distance, tokens } from '../train/index-data';
import { ALSO, levelName, nerveIds, nerveOf, rootsText, searchNerves } from '../nerve/model';
import { findRows, leftPart } from '../muscle/rows';
import type { Line, LineId, Part, Row } from '../types';

export type Target =
  | { kind: 'movement'; id: string }
  | { kind: 'muscle'; id: string } | { kind: 'nerve'; id: string }
  | { kind: 'level'; id: string }                                // nerves and muscles of root levels, as typed
  | { kind: 'map' }                                              // all fascial lines
  | { kind: 'line'; id: LineId }
  | { kind: 'station'; id: LineId; at: number }
  | { kind: 'bone'; part: Part };
export interface Found { target: Target; text: string; sub: string; rank: number; close: boolean; weak?: boolean } // rank: 100 = its name is what was typed; close: only after forgiving a slip; weak: found in the middle of a word
export interface FoundGroup { label: string; list: Found[] }
export interface MovementHit { id: string; name: string; sub: string; score: number; typo: boolean }
export interface Atlas {
  rows: Iterable<Row>; parts: readonly Part[];                   // empty until the model has loaded
  lines: readonly Line[];
  nameOf(key: string): string;
  movements(q: string): MovementHit[];
}

const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
const FILLER = new Set(['the', 'a', 'an', 'of', 'to', 'and', 'on', 'in', 'my', 'nerve', 'muscle', 'bone', 'line', 'part']);
const one = (w: string) => w.length > 3 && /[^sua]s$/.test(w) ? w.slice(0, -1) : w; // "lines", not "soleas"; done to both sides, so "biceps" still finds itself
const usual = (s: string) => words(s).map(w => w.replace(/^peroneus$/, 'fibularis').replace(/^peroneal$/, 'fibular').replace(/^(facias?|fasciitis)$/, 'fascia')); // for older names, and the usual misspelling
const plain = (s: string) => usual(s).map(one);
const typed = (q: string) => { const all = usual(q).map(raw => ({ w: one(raw), raw })), kept = all.filter(x => !FILLER.has(x.w)); return kept.length ? kept : all; };

const slip = (t: string, w: string, raw: string, full: string) => Math.min(distance(t, w), distance(raw, full)); // "soleos" is no plural
/** How well a name fits what was typed, 0 to 100. Every typed word must be in it; with at least half of them it is a close one. */
export function fit(q: string, name: string): { rank: number; close: boolean } {
  const ts = typed(q), ws = plain(name), full = usual(name); let slips = 0, whole = 0, missed = 0; if (!ts.length || ts.map(t => t.w).join('').length < 2) return { rank: 0, close: false };
  const used = new Set<number>();
  for (const { w: t, raw } of ts) {
    let best = 9, at = -1; // the start of a word counts too, but "lats" is not the start of "lateral"
    ws.forEach((w, i) => { if (used.has(i)) return; const c = t === w || t === w + 's' ? 0 : w.startsWith(t) ? raw === t || full[i].startsWith(raw) ? 0.5 : 9 : t[0] === w[0] && t.length > 3 && slip(t, w, raw, full[i]) <= (t.length > 10 ? 3 : t.length > 7 ? 2 : 1) ? slip(t, w, raw, full[i]) : 9; if (c < best) { best = c; at = i; } });
    if (at < 0) { missed++; continue; }
    used.add(at); if (best >= 1) slips += best; if (best !== 0.5) whole++;
  }
  const rest = ws.filter((w, i) => !used.has(i) && !FILLER.has(w)).length;
  if (missed) return missed > ts.length / 2 ? { rank: 0, close: false } : { rank: 38 - Math.min(rest, 5) * 0.5, close: true };
  const rank = (rest ? used.has(0) ? 86 : 80 : 100) - 2 * Math.min(rest, 5) - (whole < ts.length ? 15 + 2 * (ts.length - whole) : 0) - 14 * slips; // a word typed in full counts more than the start of one
  return { rank: Math.max(1, rank), close: slips > 0 };
}
/** Where the typed letters stand in a name, to be marked there: pieces [from, to). Nothing when only another name of it fits. weak: found in the middle of a word. */
export function marks(q: string, name: string, weak = false): [from: number, to: number][] {
  const ws: { w: string; at: number[] }[] = []; let inWord = false; // the words of the name, and where each of their letters stands
  for (let i = 0; i < name.length; i++) {
    if (/['’]/.test(name[i])) continue; const c = words(name[i])[0]; if (!c) { inWord = false; continue; }
    if (!inWord) ws.push({ w: '', at: [] }); inWord = true; const x = ws[ws.length - 1]; x.w += c; x.at.push(i);
  }
  const ts = words(q), whole = ts.join(''), out: [number, number][] = [], cuts = (all: string[]) => { let n = 0; return all.map(w => (n += w.length)); }; if (whole.length < 2) return [];
  ws.forEach((_, k) => { // all of it in one piece, also written apart or together: "pullup" in "Pull-up", but not "legs" in "Leg squat"
    const rest = ws.slice(k), to = rest.flatMap(x => x.at)[whole.length - 1], ends = cuts(rest.map(x => x.w)), breaks = (l: number[]) => l.filter(n => n < whole.length).join();
    if (rest.map(x => x.w).join('').startsWith(whole) && (ends.includes(whole.length) || breaks(ends) === breaks(cuts(ts)))) out.push([rest[0].at[0], to + 1]);
  });
  if (!out.length) for (const t of [...ts].sort((a, b) => +FILLER.has(a) - +FILLER.has(b))) for (const { w, at } of ws) {
    const small = FILLER.has(t) && !ts.every(x => FILLER.has(x)); if (small && !out.length) continue; // "nerve" by itself is not why
    const from = !small && weak && t.length > 2 ? Math.max(0, w.indexOf(t)) : 0;
    const n = small ? w === t ? t.length : 0 : w.startsWith(t, from) ? t.length : one(t) === one(w) || t === w + 's' ? w.length : 0; if (n) out.push([at[from], at[from + n - 1] + 1]);
  }
  return out.sort((a, b) => a[0] - b[0] || b[1] - a[1]).filter(([a, b], i, all) => !all.slice(0, i).some(([c, d]) => a < d && b > c));
}
const better = <T extends { rank: number }>(a: T, b: T) => b.rank > a.rank ? b : a;

/* ---- words for bones that their names in the model do not have ---- */
const NTH = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
const BONE_WORDS: [RegExp, string][] = [
  [/^Clavicle$/, 'collarbone, collar'], [/^Scapula$/, 'shoulder blade'], [/^Humerus$/, 'upper arm'], [/^(Radius|Ulna)$/, 'forearm'], [/^Femur$/, 'thigh'], [/^Patella$/, 'kneecap, knee cap'], [/^Tibia$/, 'shin'], [/^Calcaneus$/, 'heel'],
  [/^Mandible$/, 'jaw, lower jaw'], [/^Maxilla$/, 'upper jaw'], [/^Hip bone$/, 'pelvis, ilium, ischium, pubis'], [/^Sacrum$/, 'pelvis, spine'], [/^(Manubrium|Body of sternum|Xiphoid process)$/, 'sternum, breastbone'],
  [/^(Frontal|Occipital|Parietal|Temporal|Sphenoid) bone$/, 'skull'], [/vertebra$|^(Atlas|Axis)$/, 'spine, vertebral column'], [/^Zygomatic bone$/, 'cheek'], [/^Atlas$/, 'C1, first cervical vertebra'], [/^Axis$/, 'C2, second cervical vertebra'],
];
const vertebra = (n: string) => { const v = /^(\w+) (cervical|thoracic|lumbar) vertebra$/.exec(n); return v && { part: v[2][0].toUpperCase(), at: NTH.indexOf(v[1]) + 1 }; };
/** From the neck down, for bones that fit alike. */
const down = (n: string) => { const v = vertebra(n); return v ? { C: 0, T: 10, L: 30 }[v.part]! + v.at : /^(Atlas|Axis)$/.test(n) ? 0 : 40; };
function boneWords(n: string): string[] {
  const v = vertebra(n), rib = NTH.indexOf(/^(\w+) rib$/.exec(n)?.[1] ?? '') + 1;
  return [...(v ? [v.part + v.at, `${v.part + v.at} vertebra`] : []), ...(rib ? [`rib ${rib}`, `${rib}${['', 'st', 'nd', 'rd'][rib] ?? 'th'} rib`] : []), ...BONE_WORDS.filter(([re]) => re.test(n)).flatMap(([, w]) => w.split(', '))];
}
/** Everyday or older names of fascia. What a name covers only in part is said in the result. */
const FASCIA_WORDS: Record<string, [word: string, note?: string][]> = {
  'Iliotibial tract': [['IT band'], ['ITB'], ['fascia lata', 'thick outer band of the fascia lata']],
  'Thoracolumbar fascia': [['lumbodorsal fascia'], ['lower back fascia']],
};
/** What a part that is not flesh is called: the atlas lists tendons, ligaments and membranes with the fascia. */
const tissue = (name: string) => /tendon|ligament|membrane|retinaculum|aponeurosis/i.exec(name)?.[0].toLowerCase() ?? 'fascia';
export const isFascia = (r: Row) => r.parts.every(p => p.d === 1);

const ORDER = ['Movements', 'Muscles', 'Root levels', 'Nerves', 'Fascial lines', 'Fascia', 'Stations of the lines', 'Bones'];

/** Words that say which kind is meant: the place of that kind in ORDER. */
const SAID: [RegExp, number][] = [[/^muscles?$/, 1], [/^nerves?$/, 3], [/^lines?$/, 4], [/^bones?$/, 7]];

/** Everything that fits, a group for each kind. The group with the best hit comes first, in it the best hit. Closest names only when nothing fits as typed. */
export function findAll(q: string, atlas: Atlas): FoundGroup[] {
  const groups: Found[][] = ORDER.map(() => []), [moves, muscles, levels, nerves, lines, fascia, stations, bones] = groups; if (typed(q).map(t => t.w).join('').length < 2) return [];

  const said = SAID.flatMap(([re, i]) => words(q).some(w => re.test(w)) ? [i] : []), all1 = said.length === 1 && words(q).length === 1 ? said[0] : -1, any = { rank: 60, close: false }; // "nerves" alone: all of them
  for (const m of atlas.movements(q)) moves.push({ target: { kind: 'movement', id: m.id }, text: m.name, sub: m.sub, rank: m.typo ? 0.8 * m.score : m.score, close: m.typo });

  const rows = [...atlas.rows], byName = findRows(rows, q, atlas.nameOf), listed = new Set(byName.hits), group = ALIASES[tokens(q).join('')] ?? ALIASES[tokens(q).join('').replace(/s$/, '')]; // "quads", "rotator cuff"
  for (const r of rows) {
    let f: { rank: number; close: boolean; weak?: boolean } = better(fit(q, r.name), { ...fit(q, atlas.nameOf(r.key)), rank: fit(q, atlas.nameOf(r.key)).rank - 4 });
    for (const p of r.parts) { const x = fit(q, p.n); f = better(f, { ...x, rank: x.rank - 6 }); }
    if (group?.includes(r.key as never)) f = better(f, { rank: 97 - 0.1 * group.indexOf(r.key as never), close: false });
    if (listed.has(r) && !byName.fuzzy && q.trim().length > 2) f = better(f, { rank: 40, close: false, weak: true });
    let note = ''; for (const [w, says] of FASCIA_WORDS[r.name] ?? []) { const x = { ...fit(q, w), rank: fit(q, w).rank - 2 }; if (x.rank > f.rank) { f = x; note = says && typed(q).length === plain(w).length ? says : ''; } }
    if (isFascia(r)) f = better(f, { ...fit(q, 'fascia connective tissue ' + tissue(r.name)), rank: Math.min(60, fit(q, 'fascia connective tissue ' + tissue(r.name)).rank) });
    if (all1 >= 0) f = all1 === 1 && !isFascia(r) ? any : { rank: 0, close: false };
    if (f.rank <= 0) continue;
    if (isFascia(r)) fascia.push({ target: { kind: 'muscle', id: r.id }, text: r.name, sub: note || `${tissue(r.name)} · ${r.region}`, ...f });
    else muscles.push({ target: { kind: 'muscle', id: r.id }, text: r.name, sub: r.region, ...f });
  }

  const about = new Map(rows.map(r => [r.name, { key: r.key as never, group: atlas.nameOf(r.key) }])), n = searchNerves(q, m => about.get(m));
  const nerve = (id: string, sub: string, rank: number, close: boolean) => { if (!nerves.some(x => x.target.kind === 'nerve' && x.target.id === id)) nerves.push({ target: { kind: 'nerve', id }, text: nerveOf(id)!.name, sub, rank, close }); };
  const roots = (id: string) => rootsText(nerveOf(id)!.roots);
  if (all1 === 3) nerveIds().forEach(id => nerve(id, roots(id), any.rank, false));
  if (n.levels.length) {
    if (n.rows.length) levels.push({ target: { kind: 'level', id: q }, text: levelName(q)!, sub: `${n.rows.length} nerve${n.rows.length > 1 ? 's' : ''} and their muscles`, rank: 100, close: false });
    n.rows.forEach((r, i) => nerve(r.id, roots(r.id), 98 - i * 0.1, false));
  } else {
    for (const id of nerveIds()) { const f = better(fit(q, nerveOf(id)!.name), fit(q, ALSO[id] ?? '')); if (f.rank && (f.close || n.nerves.includes(id))) nerve(id, roots(id), f.rank, f.close); }
    n.nerves.forEach(id => nerve(id, roots(id), n.close ? 50 : 70, n.close));
    n.rows.forEach((r, i) => nerve(r.id, `supplies ${r.muscles.length > 2 ? `${r.muscles[0]} and ${r.muscles.length - 1} more` : r.muscles.join(' and ')}`, 45 - i * 0.1, n.close));
  }

  const all = better(fit(q, 'fascia connection map'), better(fit(q, 'fascial lines'), better(fit(q, 'myofascial meridians chains'), fit(q, 'anatomy trains'))));
  if (all.rank) lines.push({ target: { kind: 'map' }, text: 'Fascia connection map', sub: `all ${atlas.lines.length} lines`, ...all });
  for (const l of atlas.lines) {
    const own = words(q).join('') === l.id.toLowerCase() ? { rank: 100, close: false } : fit(q, l.name), f = better(own, { ...all, rank: Math.min(all.rank - 10, 70) });
    if (f.rank > 0) lines.push({ target: { kind: 'line', id: l.id }, text: l.name, sub: `${l.id} · ${l.st.length} stations`, ...f });
    l.st.forEach(([name], at) => { const s = fit(q, name); if (s.rank) stations.push({ target: { kind: 'station', id: l.id, at }, text: name, sub: `station ${at + 1} · ${l.name}`, rank: s.close ? s.rank - 1 : s.rank - 9, close: s.close }); });
  }

  for (const n of [...new Set(atlas.parts.filter(p => p.grp === 'b').map(p => p.n))].sort((a, b) => down(a) - down(b))) {
    let f = all1 === 7 ? any : fit(q, n); for (const w of boneWords(n)) { const x = fit(q, w); f = better(f, { ...x, rank: x.rank - 5 }); }
    const soft = /disk|cartilage/i.exec(n)?.[0].toLowerCase(); if (soft && f.rank < 100) f = { ...f, rank: f.rank - 8 };
    if (f.rank > 0) bones.push({ target: { kind: 'bone', part: leftPart(atlas.parts.filter(p => p.grp === 'b' && p.n === n)) }, text: n, sub: soft ?? 'bone', ...f });
  }

  const own = said.length === 1 ? groups[said[0]] : []; // "ulnar nerve", "back muscles": that kind, and of the others only what is called just that
  if (own.some(x => !x.close)) groups.forEach(g => { if (g !== own) g.splice(0, g.length, ...g.filter(x => !x.close && x.rank >= 90)); });

  const every = groups.flat(), exact = every.some(x => !x.close), best = Math.max(...every.map(x => x.rank)), fits = (x: Found) => exact ? !x.close && !(x.weak && best >= 80) : x.rank > 0.85 * best; // next to a good hit, "depressor" for "press" or a far name only gets in the way
  return groups.map((g, i) => ({ label: ORDER[i], list: g.filter(fits).sort((a, b) => b.rank - a.rank) })).filter(g => g.list.length).sort((a, b) => b.list[0].rank - a.list[0].rank);
}
