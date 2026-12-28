// The nerves shown in other panels: the nerve supply in the muscle card and the nerves of a movement.
import { citations } from '../train/index-data';
import { feelsOnly, isCranial, nerveOf, nerveSources, nervesForMuscles, pathToCord, supplyOf, type NerveRow } from './model';
import { nameOf, roots, type NervePieces } from './pieces';
import type { AppApi } from '../app-api';
import type { Exercise, MuscleKey } from '../info/schema';
import { h, btn, sourceLink } from '../dom';

const STORE = 'bodymap.card.nerves';

export function createNerveSections(api: AppApi, pieces: NervePieces) {
  const { rows, drawButton, lights, feeling, openMuscle, nerveButton, nerveRows } = pieces;

  /* ---------------- in the muscle card ---------------- */
  let sectionOpen = true; try { sectionOpen = localStorage.getItem(STORE) !== 'closed'; } catch { /* no storage here */ }
  function cardSection(muscle: string): Node[] {
    const s = supplyOf(muscle), ids = s?.nerves.filter(nerveOf) ?? []; if (!s || !ids.length) return [h('p', 'end', 'Nerve supply: the atlas lists no nerve for it.')];
    const ways = ids.map(id => pathToCord(id).slice(1).map(nameOf)).filter(w => w.length), srcs = nerveSources(s.sources);
    const d = h('details', 'sec', h('summary', '', h('h4', '', 'Nerve supply'), roots(s.roots)),
      h('ul', 'chips', ...ids.map(id => h('li', '', nerveButton(id, 'go lit nerve')))),
      ...[...new Set(ways.map(w => w.join(' → ')))].map(w => h('p', 'end', 'On to: ' + w)),
      s.note && h('p', 'end', s.note),
      h('div', 'nvdraw', drawButton('', ids.every(isCranial) ? 'Draw its path from the brain' : 'Draw its path to the spinal cord', { key: 'muscle ' + muscle, title: `Nerve supply: ${muscle}`, ids, muscles: [], over: true, to: [muscle] }), h('small', '', 'schematic course')),
      srcs.length > 0 && h('p', 'end', 'Sources: ', ...srcs.flatMap((x, i) => [i ? ', ' : null, sourceLink(x, citations(srcs)[i])])));
    d.dataset.sec = 'nerves'; d.open = sectionOpen;
    d.addEventListener('toggle', () => { if (d.open === sectionOpen) return; sectionOpen = d.open; try { localStorage.setItem(STORE, d.open ? 'open' : 'closed'); } catch { /* kept for this visit only */ } });
    return [d];
  }

  /* ---------------- in a movement ---------------- */
  /** Muscles an exercise lists, as groups: a group of which a nerve supplies only some muscles is named by those. */
  function atWork(ex: Exercise, before: () => void): HTMLElement[] {
    const all = rows().filter(r => supplyOf(r.name)), of = (k: MuscleKey) => all.filter(r => r.key === k).map(r => r.name), keyOf = new Map(all.map(r => [r.name, r.key]));
    const list = nervesForMuscles([...ex.primary, ...ex.secondary].flatMap(of)); if (!list.length) return [];
    const chips = ({ muscles }: NerveRow) => [...new Set(muscles.map(m => keyOf.get(m)!))].flatMap(k => {
      const mine = muscles.filter(m => keyOf.get(m) === k), whole = mine.length === of(k).length;
      return (whole ? [[api.nameOf(k), mine] as const] : mine.map(m => [m, [m]] as const)).map(([name, ms]) => lights(btn(ex.primary.includes(k) ? 'main' : 'assist', b => openMuscle(ms[0], b), name, feeling(ms)), ms));
    });
    const stretch = ex.pattern === 'Mobility', main = [...new Set(ex.primary.flatMap(of).filter(m => !feelsOnly(m)).flatMap(m => supplyOf(m)!.roots))];
    return [h('h3', '', stretch ? 'Nerves of the stretched muscles' : 'Nerves at work'),
      ...nerveRows(list, chips),
      ...(main.length ? [h('p', 'mvnote', `Root levels of the ${stretch ? 'mainly stretched' : 'main'} muscles: `, roots(main))] : []),
      h('div', 'nvdraw', drawButton('', 'Draw them on the figure', { key: 'movement ' + ex.id, title: `Nerves: ${ex.name}`, ids: list.map(r => r.id), muscles: [], over: true, to: [...new Set(list.flatMap(r => r.muscles))] }, before), h('small', '', 'schematic courses')),
      h('p', 'mvnote', 'Which nerve supplies each muscle listed, from anatomy. It does not show how active a nerve is in this movement.')];
  }

  return { cardSection, atWork };
}
