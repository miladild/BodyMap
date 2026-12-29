// The Nerves mode (DESIGN.md sections 4 and 5, Nerve; screens/6-nerve.png). The body is glass: its muscles see-through, its bones pale, its
// nerves thin grey (grey-nerves.ts). A chosen nerve is blue, thicker and drawn on top, and the muscles it works are faint blue glass. The
// camera shows the whole body at 0.79 from the side where the nerve shows best. Nothing chosen: the card lists the nerves, the app's groups.
// Nerve data is the app's own (src/nerve/model.ts, geometry.ts); the nerve links in the card choose a nerve here, not on the app's page.
import * as THREE from 'three';
import { h, btn, sourceLink } from '../../dom';
import { branchesOf, musclesOf, nerveOf, nerveSources, pathToCord, rootsText, suppliedBy, withBranches } from '../../nerve/model';
import { SCHEMATIC } from '../../nerve/panel';
import { NERVE_IDS, nervePaths } from '../geometry';
import { createGreyNerves, type GreyNerves } from '../grey-nerves';
import { muscleLink, nerveView } from '../views';
import { NO_LOOK, type BodyLook, type ModeCtx, type PhoneMode, type Step } from '../mode';
import type { CardView } from '../types';
import type { NervePath } from '../scene';

const COVER = 250;     // px the card covers from the bottom: the 240 px card and its 10 px margin; the nerve is framed above it
const SCALE = 0.79;    // the whole body at this scale of its rest size (DESIGN.md section 4)
const PICK_PX = 10;    // a nerve is picked within this many CSS px of the tap
/** The plain from-to words of a nerve, where the handoff gives them (DESIGN.md, screens/6-nerve.png; prototype/logic.js). Any other nerve keeps the app's own line. */
const PLAIN_FROM_TO: Record<string, string> = { sciatic: 'From the lower back to the foot' };

export function nerveMode(ctx: ModeCtx): PhoneMode {
  let nid: string | null = null, live = false;          // live: the mode has put the glass on and must take it off when it is left
  let grey: GreyNerves | null = null, greyM = -1;

  /** The side that shows the nerve best: the side that more of its muscles' surface faces (normal z toward the front or the back). */
  function yawOf(id: string): number | null {
    const works = new Set(musclesOf(id)); let front = 0, back = 0;
    for (const p of ctx.parts()) if (p.grp === 'm' && works.has(p.row)) for (let i = 2; i < p.nm.length; i += 3) { if (p.nm[i] > 0) front++; else back++; }
    return front + back ? (back > front ? 180 : 0) : null;
  }
  /** The whole body, and the chosen nerve with it. */
  function frame() { ctx.camera()?.wholeBody(COVER, SCALE, nid ? yawOf(nid) : null); }
  /** The blue nerve, with the branches it gives off, and the grey nerves, on the glass body. */
  function apply() {
    ctx.scene?.setSpec({ blueNerve: nid ? withBranches(nid) : null, glass: true });
    ensureGrey(); ctx.request();
  }
  /** The thin grey nerves: built once the model is there, moved with the body's morph. */
  function ensureGrey() {
    if (grey || !ctx.scene || !ctx.parts().length) return;
    // only the trunks are grey: the branches to each muscle would cover the body (DESIGN.md 4, Nerve: "thin grey", a few; screens/6-nerve.png)
    const paths: NervePath[] = NERVE_IDS().flatMap(id => nervePaths(ctx.parts(), id)).filter(p => p.trunk);
    grey = createGreyNerves(paths); ctx.scene.group.add(grey.object); greyM = -1;
  }
  function dropGrey() { grey?.object.removeFromParent(); grey?.dispose(); grey = null; greyM = -1; }

  /** A nerve chosen from the list, a chip, a link or a search: blue, and the camera on the body. */
  function nerveAt(id: string | null) { nid = id; apply(); }

  /** The nearest nerve path under a tap, within PICK_PX; null on empty ground. */
  function nearest(x: number, y: number): string | null {
    const V = ctx.app().V; if (!V || !ctx.parts().length) return null;
    const cam = V.camera, box = V.renderer.domElement.getBoundingClientRect(), m = ctx.morph();
    cam.updateMatrixWorld();
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    const to2d = (p: THREE.Vector3): [number, number] => { v.copy(p).project(cam); return [box.left + (v.x + 1) / 2 * box.width, box.top + (1 - v.y) / 2 * box.height]; };
    let best: string | null = null, bestD = PICK_PX * PICK_PX;
    for (const id of NERVE_IDS()) for (const p of nervePaths(ctx.parts(), id)) {
      const pts = p.male.map((q, i) => to2d(w.lerpVectors(q, p.female[i] ?? q, m)));
      for (let i = 0; i + 1 < pts.length; i++) {
        const [ax, ay] = pts[i], [bx, by] = pts[i + 1], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
        const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / l2)) : 0;
        const ex = ax + dx * t - x, ey = ay + dy * t - y, d = ex * ex + ey * ey;
        if (d < bestD) { bestD = d; best = id; }
      }
    }
    return best;
  }

  /** A tap on the body: the nerve under it is chosen (the one it left is a step back); empty ground lets the choice go and the trail with it. */
  function tapAt(x: number, y: number) {
    const hit = nearest(x, y);
    if (hit) { if (hit !== nid) { if (nid) ctx.trail.push(nerveOf(nid)?.name ?? nid, () => ctx.go.nerve(nid!)); ctx.app().record('nerve', hit); nerveAt(hit); frame(); ctx.render(); } }
    else if (nid) { ctx.trail.clear(); nerveAt(null); ctx.render(); }
  }

  /** The app's own facts about one nerve, under the card's chips: the list of all nerves (a link to the search, which lists them before anything
   *  is typed), then the summary, root levels, the way to the spinal cord, branches, muscles, what it feels, sources. */
  function facts(id: string): Node[] {
    const n = nerveOf(id)!, d = ctx.deps(), link = muscleLink(d);
    const path = pathToCord(id), branches = branchesOf(id), own = suppliedBy(id);
    const muscles = [...new Set([...own, ...withBranches(id).slice(1).flatMap(suppliedBy)])]; // its own, then through its branches
    const sources = nerveSources(n.sources);
    const all = btn('ph-nv-all', () => { ctx.trail.push(n.name, () => ctx.go.nerve(id)); ctx.search(true, ''); }, 'List of all nerves');
    const out: Node[] = [all, h('p', '', n.summary)];
    if (path.length > 1) out.push(h('h3', '', path.at(-1)!.startsWith('spinal-cord') ? 'Its way to the spinal cord' : 'Where it comes from'),
      h('ol', 'nvchain', ...path.map((x, i) => i ? h('li', '', btn('', () => d.openNerve(x), nerveOf(x)?.name ?? x)) : h('li', 'here', h('span', 'nvn', nerveOf(x)?.name ?? x)))));
    if (n.roots.length) out.push(h('h3', '', 'Root levels'), h('p', '', rootsText(n.roots)));
    if (branches.length) out.push(h('h3', '', 'Branches'), h('div', 'mvms', ...branches.map(b => btn('', () => d.openNerve(b), nerveOf(b)?.name ?? b))));
    if (muscles.length) out.push(h('h3', '', 'Muscles it supplies'), h('div', 'mvms', ...muscles.map(m => { const l = link(m); return btn('', () => l.go(), l.label); })));
    if (n.feels) out.push(h('h3', '', 'Skin and joints it feels'), h('p', '', n.feels));
    out.push(h('p', 'nvschem', SCHEMATIC));
    if (sources.length) out.push(h('h3', '', 'Studies'), h('ul', 'nvrows', ...sources.map(s => h('li', '', sourceLink(s, s.title)))));
    return out;
  }

  return {
    enter(arg?: unknown) {
      if (arg === null) nid = null; else if (typeof arg === 'string') nid = arg; // null: the tab was opened afresh; undefined: as it was
      // The glass is put on at every entry, not only the first: leaving the Fascia tab restores its depth, which can re-enter the card
      // and let the controller take the glass off again before this entry ends. `live` alone would then skip it.
      ctx.glass(true);
      if (!live) {
        live = true; ctx.peel.hold(0); // the glass body has its own look: no depth in this view
        // a tap on the body chooses a nerve; a drag turns the body (the app's take() is for drags, so taps are read here)
        const canvas = ctx.app().V?.renderer.domElement;
        let down: [number, number] | null = null;
        const onDown = (e: PointerEvent) => { down = e.button === 0 ? [e.clientX, e.clientY] : null; };
        const onUp = (e: PointerEvent) => {
          const d = down; down = null; if (!d || Math.hypot(e.clientX - d[0], e.clientY - d[1]) > 6) return;
          tapAt(e.clientX, e.clientY);
        };
        canvas?.addEventListener('pointerdown', onDown); canvas?.addEventListener('pointerup', onUp);
        ctx.onLeave(() => { live = false; dropGrey(); canvas?.removeEventListener('pointerdown', onDown); canvas?.removeEventListener('pointerup', onUp); });
      }
      apply();
      frame();                                          // the whole body: the chosen nerve in view, or the body alone on the list
    },
    view(): CardView | null {               // nothing chosen: the controller's rest card (its prompt names what to tap)
      if (!nid || !nerveOf(nid)) return null;
      const v = nerveView(ctx.deps(), nid);
      return { ...v, fromTo: PLAIN_FROM_TO[nid] ?? v.fromTo, more: facts(nid) };
    },
    here(): Step | null {
      if (!nid || !nerveOf(nid)) return null;
      const id = nid;
      return { label: nerveOf(id)!.name, restore: () => ctx.go.nerve(id) };
    },
    look(): BodyLook | null {
      if (!nid) return NO_LOOK;
      const works = new Set(musclesOf(nid));           // the muscles it supplies, and through its branches
      return { lit: new Set(ctx.parts().filter(p => p.grp === 'm' && works.has(p.row)).map(p => p.gid)), pale: new Set(), hidden: new Set() };
    },
    tick(): boolean {
      ensureGrey();
      if (grey && greyM !== ctx.morph()) { greyM = ctx.morph(); grey.setMorph(greyM); }
      return false;
    },
  };
}
