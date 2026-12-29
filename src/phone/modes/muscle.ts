// The Muscles mode (DESIGN.md section 4, Muscle; sections 6 and 7). A pick comes from the app's own tap or from a chip, a row or a search hit:
// the app's facts code lights the muscle (S.mus) and builds its card in #card. This mode turns that into the phone's card: the muscle's name,
// what it does, "Connects to" and "Nearby" (views.ts), and the app's own extras moved into the card (#card: where, role, layers, lines, train
// guide). It also moves the camera (one move, the side that shows the muscle best), peels when a deep muscle is opened from a list and is
// mostly hidden, and keeps the back trail. A tap on the body never changes the depth. Back at rest, the depth the person set returns.
import * as THREE from 'three';
import { NO_LOOK, type BodyLook, type ModeCtx, type PhoneMode, type Step } from '../mode';
import { muscleView, partView } from '../views';
import type { CardView } from '../types';
import type { Part, SideChoice } from '../../types';

const SAMPLES = 40;                                  // screen points tried when judging how much of a muscle can be seen
const SHOWN = 1 / 3;                                 // less than this share visible: a deep muscle opened from a list is peeled to its layer

/** A muscle or bone of the card: what was lit last, to walk back to it. */
interface Pick { gid: number; key: string; side: SideChoice; bone: boolean }

export function muscleMode(ctx: ModeCtx): PhoneMode {
  let seen: Pick | null = null;                      // the pick the card showed last (its S.mus identity is in seenX)
  let seenX: unknown = null;
  let fromBody = false;                              // the last press was on the figure: a tap, not a list, a chip or a search
  let peelBack: { was: number; to: number } | null = null; // the depth the person had, and the depth the card set
  let moved: { el: HTMLElement; mark: Comment } | null = null; // #card, moved into the card, and where it waits
  let star: HTMLElement | null = null;               // the favourite button the facts made for this pick (it leaves #card for the card's head)

  const app = () => ctx.app();
  const down = (e: Event) => { fromBody = e.type === 'pointerdown' && e.target === app().V?.renderer.domElement; };

  /** #card (the app's facts) goes into the card's body while the card shows a muscle; it waits in its own place otherwise (detaching it would break the facts). */
  function takeCard(): HTMLElement {
    const el = app().factsEl();
    if (!moved || moved.el !== el) { const mark = document.createComment('facts'); el.before(mark); moved = { el, mark }; }
    return el;
  }
  function giveCard() { if (moved) { if (moved.mark.parentNode) moved.mark.replaceWith(moved.el); moved = null; } }
  /** The depth the person set comes back when the card closes, unless they set another one meanwhile. */
  function depthBack() {
    if (!peelBack) return;
    if (ctx.peel.get() === peelBack.to) ctx.peel.set(peelBack.was);
    peelBack = null;
  }

  /** Share of the picked parts that can be seen on the screen now: sample vertices, project them, and ask which part a pick there finds. */
  function visibleShare(parts: Part[]): number {
    const V = app().V; if (!V) return 1;
    const r = V.renderer.domElement.getBoundingClientRect(), cov = ctx.covered(), ids = new Set(parts.map(p => p.gid));
    const total = parts.reduce((n, p) => n + p.pm.length / 3, 0), step = Math.max(1, Math.floor(total / SAMPLES));
    const v = new THREE.Vector3(); let k = 0, n = 0, hit = 0;
    for (const p of parts) {
      const P = ctx.morph() < 0.5 ? p.pm : p.pf;
      for (let i = 0; i < P.length; i += 3, k++) {
        if (k % step) continue;
        v.set(P[i], P[i + 1], P[i + 2]).project(V.camera);
        const x = r.left + (v.x + 1) / 2 * r.width, y = r.top + (1 - v.y) / 2 * r.height;
        if (v.z > 1 || x < r.left || x > r.right || y < r.top || y > r.bottom - cov) continue; // off the picture or under the card
        n++; const q = ctx.pick(x, y); if (q && ids.has(q.gid)) hit++;
      }
    }
    return n ? hit / n : 0;
  }

  /** The side that shows the parts best: the front or the back, whichever more of their surface faces (outward normals, male or female form). */
  function bestSide(parts: Part[]): number | null {
    const female = ctx.morph() >= 0.5; let f = 0, b = 0;
    for (const p of parts) { const N = female ? p.nfm : p.nm; for (let i = 2; i < N.length; i += 3) { if (N[i] > 0.2) f++; else if (N[i] < -0.2) b++; } }
    return f === b ? null : b > f ? 180 : 0;
  }
  /** The camera: one move to the picked parts, from the side that shows them best (bestSide), above the card. */
  function frame(parts: Part[]) {
    const cam = ctx.camera(); if (!cam) return;
    cam.frame(ctx.boxOf(parts), ctx.covered(), bestSide(parts), undefined);
    ctx.request();
  }

  /** After a pick that the card now shows: the camera moves, and a deep muscle opened from a list is peeled until it is on top. */
  function settle(x: NonNullable<typeof ctx.S.mus>, figure: boolean) {
    if (ctx.S.mus !== x) return;                       // another pick came meanwhile
    const parts = ctx.parts().filter(p => x.sel.has(p.gid)), p0 = x.main[0];
    if (!parts.length || !p0) return;
    if (!figure && p0.grp === 'm' && p0.d !== 1 && p0.depth > 1 && visibleShare(parts) < SHOWN) {
      if (!peelBack) peelBack = { was: ctx.peel.get(), to: 0 };
      peelBack.to = p0.depth - 1; ctx.peel.set(peelBack.to);
    }
    frame(parts);
    ctx.render();
  }

  /** The step back to a pick: its name, and the way back (a bone opens as the other pages do). */
  function stepOf(p: Pick): Step {
    if (p.bone) return { label: ctx.parts().find(q => q.gid === p.gid)?.n ?? '', restore: () => app().openOther({ kind: 'bone', id: String(p.gid) } as never) };
    return { label: app().nameOf(p.key), restore: () => ctx.go.muscle(p.key, p.side) };
  }
  const sideOf = (parts: Part[]): SideChoice => {
    const s = new Set(parts.map(p => p.s));
    return (s.has('L') && s.has('R')) || s.has('C') ? 'B' : s.has('L') ? 'L' : s.has('R') ? 'R' : 'B';
  };

  return {
    enter() {
      window.addEventListener('pointerdown', down, true);
      window.addEventListener('keydown', down, true);
    },
    leave() {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('keydown', down, true);
      giveCard(); depthBack(); seen = null; seenX = null;
    },
    here(): Step | null {                              // the card's own step: the muscle or bone it shows (a link leaving it pushes this)
      const x = ctx.S.mus, p = x?.main[0];
      if (!x || x.quiet || !p) return null;
      return stepOf({ gid: p.gid, key: p.k, side: sideOf(ctx.parts().filter(q => x.sel.has(q.gid))), bone: p.grp === 'b' });
    },
    view(): CardView | null {
      const x = ctx.S.mus;
      if (!x || x.quiet || !x.main.length) { giveCard(); depthBack(); seen = null; seenX = null; return null; }
      const p = x.main[0], parts = ctx.parts().filter(q => x.sel.has(q.gid));
      if (x !== seenX) {                                 // a new pick: a body tap leaves the muscle it had (a link has pushed it already), then the camera
        const prev = seen, figure = fromBody; fromBody = false; // the press that made this pick: on the figure or not (read once)
        if (prev && figure) ctx.trail.push(stepOf(prev).label, () => stepOf(prev).restore());
        seen = { gid: p.gid, key: p.k, side: sideOf(parts), bone: p.grp === 'b' };
        seenX = x; star = null;
        queueMicrotask(() => settle(x, figure));
      }
      const name = app().factsTitle() || p.n;
      if (p.grp === 'b' || p.d === 1) { giveCard(); return partView(name, app().factsEl().querySelector('.act')?.textContent || app().what(p.k) || ''); } // a bone or fascia: the name and one line; the facts wait in their place
      const v = muscleView(ctx.deps(), p.k);
      star = app().factsEl().querySelector<HTMLElement>('button.fav') ?? star; // the favourite button the facts made: it goes beside the name (kept: a later render no longer finds it in #card)
      if (star) v.star = star;
      v.more = [takeCard()];
      return v;
    },
    look(): BodyLook | null {
      const x = ctx.S.mus; if (!x) return NO_LOOK;
      const picked = x.sel, first = x.main[0], pale = new Set<number>();
      if (first && first.grp === 'm') for (const p of ctx.parts()) if (p.grp === 'm' && p.d !== 1 && p.row === first.row && p.s !== first.s && !picked.has(p.gid)) pale.add(p.gid);
      return { lit: picked, pale, hidden: NO_LOOK.hidden };
    },
  };
}
