// Area d: the note for a first visit. It goes for good once something was opened or "Got it" was pressed.
const KEY = 'bodymap.hint';
export function createWelcome(left: () => void) {
  const el = document.querySelector<HTMLElement>('#welcome')!;
  function dismiss() { if (el.hidden) return; el.hidden = true; try { localStorage.setItem(KEY, '1'); } catch { /* gone for this visit */ } }
  el.querySelector<HTMLElement>('button')!.addEventListener('click', () => { dismiss(); left(); });
  return { dismiss, show() { let seen = false; try { seen = !!localStorage.getItem(KEY); } catch { /* no storage here: shown once per visit */ } el.hidden = seen; } };
}
