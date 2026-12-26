// Which nerve supplies which muscle: lookups and search over nerves-*.json. Pure, no DOM. A muscle is named as in muscle/attachments.json.
import { ALIASES, distance } from '../train/index-data';
import type { MuscleKey, Source } from '../info/schema';

export interface Nerve {
  name: string; roots: string[]; from: string; // from: the nerve it branches off, '' = none
  summary: string; feels: string;              // its course; the skin and joints it feels, '' if none
  sources: string[];
}
export interface Supply { nerves: string[]; roots: string[]; note?: string; sources: string[] }
export interface NerveFile { nerves: Record<string, Nerve>; supply: Record<string, Supply>; sources: Record<string, Source> }
export interface NerveRow { id: string; muscles: string[] } // a nerve and those of the muscles in question that it supplies

let data: NerveFile = { nerves: {}, supply: {}, sources: {} };
const branches = new Map<string, string[]>(), direct = new Map<string, string[]>(); // nerve -> its branches; nerve -> the muscles that name it
const add = (m: Map<string, string[]>, k: string, v: string) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };

/** Takes the data in. Once, before anything below is asked. */
export function useNerves(...files: NerveFile[]) {
  const all = <K extends keyof NerveFile>(k: K): NerveFile[K] => Object.assign({}, ...files.map(f => f[k]));
  data = { nerves: all('nerves'), supply: all('supply'), sources: all('sources') };
  branches.clear(); direct.clear();
  for (const [id, n] of Object.entries(data.nerves)) if (n.from) add(branches, n.from, id);
  for (const [muscle, s] of Object.entries(data.supply)) for (const id of s.nerves) add(direct, id, muscle);
}

/* ---------------- lookups ---------------- */
export const nerveIds = () => Object.keys(data.nerves);
export const nerveOf = (id: string): Nerve | undefined => Object.hasOwn(data.nerves, id) ? data.nerves[id] : undefined; // the id may come from a link
export const supplyOf = (muscle: string): Supply | undefined => data.supply[muscle];
/** Fascia and tendons: the nerve brings feeling, it moves nothing. The data says so at the start of the note. */
export const feelsOnly = (muscle: string) => !!data.supply[muscle]?.note?.startsWith('Feeling only');
export const branchesOf = (id: string): string[] => branches.get(id) ?? [];
/** The muscles that name this nerve itself, not one of its branches. */
export const suppliedBy = (id: string): string[] => direct.get(id) ?? [];
/** The nerve and everything that branches off it, a branch before the next one of the same nerve. */
export function withBranches(id: string, seen = new Set<string>()): string[] {
  if (seen.has(id)) return []; seen.add(id);
  return [id, ...branchesOf(id).flatMap(b => withBranches(b, seen))];
}
export const musclesOf = (id: string): string[] => [...new Set(withBranches(id).flatMap(suppliedBy))];
/** The nerve, what it branches off, and so on: up to the spinal cord, or to where a cranial nerve begins. */
export function pathToCord(id: string): string[] {
  const path: string[] = [];
  for (let at = id; data.nerves[at] && !path.includes(at); at = data.nerves[at].from) path.push(at);
  return path;
}
/** The nerves of these muscles, in the order of the muscles, each with the ones it supplies. */
export function nervesForMuscles(names: readonly string[]): NerveRow[] {
  const rows = new Map<string, string[]>();
  for (const m of new Set(names)) for (const id of data.supply[m]?.nerves ?? []) if (data.nerves[id]) add(rows, id, m);
  return [...rows].map(([id, muscles]) => ({ id, muscles }));
}
export const nerveSources = (ids: readonly string[]): Source[] => [...new Set(ids)].map(id => data.sources[id]).filter(s => s?.title && /^https:\/\//.test(s.url));

export const isCord = (id: string) => id.startsWith('spinal-cord');
// not the accessory nerve: the part that supplies muscles comes from the upper spinal cord
const CRANIAL = new Set(['facial', 'mandibular', 'hypoglossal', 'glossopharyngeal', 'vagus']);
export const isCranial = (id: string) => CRANIAL.has(id);

/** The sections of the list. */
export const GROUPS: [title: string, ids: string[]][] = [
  ['Spinal cord', 'spinal-cord-cervical spinal-cord-thoracolumbar'],
  ['Head and throat', 'facial mandibular glossopharyngeal vagus accessory hypoglossal'],
  ['Neck and diaphragm', 'cervical-plexus ansa-cervicalis phrenic cervical-dorsal-rami'],
  ['Shoulder and arm', 'brachial-plexus dorsal-scapular long-thoracic suprascapular subclavian-nerve lateral-pectoral medial-pectoral upper-subscapular thoracodorsal lower-subscapular axillary musculocutaneous radial posterior-interosseous median anterior-interosseous ulnar'],
  ['Trunk', 'intercostal subcostal iliohypogastric ilioinguinal thoracolumbar-dorsal-rami'],
  ['Hip and front of the thigh', 'lumbar-plexus genitofemoral femoral saphenous obturator'],
  ['Buttock, pelvis and back of the thigh', 'sacral-plexus superior-gluteal inferior-gluteal nerve-to-piriformis nerve-to-obturator-internus nerve-to-quadratus-femoris pudendal sciatic'],
  ['Lower leg and foot', 'tibial medial-plantar lateral-plantar sural common-fibular deep-fibular superficial-fibular'],
].map(([title, ids]) => [title, ids.split(' ')]);
/** Other names in use, where the name itself does not give them. */
export const ALSO: Record<string, string> = { thoracodorsal: 'middle subscapular nerve', 'anterior-interosseous': 'AIN', 'posterior-interosseous': 'PIN' };
const FIND: Record<string, string> = { mandibular: 'cranial 5', facial: 'cranial 7', glossopharyngeal: 'cranial 9', vagus: 'cranial 10', accessory: 'cranial 11', hypoglossal: 'cranial 12' }; // more words for the search

/* ---------------- root levels ---------------- */
const LEVELS = ([['C', 8], ['T', 12], ['L', 5], ['S', 5]] as const).flatMap(([part, n]) => Array.from({ length: n }, (_, i) => `${part}${i + 1}`));
export const noLevel = (level: string) => `There is no root level ${level}. They run from C1 to C8, T1 to T12, L1 to L5 and S1 to S5.`;
export const isLevel = (root: string) => LEVELS.includes(root);
/** Levels that at least one nerve or muscle names, from the neck down. */
export function levelsUsed(): string[] { const used = new Set([...Object.values(data.nerves), ...Object.values(data.supply)].flatMap(x => x.roots)); return LEVELS.filter(l => used.has(l)); }
/** "C5–C7, T1": three or more in a row become a range. to: the word between its ends. */
export function rootsText(roots: readonly string[], to = '–'): string {
  const known = LEVELS.filter(l => roots.includes(l)), out: string[] = [];
  for (let i = 0; i < known.length;) {
    let j = i; while (j + 1 < known.length && LEVELS.indexOf(known[j + 1]) === LEVELS.indexOf(known[j]) + 1) j++;
    if (j - i > 1) out.push(known[i] + to + known[j]); else out.push(...known.slice(i, j + 1));
    i = j + 1;
  }
  return [...out, ...roots.filter(r => !isLevel(r))].join(', ');
}

/* ---------------- search ---------------- */
export interface NerveHits {
  levels: string[];     // the query names root levels: rows holds the nerves that carry all of them
  badLevel: string;     // a level the body does not have, such as C9
  nerves: string[];     // nerves whose name matches
  rows: NerveRow[];     // nerves of the matching muscles
  close: boolean;       // nothing matched as typed: these are the closest names
}
const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const FILLER = new Set(['nerve', 'nerves', 'the', 'of', 'to', 'and', 'root', 'roots', 'level', 'muscle', 'muscles']);

/** "Root level C6" for "C6", "Root level C5 and C6" for "C5-C6" or "c5 c6"; undefined when it names no level, or one that no nerve carries. */
export function levelName(q: string): string | undefined { const f = searchNerves(q, () => undefined); return f.levels.length && f.rows.length ? `Root level ${f.levels.join(' and ')}` : undefined; }
/** about: the group a muscle of the model belongs to, for names such as "quads"; undefined until the model has loaded. */
export function searchNerves(q: string, about: (muscle: string) => { key: MuscleKey; group: string } | undefined): NerveHits {
  const none: NerveHits = { levels: [], badLevel: '', nerves: [], rows: [], close: false }, typed = words(q).filter(w => !FILLER.has(w)); if (!typed.length) return none;
  const levels = typed.map(w => /^(c|t|th|l|s)(\d{1,2})$/.exec(w)).map(m => m && m[1][0].toUpperCase() + +m[2]).filter(l => l !== null);
  if (levels.length === typed.length) {
    const bad = levels.find(l => !isLevel(l)); if (bad) return { ...none, levels, badLevel: bad };
    const has = (roots: readonly string[]) => levels.every(l => roots.includes(l));
    return { ...none, levels, rows: nerveIds().filter(id => has(data.nerves[id].roots)).map(id => ({ id, muscles: suppliedBy(id).filter(m => has(data.supply[m].roots)) })) }; // the nerve must carry it too: a muscle with two nerves names the levels of both
  }
  const ts = typed.map(w => w.startsWith('perone') ? 'fibular' : w); // peroneal nerve, peroneus longus: the older names
  const keys = ALIASES[ts.join('')] ?? ALIASES[ts.join('').replace(/s$/, '')]; // "quads", "chest", "rotator cuff"
  const look = (fits: (typed: string, word: string) => boolean) => {
    const all = (text: string) => { const ws = words(text); return ts.every(t => ws.some(w => fits(t, w))); };
    const muscles = Object.keys(data.supply).filter(m => { const a = about(m); return all(m) || !!a && (all(a.group) || !!keys?.includes(a.key)); });
    return { nerves: nerveIds().filter(id => all(`${data.nerves[id].name} ${ALSO[id] ?? ''} ${FIND[id] ?? ''}`)), rows: nervesForMuscles(muscles) };
  };
  const hits = look((t, w) => w.startsWith(t)); if (hits.nerves.length || hits.rows.length) return { ...none, ...hits };
  return { ...none, ...look((t, w) => w.startsWith(t) || t.length > 3 && distance(t, w) <= (t.length > 7 ? 2 : 1)), close: true };
}
