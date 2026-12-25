// Which muscles of an exercise touch each other on the model, and the bones both are fixed to. Measured on the meshes (src/muscle/geometry)
// and looked up in the attachment table: it says where they meet, not that force passes between them.
import { bonesOf } from '../muscle/anatomy';
import { neighbours } from '../muscle/geometry';
import type { MuscleKey } from '../info/schema';
import type { Part } from '../types';

export interface Contact { a: MuscleKey; b: MuscleKey; share: number; bones: string[] } // share: part of the smaller surface that meets the other, 0..1
const CLEAR = 0.1, SMALL = 0.05; // a small contact counts only between muscles on the same bone: the hanging arm also brushes the trunk

/** Every touching pair, in the order of keys. muscles: the whole pack, always the same array, because the measurement keeps a grid for it. */
export function contacts(keys: readonly MuscleKey[], muscles: Part[], morph: number): Contact[] {
  const heads = keys.map(k => muscles.filter(p => p.k === k && p.s !== 'R' && p.d === 0)); // the right side mirrors the left
  const meets = heads.map(sel => { const m = new Map<string, number>(); for (const n of neighbours(sel, muscles, morph)) m.set(n.part.k, (m.get(n.part.k) ?? 0) + n.share); return m; });
  const bones = heads.map(sel => new Map(sel.flatMap(p => bonesOf(p.row))));
  const out: Contact[] = [];
  keys.forEach((a, i) => keys.slice(i + 1).forEach((b, d) => {
    const j = i + 1 + d, share = Math.min(1, Math.max(meets[i].get(b) ?? 0, meets[j].get(a) ?? 0)), both = [...new Set([...bones[i]].filter(([bone]) => bones[j].has(bone)).map(([, label]) => label))];
    if (share >= CLEAR || (share >= SMALL && both.length)) out.push({ a, b, share, bones: both });
  }));
  return out;
}
