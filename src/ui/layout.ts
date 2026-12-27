// Area f: the three layouts of the page and what they leave of the figure.
//   wide   the figure fills the page, the facts column and the key lie over it
//   mid    the figure on top, the facts under it
//   phone  the same, narrower, with the places in a bar at the bottom
// The widths stand in src/styles/layout.css as well: change both.
import { reduceMotion } from '../viewer';

export type Rect = [x0: number, y0: number, x1: number, y1: number];
export interface Covers { W: number; H: number; rects: Rect[] } // size of the canvas, and what lies over it, in its pixels
export type Mode = 'wide' | 'mid' | 'phone';

const is = (q: string) => window.matchMedia(q).matches;
/** Figure and facts beside each other. */
export const isWide = () => is('(min-width:1080px)');
/** The facts are under the figure. */
export const isNarrow = () => is('(max-width:1079.98px)');
export const isPhone = () => is('(max-width:699.98px)');
export const mode = (): Mode => isPhone() ? 'phone' : isNarrow() ? 'mid' : 'wide';

const $ = (s: string) => document.querySelector<HTMLElement>(s)!;

/** What may lie over the figure. Names keep clear of it. */
const COVERS = '.card, .panel, .key, .keyopen, .camrow, .foot, .trainbar, .welcome';

/** Reads the covers once, and again when one of them changes its size: reading in every frame would lay out the page. */
export function createCovers(canvas: HTMLElement, changed: () => void) {
  let now: Covers | null = null;
  function get(): Covers {
    if (now) return now; const r = canvas.getBoundingClientRect(), rects: Rect[] = [];
    document.querySelectorAll<HTMLElement>(COVERS).forEach(e => { const b = e.getBoundingClientRect(); if (b.width) rects.push([b.left - r.left - 4, b.top - r.top - 4, b.right - r.left + 4, b.bottom - r.top + 4]); });
    return now = { W: r.width, H: r.height, rects };
  }
  return { get, watch() { const ro = new ResizeObserver(() => { now = null; changed(); }); [canvas, ...document.querySelectorAll(COVERS)].forEach(e => ro.observe(e)); } };
}

/** The part of the canvas between the facts and what stands at its right side: what the camera is sent to goes into the middle of it. */
export function freeArea(canvas: HTMLElement): { W: number; H: number; left: number; right: number; low: number } {
  const v = canvas.getBoundingClientRect(), W = v.width || 1, H = v.height || 1, facts = document.querySelector('#facts')?.getBoundingClientRect(), key = document.querySelector('.key');
  let left = 0, right = W, low = H;
  const k = key && isWide() && !key.classList.contains('on') ? key.getBoundingClientRect() : null; if (k?.width && k.width < W * 0.35) right = k.left - v.left; // opened by hand it is closed again soon
  if (facts?.width && facts.top < v.bottom - 1 && facts.bottom > v.top) { if (facts.width < W * 0.6) left = facts.right - v.left; else low = Math.min(H, Math.max(H * 0.4, facts.top - v.top)); }
  if (right - left < W * 0.25) { left = 0; right = W; }
  return { W, H, left, right, low };
}

/** On a narrow page: scrolls so far up that the facts begin right under the figure. True when it had to. */
export function showFacts(): boolean {
  if (isWide()) return false;
  const facts = $('#facts');
  if (facts.getBoundingClientRect().top >= $('#stage').getBoundingClientRect().bottom - 8) return false;
  facts.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' }); return true;
}

/** The back button of a phone. The Android app sends a cancelable `bodymap:back`: the first of these that had something to close uses it up.
    Not cancelled, it becomes Alt + Left, a step back in what was looked at (src/history). Each returns whether it closed something. */
export function onBack(...shut: (() => boolean)[]) {
  document.addEventListener('bodymap:back', e => { if (shut.some(f => f())) e.preventDefault(); });
}

/** "More" in the bar at the bottom of a phone: the places that have no room of their own there. */
export function initLayout() {
  const bar = $('.tabs'), more = $('#more-btn');
  const set = (on: boolean) => { bar.classList.toggle('more', on); more.setAttribute('aria-expanded', String(on)); };
  more.addEventListener('click', () => set(!bar.classList.contains('more')));
  document.addEventListener('click', e => { if (e.target !== more) set(false); });
  return { /** Closes "More". False when it was not open. */ shutMore() { const on = bar.classList.contains('more'); if (on) { set(false); more.focus(); } return on; } };
}
