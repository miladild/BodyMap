// Compiles and links every GLSL program of the app with Khronos' glslangValidator (GLSL ES 3.00, on the CPU).
// three.js assembles the final sources itself, with the app's viewer, lights, materials and geometry, on a WebGL context that draws nothing.
// Also: varyings match between the stages, the geometry has every attribute a shader reads, and JavaScript supplies every uniform.
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { transform } from 'esbuild';
import { bundle, home, need, read, report, walk } from './lib.mjs';
import { fakeGL, fakePage } from './fake-page.mjs';

export const name = 'shaders';

/** $GLSLANG_VALIDATOR, the PATH, the Vulkan SDK, or the copy that ships with the Android emulator. */
function findValidator() {
  const e = process.env, exe = process.platform === 'win32' ? '.exe' : '', names = ['glslangValidator' + exe, 'glslang' + exe];
  if (e.GLSLANG_VALIDATOR) return e.GLSLANG_VALIDATOR;
  const android = [e.ANDROID_HOME, e.ANDROID_SDK_ROOT, e['ProgramFiles(x86)'] && join(e['ProgramFiles(x86)'], 'Android/android-sdk'), e.LOCALAPPDATA && join(e.LOCALAPPDATA, 'Android/Sdk'), e.HOME && join(e.HOME, 'Library/Android/sdk'), e.HOME && join(e.HOME, 'Android/Sdk')];
  const dirs = [...(e.PATH ?? '').split(delimiter), ...(e.VULKAN_SDK ? [join(e.VULKAN_SDK, 'Bin'), join(e.VULKAN_SDK, 'bin')] : []), ...android.filter(Boolean).map((d) => join(d, 'emulator/lib64/vulkan'))];
  for (const d of dirs) if (d) for (const n of names) if (existsSync(join(d, n))) return join(d, n);
}
// glslang knows Intel's integer function average() in every version and so rejects three.js's own function of that name. It is not a
// GLSL ES 3.00 built-in and browsers accept it, so it gets another name here.
const QUIRKS = ['-P#define average average_'];
const run1 = (exe, args) => new Promise((resolve) => execFile(exe, args, { maxBuffer: 1 << 24, windowsHide: true }, (err, stdout) => resolve({ ok: !err, out: stdout, err })));

/* ---- the materials: this list, plus every call with other arguments found in src/ ---- */
const DEFAULTS = {
  bodyMaterial: [`'muscle', 0, shared`, `'bone', 0, shared`, `'muscle', 1, shared`, `'bone', 1, shared`],
  underlayMaterial: ['shared'], stationMaterial: ['shared, line.color'], idMaterial: ['shared', 'shared, true'], ghostDepthMaterial: ['shared, 1.0', 'shared, 0.5'],
  lineMaterial: ['line.color, line.dash, 0', 'line.color, line.dash, 1', 'line.color, line.dash, 2'],
  nerveMaterial: ['shared, 0, null', 'shared, 1, null'], idNerveMaterial: ['shared, null'], // the texture of what is lit
  plasterMaterial: ['shared, false', 'shared, true'], // the phone view's look (src/phone/look.ts)
  glassDepthMaterial: ['shared'], glassMaterial: ['shared'], litRedrawMaterial: ['shared'], // the phone view's glass body and lit redraw (src/phone/glass.ts, scene.ts)
};
// loop variables that such a call may use, with every value they take
const LOOPS = { pass: [0, 1, 2], k: ['muscle', 'bone'], kind: ['muscle', 'bone'] };
const combinations = (args) => Object.entries(LOOPS).filter(([v]) => new RegExp(`\\b${v}\\b`).test(args.replace(/(["'`]).*?\1/g, ''))).reduce((all, [v, list]) => all.flatMap((c) => list.map((x) => ({ ...c, [v]: x }))), [{}]);
const makesShaders = (text) => /ShaderMaterial\(|\.onBeforeCompile\b/.test(text);
/** Argument texts of every call of `f` in JavaScript text. */
function calls(js, f) {
  const out = [];
  for (const m of js.matchAll(new RegExp(`(?<!function\\s)(?<![.\\w])${f}\\(`, 'g'))) { let i = m.index + m[0].length, depth = 1; const a = i; while (depth && i < js.length) { if ('([{'.includes(js[i])) depth++; else if (')]}'.includes(js[i])) depth--; i++; } out.push(js.slice(a, i - 1)); }
  return out;
}

async function collect() {
  const gl = fakeGL(), page = fakePage({ gl }), notes = [];
  const js = await Promise.all(walk('src', (f) => f.endsWith('.ts') && !f.endsWith('.d.ts')).map(async (f) => ({ f, js: (await transform(read(f), { loader: 'ts' })).code })));
  const own = js.filter((x) => makesShaders(x.js)).map((x) => x.f);
  for (const f of own) need(f !== 'src/main.ts', 'src/main.ts builds a shader itself; move it to src/materials.ts so that this check can compile it');
  const app = await bundle(`export * as THREE from 'three'; export { createViewer } from './viewer'; export { bodyGeometry } from './body'; export { mergePack } from './mesh/merge'; export { makeDrawn } from './mesh/detail'; export { makeShared } from './materials';
    ${own.map((f, i) => `import * as own${i} from ${JSON.stringify(f.replace('src/', './').replace(/\.ts$/, ''))};`).join('\n')} export const own = { ${own.map((f, i) => `${JSON.stringify(f)}: own${i}`).join(', ')} };`);
  const { THREE } = app;
  gl.label = 'environment map'; const V = app.createViewer(page.canvas); V.prepare();
  gl.label = 'floor'; V.request(); for (let i = 0; i < 5; i++) await page.frame();

  // one triangle through the app's own mesh code, so that the attributes are the real ones
  const buf = new ArrayBuffer(52); new Uint16Array(buf, 0, 18).set([0, 0, 0, 65535, 0, 0, 0, 65535, 0, 0, 0, 0, 65535, 0, 0, 0, 65535, 0]); new Uint16Array(buf, 44, 3).set([0, 1, 2]);
  const b = [-0.1, 0.9, -0.1, 0.1, 1.1, 0.1], body = app.bodyGeometry(app.makeDrawn('bones', app.mergePack({ meta: [{ n: 'x', k: 'x', s: 'C', l: 'sup', d: 0, nv: 3, nf: 1, i32: false, b, bf: b, ax: [0, 1, 0] }], buf, base: 0 }, 0)));
  const nerve = body.clone(); nerve.setAttribute('aPath', new THREE.BufferAttribute(new Uint16Array(body.attributes.position.count * 2), 2)); // the nerves have this one more; nerve-render.check.mjs holds it against their own geometry
  const tube = new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 1, 0)), 4, 0.01, 8, false);
  tube.morphAttributes.position = [tube.attributes.position]; tube.morphAttributes.normal = [tube.attributes.normal];
  const ball = new THREE.SphereGeometry(0.01, 6, 4), tex = () => new THREE.DataTexture(new Uint8Array(1024 * 2 * 4), 1024, 2);
  const shared = app.makeShared(tex(), tex()), line = { color: '#ff8800', dash: '10 4 2 4' }, target = new THREE.WebGLRenderTarget(8, 8), drawn = [];
  const missed = [];
  const show = (label, mat, geometry, scene = V.scene, rt = null) => {
    const m = new THREE.Mesh(geometry, mat); if (geometry.morphAttributes.position) m.morphTargetInfluences = [0.5]; m.frustumCulled = false;
    // onBeforeCompile edits three's sources by text; when the text is no longer there the edit silently does nothing
    const edit = mat.onBeforeCompile, replace = String.prototype.replace;
    mat.onBeforeCompile = function (...a) {
      String.prototype.replace = function (what, by) { if (typeof what === 'string' && !this.includes(what)) missed.push(`${label}: "${what}" is not in three's shader, so the code meant for it is missing`); return replace.call(this, what, by); };
      try { return edit.apply(this, a); } finally { String.prototype.replace = replace; }
    };
    gl.label = label; scene.add(m); drawn.push({ label, mat, geometry });
    V.renderer.setRenderTarget(rt); V.renderer.render(scene, V.camera); V.renderer.setRenderTarget(null);
    scene.remove(m);
  };
  for (const [file, exports] of Object.entries(app.own)) for (const [f, make] of Object.entries(exports)) {
    if (typeof make !== 'function' || !/Material$/.test(f)) continue;
    const found = [...new Set(js.flatMap((x) => calls(x.js, f)))], tried = new Set();
    for (const args of [...(DEFAULTS[f] ?? []), ...found]) for (const vars of combinations(args)) {
      let values; try { values = new Function('shared', 'line', 'THREE', ...Object.keys(LOOPS), `return [${args}]`)(shared, line, THREE, ...Object.keys(LOOPS).map((v) => vars[v])); }
      catch { if (DEFAULTS[f]) { notes.push(`${f}(${args})`); continue; } need(false, `${file}: this check cannot work out the call ${f}(${args}); add ${f} to DEFAULTS in tools/verify/shaders.check.mjs`); }
      const key = JSON.stringify(values.map((v) => (v === shared ? 'shared' : v))); if (tried.has(key)) continue; tried.add(key);
      const label = `${f}(${values.map((v) => (v === shared ? 'shared' : JSON.stringify(v))).join(', ')})`, geometry = /nerve/i.test(f) ? nerve : /line|tube/i.test(f) ? tube : body;
      if (/^id/.test(f)) show(label, make(...values), geometry, V.pickScene, target); else show(label, make(...values), geometry); // IDs go to a small target, without lights
    }
    need(tried.size, `${file} exports ${f}, but nothing calls it and this check has no example; add it to DEFAULTS in tools/verify/shaders.check.mjs`);
  }
  show('line node', new THREE.MeshBasicMaterial({ color: 0xff8800, transparent: true, depthWrite: false, depthTest: false }), ball);
  show('line node halo', new THREE.MeshBasicMaterial({ color: 0xff8800, transparent: true, opacity: 0, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending }), ball);
  V.scene.traverse((o) => { if (o.isMesh) drawn.push({ label: 'floor', mat: o.material, geometry: o.geometry }); });

  // which uniforms and attributes JavaScript supplies per program
  for (const d of drawn) { const p = V.renderer.properties.get(d.mat), rec = gl.programs.find((x) => x.program === p.currentProgram?.program); need(rec, `${d.label}: three.js built no program for it`); (rec.uses ??= []).push({ ...d, uniforms: new Set(Object.keys(p.uniforms ?? {})) }); }
  return { programs: gl.programs, notes, missed };
}

const DECLARATION = /(?:^|[;}\n])\s*((?:(?:flat|smooth|centroid|invariant|highp|mediump|lowp)\s+)*)(in|out)\s+(?:(?:highp|mediump|lowp)\s+)?(\w+)\s+(\w+)\s*(\[[^\]]*\])?\s*(?=;)/g;
const interfaceOf = (text, dir) => new Map([...text.matchAll(DECLARATION)].filter((m) => m[2] === dir).map((m) => [m[4], { type: m[3] + (m[5] ?? ''), flat: /\bflat\b/.test(m[1]) }]));

export async function run() {
  const exe = findValidator();
  const { programs, notes, missed } = await collect(); report(missed);
  need(programs.length > 8, `only ${programs.length} programs were built`);
  if (!exe) return { skip: `${programs.length} programs built but not compiled: no glslangValidator found (Vulkan SDK, Android emulator, or set GLSLANG_VALIDATOR)` };
  // uniforms that three.js sets by itself for every program
  const builtin = new Set([...readFileSync(join(home, 'node_modules/three/build/three.module.js'), 'utf8').matchAll(/(?:setValue|setOptional|setMatrix\w*)\(\s*_?gl,\s*\w*\s*,?\s*'(\w+)'|setValue\(\s*_gl,\s*'(\w+)'/g)].flatMap((m) => [m[1], m[2]]));
  const dir = mkdtempSync(join(tmpdir(), 'verify-shaders-')), problems = [], unique = new Map();
  for (const p of programs) { const k = p.vs + '\0' + p.fs; if (unique.has(k)) unique.get(k).uses?.push(...(p.uses ?? [])); else unique.set(k, p); }
  try {
    const queue = [...unique.values()].map((p, i) => ({ p, i }));
    await Promise.all(Array.from({ length: 4 }, async () => { for (let q; (q = queue.shift());) {
      const { p, i } = q, vert = join(dir, i + '.vert'), frag = join(dir, i + '.frag'), who = p.label + (/#define SHADER_NAME (\w+)/.exec(p.fs)?.[1] ? ` [${/#define SHADER_NAME (\w+)/.exec(p.fs)[1]}]` : '');
      if (!/^\s*#version 300 es/.test(p.vs) || !/^\s*#version 300 es/.test(p.fs)) { problems.push(`${who}: not a GLSL ES 3.00 program`); continue; }
      writeFileSync(vert, p.vs.trimStart()); writeFileSync(frag, p.fs.trimStart());
      const linked = await run1(exe, [...QUIRKS, '-l', '-q', vert, frag]);
      if (linked.err && typeof linked.err.code !== 'number') throw linked.err;
      if (!linked.ok || /^ERROR/m.test(linked.out)) {
        const lines = linked.out.split(/\r?\n/), at = lines.findIndex((l) => l.startsWith('ERROR')), first = /ERROR: .*\.(vert|frag):(\d+):/.exec(lines[at] ?? ''), code = first && (first[1] === 'vert' ? p.vs : p.fs).trimStart().split('\n')[first[2] - 1];
        problems.push(`${who}: ${lines.slice(at, at + 3).filter((l) => l && !/reflection|compilation errors|^\S+\.frag$/.test(l)).join(' ').replaceAll(dir, '').trim()}${code ? `\n  ${code.trim()}` : ''}`); continue;
      }
      const [v, f] = await Promise.all([vert, frag].map((x) => run1(exe, ['-E', x]))), outs = interfaceOf(v.out, 'out'), ins = interfaceOf(f.out, 'in');
      for (const [n, a] of ins) { const o = outs.get(n), used = f.out.match(new RegExp(`\\b${n}\\b`, 'g')).length > 1; if (!o) { if (used) problems.push(`${who}: the fragment shader reads ${n}, which the vertex shader does not write`); } else if (o.type !== a.type || o.flat !== a.flat) problems.push(`${who}: ${n} is ${o.flat ? 'flat ' : ''}${o.type} in the vertex shader and ${a.flat ? 'flat ' : ''}${a.type} in the fragment shader`); }
      const section = (t) => (linked.out.split(t + ':')[1] ?? '').split(/\r?\n\r?\n/)[0].split(/\r?\n/).filter(Boolean).map((l) => ({ name: l.split(/[:.[]/)[0], type: /type (\w+)/.exec(l)?.[1], size: +(/size (\d+)/.exec(l)?.[1] ?? 1) }));
      const uniforms = section('Uniform reflection'), inputs = section('Pipeline input reflection').filter((x) => !x.name.startsWith('gl_'));
      const samplers = uniforms.filter((u) => /^8(b5e|b5f|b60|b62|dc1|dc4|dc5|dca|dcb|dcc|dcf|dd2|dd3|dd4|dd7)$/.test(u.type)).reduce((s, u) => s + u.size, 0);
      if (samplers > 16) problems.push(`${who}: ${samplers} textures; WebGL 2 only guarantees 16`);
      if (inputs.length > 16) problems.push(`${who}: ${inputs.length} attributes; WebGL 2 only guarantees 16`);
      for (const u of p.uses ?? []) {
        for (const n of new Set(uniforms.map((x) => x.name))) if (!u.uniforms.has(n) && !builtin.has(n)) problems.push(`${u.label}: the uniform ${n} is used by the shader but never set`);
        for (const { name: n } of inputs) if (!u.geometry.attributes[n]) problems.push(`${u.label}: the shader reads the attribute ${n}, which the geometry does not have`);
      }
    } }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
  report([...new Set(problems)]);
  return `${unique.size} programs compile and link as GLSL ES 3.00` + (notes.length ? `; covered only by the defaults: ${[...new Set(notes)].slice(0, 3).join(', ')}` : '');
}
