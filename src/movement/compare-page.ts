// The page of a comparison: what only one of two movements works, what both do, and where their joint actions and lines differ.
import { COMPARE_NOTE, type Comparison, type JointSide } from './compare';
import { PARTS_NOTE, rests, withParts } from '../info/parts';
import type { AppApi } from '../app-api';
import type { Exercise, MuscleKey } from '../info/schema';
import type { Part } from '../types';
import { h, type Kid } from '../dom';
import { columns, key, tagParts, type Pieces } from './pieces';

/** For the card of a muscle of a comparison: which side it is on, in the letters of the figure, and its role in each. */
export function sides(a: Exercise, b: Exercise, p: Part) {
  const [x, y] = [a, b].map(ex => {
    const stretch = ex.pattern === 'Mobility', k = p.k as MuscleKey;
    const role = ex.primary.includes(k) ? stretch ? 'stretched' : 'main' : ex.secondary.includes(k) ? stretch ? 'also stretched' : 'assisting' : '';
    const other = !!role && rests(new Set(ex.parts), p);
    return { in: !!role && !other, text: `${ex.name}: ${role ? role + (other ? ', another part named' : '') : 'not listed'}` };
  });
  const head = x.in && y.in ? 'Both A and B' : x.in ? 'A only' : y.in ? 'B only' : '';
  return `${head ? head + '. ' : ''}A, ${x.text}. B, ${y.text}.`;
}

export function createComparePage(api: AppApi, { chip, group, lights }: Pieces) {
  function muscleColumns(a: Exercise, b: Exercise, c: Comparison) {
    const words = (ex: Exercise) => ex.pattern === 'Mobility' ? ['Stretched', 'Also stretched'] as const : ['Main', 'Assisting'] as const;
    const side = (ex: Exercise, s: Comparison['aOnly'], cls: string) => [group(words(ex)[0], s.main.map(k => chip(k, cls, ex.parts))), group(words(ex)[1], s.assist.map(k => chip(k, cls, ex.parts)))];
    const shared = (k: MuscleKey) => { // the part of it each one names, when they differ
      const [x, y] = [a, b].map(ex => withParts(api.nameOf(k), k, new Set(ex.parts)));
      return x === y ? { parts: a.parts, lit: a.parts, note: '' } : { parts: [], lit: x !== api.nameOf(k) && y !== api.nameOf(k) ? [...a.parts!, ...b.parts!] : [], note: [x !== api.nameOf(k) && `A: ${x.slice(api.nameOf(k).length + 2, -1)}`, y !== api.nameOf(k) && `B: ${y.slice(api.nameOf(k).length + 2, -1)}`].filter(Boolean).join(', ') };
    };
    const inBoth = (pick: (s: Comparison['both'][number]) => boolean, note: (s: Comparison['both'][number]) => string) =>
      c.both.filter(pick).map(s => { const p = shared(s.key); const el = chip(s.key, 'cab', p.parts, [note(s), p.note].filter(Boolean).join(' · ')); tagParts(el, p.lit ?? []); return el; });
    const mixed = a.pattern === 'Mobility' || b.pattern === 'Mobility';
    return columns([
      side(a, c.aOnly, 'ca'),
      [group(mixed ? 'Main in both lists' : 'Main in both', inBoth(s => s.a === 'main' && s.b === 'main', () => '')), group('Main in one', inBoth(s => s.a !== s.b, s => `main in ${s.a === 'main' ? 'A' : 'B'}`)), group(mixed ? 'Second in both lists' : 'Assisting in both', inBoth(s => s.a === 'assist' && s.b === 'assist', () => ''))],
      side(b, c.bOnly, 'cb'),
    ]);
  }
  function jointList(c: Comparison): Kid[] {
    const say = (letter: 'A' | 'B', l: JointSide[]) => h('div', letter === 'A' ? 'ca' : 'cb', h('i', '', letter), ...(l.length ? l.map(e => h('p', '', e.action, e.holds && h('small', '', 'holding'))) : [h('p', 'none', 'not listed')]));
    return [h('h3', '', 'Joint actions that differ'),
      c.jointsDiffer.length ? h('ul', 'mvjoints mvdiff', ...c.jointsDiffer.map(j => lights(h('li', '', h('p', '', h('b', '', j.joint)), say('A', j.a), say('B', j.b)), () => j.muscles))) : h('p', 'mvnote', 'None in the atlas’s lists.'),
      c.jointsSame.length > 0 && h('p', 'mvnote', `Listed alike for both: ${c.jointsSame.join(', ')}.`)];
  }
  /** lines is what the two say about the fascial lines, made by the caller; play are the buttons under the heading, pickB the box one of them opens. */
  return (a: Exercise, b: Exercise, c: Comparison, nav: HTMLElement, play: HTMLElement[], pickB: HTMLElement, lines: Kid[]): HTMLElement[] => {
    const title = h('h2', 'two', `${a.name} vs ${b.name}`); title.tabIndex = -1;
    const stretched = [a, b].filter(ex => ex.pattern === 'Mobility');
    return [
      nav, title,
      h('p', 'mvnote', COMPARE_NOTE),
      stretched.length > 0 && h('p', 'mvnote', `${stretched.map(x => x.name).join(' and ')}: a mobility exercise, its muscles are stretched, not trained.`),
      h('div', 'mvcmpkey', key('ca', 'A', a.name), key('cb', 'B', b.name)),
      h('div', 'playrow', ...play),
      pickB,
      h('h3', '', 'Muscles'), muscleColumns(a, b, c),
      c.parts.length > 0 && h('p', 'mvnote', PARTS_NOTE),
      ...jointList(c),
      ...lines,
    ].filter((k): k is HTMLElement => !!k);
  };
}
