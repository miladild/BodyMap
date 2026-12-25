// Two exercises side by side: which muscles, joint actions and lines are in one, the other or both. Pure, no DOM.
// It only sorts the atlas's own lists; it says nothing about which exercise is harder, better or works a muscle more.
import { ACTIONS, type ActionEntry } from './actions';
import type { Role } from './analyse';
import { PARTS } from '../info/parts';
import type { Exercise, MuscleKey, MusclePart } from '../info/schema';
import type { LineId } from '../types';

export const COMPARE_NOTE = 'This compares the atlas’s muscle lists. It does not measure which exercise is harder or better, or which works a muscle more.';

export interface Split { main: MuscleKey[]; assist: MuscleKey[] }
export interface Shared { key: MuscleKey; a: Role; b: Role }
export interface JointSide { action: string; holds: boolean }
export interface JointDiff { joint: string; muscles: MuscleKey[]; a: JointSide[]; b: JointSide[] } // [] = not listed for that exercise
export interface Comparison {
  aOnly: Split; bOnly: Split; both: Shared[];          // both: main in both first, then main in one, then assisting in both
  jointsDiffer: JointDiff[]; jointsSame: string[];     // joint names
  lines: { aOnly: LineId[]; both: LineId[]; bOnly: LineId[] };
  parts: MusclePart[];                                  // parts to show on the figure: none for a muscle one side lists whole
  partsOf: { a: MusclePart[]; b: MusclePart[] };        // those of them that only one side names
}

const roleOf = (ex: Exercise, k: MuscleKey): Role | null => ex.primary.includes(k) ? 'main' : ex.secondary.includes(k) ? 'assist' : null;

function byJoint(id: string): Map<string, ActionEntry[]> {
  const out = new Map<string, ActionEntry[]>();
  for (const e of ACTIONS[id] ?? []) out.set(e.joint, [...(out.get(e.joint) ?? []), e]);
  return out;
}
/** Alike: moving or held in both, and the same named movements. Where the data names none, only the same sentence counts as alike. */
function alike(a: ActionEntry[], b: ActionEntry[]): boolean {
  return [false, true].every((holds) => {
    const x = a.filter((e) => e.holds === holds), y = b.filter((e) => e.holds === holds);
    if (!x.length || !y.length) return !x.length && !y.length;
    if (holds) return true;
    const named = (l: ActionEntry[]) => l.every((e) => e.move) ? [...new Set(l.flatMap((e) => e.move!))].sort().join() : null;
    const m = named(x), n = named(y), text = (l: ActionEntry[]) => l.map((e) => e.action).sort().join('|');
    return m !== null && n !== null ? m === n : text(x) === text(y);
  });
}

/** The parts of muscles to show: the named ones of both, unless one side lists that muscle without naming a part. */
function partsShown(a: Exercise, b: Exercise): MusclePart[] {
  const named = [a, b].flatMap((x) => x.parts ?? []), whole = (x: Exercise, k: MuscleKey) => !!roleOf(x, k) && !(x.parts ?? []).some((p) => PARTS[p][0] === k);
  return [...new Set(named)].filter((p) => !whole(a, PARTS[p][0]) && !whole(b, PARTS[p][0]));
}

export function compareMovements(a: Exercise, b: Exercise, linesA: readonly LineId[], linesB: readonly LineId[]): Comparison {
  const only = (x: Exercise, y: Exercise): Split => ({ main: x.primary.filter((k) => !roleOf(y, k)), assist: x.secondary.filter((k) => !roleOf(y, k) && !x.primary.includes(k)) });
  const rank = (s: Shared) => (s.a === 'main' ? 0 : 1) + (s.b === 'main' ? 0 : 1);
  const both = [...new Set([...a.primary, ...a.secondary])].filter((k) => roleOf(b, k)).map((key) => ({ key, a: roleOf(a, key)!, b: roleOf(b, key)! })).sort((x, y) => rank(x) - rank(y));

  const ja = byJoint(a.id), jb = byJoint(b.id), jointsDiffer: JointDiff[] = [], jointsSame: string[] = [];
  const side = (l: ActionEntry[]): JointSide[] => l.map((e) => ({ action: e.action, holds: e.holds }));
  for (const joint of new Set([...ja.keys(), ...jb.keys()])) {
    const x = ja.get(joint) ?? [], y = jb.get(joint) ?? [];
    if (alike(x, y)) jointsSame.push(joint);
    else jointsDiffer.push({ joint, muscles: [...new Set([...x, ...y].flatMap((e) => e.muscles))], a: side(x), b: side(y) });
  }
  const parts = partsShown(a, b), alone = (x: Exercise, y: Exercise) => parts.filter((p) => x.parts?.includes(p) && !y.parts?.includes(p));
  return {
    aOnly: only(a, b), bOnly: only(b, a), both, jointsDiffer, jointsSame, parts, partsOf: { a: alone(a, b), b: alone(b, a) },
    lines: { aOnly: linesA.filter((l) => !linesB.includes(l)), both: linesA.filter((l) => linesB.includes(l)), bOnly: linesB.filter((l) => !linesA.includes(l)) },
  };
}
