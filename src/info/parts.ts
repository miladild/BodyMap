// Parts of big muscles that the model holds as meshes of their own. An exercise may name the ones that work (`parts` in
// exercises.json); the rest of that muscle is then drawn faintly. Node checks can import this file: keep it free of the DOM.
import type { Exercise, MuscleKey, MusclePart } from './schema';

export const PARTS: Record<MusclePart, [key: MuscleKey, mesh: string, word: string]> = {
  'deltoid.front': ['deltoid', 'clavicular', 'front'], 'deltoid.side': ['deltoid', 'acromial', 'side'], 'deltoid.rear': ['deltoid', 'spinal', 'rear'],
  'trapezius.upper': ['trapezius', 'descending', 'upper'], 'trapezius.middle': ['trapezius', 'transverse', 'middle'], 'trapezius.lower': ['trapezius', 'ascending', 'lower'],
  'pecMajor.upper': ['pecMajor', 'clavicular', 'upper'], 'pecMajor.middle': ['pecMajor', 'sternocostal', 'middle'], 'pecMajor.lower': ['pecMajor', 'abdominal', 'lower'],
};
export const PARTS_NOTE = 'Where a part is named, the rest of that muscle is shown faintly. It still helps: the parts do not work separately.';
type Mesh = { k: string; n: string };
const ALL = Object.keys(PARTS) as MusclePart[];

/** The part a mesh is, if its muscle is one of those above. */
export const partOf = (p: Mesh): MusclePart | undefined => ALL.find(id => PARTS[id][0] === p.k && p.n.includes(`(${PARTS[id][1]} part)`));

/** True when other parts of this muscle are named as the working ones, and this one is not. */
export function rests(chosen: ReadonlySet<string>, p: Mesh): boolean {
  const id = partOf(p); return !!id && !chosen.has(id) && ALL.some(q => PARTS[q][0] === p.k && chosen.has(q));
}

/** "Deltoid (front, side)"; the plain name when no part of the muscle is named. */
export function withParts(name: string, key: MuscleKey, chosen: ReadonlySet<string>): string {
  const words = ALL.filter(id => PARTS[id][0] === key && chosen.has(id)).map(id => PARTS[id][2]);
  return words.length ? `${name} (${words.join(', ')})` : name;
}

/** Where the choice of parts comes from: a study listed with the exercise measured them, or not. */
export function partsBasis(ex: Exercise, nameOf: (key: MuscleKey) => string): string {
  if (!ex.parts?.length) return '';
  const chosen = new Set<string>(ex.partsStudied), keys = [...new Set(ex.partsStudied?.map(id => PARTS[id][0]))];
  if (keys.length) return `Measured in a study below: ${keys.map(k => withParts(nameOf(k), k, chosen)).join(', ')}. Any other part named follows general anatomy knowledge.`;
  return ex.sources?.length ? 'Which part works follows general anatomy knowledge; no study below measured it, as far as the abstracts tell.' : 'Which part works follows general anatomy knowledge.';
}
