// Area d: the dialog "About and credits" (disclaimer, sources, licences). Its text is in src/index.html.
import { toOpener } from './layout';

/** Call it before anything else listens to keys: while the dialog is open no shortcut may act on the page behind it. Escape and Tab are the browser's own. */
/** Returns shut(): closes it, false when it was not open. */
export function initAbout() {
  const about = document.querySelector<HTMLDialogElement>('#about')!;
  window.addEventListener('keydown', e => { if (about.open) e.stopImmediatePropagation(); }, true);
  let from: HTMLElement | null = null;
  document.querySelectorAll<HTMLElement>('#about-open,[data-open=about]').forEach(b => b.addEventListener('click', () => { from = b; about.showModal?.(); }));
  about.addEventListener('close', () => toOpener(from));
  document.querySelector('#about-close')!.addEventListener('click', () => about.close?.());
  about.addEventListener('click', e => { if (e.target === about) about.close(); }); // beside the text
  return { shut() { const on = about.open; if (on) about.close(); return on; } };
}
