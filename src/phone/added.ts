// The added layers of the phone view (DESIGN.md section 4, "Layers"): which fascial lines and nerves the layers card's "Also show" draws
// over what is picked, and the body look an added Muscles layer gives. Pure functions of the state the controller passes in: no DOM, no
// drawing. The scene (scene.ts) draws what this returns; the controller decides when it is asked. Phone view only.
import { musclesOf, supplyOf, withBranches } from '../nerve/model';
import { GRID, lineInfo, type LineId } from './content/lines';
import type { BodyLook } from './mode';
import type { SceneSpec } from './scene';
import type { Tab } from './types';

/** What is picked now. line and nerve are the blue things (scene.ts); muscle is the key of a picked muscle; bone: a bone or fascia part is picked. */
export interface Picked { line: string | null; nerve: string | null; muscle: string | null; bone: boolean }
/** The lines and nerves the added layers draw (the scene's own spec fields). */
export type AddedSpec = Pick<SceneSpec, 'lines' | 'nerves'>;
export interface AddedDeps {
  nameOf(key: string): string;                     // the app's muscle name (the supply lists are keyed by it)
  keyOf(name: string): string;                     // an atlas row's name to its muscle key (the nerve data names muscles as the atlas does)
}

/** The muscle keys a line runs through (its stops' muscles). */
const lineKeys = (id: string): Set<string> => new Set(lineInfo(id as LineId).stops.flatMap(s => s.muscles));
/** The nerves that work a muscle, with the branches they give off. */
function nervesOfMuscle(d: AddedDeps, key: string): string[] {
  return [...new Set((supplyOf(d.nameOf(key))?.nerves ?? []).flatMap(n => withBranches(n)))];
}
/** The lines that run through a muscle. */
function linesOfMuscle(key: string): LineId[] {
  return GRID.filter(id => lineKeys(id).has(key));
}

/** The lines and nerves one main layer draws for its added layers. Nothing picked: the whole network in grey; a picked thing: what connects to it in black. */
export function addedFor(main: Tab, adds: Tab[], p: Picked, d: AddedDeps): AddedSpec {
  const out: AddedSpec = {};
  if (main === 'mus') { // DESIGN.md section 4, Muscles + Fascia / Nerves
    if (adds.includes('fas')) out.lines = p.muscle ? { ids: linesOfMuscle(p.muscle), style: 'black' } : p.bone ? { ids: [], style: 'black' } : { ids: 'all', style: 'grey' };
    if (adds.includes('nerve')) out.nerves = p.muscle ? { ids: nervesOfMuscle(d, p.muscle), style: 'black' } : p.bone ? { ids: [], style: 'black' } : { ids: 'all', style: 'grey' };
  }
  if (main === 'fas' && p.line) { // Fascia + Nerves: the nerves of the line's muscles
    if (adds.includes('nerve')) out.nerves = { ids: [...new Set([...lineKeys(p.line)].flatMap(k => nervesOfMuscle(d, k)))], style: 'black' };
  }
  if (main === 'nerve' && adds.includes('fas')) { // Nerves + Fascia: the lines that share at least two muscles with the nerve
    if (p.nerve) {
      const works = new Set(musclesOf(p.nerve).map(n => d.keyOf(n)));
      out.lines = { ids: GRID.filter(id => [...lineKeys(id)].filter(k => works.has(k)).length >= 2), style: 'black' };
    } else out.lines = { ids: 'all', style: 'grey' };
  }
  return out;
}

/** The body look an added Muscles layer changes. Nerves + Muscles: the muscles the nerve works are pale blue on plaster, not solid blue on glass. */
export function addedLook(look: BodyLook, main: Tab, adds: Tab[]): BodyLook {
  if (main !== 'nerve' || !adds.includes('mus') || !look.lit.size) return look;
  return { ...look, lit: new Set(), pale: new Set([...look.pale, ...look.lit]) };
}
