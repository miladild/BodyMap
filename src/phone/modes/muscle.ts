// The Muscles mode (DESIGN.md section 4). STUB: it keeps today's behaviour exactly. Today the tapped muscle is lit and its twin on the other
// side pale; that is moved here from index.ts fix(), so step 3 builds on it: tap to pick (ctx.pick / ctx.nearest), the camera, the card.
import { NO_LOOK, type BodyLook, type ModeCtx, type PhoneMode } from '../mode';

export function muscleMode(ctx: ModeCtx): PhoneMode {
  return {
    view: () => null, // the card is the controller's (rest, facts, layers) until step 3
    look(): BodyLook | null {
      const x = ctx.S.mus; if (!x) return NO_LOOK;
      const picked = x.sel, first = x.main[0], pale = new Set<number>();
      if (first && first.grp === 'm') for (const p of ctx.parts()) if (p.grp === 'm' && p.d !== 1 && p.row === first.row && p.s !== first.s && !picked.has(p.gid)) pale.add(p.gid);
      return { lit: picked, pale, hidden: NO_LOOK.hidden };
    },
  };
}
