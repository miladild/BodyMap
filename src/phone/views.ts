// The view objects of the phone's cards (types.ts), built from the app's data. Pure: no DOM, no state of its own.
// The controller (index.ts) passes in what the app knows (PhoneDeps) and gets back plain objects the shell and cards draw.
// Names: plain first, Latin second; the app's own names and stop numbers are used, never renumbered.
import type { Atlas } from '../search/find';
import type { SideChoice } from '../types';
import { feelsOnly, branchesOf, musclesOf, nerveOf, rootsText, supplyOf } from '../nerve/model';
import { findHits, type Hit } from './content/find';
import { GRID, gridStep, lineInfo, type LineId } from './content/lines';
import NEARBY from './content/nearby.json';
import type { GridView, LayersView, LineView, Link, MuscleView, NerveView, SearchRow, SearchView, StopsView, Stop, Tab } from './types';

/** What the controller tells the views. Every function reads the app's state; the views never change it. */
export interface PhoneDeps {
  atlas: Atlas;                                       // the search's input (search/find.ts)
  nameOf(key: string): string;                        // the app's muscle name (content.json MUS)
  plainName?(key: string): string | undefined;        // a plain name, if the app ever has one; then the app's name is the second line
  what(key: string): string;                          // one line on what the muscle does (MUS[key][1])
  group(key: string): string;                         // its group or region, for the second line of a row
  linesOf(key: string): LineId[];                     // the fascial lines through the muscle (app: linesThrough)
  shown(key: string): boolean;                        // on the figure now: Nearby leaves out hidden muscles
  regions: { name: string; go(): void }[];            // the app's eight body regions, shown before anything is typed
  recent(): Hit[];                                    // recent picks, most recent first (the controller keeps them)
  openMuscle(key: string, side: SideChoice): void;    // a chip, a row, a search hit: both sides solid, depth as in DESIGN.md section 4
  openLine(id: LineId): void;                         // the line as a ribbon (previous, next)
  openStop(id: LineId, station: number): void;        // the stops list, opened at the app's station index; the camera follows
  closeStops(): void;                                 // back to the line
  defaultStop(id: LineId): number;                    // the station the list opens on (lines.ts defaultStop with the anchors)
  openNerve(id: string): void;
  openOther(hit: Hit): void;                          // movements, bones, root levels and the all-lines map
  layers: {
    main(): Tab;                                      // the main layer: the dock tab that is lit
    added(t: Tab): boolean;
    setAdded(t: Tab, on: boolean): void;
    inMuscles(): boolean;                             // Depth is only in Muscles
    depth(): number;                                  // 0..4
    setDepth(v: number): void;
    sex(): 'm' | 'f';
    setSex(s: 'm' | 'f'): void;
    about(): void;
    more: { label: string; go(): void }[];            // Movements, My session, Learn, Help
  };
}

/** The five stops of the Depth slider, the app's peel levels 0 to 4 (DESIGN.md section 4). */
export const DEPTH_NAMES = ['Surface muscles', 'Second layer', 'Third layer', 'Deepest layer', 'Bones'] as const;

const KIND: Record<Hit['kind'], string> = { muscle: 'Muscle', fascia: 'Fascia', line: 'Fascial line', station: 'Stop', nerve: 'Nerve', movement: 'Movement', bone: 'Bone', level: 'Root level' };

/** The muscle card: name, what it does, "Connects to" (lines with their stop, the nerves) and "Nearby" (touching muscles as chips). */
export function muscleView(d: PhoneDeps, key: string): MuscleView {
  const plain = d.plainName?.(key);
  const connects: Link[] = [];
  for (const id of d.linesOf(key)) {
    const info = lineInfo(id);
    const st = info.stops.find(s => s.muscles.includes(key));
    connects.push({ label: info.name, note: st ? `Stop ${st.station + 1} of ${info.stops.length}` : `${info.stops.length} stops`, go: () => d.openStop(id, st ? st.station : d.defaultStop(id)) });
  }
  const supply = supplyOf(d.nameOf(key)); // the app's nerve data is keyed by the muscle's name (as the nerve panel uses it)
  for (const nid of supply?.nerves ?? []) {
    const n = nerveOf(nid); if (!n) continue;
    connects.push({ label: n.name, note: feelsOnly(d.nameOf(key)) ? 'Feels it' : 'Makes it contract', go: () => d.openNerve(nid) });
  }
  const nearby: Link[] = ((NEARBY as Record<string, string[]>)[key] ?? []).filter(k => d.shown(k)).slice(0, 6)
    .map(k => ({ label: d.plainName?.(k) ?? d.nameOf(k), latin: d.plainName?.(k) ? d.nameOf(k) : undefined, go: () => d.openMuscle(k, 'B') }));
  return { kind: 'muscle', name: plain ?? d.nameOf(key), latin: plain ? d.nameOf(key) : '', what: d.what(key), connects, nearby };
}

/** A bone or a fascia part: its name and one line; nothing to follow from it, so no lines, nerves or chips. */
export function partView(name: string, what: string): MuscleView {
  return { kind: 'muscle', name, latin: '', what, connects: [], nearby: [] };
}

/** The figure grid: the eleven lines in the grid's order, each named by its short name ("Front", "Deep back arm"...). */
export function gridView(d: PhoneDeps): GridView {
  return { kind: 'grid', lines: GRID.map(id => ({ id, label: lineInfo(id).shortName, go: () => d.openLine(id) })) };
}

/** One line as a ribbon: its name, from and to, how many stops, its place of eleven, previous and next. */
export function lineView(d: PhoneDeps, id: LineId): LineView {
  const info = lineInfo(id);
  return { kind: 'line', name: info.name, fromTo: info.fromTo, stops: info.stops.length, at: info.at,
    prev: () => d.openLine(gridStep(id, -1)), next: () => d.openLine(gridStep(id, 1)), follow: () => d.openStop(id, d.defaultStop(id)) };
}

/** The stops of a line in the line's own order. `station` is the app's station the list is open on: its row gets the note and the muscle chips. */
export function stopsView(d: PhoneDeps, id: LineId, station: number): StopsView {
  const info = lineInfo(id);
  const stops: Stop[] = info.stops.map(s => ({
    plain: s.plain, latin: s.latin, note: s.station === station ? s.note : undefined, station: s.station, current: s.station === station,
    muscles: s.muscles.map(k => ({ label: d.plainName?.(k) ?? d.nameOf(k), latin: d.plainName?.(k) ? d.nameOf(k) : undefined, go: () => d.openMuscle(k, 'B') })),
    go: () => d.openStop(id, s.station),
  }));
  const e = info.evidence;
  return { kind: 'stops', name: info.name, does: info.does, evidence: { confirmed: e.confirmed, tested: e.tested, text: e.text }, stops,
    tight: info.tight || undefined, cue: info.cue || undefined, close: () => d.closeStops() };
}

/** A nerve: its name, where it comes from and the roots, and chips for what it connects to: its branches, then the muscles it supplies. */
export function nerveView(d: PhoneDeps, id: string): NerveView {
  const n = nerveOf(id); if (!n) throw new Error(`views: no nerve ${id}`);
  const fromName = n.from ? (nerveOf(n.from)?.name ?? n.from) : '';
  const fromTo = [fromName && `From the ${fromName.toLowerCase()}`, n.roots.length && `roots ${rootsText(n.roots)}`].filter(Boolean).join(' · ');
  const chips: Link[] = [
    ...branchesOf(id).map(b => ({ label: nerveOf(b)?.name ?? b, note: 'Branch', go: () => d.openNerve(b) })),
    ...musclesOf(id).map(muscleLink(d)),
  ];
  return { kind: 'nerve', name: n.name, fromTo, chips };
}
/** The supply lists name muscles as the atlas rows do ("Biceps femoris"); the card opens them by key. */
export function muscleLink(d: PhoneDeps): (name: string) => Link {
  const keyOf = new Map<string, string>();
  for (const r of d.atlas.rows) keyOf.set(r.name, r.key);
  return name => { const k = keyOf.get(name) ?? name; return { label: d.plainName?.(k) ?? name, latin: undefined, go: () => d.openMuscle(k, 'B') }; };
}

/** Search: the typed text's hits in the phone's order (findHits), or before anything is typed the regions and recent picks. */
export function searchView(d: PhoneDeps, query: string): SearchView {
  const q = query.trim();
  const rowOf = (h: Hit): SearchRow => ({
    name: h.name, latin: h.latin, kind: h.id === 'map' ? 'All lines' : KIND[h.kind],
    go: () => {
      if (h.kind === 'muscle' || h.kind === 'fascia') d.openMuscle(h.id, 'B');
      else if (h.kind === 'line' && h.id !== 'map') d.openLine(h.id as LineId);
      else if (h.kind === 'station') { const [id, at] = h.id.split(':'); d.openStop(id as LineId, Number(at)); }
      else if (h.kind === 'nerve') d.openNerve(h.id);
      else d.openOther(h);
    },
  });
  return {
    kind: 'search', query,
    rows: q ? findHits(q, d.atlas).map(rowOf) : [],
    regions: d.regions.map(r => ({ label: r.name, go: r.go })),
    recent: q ? [] : d.recent().map(rowOf),
  };
}

/** The layers card: the two other layers as round checks, Depth in Muscles only, Male or Female, About, and the more links. */
export function layersView(d: PhoneDeps): LayersView {
  const names: Record<Tab, string> = { mus: 'Muscles', fas: 'Fascia', nerve: 'Nerves' };
  const L = d.layers, main = L.main();
  return {
    kind: 'layers',
    adds: (['mus', 'fas', 'nerve'] as Tab[]).filter(t => t !== main).map(t => ({ label: names[t], checked: L.added(t), set: (on: boolean) => L.setAdded(t, on) })),
    depth: L.inMuscles() ? { value: L.depth(), set: (v: number) => L.setDepth(v) } : null,
    sex: L.sex(), setSex: s => L.setSex(s), about: () => L.about(),
    more: L.more.map(m => ({ label: m.label, go: m.go })),
  };
}
