// What is named beside the figure: the muscles of an exercise, the selected part and what it touches, a nerve and the muscles it
// supplies. These only read what is shown; src/ui/names.ts draws the names, and the names of the lines and their stations are in main.ts.
import * as THREE from 'three';
import { partDots, vertexDot, type Dot } from '../render/line-map';
import { nerveOf, rootsText, supplyOf } from '../nerve/model';
import type { NerveLayer } from '../nerve/render';
import type { NerveView } from '../nerve/panel';
import { labelParts, labelVertex } from '../train/view';
import { withParts } from '../info/parts';
import type { Near } from '../muscle/geometry';
import { TOUCHING } from '../muscle/panel';
import { partName } from '../ui/facts';
import type { NameSet, NameSpec } from '../ui/names';
import type { Part, Side } from '../types';
import type { AppState, Explore } from '../state';

interface Callouts {
  S: AppState; muscles(): Part[]; chips(): readonly string[]; // chips: the colours of A only, B only and both in a comparison
  trainRole(k: string): number; resting(p: Part): boolean; roleWord(k: string): string; nameOf(k: string): string; shortName(n: string): string;
  nerveCard(): Explore | null; cardNerves(): { ids: readonly string[] } | null; oneSide(x: Explore): Side | null; nerveLayer(): NerveLayer | null;
}

export function createCallouts(o: Callouts) {
  const { S, trainRole, resting, roleWord, nameOf, shortName, cardNerves, oneSide } = o;
  /** The muscles an exercise works, or a comparison, each with its role. */
  function workedNames(): NameSet {
    const MUSP = o.muscles(), CMP_CHIPS = o.chips();
    const worked = labelParts(MUSP.filter(p => trainRole(p.k) && !resting(p) && p._st !== 'hidden' && p._st !== 'off')), cmp = !!S.train!.both, asked = !S.train!.secondary.size && !!document.querySelector('#tab-learn:not([hidden])'); // asked: the one muscle of a question has no role
    return beside(worked.sort((a, b) => trainRole(a.k) - trainRole(b.k)).map(p => {
      const r = trainRole(p.k), word = roleWord(p.k);
      return { mark: '', text: withParts(shortName(nameOf(p.k)), p.k, S.train!.parts), note: asked ? '' : word[0].toUpperCase() + word.slice(1), color: cmp ? CMP_CHIPS[r - 1] : r === 1 ? 'var(--main)' : 'var(--assist)', dots: [vertexDot(p, labelVertex(p)), ...partDots(p)], hit: { part: p } };
    }));
  }
  function beside(names: NameSpec[]): NameSet { return { key: names.length ? 'beside ' + names.map(n => n.text + (n.note ?? '')).join('|') : '', place: 'beside', names }; }
  /** The selected part, what it touches and the bones it is fixed to, the nearest first; and its nerve while that is drawn. */
  function exploredNames(x: Explore): NameSpec[] {
    const nerveCard = o.nerveCard();
    const main = x.main[0], out: NameSpec[] = S.hidden.has(main.gid) || main._st === 'hidden' || main._st === 'off' ? [] : [{ mark: '', text: partName(main), color: 'var(--chosen)', dots: x.main.flatMap(partDots), own: true, hit: { part: main } }], d = x.data;
    if (S.nerve) out.push(...nerveSpecs((S.nerve.ids ? nerveCard === x ? S.nerve.ids : [] : cardNerves()?.ids ?? []).slice(0, 2), oneSide(x)));
    if (!d) return out;
    // with the rest faded everything can be pointed at; with it solid only what lies open
    const open = (p: Part) => x.fade ? p._st === 'solid' || p._st === 'ghost' : p._st === 'solid' && (S.solo.size > 0 || (p.grp === 'b' ? S.peel === 4 : p.depth === S.peel + 1));
    const among = (l: Near[], p: Part) => l.some(n => partName(n.part) === partName(p)), near = d.near.slice(0, TOUCHING).map((n): NameSpec => ({ mark: '', text: partName(n.part), note: among(d.layers.over, n.part) ? 'Over it' : among(d.layers.under, n.part) ? 'Under it' : 'Touches it', color: 'var(--touches)', dots: partDots(n.part), hit: { part: n.part } }));
    const ends = [d.attach?.start, d.attach?.end].map(gs => (gs ?? []).flatMap(g => g.bones.map(b => b.part))), words = main.d === 1 ? ['Fixed here', 'Fixed here'] : ['It starts here', 'It ends here'], bones = new Map<Part, string>();
    ends.forEach((ps, i) => (ps.length > 3 ? ps.slice(0, 1) : ps).forEach(p => bones.set(p, bones.has(p) ? main.d === 1 ? 'Fixed here' : 'It starts and ends here' : words[i] + (ps.length > 3 ? ` and on ${ps.length - 1} others` : ''))));
    const held = [...bones].map(([p, note]): NameSpec => ({ mark: '', text: p.n, note, color: 'var(--bone)', dots: partDots(p), hit: { part: p } }));
    return [...out, ...[...near.slice(0, 2), ...held.slice(0, 2), ...near.slice(2), ...held.slice(2)].filter(n => 'part' in n.hit && open(n.hit.part))];
  }
  /** A nerve, or those of a root level, with the muscles they supply. */
  function suppliedNames(v: NerveView): NameSpec[] {
    const MUSP = o.muscles();
    const ids = v.ids ?? [], one = v.key.startsWith('nerve ');
    return [...nerveSpecs(one ? ids.slice(0, 1) : ids.slice(0, 4)), ...v.muscles.flatMap((m): NameSpec[] => {
      const ps = MUSP.filter(p => p.row === m && p._st === 'solid').sort((a, b) => b.r - a.r), sides = [ps.find(p => p.s !== 'R'), ps.find(p => p.s === 'R')].filter(p => !!p); if (!sides.length) return [];
      return [{ mark: '', text: m, note: rootsText(supplyOf(m)?.roots ?? []) || undefined, color: 'var(--nmus)', dots: sides.flatMap(partDots), hit: { part: sides[0] } }];
    }).slice(0, 24)];
  }
  function nerveSpecs(ids: readonly string[], side?: Side | null): NameSpec[] { return ids.map((id): NameSpec => ({ mark: '', text: nerveOf(id)?.name ?? id, note: 'Schematic course', color: 'var(--nerve)', dots: nerveDots(id, side), hit: { nerve: id } })).filter(n => n.dots.length); }
  /** Places along a drawn nerve, from its middle outwards, on both sides of the body. They are read from what is drawn, so they fit both figures. */
  function nerveDots(id: string, side?: Side | null): Dot[] {
    const nerveLayer = o.nerveLayer();
    const g = (nerveLayer?.object as THREE.Mesh | undefined)?.geometry; if (!g) return [];
    const { position, aPosF, normal, aNormF } = g.attributes, runs = nerveLayer!.course(id).filter(([a]) => !side || Math.abs(position.getX(a)) < 0.01 || position.getX(a) > 0 === (side === 'L')); // the left of the body is +x
    const at = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => new THREE.Vector3().fromBufferAttribute(a, i);
    return [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9].flatMap(k => runs.map(([a, b]): Dot => { const i = Math.round(a + (b - a) * k); return { pm: at(position, i), pf: at(aPosF, i), nm: at(normal, i), nf: at(aNormF, i), end: k < 0.3 || k > 0.7 }; }));
  }
  return { workedNames, beside, exploredNames, suppliedNames };
}
