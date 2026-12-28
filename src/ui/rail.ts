// Area e: the layers of the figure at its right edge. Five words, each with a box, switch one layer on or off, and "Deeper" takes a layer of the muscles off.
// main.ts does what a press asks for and says what is drawn now. Where there is little room (FOLDS in layout.ts) they fold into the word "Layers".
import { FOLDS, folds } from './layout';
import type { Layer } from '../state';

export interface RailHooks {
  press(layer: Layer, on: boolean): void; // on: its box is filled now
  deeper(): void;
  moved(): void;                          // the words have unfolded, folded or come to rest elsewhere: the names on the figure keep clear of them
}
export interface Rail {
  show(on: Record<Layer, boolean>, peel: number): void; // what is drawn, and how many layers of the muscles are off
  open(): boolean;                                      // the words are unfolded, on a page where they fold
  shut(): boolean;                                      // folds them. False when there was nothing to fold
}

const WORDS: [id: string, layer: Layer][] = [['#fmap', 'lines'], ['#ly-nerve', 'nerve'], ['#ly-fas', 'fas'], ['#ly-bone', 'bone'], ['#ly-mus', 'mus']];
const DEPTH = 4; // layers of muscles

export function createRail(hooks: RailHooks): Rail {
  const $ = (s: string) => document.querySelector<HTMLElement>(s)!, el = $('#rail'), rows = $('#rail-rows'), fold = $('#rail-fold'), deeper = $('#deeper'), word = deeper.querySelector('span')!;
  const isOpen = () => folds() && el.classList.contains('open'), filled = (b: HTMLElement) => b.getAttribute('aria-pressed') === 'true';
  function set(on: boolean) {
    if (on === el.classList.contains('open')) return; if (!on && rows.contains(document.activeElement)) fold.focus({ preventScroll: true });
    el.classList.toggle('open', on); fold.setAttribute('aria-expanded', String(on)); hooks.moved();
  }
  fold.addEventListener('click', () => set(!isOpen()));
  for (const [id, layer] of WORDS) { const b = $(id); b.addEventListener('click', () => hooks.press(layer, filled(b))); }
  deeper.addEventListener('click', hooks.deeper);
  window.matchMedia(FOLDS).addEventListener('change', () => set(false)); // it starts folded
  // a move without another size, which a ResizeObserver does not tell of
  el.addEventListener('transitionend', e => { if (e.target === el || e.target === rows && e.propertyName === 'transform') hooks.moved(); });
  return {
    show(on, peel) {
      for (const [id, layer] of WORDS) $(id).setAttribute('aria-pressed', String(on[layer]));
      el.style.setProperty('--left', String(on.mus ? (DEPTH - peel) / DEPTH : 0));
      const text = peel === DEPTH - 1 ? 'All muscles' : 'Deeper'; if (word.textContent !== text) { word.textContent = text; deeper.title = peel === DEPTH - 1 ? 'Put all layers of the muscles back' : 'Take one layer of muscles off (])'; }
      deeper.style.visibility = on.mus ? '' : 'hidden'; // it keeps its place
    },
    open: isOpen,
    shut() { if (!isOpen()) return false; set(false); return true; },
  };
}
