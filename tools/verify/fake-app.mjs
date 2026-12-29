/* Starts the real app (src/main.ts with the real packs) in node, on the fake page and the WebGL context that draws nothing,
   and records what three.js submits. The DOM is only as real as main.ts needs to run; it cannot tell how anything looks. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, need, root } from './lib.mjs';
import { fakeGL, fakePage } from './fake-page.mjs';

/** An element that accepts everything. Asking twice for the same selector gives the same element. */
function element(base, tag) {
  const children = new Map(), classes = new Set(), text = { innerHTML: '', textContent: '', value: '', hidden: false, tabIndex: 0 };
  const e = Object.assign(base, text, { tagName: tag.toUpperCase(), attributes: {}, checked: true,
    classList: { add: (...c) => c.forEach((x) => classes.add(x)), remove: (...c) => c.forEach((x) => classes.delete(x)), contains: (c) => classes.has(c), toggle: (c, on = !classes.has(c)) => (on ? classes.add(c) : classes.delete(c), on) },
    style: { setProperty() {}, removeProperty() {} }, dataset: {}, setAttribute(k, v) { e.attributes[k] = v; }, getAttribute: (k) => e.attributes[k] ?? null,
    querySelector: (s) => children.get(s) ?? children.set(s, e.make()).get(s), querySelectorAll: () => [], contains: () => false, closest: () => null, matches: () => false,
    append() {}, prepend() {}, before() {}, after() {}, remove() {}, replaceChildren() {}, insertBefore() {}, insertAdjacentElement() {}, insertAdjacentHTML() {}, click() { e.dispatchEvent({ type: 'click', target: e, currentTarget: e, preventDefault() {}, stopPropagation() {} }); }, blur() {}, scrollIntoView() {} });
  return e;
}

// Feature modules that only add panels: an object that can be called, read and written in any way
const ANY = `const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : any), apply: () => any, construct: () => any, set: () => true }); module.exports = Object.create(new Proxy({}, { get: (_, k) => (k === '__esModule' ? undefined : any) }));`;
const PANELS = Object.fromEntries(['./train', './nav', './movement/panel'].map((m) => [m, ANY]));

/** `code` replaces the entry module and `stub` works as in lib.mjs (used to run an older version of the app); { './train': null } keeps the real module.
    `setup(page, gl)` runs before the app is loaded, for example to put a real element tree in place (fake-tree.mjs). */
export async function startApp({ code = `import './main'; export * as THREE from 'three';`, stub = {}, setup } = {}) {
  const gl = fakeGL(), page = fakePage({ gl }), draws = [], { document } = page; let object = null;
  // every draw call: the mesh it belongs to, first index and number of indices
  const draw = (count, offset, bytes) => { draws.push({ object, start: offset / bytes, count }); }, bytesOf = (type) => (type === gl.UNSIGNED_INT ? 4 : 2);
  gl.drawElements = (_m, count, type, offset) => draw(count, offset, bytesOf(type));
  const known = gl.getExtension; gl.getExtension = (n) => (n === 'WEBGL_multi_draw' ? { multiDrawElementsWEBGL(_m, counts, c0, type, offsets, o0, n) { for (let i = 0; i < n; i++) draw(counts[c0 + i], offsets[o0 + i], bytesOf(type)); } } : known(n));

  const plain = document.createElement, make = () => { const e = element(plain('div'), 'div'); e.make = make; return e; }, found = new Map([['#gl', page.canvas]]);
  document.createElement = document.createElementNS = (_ns, tag = _ns) => { const e = make(); e.tagName = tag.toUpperCase(); if (tag === 'canvas') e.getContext = () => gl; return e; };
  Object.assign(page.canvas, { classList: make().classList, dataset: {} });
  document.querySelector = (s) => found.get(s) ?? found.set(s, make()).get(s);
  document.getElementById = (id) => document.querySelector('#' + id); document.activeElement = document.body;
  globalThis.WheelEvent ??= class { constructor(type, o) { Object.assign(this, o, { type }); } }; globalThis.PointerEvent ??= globalThis.WheelEvent;
  globalThis.fetch = async (url) => { const b = readFileSync(join(root, 'dist', String(url).split('/').pop())); return new Response(b, { headers: { 'content-length': String(b.length) } }); };

  setup?.(page, gl);
  const { warn } = console; console.warn = (...a) => { if (!/Mesh worker unavailable|KHR_parallel_shader_compile/.test(a[0])) warn(...a); };
  const { THREE } = await bundle(code, { stub: { './mesh.worker.ts?worker': 'export default ""', ...PANELS, ...stub } });
  // the packs are decoded in real time while the page's clock is made up, so the limit is in real seconds, not in frames
  for (const end = process.uptime() + 40; !globalThis.READY;) { need(!globalThis.FAIL && process.uptime() < end, 'the app did not start: ' + (globalThis.document.querySelector('#ld-err').textContent || 'not ready after 40 s')); await page.frame(); }
  const app = globalThis.__app, r = app.V.renderer, direct = r.renderBufferDirect;
  r.renderBufferDirect = (camera, scene, geometry, material, o, group) => { object = o; direct.call(r, camera, scene, geometry, material, o, group); };
  return { app, page, gl, draws, THREE,
    /** Let everything that moves come to rest. */
    async settle(ms = 3000) { for (const end = page.now + ms; page.now < end;) await page.frame(); },
    /** Draw calls of one new frame of a scene. */
    shoot(scene = app.V.scene) { draws.length = 0; r.render(scene, app.V.camera); return draws.slice(); } };
}
