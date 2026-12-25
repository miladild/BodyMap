import { BOXES, MAP, MAP_H, MAP_UNIT, MAP_W } from './region-data';
import { classify, type Spot } from './classify';
import { neighbour, regionId, regionName, regionsOf } from './regions';

// The little figure: every region is a button. It shows the side the camera is on and marks the region being looked at.
export interface BodyMap { el: HTMLElement; show(at: Spot | null, back: boolean, female: boolean): void }

export function createMap(go: (s: Spot, back: boolean) => void, turn: () => void): BodyMap {
  const el = document.createElement('div'); el.className = 'nav-map'; el.id = 'nav-map'; el.setAttribute('role', 'group'); el.setAttribute('aria-label', 'Body map: fly to a region');
  el.innerHTML = `<button type="button" class="nav-turn"><span class="nav-side"></span><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6.2C3.4 4.6 5.5 3.6 8 3.6s4.6 1 5.5 2.6M13.5 9.8c-.9 1.6-3 2.6-5.5 2.6s-4.6-1-5.5-2.6M13.8 3v3.4h-3.4M2.2 13V9.6h3.4"/></svg></button>
<svg class="nav-fig" viewBox="${-MAP_W / 2 - 2} -2 ${MAP_W + 4} ${MAP_H + 4}"></svg><div class="nav-name" aria-hidden="true"></div>`;
  const fig = el.querySelector<SVGSVGElement>('.nav-fig')!, nameEl = el.querySelector<HTMLElement>('.nav-name')!, side = el.querySelector<HTMLElement>('.nav-side')!, turnB = el.querySelector<HTMLElement>('.nav-turn')!;
  let spots: Spot[] = [], back = false, at: Spot | null = null, hover: Spot | null = null, shape = '', cursor = 'head-C'; // cursor: the one region in the tab order

  const spotOf = (e: Event) => { const id = (e.target as Element).closest<SVGElement>('[data-region]')?.dataset.region; return spots.find(s => regionId(s) === id) ?? null; };
  const pathOf = (id: string) => fig.querySelector<SVGElement>(`[data-region="${id}"]`);
  const label = () => { const s = hover ?? at; nameEl.textContent = s ? regionName(s) : 'Whole body'; nameEl.classList.toggle('hint', !!hover); };
  function setCursor(id: string) { pathOf(cursor)?.setAttribute('tabindex', '-1'); cursor = id; pathOf(id)?.setAttribute('tabindex', '0'); }
  function draw(female: boolean) {
    const paths = MAP[female ? 'f' : 'm'][back ? 'back' : 'front'], had = fig.contains(document.activeElement); spots = regionsOf(back);
    if (!spots.some(s => regionId(s) === cursor)) cursor = 'head-C';
    fig.innerHTML = spots.map(s => { const id = regionId(s); return `<path class="nav-r" data-region="${id}" role="button" tabindex="${id === cursor ? 0 : -1}" aria-label="${regionName(s)}" d="${paths[s.base]}"${(s.side === 'R') !== back ? ' transform="scale(-1 1)"' : ''}/>`; }).join('');
    side.textContent = back ? 'Back' : 'Front'; turnB.setAttribute('aria-label', back ? 'Seen from behind. Turn to the front' : 'Seen from the front. Turn to the back'); turnB.title = back ? 'Turn to the front' : 'Turn to the back';
    if (had) pathOf(cursor)?.focus({ preventScroll: true });
  }
  fig.addEventListener('click', e => {
    let s = spotOf(e);
    if (!s) { // next to the figure: take the nearest region, hands and feet are small
      const k = fig.getScreenCTM(); if (!k) return; const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(k.inverse());
      s = classify(p.x * MAP_UNIT * (back ? -1 : 1), (MAP_H - p.y) * MAP_UNIT, back, BOXES[shape[0] === 'f' ? 'f' : 'm']);
    }
    setCursor(regionId(s)); go(s, back);
  });
  fig.addEventListener('keydown', e => {
    const s = spotOf(e); if (!s) return;
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(s, back); return; }
    const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key]; if (!d) return;
    e.preventDefault(); const id = regionId(neighbour(s, d[0], d[1], back)); setCursor(id); pathOf(id)?.focus({ preventScroll: true });
  });
  for (const t of ['pointerover', 'focusin']) fig.addEventListener(t, e => { hover = spotOf(e); label(); });
  for (const t of ['pointerleave', 'focusout']) fig.addEventListener(t, () => { hover = null; label(); });
  turnB.addEventListener('click', turn);

  return { el, show(spot, isBack, female) {
    const want = (female ? 'f' : 'm') + (isBack ? 'b' : 'f'), redraw = want !== shape; if (redraw) { shape = want; back = isBack; hover = null; draw(female); }
    const id = spot ? regionId(spot) : ''; if (!redraw && id === (at ? regionId(at) : '')) return;
    at = spot; fig.querySelector('[aria-current]')?.removeAttribute('aria-current'); if (id) pathOf(id)?.setAttribute('aria-current', 'true'); label();
  } };
}
