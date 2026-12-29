// Area f: the three layouts of the page and what they leave of the figure.
//   wide   the figure fills the page, the facts column and the key lie over it
//   mid    the figure on top, the facts under it, and the page scrolls. A tablet held across has the figure at the left and the facts at the right
//   phone  upright or on its side: the figure has the whole screen, and the card at the bottom holds the menu and the facts (src/phone), and nothing else scrolls
// The widths stand in src/styles/layout.css and phone-frame.css as well: change both.
import { reduceMotion } from '../viewer';

export type Rect = [x0: number, y0: number, x1: number, y1: number];
export interface Covers { W: number; H: number; rects: Rect[]; middle?: [x: number, y: number]; over?: Rect } // size of the canvas, what lies over it, in its pixels, and the middle of what is free where that is not its own; over: what has been opened over the picture for a moment. Names do not move away from it, those under it are left out
export type Mode = 'wide' | 'mid' | 'phone';

const is = (q: string) => window.matchMedia(q).matches;
/** Figure and facts beside each other. */
export const isWide = () => is('(min-width:1080px)');
/** The facts are under the figure, or at its right on a page that is lying; the page scrolls. */
export const isNarrow = () => is('(max-width:1079.98px)');
/** Upright or on its side: menu and facts are a sheet over the figure. */
export const PHONE = '(max-width:699.98px),(max-width:1079.98px) and (max-height:500px)', isPhone = () => is(PHONE);
/** Little room at the figure: the layers fold into one word (src/ui/rail.ts). Also a tablet or window that is too low for them. The widths stand in src/styles/rail.css as well: change both. */
export const FOLDS = `${PHONE},(max-width:899.98px) and (max-height:889.98px),(max-width:1079.98px) and (max-height:579.98px)`, folds = () => is(FOLDS);
/** The picture is so narrow that only short names fit beside the figure: a phone, and a tablet held across (names.css). */
export const isTight = () => isPhone() || is('(min-width:900px) and (max-width:1079.98px) and (orientation:landscape)');
/** What the rest of the page needs of the sheet of a phone. On other layouts it is not on. */
interface SheetOn { on(): boolean; show(): void; uncover(): void }
let sheet: SheetOn | null = null, covered = { right: 0, bottom: 0 }; // covered: px of the canvas that lie under it
export function useSheet(s: SheetOn) { sheet = s; }
export function setCovered(right: number, bottom: number) { covered = { right, bottom }; }
export const onSheet = () => !!sheet?.on();
export const mode = (): Mode => isPhone() ? 'phone' : isNarrow() ? 'mid' : 'wide';

const $ = (s: string) => document.querySelector<HTMLElement>(s)!;

/** What may lie over the figure. Names keep clear of it. On a narrow page the facts and the foot scroll away behind the stage and cover nothing; the sheet of a phone comes on top of these. */
const COVERS = '.card, .panel, .key, .keyopen, .zoom, .camrow, .foot, .trainbar, .legend, .welcome, .caption, .railfold, .railrows';

/** Reads the covers once, and again when one of them changes its size: reading in every frame would lay out the page. */
export function createCovers(canvas: HTMLElement, changed: () => void) {
  let now: Covers | null = null; const words = $('#rail-rows');
  function get(): Covers {
    if (now) return now; const r = canvas.getBoundingClientRect(), rects: Rect[] = [], narrow = isNarrow(); let over: Rect | undefined;
    if (!narrow) { const b = $('#facts').getBoundingClientRect(); if (b.width) rects.push([0, 0, b.right - r.left + 4, r.height]); } // the ground of the column, from top to bottom (layout.css)
    document.querySelectorAll<HTMLElement>(COVERS).forEach(e => { if (narrow && !e.closest('.stage')) return; const b = e.getBoundingClientRect(), at: Rect = [b.left - r.left - 4, b.top - r.top - 4, b.right - r.left + 4, b.bottom - r.top + 4]; if (!b.width) return; if (e !== words || !folds()) rects.push(at); else if (e.closest('.rail.open')) over = at; });
    if (onSheet()) {
      const s = (document.querySelector<HTMLElement>('.ph-card') ?? $('#shead')).getBoundingClientRect(), { right, bottom } = covered, { width: W, height: H } = r; // the card of the phone (src/phone/controller.ts)
      rects.push([s.left - r.left, s.width < W - 1 ? s.top - r.top : H - Math.max(bottom, s.height), W, H]); return now = { W, H, rects, middle: [(W - right) / 2, (H - bottom) / 2], over };
    }
    return now = { W: r.width, H: r.height, rects, over };
  }
  return { get, renew() { now = null; changed(); }, watch() { const ro = new ResizeObserver(() => { now = null; changed(); }); [canvas, ...document.querySelectorAll(COVERS)].forEach(e => ro.observe(e)); } };
}

/** The part of the canvas between the facts and what stands at its right side: what the camera is sent to goes into the middle of it. */
export function freeArea(canvas: HTMLElement): { W: number; H: number; left: number; right: number; low: number } {
  const v = canvas.getBoundingClientRect(); if (onSheet()) { const W = Math.max(1, v.width - covered.right), H = Math.max(1, v.height - covered.bottom); return { W, H, left: 0, right: W, low: H }; } // V.leave() has the camera look at the middle of that
  const W = v.width || 1, H = v.height || 1, facts = document.querySelector('#facts')?.getBoundingClientRect(), key = document.querySelector('.key');
  let left = 0, right = W, low = H;
  const k = key && isWide() && !key.classList.contains('on') ? key.getBoundingClientRect() : null; if (k?.width && k.width < W * 0.35) right = k.left - v.left; // opened by hand it is closed again soon
  if (!isNarrow() && facts?.width && facts.top < v.bottom - 1 && facts.bottom > v.top) { if (facts.width < W * 0.6) left = facts.right - v.left; else low = Math.min(H, Math.max(H * 0.4, facts.top - v.top)); }
  if (right - left < W * 0.25) { left = 0; right = W; }
  return { W, H, left, right, low };
}

/** On a narrow page: scrolls so far that the facts begin right under the figure, or level with it when they stand beside it. True when it had to. On a phone the sheet comes up beside the figure. */
export function showFacts(): boolean {
  if (onSheet()) { sheet!.show(); return false; }
  if (isWide()) return false;
  const el = $('#facts'), facts = el.getBoundingClientRect(), stage = $('#stage').getBoundingClientRect(), start = facts.left >= stage.right - 1 ? stage.top : stage.bottom;
  if (facts.top >= Math.max(0, start - 8) && facts.top < innerHeight - 60) return false; // below the edge: a page zoomed in so far that the figure fills it
  el.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' }); return true;
}

/** To a page that begins further down in its place, such as that of a line under the list of all lines: its heading comes to the top and gets the focus. */
/** On a phone: the figure must be seen, so a full sheet goes down to half. True when there is a sheet. */
export function showFigure(): boolean { if (!onSheet()) return false; sheet!.uncover(); return true; }

export function toHeading(h: HTMLElement) { if (onSheet()) sheet!.show(); h.tabIndex = -1; h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'start' }); }

/** The back button of a phone. The Android app sends a cancelable `bodymap:back`: the first of these that had something to close uses it up.
    Not cancelled, it becomes Alt + Left, a step back in what was looked at (src/history), except on a phone: its last step was the whole figure, and `leave` says that the app is left now.
    Each returns whether it closed something. */
export function onBack(...shut: (() => boolean)[]) {
  document.addEventListener('bodymap:back', e => { if (shut.some(f => f())) e.preventDefault(); else if (onSheet() && (e as CustomEvent).detail) (e as CustomEvent).detail.leave = true; });
}

/** The links at the start of the page. The browser would write the place into the address, which names what is shown (src/history). */
function initSkips() {
  document.querySelectorAll<HTMLAnchorElement>('a.skip').forEach(a => a.addEventListener('click', e => { e.preventDefault(); $(a.getAttribute('href')!).focus({ preventScroll: true }); if (a.getAttribute('href') === '#facts') showFacts(); }));
}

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
    const tops = words.map(b => b.getBoundingClientRect()).filter(r => r.height).map(r => Math.round(r.top)); if (!tops.length) return; // the menu of a phone is closed
    const rows = isWide() || onSheet() ? 1 : new Set(tops).size; root.style.setProperty('--rows', String(rows)); root.classList.toggle('wraps', rows > 1);
  }
  fit(); const ro = new ResizeObserver(fit); [probe, bar, ...words].forEach(e => ro.observe(e));
}

/** What the page needs once, on every layout. */
export function initLayout() {
  initSkips(); fitText($('.tabs'));
  const thin = window.matchMedia('(max-width:359.98px)'), find = $('#mv-q') as HTMLInputElement, hint = find.placeholder, hinted = () => { find.placeholder = thin.matches ? 'Muscle, C6' : hint; }; hinted(); thin.addEventListener('change', hinted); // no room for all of it
}
