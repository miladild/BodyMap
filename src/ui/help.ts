// Area d: the help on getting around, opened from the foot of the page, from "More" on a phone or with "?".
import { toOpener } from './layout';

// m, t, k: mouse, touch, keys. A narrow page shows only what fits the device (src/styles/shell.css).
const HELP = `<button type="button" class="x">Close</button><h2 id="nav-help-h" tabindex="-1">Getting around</h2>
<table><thead><tr><td></td><th class="m" scope="col">Mouse</th><th class="t" scope="col">Touch, pen</th><th class="k" scope="col">Keys</th></tr></thead><tbody>
<tr><th scope="row">Rotate</th><td class="m">drag</td><td class="t">one finger or the pen</td><td class="k"><kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd></td></tr>
<tr><th scope="row">Move</th><td class="m">right-drag or <kbd>Shift</kbd> + drag</td><td class="t">two fingers; the pen with its side button held</td><td class="k"><kbd>Shift</kbd> + arrows</td></tr>
<tr><th scope="row">Zoom</th><td class="m">scroll, to the pointer; or + and − at the figure</td><td class="t">pinch; or + and − at the figure; or tap twice, hold and drag</td><td class="k"><kbd>+</kbd> <kbd>−</kbd></td></tr>
<tr><th scope="row">Go to a part</th><td class="m">double-click it</td><td class="t">double-tap it</td><td class="k">“Body map” in the key</td></tr>
<tr><th scope="row">Whole body</th><td class="m">double-click beside it</td><td class="t">double-tap beside it</td><td class="k"><kbd>0</kbd> <kbd>Home</kbd></td></tr>
</tbody><tbody class="rest" id="nav-help-rest">
<tr><th scope="row">Previous view of the figure</th><td colspan="2">“Previous” in the key</td><td class="k"><kbd>Backspace</kbd></td></tr>
<tr><th scope="row">What you looked at before</th><td class="m">Back and Forward at the top, or the side buttons</td><td class="t">Back at the top; on a phone Forward is under “More”</td><td class="k"><kbd>Alt</kbd> + <kbd>←</kbd> <kbd>→</kbd></td></tr>
<tr><th scope="row">Front, behind, left, right, three-quarter</th><td colspan="2">words under the feet</td><td class="k"><kbd>1</kbd> to <kbd>5</kbd></td></tr>
<tr><th scope="row">Take layers off</th><td colspan="2">“Layers off” in the key</td><td class="k"><kbd>[</kbd> <kbd>]</kbd></td></tr>
<tr><th scope="row">Find anything</th><td colspan="2">“Find” at the top: muscles, nerves, root levels, lines, fascia, movements, bones</td><td class="k"><kbd>/</kbd></td></tr>
<tr><th scope="row">What the colours mean</th><td colspan="2">“Colours now” in the key</td><td class="k"></td></tr>
<tr><th scope="row">Fascial connections</th><td colspan="2">“Fascia map” in the key</td><td class="k"></td></tr>
<tr><th scope="row">Close, clear</th><td colspan="2">“Close” at the facts</td><td class="k"><kbd>Esc</kbd></td></tr>
</tbody></table><button type="button" class="helpmore" aria-expanded="false" aria-controls="nav-help-rest">More: views, layers, finding a part</button><p>The figure turns around what is in the middle of the view.<span class="m"> On a trackpad, scroll with two fingers or pinch to zoom.</span><span class="k"> The arrow keys work after you drag the figure or click beside it.</span></p>`;

/** Call it right after initAbout(): Escape closes the help before anything behind it. */
export function initHelp() {
  const opener = document.querySelector<HTMLElement>('#help-open')!, el = document.createElement('div'); let from: HTMLElement | null = null;
  el.className = 'nav-help'; el.id = 'nav-help'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-labelledby', 'nav-help-h'); el.innerHTML = HELP; document.querySelector('main')!.appendChild(el);
  opener.setAttribute('aria-controls', 'nav-help'); opener.setAttribute('aria-expanded', 'false');
  function open(on: boolean, by: HTMLElement | null = null) {
    if (on === !el.hidden) return; el.hidden = !on; opener.setAttribute('aria-expanded', String(on));
    if (on) { from = by; el.scrollTop = 0; el.querySelector<HTMLElement>('.x')!.focus({ preventScroll: true }); } else toOpener(from?.isConnected && from !== document.body ? from : opener);
  }
  opener.addEventListener('click', () => open(!!el.hidden, opener)); const row = document.querySelector<HTMLElement>('[data-open=help]')!; row.addEventListener('click', () => open(true, row));
  const more = el.querySelector<HTMLElement>('.helpmore')!; more.addEventListener('click', () => more.setAttribute('aria-expanded', String(more.getAttribute('aria-expanded') !== 'true'))); // shell.css shows the rows
  el.querySelector('.x')!.addEventListener('click', () => open(false));
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return; const on = e.target as Element | null;
    if (e.key === 'Escape' && !el.hidden) open(false); else if (e.key === '?' && !on?.closest?.('input, textarea, select')) open(!!el.hidden, document.activeElement as HTMLElement | null); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  return { /** Closes it. False when it was not open. */ shut() { const on = !el.hidden; open(false); return on; } };
}
