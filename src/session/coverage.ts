// What a set of movements covers, counted from the atlas's own muscle and line lists. It does not measure volume or
// effort. Pure, no DOM: node checks import it. A mobility exercise stretches its muscles, so they never count as worked.
import type { Exercise, MuscleKey, MusclePart, Pattern } from '../info/schema';
import type { LineId } from '../types';

/** Isolation and Mobility are not movement patterns. */
export const MOVEMENT_PATTERNS: readonly Pattern[] = ['Squat', 'Hinge', 'Lunge', 'Push', 'Pull', 'Core', 'Carry'];
export type MuscleStatus = 'main' | 'assist' | 'stretch' | 'none'; // stretch: only mobility exercises list it
export type LineStatus = 'main' | 'assist' | 'stretch' | 'none';   // main: an exercise names it; assist: two or more worked muscles at its stations
export interface LineCover { status: LineStatus; by: Exercise[]; muscles: MuscleKey[] } // by: the exercises that name it; muscles: the worked ones at its stations
export interface CoverageData {
  exercises: readonly Exercise[];
  lines: readonly { id: LineId }[];
  stations: Readonly<Record<string, readonly (readonly [string, readonly MuscleKey[]])[]>>; // movement/stations.json
  aside?(k: MuscleKey): boolean; // muscles that no suggestion is made for
}
export interface Suggestion { ex: Exercise; main: MuscleKey[]; assist: MuscleKey[] } // what it would add to the set
export interface Coverage {
  chosen: Exercise[];
  muscles: Map<MuscleKey, MuscleStatus>;       // every muscle that any exercise of the atlas lists
  lines: Map<LineId, LineCover>;
  parts: MusclePart[];                         // parts to draw: only of muscles for which every listing names parts
  missing: { pattern: Pattern; suggestions: Suggestion[] }[];
  fill: Suggestion[];                          // other strength exercises that would add the most muscles, one after another
}
const isStretch = (e: Exercise) => e.pattern === 'Mobility';

/** Ids from storage or elsewhere: known ones, each once. */
export function cleanIds(raw: unknown, exercises: readonly Exercise[]): string[] {
  return Array.isArray(raw) ? [...new Set(raw.filter((x): x is string => typeof x === 'string' && exercises.some(e => e.id === x)))] : [];
}

/* ---- a link that carries a set ---- */
export const linkHash = (ids: readonly string[]) => `#session=${ids.join(',')}`;
/** What follows "#session=": the exercises the atlas has, and how many of the other names were left out. */
export function readLink(raw: string, exercises: readonly Exercise[]): { ids: string[]; unknown: number } {
  let text = raw; try { text = decodeURIComponent(raw); } catch { /* a stray "%": read as it is */ }
  const names = [...new Set(text.split(',').filter(Boolean))], ids = cleanIds(names, exercises);
  return { ids, unknown: names.length - ids.length };
}

/** What each station of a line has to do with the set as it is drawn on the figure (asExercise). */
export function stationMarks(ex: Exercise, stations: readonly (readonly [string, readonly MuscleKey[]])[]): ('main' | 'assist' | 'passes')[] {
  return stations.map(([, ms]) => ms.some(k => ex.primary.includes(k)) ? 'main' : ms.some(k => ex.secondary.includes(k)) ? 'assist' : 'passes');
}

export function coverage(ids: readonly string[], data: CoverageData, perPattern = 2, fillCount = 3): Coverage {
  const chosen = cleanIds(ids, data.exercises).map(id => data.exercises.find(e => e.id === id)!);
  const work = chosen.filter(e => !isStretch(e)), stretch = chosen.filter(isStretch);
  const has = (list: Exercise[], pick: (e: Exercise) => readonly string[], k: string) => list.some(e => pick(e).includes(k));
  const all = (e: Exercise) => [...e.primary, ...e.secondary];
  const muscles = new Map<MuscleKey, MuscleStatus>([...new Set(data.exercises.flatMap(all))].map(k =>
    [k, has(work, e => e.primary, k) ? 'main' : has(work, e => e.secondary, k) ? 'assist' : has(stretch, all, k) ? 'stretch' : 'none']));
  const worked = (k: MuscleKey) => muscles.get(k) === 'main' || muscles.get(k) === 'assist';

  const lines = new Map<LineId, LineCover>(data.lines.map(({ id }) => {
    const at = [...new Set((data.stations[id] ?? []).flatMap(s => s[1]).filter(worked))];
    const naming = (list: Exercise[]) => list.filter(e => e.lines.includes(id)), by = naming(work), stretched = naming(stretch);
    const status = by.length ? 'main' : at.length >= 2 ? 'assist' : stretched.length ? 'stretch' : 'none';
    return [id, { status, by: status === 'stretch' ? stretched : by, muscles: at }];
  }));

  const listing = work.length ? work : stretch, whole = new Set<string>(), named = new Set<MusclePart>();
  for (const e of listing) for (const k of all(e)) {
    const mine = (e.parts ?? []).filter(p => p.startsWith(k + '.'));
    if (mine.length) mine.forEach(p => named.add(p)); else whole.add(k);
  }

  const adds = (ex: Exercise, status: (k: MuscleKey) => MuscleStatus): Suggestion => ({
    ex, main: ex.primary.filter(k => status(k) !== 'main'), assist: ex.secondary.filter(k => status(k) === 'none' || status(k) === 'stretch') });
  const counts = (k: MuscleKey) => !data.aside?.(k), worth = (s: Suggestion) => s.main.filter(counts).length * 2 + s.assist.filter(counts).length;
  const best = (a: Suggestion, b: Suggestion) => worth(b) - worth(a) || a.ex.level - b.ex.level || a.ex.name.localeCompare(b.ex.name);
  const now = (k: MuscleKey) => muscles.get(k)!;
  const missing = MOVEMENT_PATTERNS.filter(p => !chosen.some(e => e.pattern === p))
    .map(pattern => ({ pattern, suggestions: data.exercises.filter(e => e.pattern === pattern).map(e => adds(e, now)).sort(best).slice(0, perPattern) }));

  const after = new Map(muscles), fill: Suggestion[] = [];
  const pool = data.exercises.filter(e => !isStretch(e) && !chosen.includes(e) && !missing.some(m => m.suggestions.some(s => s.ex === e)));
  while (fill.length < fillCount) {
    const s = pool.filter(e => !fill.some(x => x.ex === e)).map(e => adds(e, k => after.get(k)!)).sort(best)[0];
    if (!s || !worth(s)) break;
    fill.push(s); s.assist.forEach(k => after.set(k, 'assist')); s.main.forEach(k => after.set(k, 'main'));
  }
  return { chosen, muscles, lines, parts: [...named].filter(p => !whole.has(p.split('.')[0])), missing, fill };
}

/** The set as one exercise, so that the figure and its legend show it like any other. Only mobility: what is stretched. */
export function asExercise(c: Coverage): Exercise | null {
  const only = c.chosen.length > 0 && c.chosen.every(isStretch);
  const of = (s: MuscleStatus) => [...c.muscles].filter(x => x[1] === s).map(x => x[0]);
  const primary = of(only ? 'stretch' : 'main'), secondary = only ? [] : of('assist');
  if (!primary.length && !secondary.length) return null;
  return { id: SESSION_ID, name: 'My session', pattern: only ? 'Mobility' : 'Isolation', equipment: [], level: 1, primary, secondary, parts: c.parts, lines: [], how: [], feel: '', avoid: '' };
}
export const SESSION_ID = 'my-session';
