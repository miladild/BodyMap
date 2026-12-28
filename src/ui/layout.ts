// Area f: the three layouts of the page and what they leave of the figure.
//   wide   the figure fills the page, the facts column and the key lie over it
//   mid    the figure on top, the facts under it
//   phone  the same, narrower, with the places in a bar at the bottom
// A phone on its side and a tablet held across have the figure at the left and the facts at the right; the page still scrolls, as on the narrow ones.
// The widths stand in src/styles/layout.css as well: change both.
import { reduceMotion } from '../viewer';

export type Rect = [x0: number, y0: number, x1: number, y1: number];
export interface Covers { W: number; H: number; rects: Rect[] } // size of the canvas, and what lies over it, in its pixels
export type Mode = 'wide' | 'mid' | 'phone';

const is = (q: string) => window.matchMedia(q).matches;
/** Figure and facts beside each other. */
export const isWide = () => is('(min-width:1080px)');
/** The facts are under the figure, or at its right on a page that is lying; the page scrolls. */
export const isNarrow = () => is('(max-width:1079.98px)');
/** Upright or on its side: the places are a bar at the bottom. */
export const isPhone = () => is('(max-width:699.98px),(max-width:1079.98px) and (max-height:500px)');
/** The picture is so narrow that only short names fit beside the figure: a phone, and a tablet held across (names.css). */
export const isTight = () => isPhone() || is('(min-width:900px) and (max-width:1079.98px) and (orientation:landscape)');
export const mode = (): Mode => isPhone() ? 'phone' : isNarrow() ? 'mid' : 'wide';

const $ = (s: string) => document.querySelector<HTMLElement>(s)!;

/** What may lie over the figure. Names keep clear of it. On a narrow page the facts and the foot scroll away behind the stage and cover nothing. */
const COVERS = '.card, .panel, .key, .keyopen, .zoom, .camrow, .foot, .trainbar, .legend, .welcome, .caption';

/** Reads the covers once, and again when one of them changes its size: reading in every frame would lay out the page. */
export function createCovers(canvas: HTMLElement, changed: () => void) {
  let now: Covers | null = null;
  function get(): Covers {
    if (now) return now; const r = canvas.getBoundingClientRect(), rects: Rect[] = [], narrow = isNarrow();
    if (!narrow) { const b = $('#facts').getBoundingClientRect(); if (b.width) rects.push([0, 0, b.right - r.left + 4, r.height]); } // the ground of the column, from top to bottom (layout.css)
    document.querySelectorAll<HTMLElement>(COVERS).forEach(e => { if (narrow && !e.closest('.stage')) return; const b = e.getBoundingClientRect(); if (b.width) rects.push([b.left - r.left - 4, b.top - r.top - 4, b.right - r.left + 4, b.bottom - r.top + 4]); });
    return now = { W: r.width, H: r.height, rects };
  }
  return { get, watch() { const ro = new ResizeObserver(() => { now = null; changed(); }); [canvas, ...document.querySelectorAll(COVERS)].forEach(e => ro.observe(e)); } };
}

/** The part of the canvas between the facts and what stands at its right side: what the camera is sent to goes into the middle of it. */
export function freeArea(canvas: HTMLElement): { W: number; H: number; left: number; right: number; low: number } {
  const v = canvas.getBoundingClientRect(), W = v.width || 1, H = v.height || 1, facts = document.querySelector('#facts')?.getBoundingClientRect(), key = document.querySelector('.key');
  let left = 0, right = W, low = H;
  const k = key && isWide() && !key.classList.contains('on') ? key.getBoundingClientRect() : null; if (k?.width && k.width < W * 0.35) right = k.left - v.left; // opened by hand it is closed again soon
  if (!isNarrow() && facts?.width && facts.top < v.bottom - 1 && facts.bottom > v.top) { if (facts.width < W * 0.6) left = facts.right - v.left; else low = Math.min(H, Math.max(H * 0.4, facts.top - v.top)); }
  if (right - left < W * 0.25) { left = 0; right = W; }
  return { W, H, left, right, low };
}

/** On a narrow page: scrolls so far that the facts begin right under the figure, or level with it when they stand beside it. True when it had to. */
export function showFacts(): boolean {
  if (isWide()) return false;
  const el = $('#facts'), facts = el.getBoundingClientRect(), stage = $('#stage').getBoundingClientRect(), start = facts.left >= stage.right - 1 ? stage.top : stage.bottom;
  if (facts.top >= Math.max(0, start - 8) && facts.top < innerHeight - 60) return false; // below the edge: a page zoomed in so far that the figure fills it
  el.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' }); return true;
}

/** To a page that begins further down in its place, such as that of a line under the list of all lines: its heading comes to the top and gets the focus. */
export function toHeading(h: HTMLElement) { h.tabIndex = -1; h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'start' }); }

/** The back button of a phone. The Android app sends a cancelable `bodymap:back`: the first of these that had something to close uses it up.
    Not cancelled, it becomes Alt + Left, a step back in what was looked at (src/history). Each returns whether it closed something. */
export function onBack(...shut: (() => boolean)[]) {
  document.addEventListener('bodymap:back', e => { if (shut.some(f => f())) e.preventDefault(); });
}

/** The links at the start of the page. The browser would write the place into the address, which names what is shown (src/history). */
function initSkips() {
  document.querySelectorAll<HTMLAnchorElement>('a.skip').forEach(a => a.addEventListener('click', e => { e.preventDefault(); $(a.getAttribute('href')!).focus({ preventScroll: true }); if (a.getAttribute('href') === '#facts') showFacts(); }));
}

/** A dialog has closed: the focus goes back to what opened it. A row of "More" is out of sight by then and cannot take it. */
export function toOpener(from: HTMLElement | null) { from?.focus({ preventScroll: true }); if (from?.closest('.morehelp') && isPhone()) $('#more-btn').focus({ preventScroll: true }); }

/** A row that scrolls where large text leaves no room for all of it: it fades out where it goes on (layout.css). What is marked is brought into view, also by the function that is returned. */
export function scrollRow(row: HTMLElement, marked: string): () => void {
  const ends = () => { row.classList.toggle('before', row.scrollLeft > 4); row.classList.toggle('after', row.scrollLeft + row.clientWidth < row.scrollWidth - 4); };
  const seen = () => { const b = row.querySelector<HTMLElement>(marked); if (b && row.scrollWidth > row.clientWidth + 1) row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: reduceMotion ? 'auto' : 'smooth' }); };
  row.addEventListener('scroll', ends, { passive: true });
  const ro = new ResizeObserver(() => { seen(); ends(); }); [row, ...row.querySelectorAll('button')].forEach(e => ro.observe(e)); // the words too: they change their width when the font arrives
  return seen;
}

const LARGE = 1.25; // from here on the layout for large text
/** Android draws text up to twice as large as the page asks for, and changes neither widths nor em. So a hidden letter is measured, and the rows that the words of the places take.
    layout.css goes by --ts, --rows and the two classes. */
function fitText(bar: HTMLElement) {
  const root = document.documentElement, probe = document.createElement('span'), words = [...bar.querySelectorAll<HTMLElement>('[role=tab]')]; probe.className = 'probe'; $('main').appendChild(probe);
  function fit() {
    const ts = Math.max(1, Math.round(probe.getBoundingClientRect().height) / 100); root.style.setProperty('--ts', String(ts)); root.classList.toggle('bigtext', ts >= LARGE);
    const tops = words.filter(b => !(isPhone() && b.dataset.more !== undefined)).map(b => b.getBoundingClientRect()).filter(r => r.height).map(r => Math.round(r.top)); if (!tops.length) return; // the bar is away while the keyboard is open
    const rows = isWide() ? 1 : new Set(tops).size; root.style.setProperty('--rows', String(rows)); root.classList.toggle('wraps', rows > 1);
  }
  fit(); const ro = new ResizeObserver(fit); [probe, bar, ...words].forEach(e => ro.observe(e));
}

/** The bar at the bottom of a phone: "More" adds the places that have no room in it, and the help, in rows above it. */
export function initLayout() {
  initSkips(); fitText($('.tabs'));
  const thin = window.matchMedia('(max-width:359.98px)'), find = $('#mv-q') as HTMLInputElement, hint = find.placeholder, hinted = () => { find.placeholder = thin.matches ? 'Muscle, C6' : hint; }; hinted(); thin.addEventListener('change', hinted); // no room for all of it
  const bar = $('.tabs'), more = $('#more-btn'), again = $('[data-open=fwd]'), extras = () => [...bar.querySelectorAll<HTMLElement>('[data-more]')].filter(b => !b.hidden);
  const isOpen = () => bar.classList.contains('more');
  function set(on: boolean) {
    if (on === isOpen()) return;
    if (on) again.hidden = !is('(max-width:699.98px)') || $('#h-fwd').getAttribute('aria-disabled') === 'true'; // a header that narrow has no room for it (layout.css)
    const leaves = !on && isPhone() && extras().some(b => b === document.activeElement); // the focused one goes out of sight
    bar.classList.toggle('more', on); more.setAttribute('aria-expanded', String(on)); if (leaves) more.focus({ preventScroll: true });
  }
  more.addEventListener('click', e => {
    set(!isOpen()); if (!isOpen() || e.detail) return; // detail 0: pressed with a key, which goes on in the rows
    const rows = extras(); (rows.find(b => b.getAttribute('aria-selected') === 'true') ?? rows[0])?.focus();
  });
  again.addEventListener('click', () => $('#h-fwd').click());
  document.addEventListener('click', e => { if (e.target !== more) set(false); });
  bar.addEventListener('focusout', e => { const to = e.relatedTarget as Node | null; if (to && !bar.contains(to)) set(false); });
  // before src/ui/places.ts moves to the next place: it may be one that only "More" shows, and what is not shown cannot take the focus
  bar.addEventListener('keydown', e => {
    if (!isPhone() || e.target === more) return;
    if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) { set(true); return; }
    const rows = extras(), i = rows.indexOf(e.target as HTMLElement), by = { ArrowDown: 1, ArrowUp: -1 }[e.key]; if (i < 0 || !by) return;
    e.preventDefault(); rows[(i + by + rows.length) % rows.length].focus();
  }, true);
  return { /** Closes "More". False when it was not open. */ shutMore() { const on = isOpen(); set(false); if (on) more.focus({ preventScroll: true }); return on; } };
}
