// Lookups over the training and anatomy reference data in src/info. Pure functions: no DOM and no three.js, so node can run them.
import type { LineId } from '../types';
import type { Equipment, Exercise, LineTraining, MuscleInfo, MuscleKey, Pattern, Source } from '../info/schema';

export const PATTERNS: Pattern[] = ['Squat', 'Hinge', 'Lunge', 'Push', 'Pull', 'Core', 'Carry', 'Isolation', 'Mobility'];
export const EQUIPMENT: Equipment[] = ['Bodyweight', 'Dumbbell', 'Barbell', 'Kettlebell', 'Cable', 'Machine', 'Band', 'Bench', 'Pull-up bar', 'Ball'];
export const LEVELS: Record<Exercise['level'], string> = { 1: 'Beginner', 2: 'Intermediate', 3: 'Advanced' };

export interface TrainData {
  muscles: Record<MuscleKey, MuscleInfo>; exercises: Exercise[];
  lines: Partial<Record<LineId, LineTraining>>; sources: Record<string, Source>;
}
export interface Names { name(key: MuscleKey): string; region(key: MuscleKey): string }
interface Doc { ex: Exercise; order: number; name: string[]; tags: string[]; primary: Target[]; secondary: Target[] }
interface Target { key: MuscleKey; label: string; words: string[]; region: string[] }
export interface TrainIndex { data: TrainData; byId: Map<string, Exercise>; byMuscle: Map<MuscleKey, Trainers>; docs: Doc[]; vocab: string[] }
export interface Trainers { primary: Exercise[]; secondary: Exercise[]; stretch: Exercise[]; alsoStretch: Exercise[] } // mobility work never counts as training a muscle
// In mobility entries `primary` is what is mainly lengthened, not what works.
export const isStretch = (ex: Exercise) => ex.pattern === 'Mobility';
export const roles = (ex: Exercise): [main: string, other: string] => isStretch(ex) ? ['stretched', 'also stretched'] : ['main', 'assists'];
export interface Hit { ex: Exercise; score: number; why: string } // why: the muscle that matched, '' when the name itself did
export interface Query { q?: string; pattern?: string; equipment?: string }

// Everyday words that are no muscle name. Phrases are written without spaces, see tokens().
const A = (ks: string) => ks.split(' ');
export const ALIASES: Record<string, MuscleKey[]> = {
  quad: A('rectusFem vastLat vastMed vastInt'), hamstring: A('bicepsFem semitend semimem'), ham: A('bicepsFem semitend semimem'),
  glute: A('gluteMax gluteMed gluteMin'), butt: A('gluteMax gluteMed gluteMin'), buttock: A('gluteMax gluteMed gluteMin'), hip: A('gluteMax gluteMed gluteMin tfl psoas iliacus piriformis deepRotators'),
  hipflexor: A('psoas iliacus rectusFem tfl sartorius'), iliopsoas: A('psoas iliacus'), adductor: A('adductorLongus adductorBrevis adductorMagnus gracilis pectineus'), groin: A('adductorLongus adductorBrevis adductorMagnus gracilis pectineus'), innerthigh: A('adductorLongus adductorBrevis adductorMagnus gracilis pectineus'),
  leg: A('rectusFem vastLat vastMed vastInt bicepsFem semitend semimem gluteMax gastrocnemius soleus'), calf: A('gastrocnemius soleus'), calve: A('gastrocnemius soleus'), shin: A('tibAnt extDigLong ehl'), foot: A('footIntrinsic shortToeFlexors abductorHallucis plantarFascia tibPost'), feet: A('footIntrinsic shortToeFlexors abductorHallucis plantarFascia tibPost'), ankle: A('tibAnt fibularis tibPost soleus gastrocnemius'),
  ab: A('rectusAbd extOblique intOblique transAbd'), core: A('rectusAbd extOblique intOblique transAbd multifidus diaphragm quadLumb'), oblique: A('extOblique intOblique'), waist: A('extOblique intOblique quadLumb'),
  chest: A('pecMajor pecMinor'), pec: A('pecMajor pecMinor'), back: A('lat trapezius rhomboids erector multifidus teresMajor'), upperback: A('trapezius rhomboids lat teresMajor'), lowerback: A('erector multifidus quadLumb'), spine: A('erector multifidus semispinalis'), lat: A('lat'), trap: A('trapezius'), ql: A('quadLumb'),
  shoulder: A('deltoid supraspinatus infraspinatus teresMinor subscapularis'), delt: A('deltoid'), rotatorcuff: A('supraspinatus infraspinatus teresMinor subscapularis'),
  arm: A('biceps brachialis triceps'), upperarm: A('biceps brachialis triceps'), tricep: A('triceps'), bicep: A('biceps'), forearm: A('wristExtensors brachioradialis extDigitorum fcr fcu fds fdp palmaris'), grip: A('fds fdp fpl'), wrist: A('wristExtensors fcr fcu palmaris extDigitorum'), hand: A('thenar hypothenar handIntrinsic'),
  neck: A('scm scalenes longusColli longusCapitis splenius semispinalis suboccipitals levator'), itband: A('itb tfl gluteMed'), pelvicfloor: A('pelvicFloor'), breathing: A('diaphragm intercostals'),
};
const PHRASES: [RegExp, string][] = Object.entries({ 'hip flexor': 'hipflexor', 'inner thigh': 'innerthigh', 'rotator cuff': 'rotatorcuff', 'upper back': 'upperback', 'lower back': 'lowerback', 'low back': 'lowerback', 'upper arm': 'upperarm', 'it band': 'itband', 'pelvic floor': 'pelvicfloor' })
  .map(([k, v]) => [new RegExp(`\\b${k}`, 'g'), v]);

const words = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const singular = (w: string) => w.length > 2 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w;
export function tokens(q: string): string[] { let s = words(q).join(' '); for (const [re, to] of PHRASES) s = s.replace(re, to); return s.split(' ').filter(w => w && !['the', 'and', 'for', 'of', 'muscle', 'muscles', 'exercise', 'exercises'].includes(w)); }

export function buildIndex(data: TrainData, names: Names): TrainIndex {
  const byId = new Map<string, Exercise>(), byMuscle = new Map<MuscleKey, Trainers>(), vocab = new Set<string>(Object.keys(ALIASES));
  const target = (key: MuscleKey): Target => { const label = names.name(key); return { key, label, words: words(label), region: words(names.region(key)) }; };
  const sorted = [...data.exercises].sort((a, b) => PATTERNS.indexOf(a.pattern) - PATTERNS.indexOf(b.pattern) || a.level - b.level || a.name.localeCompare(b.name));
  const docs = sorted.map((ex, order): Doc => {
    byId.set(ex.id, ex);
    (['primary', 'secondary'] as const).forEach(role => ex[role].forEach(k => {
      let t = byMuscle.get(k); if (!t) byMuscle.set(k, t = { primary: [], secondary: [], stretch: [], alsoStretch: [] });
      if (!Object.values(t).some(l => l.includes(ex))) t[isStretch(ex) ? role === 'primary' ? 'stretch' : 'alsoStretch' : role].push(ex);
    }));
    const d = { ex, order, name: words(ex.name), tags: [ex.pattern, ...ex.equipment].flatMap(words), primary: ex.primary.map(target), secondary: ex.secondary.map(target) };
    [d.name, d.tags, ...[...d.primary, ...d.secondary].flatMap(t => [t.words, t.region])].forEach(ws => ws.forEach(w => { if (w.length > 3) vocab.add(w); }));
    return d;
  });
  return { data, byId, byMuscle, docs, vocab: [...vocab] };
}

export function exercisesFor(ix: TrainIndex, key: MuscleKey): Trainers { return ix.byMuscle.get(key) || { primary: [], secondary: [], stretch: [], alsoStretch: [] }; }
export function exercisesOnLine(ix: TrainIndex, id: LineId): Exercise[] { return ix.docs.filter(d => d.ex.lines.includes(id)).map(d => d.ex); }

// Best place where one search word fits an exercise: name, then main muscles, then assisting ones, then tags and regions.
// Short everyday words ('abs', 'lat') must match a whole word, or they would find 'abduction' and 'lateral'.
function rate(d: Doc, w: string): { score: number; why: string } {
  const s = singular(w), alias = ALIASES[w] || ALIASES[s]; let score = 0, why = '';
  const whole = (ws: string[]) => ws.some(x => singular(x) === s), starts = (ws: string[]) => alias && s.length < 4 ? whole(ws) : ws.some(x => x.startsWith(s)); const take = (n: number, y: string) => { if (n > score) { score = n; why = y; } };
  if (starts(d.name)) take(whole(d.name) ? 100 : 80, '');
  for (const [ts, n] of [[d.primary, 70], [d.secondary, 30]] as const) ts.forEach((t, i) => {
    if (alias ? alias.includes(t.key) : starts(t.words)) take(n - Math.min(i, 5), t.label);
    else if (alias ? whole(t.words) : starts(t.region)) take(n / 2 - Math.min(i, 5), t.label); // 'biceps' also finds biceps femoris, but later
  });
  if (starts(d.tags)) take(40, '');
  return { score, why };
}
function run(ix: TrainIndex, ts: string[], f: Query): Hit[] {
  const hits: (Hit & { order: number })[] = [];
  for (const d of ix.docs) {
    if (f.pattern && d.ex.pattern !== f.pattern || f.equipment && !d.ex.equipment.includes(f.equipment as Equipment)) continue;
    const rs = ts.map(t => rate(d, t)); if (rs.some(r => !r.score)) continue;
    hits.push({ ex: d.ex, score: rs.reduce((a, r) => a + r.score, 0), why: rs.find(r => r.why)?.why || '', order: d.order });
  }
  return hits.sort((a, b) => b.score - a.score || a.order - b.order);
}
// All words must match. Without any match in the whole list the words are corrected to the nearest known ones (used: the corrected query).
export function search(ix: TrainIndex, f: Query): { hits: Hit[]; used: string } {
  const ts = tokens(f.q || ''), hits = run(ix, ts, f);
  if (hits.length || !ts.length || run(ix, ts, {}).length) return { hits, used: '' };
  const fixed = ts.map(t => nearest(t, ix.vocab)); if (fixed.join() === ts.join()) return { hits, used: '' };
  const again = run(ix, fixed, f); return { hits: again, used: again.length ? fixed.join(' ') : '' };
}
function nearest(w: string, vocab: string[]): string {
  if (w.length < 4 || vocab.some(v => v.startsWith(singular(w)))) return w;
  let best = w, bd = w.length > 7 ? 3 : w.length > 5 ? 2 : 1;
  for (const v of vocab) if (Math.abs(v.length - w.length) <= bd) { const d = distance(w, v); if (d < bd || (d === bd && best === w)) { best = v; bd = d; } }
  return best;
}
export function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length];
}

export function sourcesOf(data: TrainData, ids?: string[]): Source[] {
  return (ids ? ids.map(id => data.sources[id]) : Object.values(data.sources)).filter(s => s && s.title && /^https:\/\//.test(s.url));
}
export function sourcesUsed(data: TrainData): Source[] { // cited anywhere, once each, by title
  const cited = [...Object.values(data.muscles), ...Object.values(data.lines), ...data.exercises];
  const ids = new Set(cited.flatMap(x => x.sources || []));
  return sourcesOf(data, [...ids]).sort((a, b) => a.title.localeCompare(b.title));
}

// Every key and id must exist. Returns one line per problem.
export function validate(data: TrainData, muscleKeys: Iterable<string>, lineIds: Iterable<string>): string[] {
  const keys = new Set(muscleKeys), lines = new Set(lineIds), ids = new Set<string>(), out: string[] = [];
  const text = (at: string, o: object, fields: string[]) => fields.forEach(f => { if (!String((o as Record<string, unknown>)[f] ?? '').trim()) out.push(`${at}: ${f} is empty`); });
  const refs = (at: string, l?: string[]) => (l || []).forEach(s => { if (!data.sources[s]) out.push(`${at}: unknown source ${s}`); });
  data.exercises.forEach(e => {
    const at = `exercise ${e.id}`;
    if (ids.has(e.id)) out.push(`${at}: id used twice`); ids.add(e.id);
    text(at, e, ['id', 'name', 'feel', 'avoid']);
    if (!PATTERNS.includes(e.pattern)) out.push(`${at}: unknown pattern ${e.pattern}`);
    if (!LEVELS[e.level]) out.push(`${at}: unknown level ${e.level}`);
    if (!e.equipment.length) out.push(`${at}: no equipment`);
    e.equipment.forEach(q => { if (!EQUIPMENT.includes(q)) out.push(`${at}: unknown equipment ${q}`); });
    if (!e.primary.length) out.push(`${at}: no primary muscle`);
    if (!e.how.length) out.push(`${at}: no steps`);
    const seen = new Set<string>(); [...e.primary, ...e.secondary].forEach(k => { if (!keys.has(k)) out.push(`${at}: unknown muscle ${k}`); if (seen.has(k)) out.push(`${at}: muscle ${k} listed twice`); seen.add(k); });
    e.lines.forEach(l => { if (!lines.has(l)) out.push(`${at}: unknown line ${l}`); });
    refs(at, e.sources);
  });
  for (const [k, m] of Object.entries(data.muscles)) { if (!keys.has(k)) out.push(`muscle ${k}: not in the model`); text(`muscle ${k}`, m, ['origin', 'insertion', 'daily', 'fascia']); if (!m.actions?.length) out.push(`muscle ${k}: no actions`); refs(`muscle ${k}`, m.sources); }
  for (const [k, l] of Object.entries(data.lines)) {
    if (!lines.has(k)) out.push(`line ${k}: unknown line`); text(`line ${k}`, l!, ['idea', 'evidence']); refs(`line ${k}`, l!.sources);
    [...l!.load, ...l!.lengthen].forEach(id => { if (!ids.has(id)) out.push(`line ${k}: unknown exercise ${id}`); });
  }
  for (const [k, s] of Object.entries(data.sources)) if (!s.title || !/^https:\/\//.test(s.url)) out.push(`source ${k}: title or https url missing`);
  for (const [w, ks] of Object.entries(ALIASES)) ks.forEach(k => { if (!keys.has(k)) out.push(`search word ${w}: unknown muscle ${k}`); });
  return out;
}
// Textbooks are only further reading: the texts were not checked against them, so they must not look like the source of a claim.
export function sourceGroups(list: Source[]): [title: string, items: Source[]][] {
  return ([['Studies and references', list.filter(s => !s.book)], ['Further reading', list.filter(s => s.book)]] as [string, Source[]][]).filter(g => g[1].length);
}
/** Shown over the studies of an exercise: they were picked for it, they did not all test it. */
export const STUDIES_NOTE = 'Chosen from their abstracts. They look at the main muscles or at the movement, sometimes in another form of it or in patients, and not at every step above.';
/** The rest of a study's line, after its citation: a reader must see what was studied without opening it. */
export const studied = (s: Source) => ': ' + s.title + (s.tested ? `. Tested: ${s.tested}.` : '');
// 'Neumann 2017' for a source link; the full reference goes into its tooltip.
export function citation(s: Source): string {
  const who = /^([\p{L}'’ -]+?) \p{Lu}{1,3}(?=[,.;:]| )/u.exec(s.ref)?.[1], year = /\b(?:19|20)\d\d\b/.exec(s.ref)?.[0];
  return who ? who + (year ? ' ' + year : '') : s.title;
}
/** The same for a list: two studies of one author and year become 2017a and 2017b, as in a printed list. */
export function citations(list: Source[]): string[] {
  const all = list.map(citation);
  return all.map((c, i) => all.indexOf(c) === all.lastIndexOf(c) ? c : c + 'abcdefgh'[all.slice(0, i).filter(x => x === c).length]);
}
