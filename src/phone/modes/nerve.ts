// The Nerves mode (DESIGN.md section 5, glass body). STUB: keeps today's page card (the app's nerves panel, from the controller). Step 5 builds
// the glass body and the one lit nerve: ctx.glass(true) and ctx.scene.setSpec({ blueNerve, glass: true }), with the NerveView card.
import type { ModeCtx, PhoneMode } from '../mode';

export function nerveMode(_ctx: ModeCtx): PhoneMode {
  return {
    view: () => null, // the controller shows the nerves page as it does today
  };
}
