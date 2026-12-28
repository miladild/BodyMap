// Area d: the note for a first visit. It goes for good once something was opened or "Got it" was pressed.
// It keeps off the figure: on a wide page it stands in the right margin, on a narrow one above the list of the place (src/styles/places.css), on a phone in the menu.
import { isNarrow, isPhone, PHONE } from './layout';

const KEY = 'bodymap.hint';
export function createWelcome(left: () => void) {
  const el = document.querySelector<HTMLElement>('#welcome')!, view = document.querySelector<HTMLElement>('#viewport')!, panel = document.querySelector<HTMLElement>('aside.panel')!;
  const place = () => { if (isPhone()) document.querySelector('#menu')!.append(el); else if (isNarrow()) panel.prepend(el); else view.append(el); };
  place(); for (const q of ['(max-width:1079.98px)', PHONE]) window.matchMedia(q).addEventListener('change', place);
  function dismiss() { if (el.hidden) return; el.hidden = true; try { localStorage.setItem(KEY, '1'); } catch { /* gone for this visit */ } }
  el.querySelector<HTMLElement>('button')!.addEventListener('click', () => { dismiss(); left(); });
  return { dismiss, show() { let seen = false; try { seen = !!localStorage.getItem(KEY); } catch { /* no storage here: shown once per visit */ } el.hidden = seen; } };
}
