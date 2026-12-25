// The render loop of src/viewer.ts with the real three.js controls, a clock moved by hand and a WebGL context that draws nothing:
// never more than one draw per screen refresh, no work at all when nothing moves, and it wakes up when asked.
import { bundle, need, report } from './lib.mjs';
import { fakeGL, fakePage } from './fake-page.mjs';

export const name = 'loop';

export async function run() {
  const gl = fakeGL(), page = fakePage({ gl }), { canvas } = page, bad = [];
  const { createViewer, THREE } = await bundle(`export * as THREE from 'three'; export { createViewer } from './viewer';`);
  const V = createViewer(canvas), render = V.renderer.render; let draws = new Map(), broken;
  V.renderer.render = function (scene, camera) { // the same scene into the same target twice in one refresh is a wasted frame
    if (scene === V.scene) { const t = V.renderer.getRenderTarget(); draws.set(t, (draws.get(t) ?? 0) + 1); }
    return render.call(V.renderer, scene, camera);
  };
  canvas.addEventListener('pointermove', () => V.request()); // as main.ts does

  const seconds = async (s, each) => {
    let total = 0, refreshes = 0;
    for (const end = page.now + s * 1000; page.now < end;) {
      each?.(refreshes); draws = new Map(); await page.frame(); refreshes++;
      const n = Math.max(0, ...draws.values()); total += n;
      if (n > 1) broken ??= `${n} draws in one screen refresh`;
      if (page.waiting > 1) broken ??= `${page.waiting} frames scheduled at the same time`;
    }
    return total;
  };
  const step = async (what, f) => { broken = undefined; const wrong = await f(); if (broken ?? wrong) bad.push(`${what}: ${broken ?? wrong}`); };
  // some late work (a sharper last frame) is fine, but then it has to be quiet
  const quiet = async () => { await seconds(6); const n = await seconds(3); return n || page.waiting ? `never comes to rest: ${n} draws in 3 s without any change` : ''; };
  const wakes = async () => (await seconds(0.5) ? '' : 'no draw after V.request()');

  await step('at the start', async () => (await seconds(1) ? quiet() : 'nothing was drawn'));
  await step('after a request', async () => { V.request(); return await wakes() || quiet(); });
  await step('many requests at once', async () => { await seconds(0.5, () => { for (let i = 0; i < 5; i++) V.request(); }); return quiet(); });

  await step('dragging', async () => {
    const before = V.camera.position.clone(); let x = 300;
    page.fire(canvas, 'pointerdown', { clientX: x, clientY: 300, pageX: x, pageY: 300 });
    const n = await seconds(1, () => { for (let i = 0; i < 4; i++) { x += 1; for (const t of [canvas, page.document]) page.fire(t, 'pointermove', { clientX: x, clientY: 300, pageX: x, pageY: 300 }); } }); // a 240 Hz mouse
    for (const t of [canvas, page.document]) page.fire(t, 'pointerup', { clientX: x, clientY: 300, pageX: x, pageY: 300, buttons: 0 });
    if (V.camera.position.distanceTo(before) < 1e-3) return 'the camera did not move';
    if (n < 15) return `only ${n} draws in a second of movement`;
    return quiet();
  });
  await step('wheel', async () => {
    const before = V.camera.position.distanceTo(V.controls.target); let turns = 0;
    await seconds(0.5, () => { if (turns++ < 5) page.fire(canvas, 'wheel', { deltaY: 120, clientX: 450, clientY: 350 }); });
    if (Math.abs(V.camera.position.distanceTo(V.controls.target) - before) < 1e-3) return 'the camera did not zoom';
    return quiet();
  });
  await step('camera flight', async () => {
    const target = new THREE.Vector3(0, 1.2, 0), pos = new THREE.Vector3(1.5, 1.4, 2);
    V.flyTo(target, pos, 1000); const n = await seconds(1.5);
    if (n < 15) return `only ${n} draws in a one second flight`;
    if (V.flying() || V.camera.position.distanceTo(pos) > 0.02 || V.controls.target.distanceTo(target) > 0.02) return `ended at ${V.camera.position.toArray().map((v) => v.toFixed(2))} instead of ${pos.toArray()}`;
    return quiet();
  });
  await step('auto-rotate', async () => { V.controls.autoRotate = true; V.request(); const n = await seconds(2); V.controls.autoRotate = false; return n < 30 ? `only ${n} draws in 2 s` : quiet(); });
  await step('frame hook', async () => {
    let on = true, calls = 0; V.frameHooks.push(() => { calls++; return on; }); V.request();
    const n = await seconds(1); on = false; if (n < 10 || calls < n) return `${n} draws and ${calls} hook calls in a second while the hook asks for more`;
    return quiet();
  });
  await step('paused', async () => {
    V.paused = true; V.request(); if (await seconds(0.5)) return 'draws while paused';
    V.paused = false; V.request(); return await wakes() || quiet();
  });
  report(bad); need(gl.programs.length, 'the viewer compiled no shader, so nothing was really rendered');
  return 'at most one draw per refresh; at rest when nothing moves; wakes on request (9 situations)';
}
