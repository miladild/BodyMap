// Quiz questions, made only from the atlas data. Pure functions: no DOM and no three.js, so node can check them.
import type { Exercise, MuscleKey } from '../info/schema';

export interface Names { name(k: MuscleKey): string; region(k: MuscleKey): string }
export interface Question { answer: MuscleKey; choices: MuscleKey[] }
export interface ExerciseQuestion extends Question { ex: Exercise }
export type Random = () => number; // 0 <= n < 1, like Math.random
export const CHOICES = 4;

export function shuffle<T>(list: readonly T[], random: Random): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
/** One not asked yet; when all were, the round starts over. `asked` is added to. */
function fresh<T>(list: readonly T[], id: (x: T) => string, asked: Set<string>, random: Random): T | undefined {
  let left = list.filter(x => !asked.has(id(x)));
  if (!left.length) { list.forEach(x => asked.delete(id(x))); left = [...list]; }
  const x = left[Math.floor(random() * left.length)]; if (x !== undefined) asked.add(id(x)); return x;
}
/** The answer and wrong ones from the pools, earlier pools first, no name twice; null when there are not enough. */
function choicesFor(answer: MuscleKey, pools: MuscleKey[][], n: Names, banned: readonly MuscleKey[], random: Random): MuscleKey[] | null {
  const word = (k: MuscleKey) => n.name(k).toLowerCase();
  const out = [answer], used = new Set([answer, ...banned].map(word));
  for (const pool of pools) for (const k of shuffle(pool, random)) {
    if (out.length === CHOICES) break;
    if (!used.has(word(k))) { used.add(word(k)); out.push(k); }
  }
  return out.length === CHOICES ? shuffle(out, random) : null;
}

/** "Which muscle is this?" The wrong answers come from the same area where it has enough. keys: muscles on the figure. */
export function muscleQuestion(keys: readonly MuscleKey[], n: Names, asked: Set<string>, random: Random): Question | null {
  const answer = fresh(keys, k => k, asked, random); if (answer === undefined) return null;
  const choices = choicesFor(answer, [keys.filter(k => n.region(k) === n.region(answer)), [...keys]], n, [], random);
  return choices && { answer, choices };
}

/** "Which of these is a main muscle in X?" Mobility work is left out (there `primary` means stretched). A wrong answer is
    never listed by the exercise, and comes from an area none of its muscles is in where that is possible. */
export function exerciseQuestion(exercises: readonly Exercise[], keys: readonly MuscleKey[], n: Names, asked: Set<string>, random: Random): ExerciseQuestion | null {
  const known = new Set(keys), usable = exercises.filter(e => e.pattern !== 'Mobility' && e.primary.some(k => known.has(k)));
  const ex = fresh(usable, e => e.id, asked, random); if (!ex) return null;
  const main = ex.primary.filter(k => known.has(k)), answer = main[Math.floor(random() * main.length)];
  const listed = [...ex.primary, ...ex.secondary], areas = new Set(listed.map(n.region));
  const other = keys.filter(k => !listed.includes(k));
  const choices = choicesFor(answer, [other.filter(k => !areas.has(n.region(k))), other], n, listed, random);
  return choices && { ex, answer, choices };
}
