// Finds exercises for what somebody types: a name, an everyday alias, a movement word or a muscle. Pure, no DOM.
import type { Exercise, MuscleKey } from '../info/schema';

export interface MissingEntry { note: string; closest: string[] }
export interface Aliases { aliases: Record<string, string[]>; missing: Record<string, MissingEntry> }
export interface MatchReason {
  kind: 'name' | 'alias' | 'muscle' | 'pattern' | 'equipment';
  matched: string;              // the name, alias, muscle name, pattern or equipment that matched
  role?: 'main' | 'assist';     // kind 'muscle' only
  typo: boolean;                // true when a spelling slip was forgiven
}
export interface SearchHit { id: string; score: number; why: MatchReason[] } // why: strongest reason first

const FILLER = new Set(['a', 'an', 'the', 'exercise', 'exercises', 'movement', 'with', 'on', 'of', 'for', 'how', 'to', 'do', 'my']);
const tokens = (text: string): string[] => {
  const all = text.toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const kept = all.filter((t) => !FILLER.has(t));
  return kept.length ? kept : all;
};
const stem = (t: string): string => (t.length > 4 && /(ss|ch|sh)es$/.test(t) ? t.slice(0, -2) : t.length > 3 && /[^s]s$/.test(t) ? t.slice(0, -1) : t);

/** Edit distance where swapping two neighbouring letters counts once. */
function distance(a: string, b: string): number {
  let before: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
    }
    before = prev; prev = row;
  }
  return prev[b.length];
}
const slips = (length: number) => (length >= 8 ? 2 : length >= 4 ? 1 : 0);

// cost of reading the typed word q as the word p: 0 the same, 4 the start of it (last word only), 10 per slip
function wordCost(q: string, p: string, last: boolean): number {
  if (q === p || stem(q) === stem(p)) return 0;
  if (last && q.length >= 3 && p.startsWith(q)) return 4;
  if (q[0] !== p[0]) return Infinity; // slips in the first letter are rare and would join unrelated words
  const d = Math.min(distance(q, p), distance(stem(q), stem(p)));
  return d <= slips(Math.min(q.length, p.length)) ? d * 10 : Infinity;
}

interface Match { typedAll: boolean; phraseAll: boolean; typedPart: number; phrasePart: number; cost: number }
function match(q: string[], p: string[]): Match | null {
  const joined = q.join(''), whole = p.join('');
  if (joined === whole || stem(joined) === stem(whole)) return { typedAll: true, phraseAll: true, typedPart: 1, phrasePart: 1, cost: 0 }; // "pullup", "dead lift"
  const used = new Set<number>(); let hit = 0, cost = 0;
  q.forEach((word, i) => {
    let best = Infinity, at = -1;
    p.forEach((other, j) => { if (!used.has(j)) { const c = wordCost(word, other, i === q.length - 1); if (c < best) { best = c; at = j; } } });
    if (at >= 0) { used.add(at); hit++; cost += best; }
  });
  if (hit) return { typedAll: hit === q.length, phraseAll: used.size === p.length, typedPart: hit / q.length, phrasePart: used.size / p.length, cost };
  const d = distance(joined, whole); // "pulup", "benchpres"
  return d <= slips(Math.min(joined.length, whole.length)) ? { typedAll: true, phraseAll: true, typedPart: 1, phrasePart: 1, cost: d * 10 } : null;
}

/** A movement people type that the atlas has no exercise for. Only the whole entry counts, spelling slips allowed. */
export function missingMovement(query: string, aliases: Aliases): ({ name: string } & MissingEntry) | null {
  const q = tokens(query); if (!q.length) return null;
  let best: string | null = null, cost = Infinity;
  for (const name of Object.keys(aliases.missing)) {
    const m = match(q, tokens(name));
    if (m && m.typedAll && m.phraseAll && m.cost < cost) { best = name; cost = m.cost; }
  }
  return best === null ? null : { name: best, ...aliases.missing[best] };
}

/** Ranked exercises for a query. Empty when nothing fits, or when the query names a movement listed as missing
    and no exercise name or alias matches it at least as well (use missingMovement for what to say then). */
export function searchMovements(query: string, exercises: readonly Exercise[], aliases: Aliases, nameOf: (key: MuscleKey) => string): SearchHit[] {
  const q = tokens(query);
  if (!q.length || q.join('').length < 2) return [];
  const found = new Map<string, { score: number; why: { score: number; reason: MatchReason }[] }>(exercises.map((e) => [e.id, { score: 0, why: [] }]));
  let exact = Infinity; // cost of the best name or alias that says the whole query
  const add = (id: string, score: number, kind: MatchReason['kind'], matched: string, cost: number, role?: MatchReason['role']) => {
    const hit = found.get(id); if (!hit) return;
    hit.score = Math.max(hit.score, score);
    hit.why.push({ score, reason: { kind, matched, ...(role ? { role } : {}), typo: cost >= 10 } });
  };
  // full: the phrase says the query. longer: the phrase has more words. inside: the query has more words than the phrase.
  const phrase = (text: string, full: number, longer: number, inside: number): { score: number; cost: number } | null => {
    const m = match(q, tokens(text)); if (!m) return null;
    const score = m.typedAll && m.phraseAll ? full : m.typedAll ? longer + 15 * m.phrasePart : m.phraseAll ? inside + 30 * m.typedPart : 0;
    if (!score) return null;
    if (m.typedAll && m.phraseAll) exact = Math.min(exact, m.cost);
    return { score: score - m.cost, cost: m.cost };
  };

  for (const e of exercises) {
    const name = phrase(e.name, 100, 70, 40);
    if (name) add(e.id, name.score, 'name', e.name, name.cost);
    for (const [role, keys, top] of [['main', e.primary, 52], ['assist', e.secondary, 32]] as const) {
      for (const key of keys) {
        const m = match(q, tokens(nameOf(key)));
        if (m?.typedAll) add(e.id, top + 5 * m.phrasePart - m.cost - keys.length * 0.2, 'muscle', nameOf(key), m.cost, role);
      }
    }
    for (const [kind, word] of [['pattern', e.pattern], ...e.equipment.map((x) => ['equipment', x] as const)] as const) {
      const m = match(q, tokens(word));
      if (m?.typedAll && m.phraseAll) add(e.id, (kind === 'pattern' ? 45 : 25) - m.cost, kind, word, m.cost);
    }
  }
  for (const [alias, ids] of Object.entries(aliases.aliases)) {
    const a = phrase(alias, 96, 62, 45);
    if (a) ids.forEach((id, i) => add(id, a.score - i * 0.5, 'alias', alias, a.cost));
  }

  const missing = missingMovement(query, aliases);
  if (missing) {
    const q2 = match(q, tokens(missing.name))!;
    if (exact > q2.cost) return [];
  }
  const order = new Map(exercises.map((e, i) => [e.id, i]));
  return [...found].filter(([, h]) => h.score > 0)
    .sort((a, b) => b[1].score - a[1].score || order.get(a[0])! - order.get(b[0])!)
    .map(([id, h]) => ({ id, score: Math.round(h.score * 10) / 10, why: h.why.sort((a, b) => b.score - a.score).map((w) => w.reason) }));
}
