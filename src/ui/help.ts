// Area d: the help on getting around, opened from the foot of the page or with "?".
const HELP = `<button type="button" class="x">Close</button><h2 id="nav-help-h" tabindex="-1">Getting around</h2>
<table><thead><tr><td></td><th scope="col">Mouse</th><th scope="col">Touch</th><th scope="col">Keys</th></tr></thead><tbody>
<tr><th scope="row">Rotate</th><td>drag</td><td>one finger</td><td><kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd></td></tr>
<tr><th scope="row">Move</th><td>right-drag or <kbd>Shift</kbd> + drag</td><td>two fingers</td><td><kbd>Shift</kbd> + arrows</td></tr>
<tr><th scope="row">Zoom</th><td>scroll; it zooms to the pointer</td><td>pinch</td><td><kbd>+</kbd> <kbd>−</kbd></td></tr>
<tr><th scope="row">Go to a part</th><td>double-click it</td><td>double-tap it</td><td><kbd>Tab</kbd> to the body map</td></tr>
<tr><th scope="row">Whole body</th><td>double-click beside it</td><td>double-tap beside it</td><td><kbd>0</kbd> <kbd>Home</kbd></td></tr>
<tr><th scope="row">Previous view of the figure</th><td colspan="2">arrow button at the figure</td><td><kbd>Backspace</kbd></td></tr>
<tr><th scope="row">What you looked at before</th><td>Back and Forward at the top, or the side buttons</td><td>Back at the top</td><td><kbd>Alt</kbd> + <kbd>←</kbd> <kbd>→</kbd></td></tr>
<tr><th scope="row">Front, back, left, right, three-quarter</th><td colspan="2">words under the feet</td><td><kbd>1</kbd> to <kbd>5</kbd></td></tr>
<tr><th scope="row">Take layers off</th><td colspan="2">“Taken off” in the key</td><td><kbd>[</kbd> <kbd>]</kbd></td></tr>
<tr><th scope="row">Find anything</th><td colspan="2">“Find” at the top: muscles, nerves, root levels, lines, fascia, movements, bones</td><td><kbd>/</kbd></td></tr>
<tr><th scope="row">Fascial connections</th><td colspan="2">“Fascia map” in the key</td><td></td></tr>
<tr><th scope="row">Close, clear</th><td colspan="2">“Close” at the facts</td><td><kbd>Esc</kbd></td></tr>
</tbody></table><p>The figure turns around what is in the middle of the view. On a trackpad, scroll with two fingers or pinch to zoom. The arrow keys work after you drag the figure or click beside it.</p>`;

/** Call it right after initAbout(): Escape closes the help before anything behind it. */
export function initHelp() {
  const opener = document.querySelector<HTMLElement>('#help-open')!, el = document.createElement('div');
  el.className = 'nav-help'; el.id = 'nav-help'; el.hidden = true; el.setAttribute('role', 'dialog'); el.setAttribute('aria-labelledby', 'nav-help-h'); el.innerHTML = HELP; document.querySelector('main')!.appendChild(el);
  opener.setAttribute('aria-controls', 'nav-help'); opener.setAttribute('aria-expanded', 'false');
  function open(on: boolean) { if (on === !el.hidden) return; el.hidden = !on; opener.setAttribute('aria-expanded', String(on)); (on ? el.querySelector<HTMLElement>('.x')! : opener).focus({ preventScroll: true }); }
  opener.addEventListener('click', () => open(!!el.hidden)); el.querySelector('.x')!.addEventListener('click', () => open(false));
  window.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return; const on = e.target as Element | null;
    if (e.key === 'Escape' && !el.hidden) open(false); else if (e.key === '?' && !on?.closest?.('input, textarea, select')) open(!!el.hidden); else return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  return { /** Closes it. False when it was not open. */ shut() { const on = !el.hidden; open(false); return on; } };
}
