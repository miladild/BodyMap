// What the reader looked at: the views, their URL hash, the Back/Forward list and the kept favourites. Pure, no DOM.
export type Kind = 'home' | 'muscle' | 'bone' | 'movement' | 'compare' | 'line' | 'exercise' | 'learn' | 'session' | 'nerve' | 'level';
export interface View { kind: Kind; id: string; b?: string; side?: 'L' | 'R' | 'B'; step?: number } // b: second movement of a comparison, or the list a session link carries; step: station of a tour, from 0

export const HOME: View = { kind: 'home', id: '' };
const KINDS: Kind[] = ['muscle', 'bone', 'movement', 'compare', 'line', 'exercise', 'learn', 'session', 'nerve', 'level'];
const ID = /^[\w.-]{1,80}$/;

export const same = (a: View, b: View) => a.kind === b.kind && a.id === b.id && a.b === b.b && a.step === b.step; // another side of a muscle is the same view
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
  const [first, ...rest] = hash.replace(/^#/, '').split('&'), [kind, value = ''] = first.split('=') as [Kind, string?];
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

/** Back and Forward over the views, like a browser. It starts at the page as it opens. */
export class Trail {
  private list: View[] = [HOME]; private at = 0;
  constructor(private max = 60) {}
  get here() { return this.list[this.at]; }
  get canBack() { return this.at > 0; }
  get canForward() { return this.at < this.list.length - 1; }
  push(v: View) {
    if (same(v, this.here)) { this.list[this.at] = v; return; }
    this.list.splice(this.at + 1); this.list.push(v); if (this.list.length > this.max) this.list.shift(); this.at = this.list.length - 1;
  }
  back(): View | null { return this.canBack ? this.list[--this.at] : null; }
  forward(): View | null { return this.canForward ? this.list[++this.at] : null; }
  /** The reader closed the card: back to what is under it, and Forward opens it again. */
  closed() { while (this.at > 0 && onCard(this.here)) this.at--; }
}

export interface Kept { recent: View[]; favs: View[] }
export const RECENT = 12, FAVS = 30;
export const starrable = (v: View) => v.kind === 'muscle' || v.kind === 'movement' || v.kind === 'nerve';
const listed = (v: View) => v.kind !== 'home' && v.kind !== 'learn' && v.kind !== 'session';

/** What storage held; anything that is not a view is dropped. */
export function readKept(text: string | null): Kept {
  const views = (x: unknown, max: number): View[] => (Array.isArray(x) ? x : []).map(v => typeof v?.id === 'string' ? fromHash(toHash(v)) : null).filter((v): v is View => !!v && listed(v)).slice(0, max);
  try { const o = JSON.parse(text || '{}'); return { recent: views(o?.recent, RECENT), favs: views(o?.favs, FAVS) }; } catch { return { recent: [], favs: [] }; }
}
export function visit(k: Kept, v: View) { if (listed(v)) k.recent = [v, ...k.recent.filter(x => !same(x, v))].slice(0, RECENT); }
export const isFav = (k: Kept, v: View) => k.favs.some(x => same(x, v));
export function toggleFav(k: Kept, v: View): boolean {
  const on = !isFav(k, v); k.favs = on ? [v, ...k.favs].slice(0, FAVS) : k.favs.filter(x => !same(x, v)); return on;
}
