// The sheet of a phone: the figure has the whole screen, and the menu, the pages and the facts lie in a sheet that a finger pulls up from the lower edge.
//   low    only its strip can be seen, with the name of the page in it
//   half   the figure stands above it (on a phone on its side: beside it), and the page scrolls inside
//   full   nearly the whole screen
// Three pages take turns in it: the menu, the open place (src/ui/places.ts, with the facts of a part over it) and the key (src/ui/view-controls.ts).
// Moving it: drag the strip, swipe up anywhere near the lower edge, pull down at the top of a page, tap the strip, or use the arrow keys on it.
// On other layouts the sheet has no box of its own (src/styles/shell.css), and what the menu holds stands in the header and at the figure.
import { h } from '../dom';
import { reduceMotion } from '../viewer';
import { isPhone, PHONE, useSheet } from './layout';

export type At = 'low' | 'half' | 'full';
export type Page = 'menu' | 'place' | 'key';
export interface SheetState { at: At; page: Page }
export interface SheetHooks {
  title(): string;                                          // the name of the open page: of the part, nerve, line or movement, else of the place
  paged(): boolean;                                         // it is the page of one thing, not a list
  lit(): boolean;                                           // something is chosen on the figure
  before(): string | null;                                  // the name of what a step back leads to; null: there is none
  back(): void; list(): void;                               // that step; from the page of one thing to the list of its place
  clear(): void;                                            // the whole figure, with nothing chosen
  shutKey(): void;
  cover(right: number, bottom: number, ms: number): void;   // px of the figure that the sheet covers from now on
  moved(from?: At): void;                                   // it goes to another position: what was sent to the middle of the free part goes there again
  over(): boolean;                                          // something has been opened over the figure, which a step back closes first
  rested(): void;                                           // it has come there
}
export interface Sheet {
  on(): boolean;                                            // the layout is that of a phone
  state(): SheetState; restore(s: SheetState): void;
  open(page: Page): void;                                   // this page is the one in the sheet, which stays where it is
  reveal(): void;                                           // up to half, if it is low
  show(): void;                                             // to half, from below or above: a part was chosen, and it must be seen
  uncover(): void;                                          // down to half, if it is full
  beside(): boolean;                                        // a tap on the ground beside the figure, or on the figure while the sheet is full
  quiet(f: () => void): void;                               // f does not raise a sheet that was put away by hand while something is chosen: only the name in the strip changes
  take(e: PointerEvent, x: number, y: number): boolean;     // a finger on the figure that came from x, y: true when it pulls the sheet up
  step(): boolean;                                          // one step back. False: the figure is whole and the sheet is low
  away(): void;                                             // low, with the menu in it
  sync(): void;                                             // the page or what is chosen has changed
  arrange(): void;                                          // controls that were made since go to their place
}

const MS = 280, SLOP = 7, FLICK = 0.4, NEAR = 80;           // ms of a glide; px before a drag; px per ms of a flick; px past a position in which a flick still stops there
const ZONE = 96, PEEK = 56, FEET = 70;                      // px over the strip in which a swipe up belongs to the sheet; px of the figure that a full sheet leaves; from the middle of the figure to the strip beside it
const LOW_PAGE = 480, SEEN = 'bodymap.sheet';               // px: a page lower than this has no half position (a phone on its side, a page that is enlarged)

export function createSheet(hooks: SheetHooks): Sheet {
  const $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E;
  const el = $('#sheet'), head = $('#shead'), body = $('#sheet-in'), box = $('#facts'), grip = $('#grip'), name = $('#grip-t'), does = $('#grip-do'), up = $('#up'), shut = $('#sheet-x'), root = document.documentElement;
  for (const [type, by] of [['pointerdown', true], ['keydown', false]] as const) window.addEventListener(type, () => { grip.classList.toggle('byhand', by); }, true); // the ring of the focus is for keys
  const focus = (e: HTMLElement) => e.focus({ preventScroll: true });
  let on = false, at: At = 'low', page: Page = 'menu', size = { low: 0, half: 0, full: 0, lying: false }, tall = 0, timer = 0, hush = false, byHand = false, hint = true; // tall: px of it that can be seen; byHand: put away while something was chosen
  const tops: Record<Page, number> = { menu: 0, place: 0, key: 0 };
  try { hint = !localStorage.getItem(SEEN); } catch { /* the hint comes again on the next visit */ }

  /* ---- positions ---- */
  function measure() {
    const H = root.clientHeight, W = root.clientWidth, lying = W >= 540 && H <= 500, one = H < LOW_PAGE || lying, full = one ? H : H - PEEK;
    size = { low: head.offsetHeight, half: one ? full : Math.round(Math.max(280, Math.min(H - 200, H * 0.48))), full, lying };
  }
  const steps = (): At[] => size.half === size.full ? ['low', 'half'] : ['low', 'half', 'full'];
  function draw(px: number) { tall = px; el.style.transform = `translateY(${size.full - px}px)`; }
  function cover(ms: number) { // from half to full the figure stays as it is
    const W = root.clientWidth, w = el.offsetWidth;
    if (size.lying) hooks.cover(at === 'low' ? Math.max(0, W - 2 * (W - w - FEET)) : w, 0, ms); // low: the feet stand beside the strip
    else hooks.cover(0, Math.min(size[at], size.half, size.full - 120), ms);
  }
  function lift() { clearTimeout(timer); if (el.classList.contains('moving')) return; el.classList.add('moving'); el.style.height = `${size.full}px`; draw(size[at]); }
  function rest() { clearTimeout(timer); el.classList.remove('moving'); el.style.transition = el.style.transform = ''; tall = size[at]; el.style.height = `${tall}px`; el.dataset.at = at; ways(); hooks.rested(); }
  function to(next: At, jump = false) {
    if (next === 'full' && size.half === size.full) next = 'half';
    const from = at, moves = next !== at || el.classList.contains('moving'); at = next; if (next !== 'low') { byHand = false; learned(); }
    if (next === 'low' && body.contains(document.activeElement)) focus(grip);
    body.inert = next === 'low'; const ms = jump || reduceMotion ? 0 : MS;
    if (!ms || !moves) rest();
    else { lift(); void el.offsetHeight; el.style.transition = `transform ${ms}ms cubic-bezier(.2,.8,.2,1)`; draw(size[next]); timer = window.setTimeout(rest, ms + 40); }
    root.style.setProperty('--cover', `${size.lying ? 0 : Math.min(size[next], size.half)}px`); root.style.setProperty('--beside', `${size.lying && next !== 'low' ? el.offsetWidth : 0}px`);
    cover(ms); sync(); if (moves) hooks.moved(from); guard();
  }
  function learned() { if (!hint) return; hint = false; try { localStorage.setItem(SEEN, '1'); } catch { /* no storage */ } }
  function putAway() { byHand = hooks.lit(); to('low'); }

  /* ---- a finger, a pen or the mouse pulls it ---- */
  let pull: { id: number; y: number; from: number; on: boolean; last: number; t: number; v: number } | null = null; // from: how tall it was; v: px per ms, upwards
  function begin(id: number, y: number, t: number, now = false) { pull = { id, y, from: el.classList.contains('moving') ? root.clientHeight - el.getBoundingClientRect().top : size[at], on: false, last: y, t, v: 0 }; if (now) start(); }
  function start() { if (!pull) return; pull.on = true; const px = pull.from; lift(); el.style.transition = 'none'; body.inert = false; draw(px); }
  function follow(y: number, t: number) { // t: when the finger was there, which may be a while ago on a slow phone. The figure waits until it is let go: drawn at every step it would hold up the sheet
    if (!pull) return; const dt = t - pull.t; if (dt > 0) { pull.v = 0.6 * (pull.last - y) / dt + 0.4 * pull.v; pull.last = y; pull.t = t; }
    draw(Math.max(size.low, Math.min(size.full, pull.from + pull.y - y)));
  }
  function release(t: number) {
    const p = pull; pull = null; if (!p?.on) return; const v = t - p.t > 90 ? 0 : p.v, all = steps(), dir = Math.sign(v), on = Math.sign(tall - size[at]) === dir; // held still before it was let go: no flick
    const next = Math.abs(v) < FLICK ? all.reduce((best, s) => Math.abs(size[s] - tall) < Math.abs(size[best] - tall) ? s : best) // to the nearest position; a flick goes to the next one in its direction
      : (dir > 0 ? all : all.reverse()).find(s => (size[s] - tall) * dir > (on ? -NEAR : 0) && !(on && s === at)) ?? all.at(-1)!;
    if (next === 'low') putAway(); else to(next);
  }
  head.addEventListener('pointerdown', e => { if (on && !e.button && !pull) begin(e.pointerId, e.clientY, e.timeStamp); });
  const moved = (e: PointerEvent) => {
    if (!pull || e.pointerId !== pull.id) return;
    if (!pull.on) { if (Math.abs(e.clientY - pull.y) < SLOP) return; start(); try { head.setPointerCapture(e.pointerId); } catch { /* it has just been lifted */ } }
    follow(e.clientY, e.timeStamp);
  };
  window.addEventListener('pointermove', moved, { capture: true, passive: true });
  // The button on which a pull began was not pressed; and a slow phone that saw no move sends a click to what has come under the finger since
  let spent = false; window.addEventListener('click', e => { if (spent && e.detail) { e.stopPropagation(); e.preventDefault(); } }, true);
  window.addEventListener('pointerdown', e => { spent = false; if (pull?.on && e.isPrimary) release(e.timeStamp); }, true); // how the last one ended got lost
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, e => {
    if (!pull || (e as PointerEvent).pointerId !== pull.id) return; if (type === 'pointerup') moved(e as PointerEvent); const dragged = pull.on; release(e.timeStamp); if (dragged) spent = true;
  }, true);

  // Chrome goes on in thought after a quick swipe, although nothing scrolls here, and swallows the next tap: what is prevented leaves no such swing
  for (const e of [head, $('#viewport')]) e.addEventListener('touchmove', t => { if (on && t.cancelable) t.preventDefault(); }, { passive: false });

  // In the page: pulled down from its very top the sheet goes along, otherwise the page scrolls. Now and then Chrome sends touches that cannot be prevented, and would begin to
  // scroll where there is nothing to scroll: so it is told beforehand which way it may (sheet.css)
  const fixed = () => box.scrollHeight <= box.clientHeight + 1;
  function ways() { const now = fixed() ? 'none' : box.scrollTop <= 0 ? 'down' : ''; if (box.dataset.scrolls !== now) box.dataset.scrolls = now; } // down: only what lies further down can be scrolled to
  box.addEventListener('scroll', ways, { passive: true }); const grown = new ResizeObserver(ways); for (const e of [box, ...(box.children ?? [])]) grown.observe(e);
  let touch: { id: number; x: number; y: number; t: number } | null = null;
  const atTop = (e: Element | null) => { for (; e && e !== body; e = e.parentElement) if (e.scrollTop > 0) return false; return true; };
  body.addEventListener('touchstart', e => { ways(); touch = on && e.touches.length === 1 ? { id: e.touches[0].identifier, x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp } : null; if (!touch && pull?.id === -1) release(e.timeStamp); }, { passive: true });
  const drawn = (e: TouchEvent) => {
    const t = touch && [...e.changedTouches].find(f => f.identifier === touch!.id); if (!t || !touch) return;
    if (pull?.id !== -1) {
      const dx = t.clientX - touch.x, dy = t.clientY - touch.y; if (!dx && !dy) return;
      const down = dy > Math.abs(dx) && atTop(e.target as Element), rise = -dy > Math.abs(dx) && at === 'half' && size.full > size.half && fixed(); // nothing to scroll: up as well
      if (Math.max(Math.abs(dx), Math.abs(dy)) < SLOP) { if ((down || rise) && e.cancelable && e.type === 'touchmove') e.preventDefault(); return; } // still a tap; the browser must not begin to scroll
      if (pull || !down && !rise) { touch = null; return; } begin(-1, touch.y, touch.t, true);
    }
    if (e.cancelable) e.preventDefault(); follow(t.clientY, e.timeStamp);
  };
  body.addEventListener('touchmove', drawn, { passive: false });
  for (const type of ['touchend', 'touchcancel']) body.addEventListener(type, e => { if (type === 'touchend' && touch) drawn(e as TouchEvent); if (pull?.id === -1) { release(e.timeStamp); spent = true; } touch = null; });

  /* ---- without a swipe ---- */
  grip.addEventListener('click', () => { const all = steps(), next = all[(all.indexOf(at) + 1) % all.length]; if (next === 'low') putAway(); else to(next); });
  grip.addEventListener('keydown', e => { const by = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (!by) return; e.preventDefault(); e.stopPropagation(); const all = steps(), next = all[all.indexOf(at) + by]; if (next === 'low') putAway(); else if (next) to(next); });
  up.addEventListener('click', step);
  shut.addEventListener('click', () => { const lit = hooks.lit(); if (page === 'key') hooks.shutKey(); if (lit) hooks.clear(); away(); });
  $('#places').addEventListener('click', e => { if (on && (e.target as Element).closest('[role=tab]')) toTitle(); }); // the button is gone with the menu
  function toTitle() { const t = box.querySelector<HTMLElement>('[role=tabpanel]:not([hidden]) h2'); if (t) { t.tabIndex = -1; focus(t); } }
  box.addEventListener('focusin', e => { if (on && at === 'half' && (e.target as Element).matches('input[type=search]')) to('full'); }); // its keyboard takes the lower half of the screen

  /* ---- pages ---- */
  function open(p: Page) { if (!on) { page = p; return; } if (p !== page) { tops[page] = box.scrollTop; page = p; el.dataset.page = p; box.scrollTop = tops[p]; } sync(); }
  function away() { open('menu'); byHand = false; if (on) to('low'); }
  /** A step back: what had the focus may have gone with its page. */
  function step(): boolean {
    const went = goBack(), had = document.activeElement; if (went && (!had || had === document.body || had.checkVisibility?.() === false)) focus(at !== 'low' && page === 'menu' ? $('#places [aria-selected=true]') : grip); return went;
  }
  function goBack(): boolean {
    if (!on) return false;
    if (at === 'low') { if (!hooks.lit()) return false; hooks.clear(); away(); return true; }
    if (page === 'key') { hooks.shutKey(); focus($('#layers-btn')); }
    else if (page === 'menu') putAway();
    else if (!hooks.paged()) open('menu');
    else if (hooks.before() !== null) hooks.back(); else hooks.list();
    sync(); return true;
  }
  function sync() {
    const say = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; }, title = page === 'menu' ? 'Menu' : page === 'key' ? 'Key' : hooks.title(), low = at === 'low';
    say(name, low && hint && page === 'menu' ? 'Swipe up for the menu' : title); say(does, low ? ': open' : at === 'half' && size.full > size.half ? ': make it taller' : ': put it away'); grip.setAttribute('aria-expanded', String(!low));
    up.hidden = low || page === 'menu'; if (!up.hidden) say(up, `‹ ${page === 'place' && hooks.paged() ? hooks.before() ?? 'List' : 'Menu'}`);
    shut.hidden = low && !hooks.lit(); guard();
  }

  /* ---- the back gesture of a phone in a browser. In the Android app the page is asked with `bodymap:back` (src/ui/layout.ts) ---- */
  type Watcher = EventTarget & { destroy(): void }; const Watch = (window as unknown as { CloseWatcher?: new () => Watcher }).CloseWatcher; let watcher: Watcher | null = null;
  function guard() {
    if (!Watch || 'goBack' in window) return; const need = on && (at !== 'low' || hooks.lit() || hooks.over());
    if (!need) { watcher?.destroy(); watcher = null; } else if (!watcher) { watcher = new Watch(); watcher.addEventListener('close', () => { watcher = null; document.dispatchEvent(new CustomEvent('bodymap:back', { cancelable: true, detail: {} })); guard(); }); }
  }

  /* ---- search: out of sight until it is asked for ---- */
  const find = $<HTMLInputElement>('#mv-q'), found = $('.msearch');
  $('#find-open').addEventListener('click', () => { find.focus({ preventScroll: true }); find.select(); });
  const finding = () => root.classList.toggle('finding', on && found.contains(document.activeElement));
  found.addEventListener('focusin', finding); found.addEventListener('focusout', () => setTimeout(finding));

  /* ---- on a phone the menu holds what stands around the figure elsewhere. Every one goes back to its place when the window grows ---- */
  const menu = $('#menu'), now = $('#now'), homes = new Map<Element, Comment>(), last = h('div', 'mend'), sides = h('div', 'msee'), tools = h('div', 'mtools');
  const MOVED: [what: string, to: HTMLElement][] = [['.brand', head], ['.tabs', menu], ['.camrow', sides], ['#layers-btn', tools], ['.zoom', tools], ['.hist', last], ['.foot', last], ['#lpop', box], ['.trainbar', now]];
  function arrange() {
    if (!on) return;
    for (const [what, to] of MOVED) document.querySelectorAll(what).forEach(e => { if (homes.has(e)) return; const mark = document.createComment(''); homes.set(e, mark); e.before(mark); to.append(e); if (what === '.tabs') menu.append(sides, tools, last); });
  }
  function layOut() {
    const phone = isPhone(); if (phone !== on) {
      const had = document.activeElement as HTMLElement | null; on = phone;
      if (on) { el.setAttribute('aria-label', 'Menu and facts'); arrange(); if (hooks.paged()) { page = 'place'; at = 'half'; } }
      else { for (const [e, mark] of homes) mark.replaceWith(e); homes.clear(); el.removeAttribute('aria-label'); el.removeAttribute('style'); el.classList.remove('moving'); clearTimeout(timer); pull = null; body.inert = false; for (const p of ['--cover', '--beside']) root.style.removeProperty(p); hooks.cover(0, 0, 0); guard(); }
      el.dataset.page = page; finding(); if (had !== document.activeElement) had?.focus({ preventScroll: true });
    }
    if (on && !pull) { measure(); to(at, true); hooks.moved(); }
  }
  useSheet({ on: () => on, show, uncover });
  window.matchMedia(PHONE).addEventListener('change', layOut); window.addEventListener('resize', layOut);
  if ('ResizeObserver' in window) new ResizeObserver(() => { if (on && !pull && head.offsetHeight !== size.low) layOut(); }).observe(head); // the font has come, or the system draws larger text

  function show() { if (!on) return; open('place'); box.scrollTop = 0; if (at !== 'low' || !hush) to('half'); }
  function uncover() { if (on && at === 'full') to('half'); }
  const api: Sheet = {
    on: () => on, state: () => ({ at, page }), open, show, uncover, step, away, sync, arrange,
    restore(s) { if (!on) return; open(s.page); to(s.at); },
    reveal() { if (!on) return; open('place'); if (at === 'low' && !hush) to('half'); },
    beside() { if (!on || at === 'low') return false; if (at === 'full') to('half'); else putAway(); return true; },
    quiet(f) { hush = at === 'low' && byHand; try { f(); } finally { hush = false; } },
    take(e, x, y) {
      const dx = e.clientX - x, dy = e.clientY - y, H = root.clientHeight; if (!on || at !== 'low' || pull || y < H - size.low - Math.min(ZONE, 0.14 * H) || -dy < 1.2 * Math.abs(dx)) return false;
      if (e.type === 'pointerup') { spent = true; to('half'); } else { begin(e.pointerId, y, e.timeStamp, true); follow(e.clientY, e.timeStamp); } return true; // a slow phone may tell of a quick swipe only when it is over
    },
  };
  layOut(); return api;
}
