// Each pass submits exactly the parts its vertex shader shows (src/render/ranges.ts against the conditions in src/materials.ts), in index
// buffer order, for many random states of the real app. Parts left out because they are off screen really are: every vertex is tested.
// Also: the female shape blended in the shader equals three's old morph formula.
import { bundle, need } from './lib.mjs';
import { startApp } from './fake-app.mjs';

export const name = 'passes';

let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), pick = (a) => a[Math.floor(rnd() * a.length)];

/** Condition texts of the vertex shaders. GLSL and JavaScript agree on them, so they can be evaluated here. */
function shaderRules({ THREE, bodyMaterial, facingMaterial, idMaterial, ghostDepthMaterial, makeShared }) {
  const shared = makeShared(null, null);
  const text = (mat, base) => { const sh = { uniforms: {}, vertexShader: THREE.ShaderLib[base].vertexShader, fragmentShader: THREE.ShaderLib[base].fragmentShader }; mat.onBeforeCompile(sh); return sh; };
  const rule = (code, args) => new Function('st', 'pe', ...args, `return ${code}`);
  const show = (pass) => { const sh = text(bodyMaterial('muscle', pass, shared), 'physical'), m = /bool show = ([^;]+);\s*if \(!show\) gl_Position/.exec(sh.vertexShader); need(m, 'materials.ts: the condition "bool show = ..." of bodyMaterial is gone; adapt this check and render/ranges.ts'); const f = rule(m[1], ['uPass']); return (st, pe) => f(st, pe, sh.uniforms.uPass.value); };
  const hide = (mat, what, base = 'basic') => { const v = text(mat, base).vertexShader, m = /if \((st\.b < .+)\) gl_Position = vec4\(4\.0/.exec(v); need(m, `materials.ts: the condition that hides parts in ${what} is gone; adapt this check and render/ranges.ts`); const f = rule(m[1], ['SOLID']), solid = +(/#define SOLID (\S+)/.exec(v)?.[1] ?? 0); return (st, pe) => !f(st, pe, solid); };
  return { rules: { solid: show(0), ghost: show(1), ghostDepth: hide(ghostDepthMaterial(shared, 1), 'ghostDepthMaterial'), pick: hide(idMaterial(shared), 'idMaterial'), label: hide(idMaterial(shared, true), 'idMaterial'), facing: hide(facingMaterial(shared), 'facingMaterial', 'normal') }, vertex: text(bodyMaterial('muscle', 0, shared), 'physical').vertexShader };
}

export async function run() {
  const lib = await bundle(`export * as THREE from 'three'; export * from './materials'; export * from './render/ranges';`), { PASS, drawsPart } = lib;
  const { rules, vertex } = shaderRules(lib), texel = (sd, o) => ({ r: sd[o] / 255, g: sd[o + 1] / 255, b: sd[o + 2] / 255, a: sd[o + 3] / 255 });

  // every byte value that can matter, one part, a texture one texel wide
  const sd = new Uint8Array(8), edge = [0, 1, 5, 6, 126, 127, 128, 129, 254, 255];
  for (const g of edge) for (const b of edge) for (const a of edge) for (let f = 0; f < 256; f++) {
    sd[1] = g; sd[2] = b; sd[5] = f; sd[7] = a;
    need(rules.facing(texel(sd, 0), texel(sd, 4)) === rules.solid(texel(sd, 0), texel(sd, 4)), `facingMaterial and the solid pass disagree for ghost ${g}, visible ${b}, fade ${f}`);
    for (const k in PASS) need(drawsPart(sd, 1, 0, PASS[k]) === rules[k](texel(sd, 0), texel(sd, 4)), `${k} pass: ranges.ts and the shader disagree for ghost ${g}, visible ${b}, fade ${f}, not pickable ${a}`);
  }

  const run = await startApp(), { app, page, gl, THREE } = run, { V, S } = app, W = 1024, compiled = gl.programs.length;
  const passMesh = V.scene.children.find((o) => o.ranges), state = passMesh.pack.state;
  const target = new THREE.WebGLRenderTarget(8, 8);
  // the scenes of the labels and of the shade in narrow places (render/contact.ts) are private to main.ts: switch the muscle names on once and see what gets rendered
  let labels, near; const { render } = V.renderer; V.renderer.render = function (s, c) { const has = (pass) => s !== V.scene && s.children.some((o) => o.ranges && o.pass === pass); if (has(PASS.label)) labels = s; if (has(PASS.solid)) near = s; return render.call(this, s, c); };
  S.labels = true; app.applyAll(); await run.settle(1500); S.labels = false; V.renderer.render = render; need(labels, 'main.ts rendered no label scene'); need(near, 'main.ts rendered no scene for the shade in narrow places');

  // the drawn parts carry no names and no vertices of their own: names by number, vertices from the buffers (coarse and fine triangles)
  const nameOf = new Map([...app.rows().values()].flat().filter((p) => p?.gid !== undefined).map((p) => [p.gid, p.n])), naming = (p) => nameOf.get(p.gid) ?? 'part ' + p.gid, corners = new Map();
  const vertices = (pack, p) => corners.get(p) ?? (corners.set(p, (() => { const g = pack.geometry, ix = g.index.array, all = new Set(); for (const [io, nf] of [[p.io, p.nf], [p.fineIo, p.fineNf]]) for (let i = io; i < io + nf * 3; i++) all.add(ix[i]);
    return ['position', 'aPosF'].map((n) => { const a = g.attributes[n].array, out = new Float32Array(all.size * 3); let o = 0; for (const v of all) for (let c = 0; c < 3; c++) out[o++] = a[v * 3 + c]; return out; }); })()), corners.get(p));
  /** Expand the recorded draws of a mesh into part ids; every range must start and end at a part. */
  const partsOf = (pack, calls) => { const at = new Map(pack.parts.flatMap((p, i) => [[p.io, [i, p.nf]], ...(p.fineNf ? [[p.fineIo, [i, p.fineNf]]] : [])])), out = []; for (const c of calls) { let o = c.start; const end = c.start + c.count; while (o < end) { const hit = at.get(o); need(hit, `a draw starts at index ${o}, which is inside a part`); out.push(hit[0]); o += hit[1] * 3; if (hit[1] !== pack.parts[hit[0]].nf) fine++; else coarse++; } need(o === end, 'a draw ends inside a part'); } return out; };
  const planes = new Float32Array(24), vp = new THREE.Matrix4(), v = new THREE.Vector3(); let fine = 0, coarse = 0, tested = 0, culled = 0, frames = 0, most = 0, states = 0;
  /** No triangle of the part can be on screen: all vertices are beyond one and the same plane, wherever lift, shrink and morph put them. */
  const invisible = (pack, i, slack) => { const p = pack.parts[i]; for (let k = 0; k < 24; k += 4) { let far = -Infinity; for (const a of vertices(pack, p)) for (let j = 0; j < a.length; j += 3) far = Math.max(far, planes[k] * a[j] + planes[k + 1] * a[j + 1] + planes[k + 2] * a[j + 2]); if (far + planes[k + 3] < -slack) return true; } return false; };
  const SLACK = { solid: 0.0181, ghost: 0.0181, ghostDepth: 0.0242, pick: 0, label: 0 };   // metres each vertex shader moves a vertex: lift or shrink
  function compare(scene, calls) {
    vp.multiplyMatrices(V.camera.projectionMatrix, V.camera.matrixWorldInverse); lib.frustumPlanes(vp.elements, planes); frames++;
    for (const m of scene.children) if (m.ranges) {
      const kind = Object.keys(PASS).find((k) => PASS[k] === m.pass), mine = calls.filter((c) => c.object === m), got = partsOf(m.pack, mine); most = Math.max(most, mine.length);
      const want = m.pack.parts.flatMap((p, i) => (rules[kind](texel(state, p.gid * 4), texel(state, (W + p.gid) * 4)) ? [i] : []));
      let g = 0; for (const i of want) { tested++; if (got[g] === i) { g++; continue; } culled++; need(invisible(m.pack, i, SLACK[kind]), `${kind} pass: ${naming(m.pack.parts[i])} is missing, or drawn in another order`); }
      need(g === got.length, `${kind} pass: ${m.pack.parts[got[g]] && naming(m.pack.parts[got[g]])} is drawn although its shader hides it`);
      need(m.visible === got.length > 0, `${kind} pass: visible is wrong`);
    }
  }
  const everything = () => { states++; compare(V.scene, run.shoot()); for (const s of [labels, near]) { run.draws.length = 0; V.renderer.setRenderTarget(target); V.renderer.render(s, V.camera); V.renderer.setRenderTarget(null); compare(s, run.draws.slice()); }
    const x = 100 + rnd() * 700, y = 50 + rnd() * 600, clear = V.camera.clearViewOffset; run.draws.length = 0; let seen = false;   // compare before the pick restores the camera
    V.camera.clearViewOffset = function () { seen = true; compare(V.pickScene, run.draws.slice()); clear.call(this); }; V.pick(x, y); V.camera.clearViewOffset = clear; need(seen, 'V.pick did not restore the camera'); };

  const rows = [...app.rows().keys()], muscles = passMesh.pack.parts.map((p) => ({ ...p, c: [0, 1, 2].map((k) => (p.b[k] + p.b[k + 3]) / 2) })), lines = ['SBL', 'SFL', 'LL', 'SPL', 'DFL', 'SFAL', 'DFAL', 'SBAL', 'DBAL', 'BFL', 'FFL'], some = (a, n) => Array.from({ length: Math.floor(rnd() * n) }, () => pick(a));
  for (let n = 0; n < 70; n++) {
    S.sel = rnd() < 0.4 ? [] : [...new Set([pick(lines), ...some(lines, 3)])]; S.primary = S.sel[0] ?? null; S.ghostRemoved = rnd() < 0.6;
    S.hidden = new Set(rnd() < 0.5 ? some(muscles, 30).map((p) => p.gid) : []); S.solo = new Set(rnd() < 0.25 ? some(muscles, 6).map((p) => p.gid) : []); S.layers = { ...S.layers, fas: rnd() < 0.8, bone: rnd() < 0.8, skin: rnd() < 0.7 };
    if (rnd() < 0.3) app.isolateRow(pick(rows)); app.setPeel(Math.floor(rnd() * 5), { silent: true }); app.setMorph(pick([0, 1, rnd()])); app.applyAll();
    if (rnd() < 0.5) app.camPreset(pick(['front', 'back', 'left', 'right', 'q']), true); else { const p = pick(muscles), a = rnd() * 6.3, r = 0.3 + rnd(); V.controls.target.set(...p.c); V.camera.position.set(p.c[0] + Math.sin(a) * r, p.c[1] + (rnd() - 0.5) * r, p.c[2] + Math.cos(a) * r); V.controls.update(); }
    everything(); for (let i = 1 + Math.floor(rnd() * 12); i--;) await page.frame(); everything();   // while parts still move
    if (n % 7 === 0) { await run.settle(1200); everything(); }
  }

  // skin at full strength hides everything below it: no part is submitted, and all of them again without it
  Object.assign(S, { sel: [], primary: null, hidden: new Set(), solo: new Set(), skinOp: 1 }); S.layers.skin = true; app.setPeel(0, { silent: true }); app.applyAll(); await run.settle(1500);
  need(!run.shoot().some((d) => d.object.ranges), 'parts are drawn under the closed skin'); S.skinOp = 0.3; app.applyAll(); everything();

  need(gl.programs.length === compiled, `${gl.programs.length - compiled} shaders were compiled on first use instead of while loading: ${gl.programs.slice(compiled).map((p) => /SHADER_NAME (\w+)/.exec(p.fs)?.[1])}`);

  // without the multi-draw extension: the same draws
  const { extensions } = V.renderer, has = extensions.has, key = (d) => d.map((x) => `${x.object.id}:${x.start}+${x.count}`).join(); const fast = key(run.shoot()); extensions.has = (n) => n !== 'WEBGL_multi_draw' && has(n);
  need(key(run.shoot()) === fast, 'the draws differ without WEBGL_multi_draw'); extensions.has = has;

  // picking: at one place any solid part is nearer than any ghost, and the order within each kind stays
  { const id = { uniforms: {}, vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }; lib.idMaterial(lib.makeShared(null, null)).onBeforeCompile(id);
    const m = /if \(SOLID < 0\.5\) gl_Position\.z = ([^;]+);/.exec(id.vertexShader); need(m, 'materials.ts: the pick pass no longer prefers solid parts'); const z = new Function('gl_Position', 'st', `return ${m[1]}`), at = (d, g) => z({ z: d * 2, w: 2 }, { g }) / 2, ds = [-1, -0.5, 0, 0.5, 0.99, 1];
    for (const a of ds) for (const b of ds) { need(at(a, 0) <= at(b, 1), 'picking: a ghost can hide a solid part'); for (const g of [0, 1]) need(a >= b || at(a, g) < at(b, g), 'picking: the depth order changed'); need(Math.abs(at(a, 0)) <= 1 && Math.abs(at(a, 1)) <= 1, 'picking: a part leaves the depth range'); } }

  // the blend, evaluated as the shader has it, against (1 - m) * male + m * female in 32-bit floats
  const f = Math.fround, blend = (what, male) => { const m = new RegExp(`${what} = ([^;]*uMorph[^;]*);`).exec(vertex); need(m, `materials.ts: no uMorph blend for ${what}`); return new Function(what, male, 'uMorph', `return ${m[1]}`); };
  const pos = blend('transformed', 'aPosF'), nor = blend('objectNormal', 'aNormF'); let shortest = 1; need(nor(0.5, 0.25, 0) === 0.5 && nor(0.5, 0.25, 1) === 0.25, 'the blend of the normals is not exact at 0 or 1');
  for (const pack of new Set(V.scene.children.filter((o) => o.ranges).map((o) => o.pack))) {
    const { position: { array: pm }, aPosF: { array: pf }, normal: { array: nm }, aNormF: { array: nf } } = pack.geometry.attributes, unit = (q) => Math.max(q / 32767, -1);
    for (let i = 0; i < pm.length; i++) { need(pos(pm[i], pf[i], 0) === pm[i] && pos(pm[i], pf[i], 1) === pf[i], 'the shape at morph 0 or 1 is not exact'); if (Math.abs(f(pos(pm[i], pf[i], 0.37)) - f(f(pm[i] * f(0.63)) + f(pf[i] * f(0.37)))) > 1e-6) need(false, 'the blend differs'); }
    for (let i = 0; i < nm.length; i += 4) for (const a of [nm, nf]) { const l = Math.hypot(unit(a[i]), unit(a[i + 1]), unit(a[i + 2])); if (!(l > 0.02 && l < 1.001)) need(false, `a normal is ${l} long`); shortest = Math.min(shortest, l); }
    for (const p of pack.parts) for (let i = p.fineIo; i < p.fineIo + p.fineNf * 3; i++) need(pack.geometry.index.array[i] < pm.length / 3, 'a fine triangle has no vertex');
  }
  need(fine > 100 && coarse > 100, `the fine triangles were used ${fine} times, the coarse ones ${coarse} times`);
  return `${frames} renders in ${states} states draw exactly what the shaders show (${tested} parts, ${culled} off screen left out, at most ${most} draws per mesh); ${fine} times with the fine triangles; no shader compiled late`;
}
