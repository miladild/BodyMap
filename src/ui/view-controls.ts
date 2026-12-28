// Area e: how the figure is seen and drawn. The controls are the words under the feet (.camrow) and the key (#lpop); zoom, the body map and
// the views of the camera are in src/nav. This file reads and shows the state, main.ts changes the figure.
import { h } from '../dom';
import { reduceMotion } from '../viewer';
import { isNarrow } from './layout';
import type { AppState, CamName, DepthKey, Sex } from '../state';

export interface ViewHooks {
  S: AppState; hasViewer: boolean;
  depth(d: DepthKey): void;                           // no control calls it any more: "Layers off" says the same more exactly
  peel(to: number): void; peelBy(by: 1 | -1): void;   // 0 none .. 4 bones only
  layer(k: 'fas' | 'bone', on: boolean): void; nerves(on: boolean): void; ghosts(on: boolean): void;
  map(): void;                                        // the fascia map on or off
  sex(s: Sex): void; names(on: boolean): void;
  side(c: CamName): void;
  spin(on: boolean): void; smooth(on: boolean): void;
}
export interface ViewControls {
  peeled(): void;                     // S.peel has changed
  mapped(on: boolean): void;          // all lines are shown, or not
  nerved(on: boolean): void;
  side(c: CamName | null): void;      // the figure is seen from there, or from none of the five
  shut(): boolean;                    // closes the key where it opens over the figure. False when it was not open
}

const STORE = 'bodymap.key', DRAG = 12; // px
/** The key stands at the side of the figure and is not opened over it: as in src/styles/layout.css. */
const stands = () => window.matchMedia('(min-width:1320px) and (min-height:760px)').matches;

export function createViewControls(hooks: ViewHooks): ViewControls {
  const { S } = hooks, $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E, all = (s: string) => document.querySelectorAll<HTMLElement>(s);
  const press = (b: HTMLElement, on: boolean) => b.setAttribute('aria-pressed', String(on));

  /* ---- the key: on a wide page it stands there until it is closed, else it opens with "Key and layers" ---- */
  const key = $('#lpop'), opener = $('#layers-btn'), isOpen = () => key.classList.contains('on');
  function openKey(on: boolean) { key.classList.toggle('on', on); opener.setAttribute('aria-expanded', String(on)); }
  function putAway(on: boolean) { key.classList.toggle('away', on); try { localStorage.setItem(STORE, on ? '0' : '1'); } catch { /* storage may be blocked */ } }
  function shut() { if (!isOpen()) return false; if (key.contains(document.activeElement)) opener.focus(); openKey(false); return true; }
  const close = h('button', 'keyx', 'Close'); close.type = 'button'; close.setAttribute('aria-label', 'Close the key'); key.prepend(h('div', 'keyhead', $('#key-h'), close));
  close.addEventListener('click', () => { if (!stands()) { shut(); return; } openKey(false); putAway(true); opener.focus(); });
  opener.addEventListener('click', () => { if (stands() && key.classList.contains('away')) { putAway(false); close.focus(); } else openKey(!isOpen()); });
  try { key.classList.toggle('away', localStorage.getItem(STORE) === '0'); } catch { /* storage may be blocked */ }

  // A click elsewhere closes an open key. Turning the figure does not: under it (narrow page) or beside it, the key shows what changes
  let down = [0, 0]; document.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; }, { capture: true, passive: true });
  document.addEventListener('click', e => {
    const on = e.target as Element; if (!isOpen() || key.contains(on) || on === opener || on.closest?.('.camrow')) return;
    if (on.id === 'gl' && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > DRAG) return;
    openKey(false);
  });
  // It lies over the facts on a narrow page: what gets the focus there must not be hidden behind it (WCAG 2.4.11)
  document.addEventListener('focusin', e => { if (isOpen() && isNarrow() && (e.target as Element).closest?.('.facts,.foot')) openKey(false); });
  // On a low screen the key has to cover the figure: a region picked on the body map is then shown, not hidden behind the key
  const uncover = (e: Event) => {
    if (!isOpen() || !(e.target as Element).closest('.nav-fig')) return;
    const k = key.getBoundingClientRect(), g = $('#gl').getBoundingClientRect(), x = g.left + g.width / 2, y = g.top + g.height / 2; if (k.left < x && k.right > x && k.top < y && k.bottom > y) shut();
  };
  $('#nav-here').addEventListener('click', uncover); $('#nav-here').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') uncover(e); });

  // Settings that are chosen once stand behind "More settings"
  const rare = h('div', 'keyrare', ...['#ghostrm', '[data-sex]', '#smooth'].map(s => $(s).closest('.krow'))), more = h('button', 'keymore', 'More settings'); rare.id = 'key-rare'; more.type = 'button';
  more.setAttribute('aria-expanded', 'false'); more.setAttribute('aria-controls', 'key-rare'); key.querySelector('.controls')!.append(more, rare);
  more.addEventListener('click', () => { const on = more.getAttribute('aria-expanded') !== 'true'; more.setAttribute('aria-expanded', String(on)); if (on) rare.scrollIntoView({ block: 'nearest' }); }); // view.css shows them

  /* ---- what is drawn ---- */
  all('[data-peel]').forEach(b => b.addEventListener('click', () => hooks.peel(+b.dataset.peel!)));
  $('#peel-prev').addEventListener('click', () => hooks.peelBy(-1)); $('#peel-next').addEventListener('click', () => hooks.peelBy(1));
  $('#ly-fas').addEventListener('change', e => hooks.layer('fas', (e.target as HTMLInputElement).checked));
  $('#ly-bone').addEventListener('change', e => hooks.layer('bone', (e.target as HTMLInputElement).checked));
  const nerve = $<HTMLInputElement>('#ly-nerve'); nerve.addEventListener('change', () => hooks.nerves(nerve.checked));
  const map = $('#fmap'); map.addEventListener('click', () => hooks.map());
  const ghost = $('#ghostrm'); ghost.addEventListener('click', () => { hooks.ghosts(!S.ghostRemoved); press(ghost, S.ghostRemoved); });
  const names = $('#mlabels'); names.addEventListener('click', () => { hooks.names(!S.labels); press(names, S.labels); });
  all('[data-sex]').forEach(b => b.addEventListener('click', () => { if (b.dataset.sex === S.sex) return; hooks.sex(b.dataset.sex as Sex); all('[data-sex]').forEach(x => press(x, x.dataset.sex === S.sex)); }));

  /* ---- how it is seen ---- */
  all('[data-cam]').forEach(b => b.addEventListener('click', () => hooks.side(b.dataset.cam as CamName)));
  // The row of views scrolls where large text leaves no room for all five: it fades out where it goes on, and the pressed one is brought into view
  const row = $('.camrow'), ends = () => { row.classList.toggle('before', row.scrollLeft > 4); row.classList.toggle('after', row.scrollLeft + row.clientWidth < row.scrollWidth - 4); };
  row.addEventListener('scroll', ends, { passive: true }); const ro = new ResizeObserver(() => { seen(); ends(); }); [row, ...row.querySelectorAll('button')].forEach(e => ro.observe(e)); let now: CamName | null | undefined; // the words too: they change their width when the font arrives
  function seen() { const b = row.querySelector<HTMLElement>('[aria-pressed=true]'); if (b && row.scrollWidth > row.clientWidth + 1) row.scrollTo({ left: b.offsetLeft - (row.clientWidth - b.offsetWidth) / 2, behavior: reduceMotion ? 'auto' : 'smooth' }); }
  const spin = $<HTMLButtonElement>('#spin'), smooth = $<HTMLButtonElement>('#smooth');
  function motion() { press(smooth, !reduceMotion); press(spin, S.spin); smooth.disabled = !hooks.hasViewer; spin.disabled = reduceMotion || !hooks.hasViewer; }
  smooth.addEventListener('click', () => { hooks.smooth(reduceMotion); motion(); });
  spin.addEventListener('click', () => { hooks.spin(!S.spin); motion(); });
  motion();

  return {
    peeled() {
      all('[data-peel]').forEach(b => press(b, +b.dataset.peel! === S.peel));
      $('#peel-prev').setAttribute('aria-disabled', String(S.peel <= 0)); $('#peel-next').setAttribute('aria-disabled', String(S.peel >= 4)); // not `disabled`: that drops the keyboard focus
    },
    mapped(on) { press(map, on); },
    nerved(on) { nerve.checked = on; },
    side(c) { if (c === now) return; now = c; all('[data-cam]').forEach(b => press(b, b.dataset.cam === c)); seen(); },
    shut,
  };
}
