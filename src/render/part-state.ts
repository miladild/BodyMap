// What the shaders read about every part, in two textures of two rows: writes it from the app state, moves peeled layers aside and dissolves what is switched on or off.
import type * as THREE from 'three';
import { layering } from '../muscle/geometry';
import { reduceMotion } from '../viewer';
import type { LineId, Part, PartState } from '../types';

/** The parts of the app state that decide how a part is shown. */
export interface ShownState {
  sel: LineId[]; primary: LineId | null; hidden: Set<number>; solo: Set<number>; hover: number; found: Set<number>; hot: Set<number>;
  peel: number; ghostRemoved: boolean; layers: { bone: boolean; fas: boolean; mus: boolean };
  train: { peel: number; both?: unknown } | null;
  nerve: { over: boolean; peel: number; ids: readonly string[] | null } | null; // over: drawn over the rest, which stays as it is; ids null: the whole map
  mus: { sel: Set<number>; solid: Set<number>; preview: Set<number>; fade: boolean } | null;
}
export interface PartStateHooks {
  S: ShownState;
  width: number;                                  // texels in a row
  state: Uint8Array; tint: Uint8Array;            // the bytes of the two textures
  stateTex: THREE.DataTexture; tintTex: THREE.DataTexture;
  part(gid: number): Part;
  trainRole(k: string): number;                   // 0 none, 1 main, 2 assisting, 3 both of a comparison
  behind(p: Part): boolean;                       // a part of a line that is compared, but not the one in front
  resting(p: Part): boolean;                      // a part of a worked muscle that the exercise does not name
  settled(): void;                                // the last layer has come to rest
  request(): void;                                // draw a frame
}

const DISSOLVE = 0.22, SWAP = 0.13; // seconds: a layer comes or goes; a muscle goes before it comes back see-through, and the other way round
const enum Swap { none, out, back }

export function createPartState(hooks: PartStateHooks) {
  const { S, width, state: sd, tint: td, stateTex, tintTex, trainRole, resting, behind } = hooks;
  // row 0: r highlight, g ghost-pass, b visible, a hover/found   row 1: r lift, g fade, b pulse, a not-pickable
  const AN = { lift: new Float32Array(width), fade: new Float32Array(width), pulse: new Float32Array(width), tl: new Float32Array(width), tf: new Float32Array(width), even: new Uint8Array(width), swap: new Uint8Array(width) }; // tl, tf: where lift and fade go; even: a layer that is switched, it fades evenly and stays solid
  const animating = new Set<number>(), pulsing = new Set<number>(); let fresh = false, wasBare = false; // fresh: the next step is the first one after a rest
  function animate(g: number) { if (!animating.size && !pulsing.size) fresh = true; animating.add(g); }
  const colors = new Map<number, THREE.Color>(); // highlighted parts
  /** Muscles over the ones lit from a list (S.hot): faded while they are, so that a deep one can be seen. */
  const VEIL = new Set<number>();
  const veiled = (p: Part) => S.hot.size > 0 && VEIL.has(p.gid) && !S.hot.has(p.gid);
  /** The map of all nerves: the muscles turn see-through, as most nerves run between and under them, also with the map of all lines. With a line, an exercise or a card shown, its muscles stay. */
  const bared = () => !!S.nerve && !S.nerve.ids && !S.mus && !S.train && !S.primary && !S.solo.size;
  function base(p: Part): PartState { const st = plain(p); return st === 'solid' && (veiled(p) || p.grp === 'm' && bared()) ? 'ghost' : st; }
  /** Its layer is switched off, and the part is not itself what was asked for. */
  function off(p: Part, isHl: boolean): boolean {
    if (p.grp === 'b') return !S.layers.bone; const x = S.mus; if (p.d === 1) return !S.layers.fas && !x?.sel.has(p.gid);
    return !S.layers.mus && !S.solo.has(p.gid) && !(x ? x.sel.has(p.gid) || x.preview.has(p.gid) || isHl : isHl && !resting(p) && (S.train || S.primary || S.nerve && !S.nerve.over));
  }
  function plain(p: Part): PartState {
    const x = S.mus, anySel = !x && S.sel.length > 0 && !!S.primary, // the map of all lines leaves the figure as it is
       isHl = colors.has(p.gid), nerve = !x && S.nerve && !S.nerve.over ? S.nerve : null;
    if (S.hot.has(p.gid)) return 'solid';
    if (S.hidden.has(p.gid)) return 'hidden'; if (off(p, isHl)) return 'off';
    if (x) {
      const shown = x.preview.has(p.gid);
      if (p.grp === 'b') return shown || x.sel.has(p.gid) || x.solid.has(p.gid) ? 'solid' : x.fade || S.solo.size ? 'ghost' : 'solid';
      if (S.solo.size) return S.solo.has(p.gid) || shown ? 'solid' : 'ghost';
      if (shown || x.sel.has(p.gid)) return 'solid';
      if (p.depth <= S.peel) return isHl ? 'ghost' : S.ghostRemoved ? 'rghost' : 'rhidden';
      return x.fade ? 'ghost' : 'solid';
    }
    if (p.grp === 'b') return (anySel || S.solo.size || S.train || nerve) ? 'ghost' : 'solid';
    if (S.solo.size) return S.solo.has(p.gid) ? 'solid' : 'ghost';
    if (S.train && isHl && !resting(p) && S.peel <= S.train.peel) return 'solid'; // worked muscles stay until more is peeled by hand
    if (nerve && isHl && S.peel <= nerve.peel) return 'solid';
    if (p.depth <= S.peel && (p.d !== 1 || S.layers.mus || S.peel === 4)) return isHl ? 'ghost' : S.ghostRemoved ? 'rghost' : 'rhidden';
    if ((anySel || S.train || nerve) && (!isHl || resting(p))) return 'ghost';
    return 'solid';
  }
  /** The hover and search glow alone. */
  function glow(p: Part) { sd[p.gid * 4 + 3] = (p.gid === S.hover) ? 200 : S.found.has(p.gid) ? 150 : 0; }
  function write(p: Part) {
    const g = p.gid, o = p.gid * 4, o1 = (width + p.gid) * 4; const st = p._st || base(p);
    const isHl = colors.has(p.gid);
    const removed = st === 'rghost' || st === 'rhidden' || st === 'off', still = AN.swap[g] === Swap.out; // still: it goes as it was, and changes when it cannot be seen
    const moving = AN.fade[p.gid] > 0.01 || AN.lift[p.gid] > 0.01;
    let vis = st !== 'hidden', ghost = st !== 'solid';
    if ((st === 'rhidden' || st === 'off') && AN.fade[p.gid] > 0.985 && !animating.has(p.gid)) vis = false;
    if (st === 'solid' && moving && !AN.even[g] && !AN.swap[g]) ghost = true;
    if (st === 'off' || still) ghost = sd[o + 1] > 127;
    // 200: the whole muscle takes its colour (hovered, two exercises compared, or the muscles of a nerve: a rim alone does not tell them apart); 90: a faint glow only
    if (!still) sd[o] = S.hot.has(p.gid) ? 200 : !isHl ? 0 : resting(p) || veiled(p) || behind(p) ? 90 : !S.mus && (S.train?.both || !S.train && S.nerve && !S.nerve.over) ? 200 : 255;
    sd[o + 1] = ghost ? 255 : 0; sd[o + 2] = vis ? 255 : 0;
    glow(p);
    sd[o1] = AN.lift[p.gid] * 255; sd[o1 + 1] = AN.fade[p.gid] * 255; sd[o1 + 2] = AN.pulse[p.gid] * 255; sd[o1 + 3] = removed ? 255 : 0; if (still) return;
    if (isHl) { const c = colors.get(p.gid)!; td[o] = c.r * 255; td[o + 1] = c.g * 255; td[o + 2] = c.b * 255; } else { td[o] = td[o + 1] = td[o + 2] = 0; }
    if (p.grp === 'm' && p.d !== 1) td[o + 3] = !S.mus && !S.hot.has(p.gid) && trainRole(p.k) === 2 && !S.train!.both && !resting(p) ? 82 : 0; // assisting muscles turn ivory (the tendon tint), so they differ from the main ones by more than the rim
  }
  /** Writes every part anew, after `colors` or the app state has changed. */
  function apply(parts: Part[], instant?: boolean) {
    const bare = bared(), turned = bare !== wasBare, glide = !reduceMotion && !instant; wasBare = bare;
    parts.forEach(p => {
      const g = p.gid, st = base(p), was = p._st, seen = sd[g * 4 + 2] > 127, away = st === 'off'; p._st = st;
      const tl = away ? AN.tl[g] : st === 'rghost' || st === 'rhidden' ? 1 : 0, tf = away || st === 'rhidden' ? 1 : st === 'rghost' ? 0.55 : 0; // what is switched off does not move
      if (away || was === 'off') { AN.even[g] = glide ? 1 : 0; if (!seen) { AN.fade[g] = 1; AN.lift[g] = tl; } }
      if (!glide || p.grp === 'b' || st !== 'solid' && st !== 'ghost' || !seen) AN.swap[g] = Swap.none; // between solid and see-through because of the nerves, from however far it has faded
      else if (turned || AN.swap[g] || was === 'off') { const same = sd[g * 4 + 1] > 127 === (st === 'ghost'); if (AN.swap[g] || !same) { AN.swap[g] = same ? Swap.back : Swap.out; animate(g); } }
      if (AN.tl[g] !== tl || AN.tf[g] !== tf) {
        // restoring a part that was fully hidden: start it from transparent
        if (tf < AN.fade[p.gid] && sd[p.gid * 4 + 2] === 0) AN.fade[p.gid] = 1;
        AN.tl[p.gid] = tl; AN.tf[p.gid] = tf;
        if (reduceMotion || instant) { AN.lift[p.gid] = reduceMotion ? 0 : tl; AN.fade[p.gid] = tf; } else animate(g);
      }
      if (reduceMotion) AN.lift[p.gid] = 0;
      write(p);
    });
    stateTex.needsUpdate = true; tintTex.needsUpdate = true;
  }
  /** One step of the moving layers and pulses; false when nothing moves. */
  function step(dt: number) {
    if (!animating.size && !pulsing.size) return false; let tinted = false;
    if (fresh) { fresh = false; dt = Math.min(dt, 1 / 60); } // the time since the last frame, which may be long ago
    const k = Math.min(1, dt / 0.4 * 2.2);
    animating.forEach(g => {
      const swap = AN.swap[g], to = swap === Swap.out ? 1 : AN.tf[g], by = dt / (swap ? SWAP : DISSOLVE);
      AN.lift[g] += (AN.tl[g] - AN.lift[g]) * k; AN.fade[g] += swap || AN.even[g] ? Math.max(-by, Math.min(by, to - AN.fade[g])) : (to - AN.fade[g]) * k;
      if (swap === Swap.out) { if (AN.fade[g] >= 1) { AN.swap[g] = Swap.back; tinted = true; } }
      else if (Math.abs(AN.tl[g] - AN.lift[g]) < 0.01 && Math.abs(to - AN.fade[g]) < 0.01) { AN.lift[g] = AN.tl[g]; AN.fade[g] = to; AN.swap[g] = Swap.none; if (hooks.part(g)._st !== 'off') AN.even[g] = 0; animating.delete(g); }
      write(hooks.part(g));
    });
    pulsing.forEach(g => { AN.pulse[g] = Math.max(0, AN.pulse[g] - dt / 1.5); if (!AN.pulse[g]) pulsing.delete(g); write(hooks.part(g)); });
    stateTex.needsUpdate = true; if (tinted) tintTex.needsUpdate = true;
    if (!animating.size) hooks.settled();
    return true;
  }
  /** Ends every move at once: smooth motion was switched. Peeled layers float aside only with motion. */
  function settle(parts: Part[]) {
    parts.forEach(p => { AN.even[p.gid] = AN.swap[p.gid] = 0; AN.lift[p.gid] = reduceMotion ? 0 : AN.tl[p.gid]; AN.fade[p.gid] = AN.tf[p.gid]; }); animating.clear();
  }
  function pulse(ps: Part[]) {
    ps.forEach(p => { AN.pulse[p.gid] = reduceMotion ? 0.6 : 1; pulsing.add(p.gid); write(p); }); stateTex.needsUpdate = true;
    if (reduceMotion) setTimeout(() => { ps.forEach(p => { AN.pulse[p.gid] = 0; pulsing.delete(p.gid); write(p); }); stateTex.needsUpdate = true; hooks.request(); }, 1400);
    hooks.request();
  }
  /** Finds what lies over the lit parts, one muscle and side at a time, as the muscle card does. */
  function unveil(lit: Part[], muscles: Part[], bones: Part[], morph: number) {
    VEIL.clear(); const deep = new Map<string, Part[]>();
    lit.forEach(p => { if (p.depth > 1) { const k = p.row + p.s; deep.set(k, [...deep.get(k) ?? [], p]); } });
    deep.forEach(ps => layering(ps, muscles, bones, morph).over.forEach(o => VEIL.add(o.part.gid)));
  }
  return { colors, apply, glow, step, settle, pulse, unveil };
}
