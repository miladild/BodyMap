// What the reader looked at: the views, their URL hash, the Back/Forward list and the kept favourites. Pure, no DOM.
import type { Pose } from '../state';

export type Kind = 'home' | 'muscle' | 'bone' | 'movement' | 'compare' | 'line' | 'learn' | 'session' | 'nerve' | 'level';
export interface View { kind: Kind; id: string; b?: string; side?: 'L' | 'R' | 'B'; step?: number } // b: second movement of a comparison, or the list a session link carries; step: station of a tour, from 0

export const HOME: View = { kind: 'home', id: '' };
export const NETWORK: View = { kind: 'nerve', id: 'all' }; // the whole nerve network, with the list of all nerves beside it
const KINDS: Kind[] = ['muscle', 'bone', 'movement', 'compare', 'line', 'learn', 'session', 'nerve', 'level'];
const OLD: Record<string, Kind> = { exercise: 'movement' }; // links and storage from when a movement had two pages
const ID = /^[\w.-]{1,80}$/;

export const same = (a: View, b: View) => a.kind === b.kind && a.id === b.id && a.b === b.b && a.step === b.step; // another side of a muscle is the same view
export const isNetwork = (v: View) => same(v, NETWORK);
export const onCard = (v: View) => v.kind === 'muscle' || v.kind === 'bone';

export function toHash(v: View): string {
  if (v.kind === 'home') return '';
  if (v.kind === 'session') return '#session';
  if (v.kind === 'compare') return `#compare=${v.id},${v.b}`;
  const side = v.side && v.side !== 'B' ? `&side=${v.side}` : '', step = v.kind === 'learn' ? `&step=${(v.step ?? 0) + 1}` : '';
  return `#${v.kind}=${v.id}${side}${step}`;
}
/** Null for anything that is not a view: an empty hash, an anchor of the page, a mistyped address. */
export function fromHash(hash: string): View | null {
  const [first, ...rest] = hash.replace(/^#/, '').split('&'), [name, value = ''] = first.split('='), kind = (Object.hasOwn(OLD, name) ? OLD[name] : name) as Kind;
  if (!KINDS.includes(kind)) return null;
  if (kind === 'session') return value ? { kind, id: '', b: value.slice(0, 8000) } : { kind, id: '' }; // b is checked by the session, and not kept
  const [id, b] = value.split(','); if (!ID.test(id)) return null;
  const extra = new Map(rest.map(x => x.split('=') as [string, string]));
  if (kind === 'compare') return b && ID.test(b) && b !== id ? { kind, id, b } : null;
  if (kind === 'learn') return { kind, id, step: /^\d{1,3}$/.test(extra.get('step') ?? '') ? Math.max(0, +extra.get('step')! - 1) : 0 };
  const side = extra.get('side');
  return side === 'L' || side === 'R' ? { kind, id, side } : { kind, id };
}

/** A hash written as a view that is none, to be taken out of the address. An anchor of the page is left alone. */
export const badHash = (hash: string) => !fromHash(hash) && (hash.includes('=') || KINDS.includes(hash.replace(/^#/, '').split('&')[0] as Kind));

/** A button of a page: itself, and which one it was among those with the same words, for a page that is drawn anew. */
export interface Pressed { el: HTMLElement; page: Element; text: string; nth: number }
/** Where the reader was when a view was left. For this visit only: neither the address nor the storage holds it. */
export interface Where {
  place: string; list: boolean;    // the open place, and whether its list is there, not the page of one thing
  card: boolean;                   // the facts of a part lie over it
  top: number; box: Element;       // how far it was scrolled, and what scrolls: the document on a narrow page
  text: string;                    // in the search field of the list
  pressed?: Pressed;               // what they pressed on the page: Back from the facts of a part gives it the focus again
  look: Pose & { fit: number } | null; // the camera, unless a view had sent it there; fit: how far the whole figure was away then, which changes with the window
  net: boolean;                    // the whole nerve network was drawn, by itself or over something else
  sheet?: { at: 'low' | 'half' | 'full'; page: 'menu' | 'place' | 'key' }; // on a phone: how far the sheet was up, and what was in it
  under?: View;                    // what the figure still showed when the reader had gone to a list by hand
}
const PLACE: Partial<Record<Kind, string>> = { line: 'lines', nerve: 'nerves', level: 'nerves', movement: 'move', compare: 'move', session: 'session', learn: 'learn' };
/** The reader has the page of this view in front, not something else that was opened since by the name of a place or "All nerves". */
export const inFront = (v: View, w: Where) => onCard(v) ? w.card : !w.card && (v.kind === 'home' || PLACE[v.kind] === w.place && w.list === (v.kind === 'level' || v.kind === 'session' || isNetwork(v)));

/** Back and Forward over the views, like a browser. It starts at the page as it opens. */
export class Trail {
  private list: { v: View; left: Where | null }[] = [{ v: HOME, left: null }]; private at = 0;
  constructor(private max = 60) {}
  get here() { return this.list[this.at].v; }
  get left() { return this.list[this.at].left; } // where this one was left, if it was
  get before() { return this.at > 0 ? this.list[this.at - 1] : null; } // what Back leads to
  get canBack() { return this.at > 0; }
  get canForward() { return this.at < this.list.length - 1; }
  push(v: View) {
    if (same(v, this.here)) { this.list[this.at].v = v; if (v.kind === 'home') this.list[this.at].left = null; return; }
    this.list.splice(this.at + 1); this.list.push({ v, left: null }); if (this.list.length > this.max) this.list.shift(); this.at = this.list.length - 1;
  }
  /** Notes where the reader is, before something else opens. A list they went to by hand becomes an entry of its own, so that Back finds it. */
  leave(w: Where) {
    const under = this.under();
    if (!inFront(this.here, w)) { if (w.card) return; this.push(HOME); }
    this.list[this.at].left = under && this.here.kind === 'home' ? { ...w, look: null, under } : w;
  }
  /** What the figure shows without a card: the last view that is none. Undefined at the start. */
  private under() { let i = this.at; while (i > 0 && onCard(this.list[i].v)) i--; const { v, left } = this.list[i]; return v.kind === 'home' ? left?.under : v; }
  back(): View | null { return this.canBack ? this.list[--this.at].v : null; }
  forward(): View | null { return this.canForward ? this.list[++this.at].v : null; }
  /** The reader closed the card: back to what is under it, and Forward opens it again. */
  closed() { while (this.at > 0 && onCard(this.here)) this.at--; }
}

export interface Kept { recent: View[]; favs: View[] }
export const RECENT = 12, FAVS = 30;
export const starrable = (v: View) => v.kind === 'muscle' || v.kind === 'movement' || v.kind === 'nerve' && !isNetwork(v);
const listed = (v: View) => v.kind !== 'home' && v.kind !== 'learn' && v.kind !== 'session';

/** What storage held; anything that is not a view is dropped. */
export function readKept(text: string | null): Kept {
  const views = (x: unknown, max: number): View[] => (Array.isArray(x) ? x : []).map(v => typeof v?.id === 'string' ? fromHash(toHash(v)) : null).filter((v): v is View => !!v && listed(v)).filter((v, i, all) => all.findIndex(x => same(x, v)) === i).slice(0, max);
  try { const o = JSON.parse(text || '{}'); return { recent: views(o?.recent, RECENT), favs: views(o?.favs, FAVS) }; } catch { return { recent: [], favs: [] }; }
}
export function visit(k: Kept, v: View) { if (listed(v)) k.recent = [v, ...k.recent.filter(x => !same(x, v))].slice(0, RECENT); }
export const isFav = (k: Kept, v: View) => k.favs.some(x => same(x, v));
export function toggleFav(k: Kept, v: View): boolean {
  const on = !isFav(k, v); k.favs = on ? [v, ...k.favs].slice(0, FAVS) : k.favs.filter(x => !same(x, v)); return on;
}
