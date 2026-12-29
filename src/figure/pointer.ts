// The pointer on the figure: the tooltip and what is hovered, and what a press, a click or a tap does there. Fingers and pens come
// in through src/nav. What is lit under the pointer (setHover) and what a pressed name opens are in main.ts.
import { createHover } from '../render/hover';
import { nerveOf } from '../nerve/model';
import type { NerveLayer } from '../nerve/render';
import type { Nav } from '../nav';
import { $ } from '../dom';
import { sideWord } from '../ui/facts';
import { isPhone } from '../ui/layout';
import type { Hit } from '../ui/names';
import type { Sheet } from '../phone/types';
import type { Part, Viewer } from '../types';
import type { AppState } from '../state';

interface Pointer {
  V: Viewer; canvas: HTMLCanvasElement; S: AppState; loaded(): boolean; part(gid: number): Part | undefined; nerveLayer(): NerveLayer | null;
  nameOf(k: string): string; roleWord(k: string): string; setHover(gid: number): void;
  touched(): void; // something was done to the view: the dashes of the lines flow on
  stopPlay(): void; sheet(): Sheet | null; rail: { shut(): boolean }; nav(): Nav; announce(t: string): void;
  named(hit: Hit): void; openCard(p: Part): void; openNerve(id: string): void;
}

export function createPointer(o: Pointer) {
  const { V, canvas, S, nameOf, roleWord, setHover, stopPlay, rail, announce, openCard } = o;
  let nameDown: Hit | null = null; // the name the pointer went down on
  const tip = $('#tip');
  let downAt: [x: number, y: number] | null = null;
  function doPick(e: PointerEvent) {
    if (!o.loaded()) return -1;
    const id = V.pick(e.clientX, e.clientY); return id;
  }
  const hover = createHover<PointerEvent>({ busy: () => V.flying(), pick: e => {
    const id = doPick(e), p = o.part(id), nerveLayer = o.nerveLayer(), n = nerveLayer?.nerveAt(id);
    setHover(p ? id : -1); nerveLayer?.hover(id);
    if (n && !quizzing()) { tip.innerHTML = `${nerveOf(n.id)?.name ?? n.id}<small>${n.side === 'R' ? 'right · ' : n.side === 'L' ? 'left · ' : ''}nerve · schematic course</small>`; moveTip(e); tip.classList.add('on'); return; }
    if (p && !quizzing()) { tip.innerHTML = `${p.grp === 'b' ? p.n : nameOf(p.k)}<small>${[sideWord(p), p.grp === 'm' && roleWord(p.k)].filter(Boolean).join(' · ')}</small>`; moveTip(e); tip.classList.add('on'); }
    else tip.classList.remove('on');
  } });
  function moveTip(e: PointerEvent) { tip.style.left = e.clientX + 'px'; tip.style.top = e.clientY + 'px'; }
  if (V) {
    V.controls.addEventListener('change', () => { o.touched(); });
    canvas.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') { downAt = [e.clientX, e.clientY]; pressed(); } }); // fingers and pens: src/nav
    window.addEventListener('pointercancel', () => { downAt = nameDown = null; canvas.classList.remove('dragging'); });
    window.addEventListener('pointerup', () => { canvas.classList.remove('dragging'); });
    canvas.addEventListener('wheel', () => { o.touched(); if (S.playing) stopPlay(); endFlight(); }, { passive: true });
    canvas.addEventListener('pointermove', e => {
      if (e.buttons || e.pointerType === 'touch') { unhover(); return; }
      if (tip.classList.contains('on')) moveTip(e); hover.move(e);
    });
    canvas.addEventListener('pointerleave', unhover);
    canvas.addEventListener('pointerup', e => {
      if (e.pointerType !== 'mouse') return; const moved = !downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5; downAt = null;
      if (moved || e.button !== 0) nameDown = null; else choose(e);
    });
  }
  /** The mouse, a finger or a pen came down on the figure: what moves by itself stops. */
  function pressed() { o.touched(); nameDown = null; if (S.playing) stopPlay(); endFlight(); canvas.classList.add('dragging'); }
  /** On a phone a sheet that was put away stays low while one part after the other is tapped. */
  function choose(e: PointerEvent, second?: boolean) { const f = () => pick(e, second), sheet = o.sheet(); if (sheet) sheet.quiet(f); else f(); }
  /** A click or tap on the figure or on a name. second: it is the second one of a double tap; the clicks of a mouse are counted in src/nav. */
  function pick(e: PointerEvent, second?: boolean) {
    const sheet = o.sheet(), hit = nameDown; nameDown = null; if (sheet?.state().at === 'full' && sheet.beside()) return;
    if (quizzing()) { announce('Answer the question first: names on the figure are hidden until then.'); return; }
    if (hit) { o.named(hit); return; }
    let gid = doPick(e); if (gid < 0 && isPhone() && o.loaded()) gid = nearestId(e); // a phone tap that misses by a few px takes the nearest part within 10 px (DESIGN.md section 7)
    const n = o.nerveLayer()?.nerveAt(gid); if (n) { o.openNerve(n.id); return; }
    if (gid < 0 && !second && !rail.shut()) sheet?.beside();
    o.nav().tap(o.part(gid), e, p => { if (sheet) sheet.quiet(() => openCard(p)); else openCard(p); }, second); // a second tap at the same place flies there
  }
  /** The part nearest the tap, looked for on rings of 3, 6 and 10 px around it (the first ring with a part wins). */
  function nearestId(e: PointerEvent): number {
    for (const r of [3, 6, 10]) for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4, id = V.pick(e.clientX + r * Math.cos(a), e.clientY + r * Math.sin(a)); if (id >= 0) return id; }
    return -1;
  }
  function endFlight() { if (V.flying()) { V.cancelFlight(); V.request(); } } // the names wait for the end of a flight: one more frame brings them back
  let flightsSeen = 0;
  /** The quiz asks for a muscle on the figure: neither its name nor its card may show before the answer. */
  function quizzing() { return !!document.querySelector('#tab-learn:not([hidden]) .lq-hide'); }
  function unhover() { hover.stop(); setHover(-1); o.nerveLayer()?.hover(-1); tip.classList.remove('on'); }
  return {
    pressed, choose, unhover,
    /** createNames says which name the pointer went down on. */
    setNameDown(hit: Hit) { nameDown = hit; },
    /** The figure moves away from under the pointer. */
    watchFlight() { if (V.flying() || V.flights !== flightsSeen) { flightsSeen = V.flights; if (S.hover >= 0) unhover(); } },
  };
}
