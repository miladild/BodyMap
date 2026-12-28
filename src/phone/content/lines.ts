// The fascia data of the phone view: plain names, stops and the figure grid. Text from ./lines.json (the handoff's copy).
// Stations are the app's own: the index in the app's order (src/content.json, LINES[].st), never renumbered.
// The note of each stop and the "tight" and "cue" texts come from the app's content, joined on the line id.
import LINES from './lines.json';
import APP from '../../content.json';

export type LineId = 'SFL' | 'SBL' | 'LL' | 'SPL' | 'DFL' | 'FFL' | 'BFL' | 'SFAL' | 'DFAL' | 'SBAL' | 'DBAL';
export type View = 'front' | 'back' | 'side';
export interface Evidence { confirmed: number | null; tested: number | null; text: string }
/** One stop, in the list order of its line. `station` is the app's 0-based index (the body's markers and the app's state use it). */
export interface LineStop { station: number; plain: string; latin: string; muscles: string[]; note: string }
export interface LineInfo {
  id: LineId; shortName: string; name: string; fromTo: string; does: string; bestView: View; evidence: Evidence;
  listFrom: 'first' | 'last';
  at: number;                 // 1-based place in the figure grid ("2 of 11")
  stops: LineStop[];          // list order: from the upper end, which is listFrom
  tight: string; cue: string; // the app's texts: "When it's tight", "Try this"
}
/** Anchor points on the body per line and view: [x, y, visible] per station, in the app's order (window.ATLAS.anchors). */
export type Anchors = Partial<Record<string, Partial<Record<View, ReadonlyArray<readonly [number, number, boolean] | null | undefined>>>>>;

interface RawLine {
  id: LineId; shortName: string; name: string; fromTo: string; does: string; bestView: View; evidence: Evidence;
  listFrom: 'first' | 'last'; stops: { plain: string; latin: string; muscles: string[] }[];
}
interface AppLine { id: string; tight: string; cue: string; st: [string, string][] }

const RAW = LINES as unknown as RawLine[];
const APP_LINES = (APP as unknown as { LINES: AppLine[] }).LINES;

/** The figure grid, left to right and top to bottom (DESIGN.md section 4). Same order as lines.json. */
export const GRID: readonly LineId[] = ['SFL', 'SBL', 'LL', 'SPL', 'DFL', 'FFL', 'BFL', 'SFAL', 'DFAL', 'SBAL', 'DBAL'];

const byId = new Map(RAW.map(l => [l.id, l] as const));
const appById = new Map(APP_LINES.map(l => [l.id, l] as const));
const cache = new Map<LineId, LineInfo>();

export function lineInfo(id: LineId): LineInfo {
  const hit = cache.get(id); if (hit) return hit;
  const raw = byId.get(id), app = appById.get(id);
  if (!raw || !app) throw new Error(`lines: no line ${id}`);
  // a different station count would mean the two files disagree on the stations: stop instead of guessing
  if (raw.stops.length !== app.st.length) throw new Error(`lines: ${id} has ${raw.stops.length} stops in lines.json and ${app.st.length} in the app`);
  const stops: LineStop[] = raw.stops.map((s, station) => ({ station, plain: s.plain, latin: s.latin, muscles: s.muscles, note: app.st[station][1] }));
  if (raw.listFrom === 'last') stops.reverse();
  const info: LineInfo = {
    id, shortName: raw.shortName, name: raw.name, fromTo: raw.fromTo, does: raw.does, bestView: raw.bestView, evidence: raw.evidence,
    listFrom: raw.listFrom, at: GRID.indexOf(id) + 1, stops, tight: app.tight, cue: app.cue,
  };
  cache.set(id, info);
  return info;
}

/** The line next to this one in the grid, wrapping at the ends (as the prototype's lineStep does). */
export function gridStep(id: LineId, dir: 1 | -1): LineId {
  return GRID[(GRID.indexOf(id) + dir + GRID.length) % GRID.length];
}

/** The app's station the list opens on: the one nearest the middle of the screen (y 422) among those in view.
    Port of defaultStop in prototype/logic.js. Returns the app's station index, not a list position. */
export function defaultStop(id: LineId, effView: 'front' | 'back', anchors: Anchors): number {
  const raw = byId.get(id); if (!raw) return 0;
  const per = anchors[id] ?? {};
  const key: View = per[effView] ? effView : raw.bestView;
  const list = per[key] ?? [];
  let best = 0, bestD = Infinity;
  raw.stops.forEach((_, i) => {
    const a = list[i]; if (!a || !a[2]) return;
    const d = Math.abs(a[1] - 422);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}
