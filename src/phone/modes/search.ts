// The Search mode (DESIGN.md sections 4, 7 and 8; screens/7-search.png). Before anything is typed: the app's eight body regions (a region opens
// its muscles), then favourites and recent views. Typed: every match lit on the body at once (muscles, fascia rows and bones), the camera fits
// them above the card, and the deepest match is peeled to, as a pick is (DESIGN.md section 4, Depth). A pick leaves search and opens the thing;
// its back pill returns to search with the same text. Lines, nerves and the rest are listed but have no part of their own to light.
import { REGIONS } from '../../dissect-data';
import { nerveIds, nerveOf } from '../../nerve/model';
import { reduceMotion } from '../../viewer';
import type { Part, Row, SideChoice } from '../../types';
import type { LineId } from '../content/lines';
import { findHits, type Hit } from '../content/find';
import { searchView, type PhoneDeps } from '../views';
import type { BodyLook, ModeCtx, PhoneMode } from '../mode';
import type { CardView, SearchRow } from '../types';
import type { SearchCardView } from '../cards/search';

/** The hits for one typed text, with the rows and parts they name. Kept for the last text only. */
interface Matches { q: string; hits: Hit[]; rows: Map<string, Row> }

export function searchMode(ctx: ModeCtx): PhoneMode {
  let region: { title: string; rows: Row[] } | null = null; // a region opened from the list before typing
  let memo: Matches = { q: '', hits: [], rows: new Map() };
  let fitted = false, peelBefore = 0;                       // fitted: the camera has moved to the matches

  /** The hits for the text: findHits (content/find.ts), the rows by id. Computed once per text. */
  function matchesOf(q: string): Matches {
    if (memo.q !== q || !memo.rows.size) { // the rows are empty until the model has loaded: then it is asked again
      const atlas = ctx.deps().atlas;
      memo = { q, hits: q ? findHits(q, atlas) : [], rows: new Map([...atlas.rows].map(r => [r.id, r] as const)) };
    }
    return memo;
  }
  /** The parts that light for the text, the muscles among them (the camera frames and turns to those), and the peel level (0 to 4) that
   *  shows all of them. The app hides a layer at or above the peel level (part-state.ts: depth <= peel), so the shallowest matched muscle's
   *  layer is the one left on top: peel = its depth - 1. Muscles and bones light; fascia rows, lines and nerves do not (the list shows them). */
  function litOf(q: string): { parts: Part[]; muscles: Part[]; peel: number } {
    const m = matchesOf(q), byGid = new Map(ctx.parts().map(p => [p.gid, p] as const));
    const parts: Part[] = [], muscles: Part[] = []; let depth = Infinity;
    for (const h of m.hits) {
      if (h.kind === 'muscle') { const r = m.rows.get(h.id); if (r) { parts.push(...r.parts); muscles.push(...r.parts); depth = Math.min(depth, r.depth); } }
      else if (h.kind === 'bone') { const p = byGid.get(Number(h.id)); if (p) parts.push(p); }
    }
    return { parts, muscles, peel: depth === Infinity ? 0 : Math.max(0, Math.min(4, depth - 1)) };
  }

  /** The side that shows the parts best, as the muscle mode picks it (modes/muscle.ts bestSide): the front or the back, whichever more of
   *  their surface faces, from the outward normals of the form on show. */
  function sideOf(parts: Part[]): number | null {
    const female = ctx.morph() >= 0.5; let f = 0, b = 0;
    for (const p of parts) { const N = female ? p.nfm : p.nm; for (let i = 2; i < N.length; i += 3) { if (N[i] > 0.2) f++; else if (N[i] < -0.2) b++; } }
    return f === b ? null : b > f ? 180 : 0;
  }

  /** The camera fits every match above the card, from the side that shows them best; the peel leaves the shallowest match on top. */
  function fit() {
    const q = ctx.card().query.trim(), cam = ctx.camera();
    const { parts, muscles, peel } = q ? litOf(q) : { parts: [], muscles: [], peel: 0 };
    if (!parts.length) { if (fitted) { fitted = false; ctx.peel.set(peelBefore); cam?.rest(!reduceMotion); } return; }
    const frame = muscles.length ? muscles : parts;
    ctx.peel.hold(peel);
    cam?.frame(ctx.boxOf(frame), ctx.covered(), sideOf(frame), undefined);
    fitted = true;
  }

  /** The views' inputs: the controller's links (each pushes "Search" as its step, see controller.ts), with the regions and recent list here. */
  function deps(): PhoneDeps {
    return { ...ctx.deps(), regions: REGIONS.map(name => ({ name, go: () => openRegion(name) })), recent: () => [] };
  }
  /** Favourites, then recent views (src/history, through the app): their own kind and "★ favourite" or "recent" as the second line. The
   *  phone opens them with its own openers (go: the card of the kind, no desktop panel); the step back is the search with the same text. */
  function recentRows(): SearchRow[] {
    const q = ctx.card().query;
    return ctx.app().recentViews().map(m => ({ name: m.text, latin: m.sub, kind: m.view.kind, go: () => openRecent(m.view, q) }));
  }
  function openRecent(v: { kind: string; id: string; side?: string }, q: string) {
    ctx.trail.push('Search', () => ctx.search(true, q));
    if (v.kind === 'muscle') ctx.go.muscle(v.id, (v.side === 'L' || v.side === 'R' ? v.side : 'B') as SideChoice); // the app records a muscle it opens
    else if (v.kind === 'line') { ctx.app().record('line', v.id); ctx.go.line(v.id as LineId); }
    else if (v.kind === 'nerve') { ctx.app().record('nerve', v.id); ctx.go.nerve(v.id); }
    else if (v.kind === 'movement') ctx.go.page('move'); // the Movements page (More); the movement itself is found there by its name
    else { ctx.trail.pop(); ctx.search(false); ctx.app().openOther({ kind: v.kind as Hit['kind'], id: v.id, name: v.id }); } // a bone or a root level: the search's own opener, as for a typed hit (no phone card yet)
  }
  /** Every nerve of the app, before anything is typed (the nerves list; the nerve card's "List of all nerves" comes here). */
  function nerveRows(): SearchRow[] {
    const d = deps();
    return nerveIds().filter(id => nerveOf(id)).map(id => ({ name: nerveOf(id)!.name, kind: 'nerve', go: () => d.openNerve(id) }));
  }
  /** A region opens its muscles (the app's own grouping, dissect-data.ts REGION): the list, and the camera on them, from the side they face. */
  function openRegion(name: string) {
    const rows = [...ctx.deps().atlas.rows].filter(r => r.region === name).sort((a, b) => a.depth - b.depth || b.size - a.size);
    region = { title: name, rows };
    ctx.render();
    queueMicrotask(() => { const parts = rows.flatMap(r => r.parts); if (parts.length) { fitted = true; ctx.camera()?.frame(ctx.boxOf(parts), ctx.covered(), sideOf(parts), undefined); } }); // after the card is painted: its height is known
  }
  /** The muscle rows of the open region, opened as a pick. No second line: the region is the heading. */
  function regionRows(rows: Row[]): SearchRow[] {
    const d = deps();
    return rows.map(r => ({ name: r.name, latin: '', kind: 'muscle', go: () => d.openMuscle(r.id, 'B') }));
  }

  return {
    view(): CardView {
      const q = ctx.card().query, typed = q.trim() !== '';
      if (typed) region = null;
      const v = searchView(deps(), q);
      if (typed) return v;
      const out: SearchCardView = { ...v, recent: recentRows(), nerves: nerveRows() };
      if (region) { const r = region; out.region = { title: r.title, rows: regionRows(r.rows), back: () => { region = null; ctx.render(); } }; }
      return out;
    },
    enter() {
      region = null; peelBefore = ctx.peel.get();
      queueMicrotask(fit); // after the controller has painted the card, so the camera knows the card's height
    },
    leave() {
      region = null;
      if (fitted) { fitted = false; ctx.peel.set(peelBefore); ctx.camera()?.rest(!reduceMotion); }
    },
    query() {
      region = null;
      queueMicrotask(fit);
    },
    look(): BodyLook | null {
      const q = ctx.card().query.trim();
      if (!q) return null;
      const { parts } = litOf(q);
      return parts.length ? { lit: new Set(parts.map(p => p.gid)), pale: new Set(), hidden: new Set() } : null;
    },
  };
}
