/* The few browser functions that src/viewer.ts needs, without a DOM: a canvas object that only passes events on,
   a clock that the check advances by hand, and a WebGL 2 context that draws nothing and remembers the shaders. */

const listeners = () => {
  const map = new Map();
  return {
    addEventListener(type, f, o) { const l = map.get(type) ?? map.set(type, []).get(type); if (!l.some((x) => x.f === f)) l.push({ f, once: !!o?.once }); },
    removeEventListener(type, f) { map.set(type, (map.get(type) ?? []).filter((x) => x.f !== f)); },
    dispatchEvent(e) { for (const x of [...(map.get(e.type) ?? [])]) { if (x.once) this.removeEventListener(e.type, x.f); (x.f.handleEvent ?? x.f).call(x.f.handleEvent ? x.f : this, e); } return true; },
  };
};
export const event = (type, more) => ({ type, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}, pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0, buttons: 1, clientX: 0, clientY: 0, pageX: 0, pageY: 0, deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, timeStamp: performance.now(), ...more });

/** Installs window, document, requestAnimationFrame, timers and performance.now on globalThis. */
export function fakePage({ width = 900, height = 700, gl = null, reducedMotion = false } = {}) {
  const realImmediate = setImmediate, document = { ...listeners(), hidden: false, visibilityState: 'visible', baseURI: 'http://local/', documentElement: { style: { setProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false } }, body: { ...listeners(), style: {} }, createTextNode: (data) => ({ data, nodeType: 3 }), querySelector: () => null, querySelectorAll: () => [], hasFocus: () => true };
  const rect = { left: 0, top: 0, x: 0, y: 0, width, height, right: width, bottom: height };
  const element = () => ({ ...listeners(), style: { setProperty() {} }, dataset: {}, classList: { add() {}, remove() {}, toggle() {}, contains: () => false }, ownerDocument: document, getRootNode: () => document, getBoundingClientRect: () => rect, clientWidth: width, clientHeight: height, offsetWidth: width, offsetHeight: height, setAttribute() {}, removeAttribute() {}, hasAttribute: () => false, appendChild() {}, setPointerCapture() {}, releasePointerCapture() {}, hasPointerCapture: () => false, focus() {}, isConnected: true });
  const canvas = Object.assign(element(), { width, height, parentElement: element(), getContext: () => gl }); canvas.parentNode = canvas.parentElement;
  if (gl) gl.canvas = canvas;
  document.createElement = document.createElementNS = () => Object.assign(element(), { getContext: () => null });

  // ---- clock: 60 frames a second, timers in between ----
  let now = 1000, seq = 0, frames = new Map(), timers = new Map();
  const set = (f, ms, every) => { timers.set(++seq, { f, at: now + Math.max(1, +ms || 0), every }); return seq; };
  const globals = {
    document, devicePixelRatio: 1, innerWidth: width, innerHeight: height,
    requestAnimationFrame: (f) => { frames.set(++seq, f); return seq; }, cancelAnimationFrame: (id) => { frames.delete(id); },
    setTimeout: (f, ms, ...a) => set(() => f(...a), ms), clearTimeout: (id) => { timers.delete(id); },
    setInterval: (f, ms, ...a) => set(() => f(...a), ms, Math.max(1, +ms || 0)), clearInterval: (id) => { timers.delete(id); },
    requestIdleCallback: (f) => set(() => f({ didTimeout: false, timeRemaining: () => 10 }), 1), cancelIdleCallback: (id) => { timers.delete(id); },
    matchMedia: (q) => ({ ...listeners(), matches: reducedMotion && /reduce/.test(q), media: q }),
    ResizeObserver: class { observe() {} unobserve() {} disconnect() {} }, IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
  };
  for (const [k, v] of Object.entries({ ...globals, performance: { now: () => now, mark() {}, measure() {}, timeOrigin: 0 }, window: Object.assign(globalThis, listeners()) })) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  Date.now = () => 1.7e12 + now;

  const settle = () => new Promise((r) => realImmediate(r));
  return {
    canvas, document,
    get now() { return now; }, get waiting() { return frames.size; },
    /** One screen refresh: due timers, then every callback that was waiting for this frame. Returns how many there were. */
    async frame(ms = 1000 / 60) {
      const end = now + ms;
      for (;;) {
        const due = [...timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!due) break;
        const [id, t] = due; now = Math.max(now, t.at); if (t.every) t.at += t.every; else timers.delete(id); t.f(); await settle();
      }
      now = end; const run = [...frames.values()]; frames = new Map(); for (const f of run) f(now); await settle();
      return run.length;
    },
    fire(target, type, more) { target.dispatchEvent(event(type, more)); },
  };
}

/** A WebGL 2 context without a GPU. `programs` collects { vs, fs, program, label } at every linkProgram. */
export function fakeGL() {
  const ids = new Map(), names = new Map(), programs = []; let last = 0; // enums get their own numbers, 64 apart because three adds to some (TEXTURE0 + i)
  const id = (n) => { if (!ids.has(n)) { ids.set(n, last += 64); names.set(last, n); } return ids.get(n); };
  const limits = { MAX_TEXTURE_SIZE: 8192, MAX_CUBE_MAP_TEXTURE_SIZE: 8192, MAX_3D_TEXTURE_SIZE: 2048, MAX_ARRAY_TEXTURE_LAYERS: 2048, MAX_RENDERBUFFER_SIZE: 8192, MAX_VERTEX_UNIFORM_VECTORS: 1024, MAX_FRAGMENT_UNIFORM_VECTORS: 1024, MAX_VERTEX_TEXTURE_IMAGE_UNITS: 16, MAX_TEXTURE_IMAGE_UNITS: 16, MAX_COMBINED_TEXTURE_IMAGE_UNITS: 32, MAX_VARYING_VECTORS: 15, MAX_VERTEX_ATTRIBS: 16, MAX_SAMPLES: 4, MAX_DRAW_BUFFERS: 4, MAX_COLOR_ATTACHMENTS: 4, MAX_UNIFORM_BUFFER_BINDINGS: 24,
    VERSION: 'WebGL 2.0 (nothing is drawn)', SHADING_LANGUAGE_VERSION: 'WebGL GLSL ES 3.00', VENDOR: 'none', RENDERER: 'none' };
  const gl = {
    drawingBufferWidth: 900, drawingBufferHeight: 700, drawingBufferColorSpace: 'srgb', programs, label: '',
    getContextAttributes: () => ({ alpha: true, antialias: true, depth: true, stencil: false, premultipliedAlpha: true, preserveDrawingBuffer: false, powerPreference: 'default' }),
    getParameter: (p) => { const n = names.get(p); return n === 'VIEWPORT' || n === 'SCISSOR_BOX' ? [0, 0, 900, 700] : limits[n] ?? 0; },
    getExtension: (n) => (/^(EXT_color_buffer_(half_)?float|OES_texture_(half_)?float_linear|EXT_texture_filter_anisotropic)$/.test(n) ? new Proxy({}, { get: (_, k) => (typeof k === 'string' ? id(k) : undefined) }) : null),
    getSupportedExtensions: () => [], getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
    createShader: (type) => ({ type: names.get(type), source: '' }), shaderSource: (s, text) => { s.source = text; }, getShaderSource: (s) => s.source,
    createProgram: () => ({ shaders: [] }), attachShader: (p, s) => { p.shaders.push(s); },
    linkProgram: (p) => { const of = (t) => p.shaders.find((s) => s.type === t)?.source ?? ''; programs.push({ vs: of('VERTEX_SHADER'), fs: of('FRAGMENT_SHADER'), program: p, label: gl.label }); },
    getShaderParameter: () => true, getProgramParameter: (_, n) => (/^ACTIVE_/.test(names.get(n)) ? 0 : true), getShaderInfoLog: () => '', getProgramInfoLog: () => '',
    getUniformLocation: () => null, getAttribLocation: () => -1, getUniformBlockIndex: () => 0, isContextLost: () => false, getError: () => 0, checkFramebufferStatus: () => id('FRAMEBUFFER_COMPLETE'),
    fenceSync: () => ({}), clientWaitSync: () => id('ALREADY_SIGNALED'), getSyncParameter: () => id('SIGNALED'),
  };
  for (const n of ['Buffer', 'Texture', 'Framebuffer', 'Renderbuffer', 'VertexArray', 'Query', 'Sampler', 'TransformFeedback']) gl['create' + n] = () => ({});
  const nothing = () => {};
  return new Proxy(gl, { get: (t, k) => (k in t ? t[k] : typeof k !== 'string' ? undefined : /^[A-Z][A-Z0-9_]*$/.test(k) ? id(k) : nothing), has: () => true });
}
