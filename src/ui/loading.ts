// What stands in the place of the figure (#loading): how far the loading is, or why there is no figure. boot() in main.ts does the loading.
import { $, h } from '../dom';
import type { PackName } from '../mesh';

export function hideLoading() { $('#loading').classList.add('done'); }
export function showLoading() { $('#loading').classList.remove('done'); }
export const prog: Record<PackName, number> = { muscles: 0, bones: 0 }; const W8: Record<PackName, number> = { muscles: 7.9, bones: 2.7 };
export function setProg(stage?: string) {
  const tot = (Object.keys(W8) as PackName[]).reduce((s, k) => s + W8[k] * prog[k], 0) / Object.values(W8).reduce((a, b) => a + b, 0);
  $('#ld-bar').style.width = (tot * 90).toFixed(1) + '%'; $('#ld-p').setAttribute('aria-valuenow', String(Math.round(tot * 90)));
  $('#ld-s').textContent = (stage || 'Loading anatomical meshes') + ' · ' + Math.round(tot * 90) + '%';
}
/** What the page says in the place of the figure, instead of how far the loading is. */
export function noFigure(title: string, ...body: HTMLElement[]) { $('#loading .t').textContent = title; $('#ld-s').hidden = $('#ld-p').hidden = true; const er = $('#ld-err'); er.replaceChildren(...body); er.hidden = false; }
export function reloads(text: string) { const b = h('button', 'frame', text); b.type = 'button'; b.addEventListener('click', () => location.reload()); return b; }
