// What the Learn tab reads off the model: which muscles touch a muscle, and which lie under it without doubt. No DOM and no three.js.
import type { MuscleKey } from '../info/schema';
import { layering, neighbours, type Near } from '../muscle/geometry';
import type { Part } from '../types';

const SURE = 0.25, SEEN = 0.1; // shares of a surface: how much of the upper muscle's inner side, and of the lower one's outer side, has to meet the other
// Not asked although the measurement finds them: organs or a bone lie between the two, they are side by side more than on top of each other,
// or only the flat tendon of one passes the other (in front of rectus abdominis, and for transversus behind it above and in front of it below)
const UNSURE = new Set(('extOblique>rectusAbd rectusAbd>transAbd levator>semispinalis levator>erector extOblique>psoas extOblique>diaphragm intOblique>psoas rectusAbd>psoas transAbd>psoas transAbd>diaphragm zygomaticus>pterygoids pterygoids>longusCapitis ' +
  'hyoid>longusColli scalenes>longusColli scalenes>longusCapitis trapezius>serratus gluteMed>piriformis abductorHallucis>tibPost').split(' '));

export function figure(parts: readonly Part[], morph: number) {
  const muscles = parts.filter(p => p.grp === 'm'), bones = parts.filter(p => p.grp === 'b');
  const byKey = new Map<string, Part[]>(); for (const p of muscles) if (p.d === 0) byKey.set(p.k, [...byKey.get(p.k) ?? [], p]);
  const side = (k: MuscleKey) => (byKey.get(k) ?? []).filter(p => p.s !== 'R'); // one side of the body and the midline
  const layers = (k: MuscleKey) => layering(side(k), muscles, bones, morph);
  const share = (list: Near[], k: string) => Math.max(0, ...list.filter(x => x.part.k === k).map(x => x.share));
  const has = (list: Near[], k: string) => list.some(x => x.part.k === k);
  return {
    near: (k: MuscleKey): MuscleKey[] => [...new Set(neighbours(side(k), muscles, morph).map(n => n.part.k as MuscleKey))].filter(x => x !== k),
    /** Under k by the model in both directions, over it in neither, and deeper in the order of dissection too. */
    deeper(k: MuscleKey): MuscleKey[] {
      const sel = side(k); if (!sel.length) return [];
      const mine = layers(k), deepest = Math.max(...byKey.get(k)!.map(p => p.depth));
      return [...new Set(mine.under.map(x => x.part.k as MuscleKey))].filter(u => {
        if (u === k || UNSURE.has(`${k}>${u}`) || !byKey.has(u) || has(mine.over, u) || share(mine.under, u) < SURE || byKey.get(u)!.some(p => p.depth <= deepest)) return false;
        const theirs = layers(u); return !has(theirs.under, k) && share(theirs.over, k) >= SEEN;
      });
    },
  };
}
