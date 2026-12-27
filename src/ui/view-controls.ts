// Area e: how the figure is seen and drawn. The controls are the words under the feet (.camrow) and the key (#lpop); zoom, the body map and
// the views of the camera are in src/nav. This file reads and shows the state, main.ts changes the figure.
import { reduceMotion } from '../viewer';
import type { AppState, CamName, DepthKey, Sex } from '../state';

export interface ViewHooks {
  S: AppState; hasViewer: boolean;
  depth(d: DepthKey): void;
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

export function createViewControls(hooks: ViewHooks): ViewControls {
  const { S } = hooks, $ = <E extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as E, all = (s: string) => document.querySelectorAll<HTMLElement>(s);
  const press = (b: HTMLElement, on: boolean) => b.setAttribute('aria-pressed', String(on));

  /* ---- the key: always there on a wide page, else behind "Key and layers" ---- */
  const key = $('#lpop'), opener = $('#layers-btn'), isOpen = () => key.classList.contains('on');
  function openKey(on: boolean) { key.classList.toggle('on', on); opener.setAttribute('aria-expanded', String(on)); }
  opener.addEventListener('click', () => openKey(!isOpen()));
  document.addEventListener('click', e => { if (isOpen() && !key.contains(e.target as Node) && e.target !== opener) openKey(false); });

  /* ---- what is drawn ---- */
  all('[data-depth]').forEach(b => b.addEventListener('click', () => hooks.depth(b.dataset.depth as DepthKey)));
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
  const spin = $<HTMLButtonElement>('#spin'), smooth = $<HTMLButtonElement>('#smooth');
  function motion() { press(smooth, !reduceMotion); press(spin, S.spin); smooth.disabled = !hooks.hasViewer; spin.disabled = reduceMotion || !hooks.hasViewer; }
  smooth.addEventListener('click', () => { hooks.smooth(reduceMotion); motion(); });
  spin.addEventListener('click', () => { hooks.spin(!S.spin); motion(); });
  motion();

  return {
    peeled() {
      all('[data-peel]').forEach(b => press(b, +b.dataset.peel! === S.peel));
      $('#peel-prev').setAttribute('aria-disabled', String(S.peel <= 0)); $('#peel-next').setAttribute('aria-disabled', String(S.peel >= 4)); // not `disabled`: that drops the keyboard focus
      all('[data-depth]').forEach(b => press(b, b.dataset.depth === (S.peel === 0 ? 's' : 'd')));
    },
    mapped(on) { press(map, on); },
    nerved(on) { nerve.checked = on; },
    side(c) { all('[data-cam]').forEach(b => press(b, b.dataset.cam === c)); },
    shut() { if (!isOpen()) return false; if (key.contains(document.activeElement)) opener.focus(); openKey(false); return true; },
  };
}
