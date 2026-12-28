// The Search mode (DESIGN.md, States: Search). STUB: keeps today's search card. Step 5 adds the light on the body as the user types: every match
// lit through ctx.scene.setSpec, and query(q) is called for each change of the field (the controller calls it before it rebuilds the card).
import { searchView } from '../views';
import type { ModeCtx, PhoneMode } from '../mode';

export function searchMode(ctx: ModeCtx): PhoneMode {
  return {
    view: () => searchView(ctx.deps(), ctx.card().query),
    query: () => { /* step 5: light the matches on the body */ },
  };
}
