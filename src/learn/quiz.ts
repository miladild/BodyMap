// Quiz questions, made only from the atlas data. Pure functions: no DOM and no three.js, so node can check them.
import type { Exercise, MuscleKey } from '../info/schema';

export interface Names { name(k: MuscleKey): string; region(k: MuscleKey): string }
export interface Question { answer: MuscleKey; choices: MuscleKey[] }
export interface ExerciseQuestion extends Question { ex: Exercise }
export interface DepthQuestion extends Question { shallow: MuscleKey }
export interface LineStations { id: string; st: readonly (readonly [name: string, ...rest: unknown[]])[] }
export interface StationQuestion<L> { line: L; at: number; answer: number; choices: number[] } // stations by their index on the line
export type Random = () => number; // 0 <= n < 1, like Math.random
export const CHOICES = 4;
export const ROUND = 10; // questions in a round of the quiz
/** Body areas that border on each other: wrong answers stay within these where there are enough. */
export const NEAR_REGIONS: Record<string, readonly string[]> = {
  'Head & neck': ['Back', 'Chest & abdomen'], 'Shoulder & arm': ['Forearm & hand', 'Back', 'Chest & abdomen'], 'Forearm & hand': ['Shoulder & arm'],
  'Chest & abdomen': ['Shoulder & arm', 'Back', 'Hip & glute'], Back: ['Shoulder & arm', 'Chest & abdomen', 'Hip & glute'], 'Hip & glute': ['Thigh', 'Back', 'Chest & abdomen'],
  Thigh: ['Hip & glute', 'Leg & foot'], 'Leg & foot': ['Thigh'],
};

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

// One covers the other with the same outline: seen on the figure they cannot be told apart, so they are never offered together
const ALIKE: readonly (readonly string[])[] = [['temporalis', 'temporoparietalis']];
/** "Which muscle is this?" The wrong answers are the muscles that touch it (near), then ones of the same area, then of an area beside it. keys: muscles on the figure. */
export function muscleQuestion(keys: readonly MuscleKey[], n: Names, asked: Set<string>, random: Random, near?: (k: MuscleKey) => readonly MuscleKey[]): Question | null {
  const answer = fresh(keys, k => k, asked, random); if (answer === undefined) return null;
  const known = new Set(keys), area = n.region(answer), beside = NEAR_REGIONS[area] ?? [];
  const pools = [(near?.(answer) ?? []).filter(k => known.has(k)), keys.filter(k => n.region(k) === area), keys.filter(k => beside.includes(n.region(k))), [...keys]];
  const choices = choicesFor(answer, pools, n, ALIKE.filter(p => p.includes(answer)).flat(), random);
  return choices && { answer, choices };
}

/** "Which of these is a main muscle in X?" Mobility work is left out (there `primary` means stretched). A wrong answer is never listed
    by the exercise, nor by one of the same kind that shares a muscle with it: that one may well be working too. It is a muscle of the same area, best one that leads the same kind of movement elsewhere, then one of an area beside it. */
export function exerciseQuestion(exercises: readonly Exercise[], keys: readonly MuscleKey[], n: Names, asked: Set<string>, random: Random): ExerciseQuestion | null {
  const known = new Set(keys), trained = exercises.filter(e => e.pattern !== 'Mobility'), usable = trained.filter(e => e.primary.some(k => known.has(k)));
  const ex = fresh(usable, e => e.id, asked, random); if (!ex) return null;
  const main = ex.primary.filter(k => known.has(k)), answer = main[Math.floor(random() * main.length)];
  const all = (e: Exercise) => [...e.primary, ...e.secondary], own = all(ex), listed = [...new Set([...own, ...trained.filter(e => e.pattern === ex.pattern && all(e).some(k => own.includes(k))).flatMap(all)])];
  const other = keys.filter(k => !listed.includes(k));
  const pattern = new Set(trained.filter(e => e.pattern === ex.pattern).flatMap(e => e.primary)), used = new Set(trained.flatMap(e => [...e.primary, ...e.secondary]));
  const area = n.region(answer), beside = NEAR_REGIONS[area] ?? [];
  const same = other.filter(k => n.region(k) === area), next = other.filter(k => beside.includes(n.region(k)));
  const choices = choicesFor(answer, [same.filter(k => pattern.has(k)), same.filter(k => used.has(k)), next.filter(k => pattern.has(k)), next.filter(k => used.has(k)), same, next, other], n, listed, random);
  return choices && { ex, answer, choices };
}

/** "Which of these two lies deeper here?" deeper: the muscles that without doubt lie under k (figure.ts). */
export function depthQuestion(keys: readonly MuscleKey[], deeper: (k: MuscleKey) => readonly MuscleKey[], n: Names, asked: Set<string>, random: Random): DepthQuestion | null {
  for (let left = keys.length; left > 0; left--) {
    const shallow = fresh(keys, k => k, asked, random); if (shallow === undefined) break;
    const under = deeper(shallow).filter(k => n.name(k).toLowerCase() !== n.name(shallow).toLowerCase());
    if (!under.length) continue;
    const answer = under[Math.floor(random() * under.length)];
    return { shallow, answer, choices: shuffle([shallow, answer], random) };
  }
  return null;
}

/** "Which station comes next on this line?" The wrong answers are other stations of the same line, close to the right one. */
export function stationQuestion<L extends LineStations>(lines: readonly L[], asked: Set<string>, random: Random): StationQuestion<L> | null {
  const all = lines.flatMap(line => line.st.slice(1).map((_, at) => ({ line, at })));
  const q = fresh(all, x => `${x.line.id}:${x.at}`, asked, random); if (!q) return null;
  const { line, at } = q, answer = at + 1, name = (i: number) => line.st[i][0];
  const others = line.st.map((_, i) => i).filter(i => i !== at && i !== answer && name(i) !== name(at) && name(i) !== name(answer)).sort((a, b) => Math.abs(a - answer) - Math.abs(b - answer));
  if (others.length < CHOICES - 1) return null;
  return { line, at, answer, choices: shuffle([answer, ...shuffle(others.slice(0, CHOICES + 1), random).slice(0, CHOICES - 1)], random) };
}
