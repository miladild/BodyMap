// The nerve card (screens/6-nerve.png, screens-source/nerve.html): name, from and to, chips for what it connects to, then the app's own
// blocks (root levels, the way to the spinal cord, the muscle list) below them, restyled light in nerve.css and reached by scrolling.
import { h, btn } from '../../dom';
import type { NerveView } from '../types';

export function nerveCard(view: NerveView): HTMLElement[] {
  const kids: HTMLElement[] = [h('h2', 'ph-name ph-nv-name', view.name)];
  if (view.fromTo) kids.push(h('p', 'ph-nv-from', view.fromTo));
  if (view.chips.length) kids.push(h('div', 'ph-nv-chips', ...view.chips.map(c => btn('ph-nv-chip', () => c.go(), c.label))));
  if (view.more?.length) kids.push(h('div', 'ph-nv-more', ...view.more));
  return [h('div', 'ph-nv', ...kids)]; // the card body has no padding of its own: the nerve card sets its inset
}
