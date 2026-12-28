// The Fascia mode (DESIGN.md section 4, Fascia). STUB: keeps today's grid card and nothing else. Step 4 builds the 11-figure grid as it is
// designed, one line at a time as a blue ribbon (ctx.scene.setSpec({ blueLine })), previous and next, and the list of stops with the camera.
import { gridView } from '../views';
import type { ModeCtx, PhoneMode } from '../mode';

export function fasciaMode(ctx: ModeCtx): PhoneMode {
  return {
    view: () => (ctx.card().mode === 'grid' ? gridView(ctx.deps()) : null), // the grid, as the tab opens it today
  };
}
