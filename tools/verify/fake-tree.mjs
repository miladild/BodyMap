/* A small element tree for checks that click through the panels: built from the markup of src/index.html, with text, attributes,
   selectors, focus and events that travel down and up. No layout, no CSS, no drawing: it shows that the code finds its elements
   and writes the right text, never how it looks. Anything it does not know throws instead of guessing. */

const VOID = new Set('area base br col embed hr img input link meta source track wbr'.split(' '));
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', times: '×', middot: '·', copy: '©', rarr: '→', larr: '←' };
const decode = (s) => s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, d, x, n) => (d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : ENTITIES[n] ?? all));
const kebab = (k) => 'data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

class Target { // events: from the window down to the element, then back up
  #on = [];
  addEventListener(type, f, o) { const capture = o === true || !!o?.capture; if (f && !this.#on.some((x) => x.type === type && x.f === f && x.capture === capture)) this.#on.push({ type, f, capture, once: !!o?.once }); }
  removeEventListener(type, f, o) { const capture = o === true || !!o?.capture; this.#on = this.#on.filter((x) => !(x.type === type && x.f === f && x.capture === capture)); }
  call(e, capture) { for (const x of [...this.#on]) if (x.type === e.type && x.capture === capture && !e.stoppedNow) { if (x.once) this.#on = this.#on.filter((y) => y !== x); e.currentTarget = this.self ?? this; (x.f.handleEvent ?? x.f).call(x.f.handleEvent ? x.f : e.currentTarget, e); } }
}
class Text { constructor(data) { this.data = data; this.nodeType = 3; this.parentNode = null; } get textContent() { return this.data; } get isConnected() { return !!this.parentNode?.isConnected; } remove() { detach(this); } }
function detach(n) { const p = n.parentNode; if (p) { p.childNodes.splice(p.childNodes.indexOf(n), 1); n.parentNode = null; } return n; }

const PROPS = { id: 'id', className: 'class', title: 'title', type: 'type', href: 'href', target: 'target', rel: 'rel', role: 'role', name: 'name', placeholder: 'placeholder', htmlFor: 'for' };
export function makeTree(html, { window, width = 900, height = 700, canvasContext = () => null } = {}) {
  const doc = new Target(), win = new Target(); win.self = window;

  class Element extends Target {
    constructor(tag) {
      super(); Object.assign(this, { nodeType: 1, localName: tag.toLowerCase(), tagName: tag.toUpperCase(), childNodes: [], parentNode: null, attrs: new Map(), ownerDocument: document, scrollTop: 0, scrollLeft: 0 });
      this.style = { setProperty(k, v) { this[k] = v; }, removeProperty(k) { delete this[k]; }, getPropertyValue(k) { return this[k] ?? ''; } };
      this.dataset = new Proxy({}, { get: (_, k) => (typeof k === 'string' ? this.attrs.get(kebab(k)) : undefined), set: (_, k, v) => { this.attrs.set(kebab(k), String(v)); return true; }, has: (_, k) => this.attrs.has(kebab(k)), deleteProperty: (_, k) => { this.attrs.delete(kebab(k)); return true; } });
      const el = this; this.classList = {
        list: () => (el.className ? el.className.split(/\s+/).filter(Boolean) : []), write(l) { el.className = l.join(' '); }, contains(c) { return this.list().includes(c); },
        add(...cs) { this.write([...new Set([...this.list(), ...cs])]); }, remove(...cs) { this.write(this.list().filter((c) => !cs.includes(c))); },
        toggle(c, on = !this.contains(c)) { if (on) this.add(c); else this.remove(c); return on; } };
      if (tag === 'canvas') Object.assign(this, { width, height, getContext: (t) => canvasContext(t) });
    }
    getAttribute(k) { return this.attrs.get(k) ?? null; } setAttribute(k, v) { this.attrs.set(k, String(v)); } removeAttribute(k) { this.attrs.delete(k); } hasAttribute(k) { return this.attrs.has(k); }
    toggleAttribute(k, on = !this.attrs.has(k)) { if (on) this.attrs.set(k, ''); else this.attrs.delete(k); return on; }
    get value() { return this.typed ?? (this.localName === 'select' ? this.querySelector('option')?.value : this.attrs.get('value')) ?? ''; } set value(v) { this.typed = String(v); }
    get tabIndex() { return +(this.attrs.get('tabindex') ?? (['BUTTON', 'INPUT', 'SELECT', 'A', 'SUMMARY', 'TEXTAREA'].includes(this.tagName) ? 0 : -1)); } set tabIndex(v) { this.attrs.set('tabindex', String(v)); }
    // ---- tree ----
    get children() { return this.childNodes.filter((n) => n.nodeType === 1); } get childElementCount() { return this.children.length; }
    get firstElementChild() { return this.children[0] ?? null; } get lastElementChild() { return this.children.at(-1) ?? null; } get firstChild() { return this.childNodes[0] ?? null; }
    get parentElement() { return this.parentNode?.nodeType === 1 ? this.parentNode : null; } get isConnected() { return this === root || !!this.parentNode?.isConnected; }
    get nextElementSibling() { const c = this.parentNode?.children ?? []; return c[c.indexOf(this) + 1] ?? null; } get previousElementSibling() { const c = this.parentNode?.children ?? []; return c[c.indexOf(this) - 1] ?? null; }
    put(at, nodes) { for (const n of nodes) { if (n === undefined || n === null) throw new Error(`${n} was added to <${this.localName}>`); const x = typeof n === 'object' ? n : new Text(String(n)); if (x.contains?.(this)) throw new Error('an element was put into itself'); if (x.parentNode === this && this.childNodes.indexOf(x) < at) at--; detach(x); x.parentNode = this; this.childNodes.splice(at++, 0, x); } }
    append(...n) { this.put(this.childNodes.length, n); } appendChild(n) { this.append(n); return n; } prepend(...n) { this.put(0, n); }
    insertBefore(n, ref) { this.put(ref ? this.childNodes.indexOf(ref) : this.childNodes.length, [n]); return n; }
    before(...n) { this.parentNode.put(this.parentNode.childNodes.indexOf(this), n); } after(...n) { this.parentNode.put(this.parentNode.childNodes.indexOf(this) + 1, n); }
    remove() { detach(this); } removeChild(n) { return detach(n); } replaceWith(...n) { this.before(...n); this.remove(); }
    replaceChildren(...n) { [...this.childNodes].forEach(detach); this.append(...n); }
    insertAdjacentElement(where, n) { ({ beforebegin: () => this.before(n), afterbegin: () => this.prepend(n), beforeend: () => this.append(n), afterend: () => this.after(n) })[where](); return n; }
    insertAdjacentHTML(where, s) { const t = new Element('div'); t.innerHTML = s; const l = [...t.childNodes]; ({ beforebegin: () => this.before(...l), afterbegin: () => this.prepend(...l), beforeend: () => this.append(...l), afterend: () => this.after(...l) })[where](); }
    get textContent() { return this.childNodes.map((n) => n.textContent).join(''); } set textContent(s) { [...this.childNodes].forEach(detach); if (`${s ?? ''}`) this.append(new Text(String(s))); }
    get innerHTML() { return this.childNodes.map((n) => n.outerHTML ?? n.data.replace(/&/g, '&amp;').replace(/</g, '&lt;')).join(''); } set innerHTML(s) { [...this.childNodes].forEach(detach); parse(String(s), this); }
    get outerHTML() { return `<${this.localName}${[...this.attrs].map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('')}>${VOID.has(this.localName) ? '' : `${this.innerHTML}</${this.localName}>`}`; }
    // ---- lookup ----
    matches(s) { return parseSelector(s).some((x) => fits(this, x)); }
    closest(s) { for (let e = this; e; e = e.parentElement) if (e.matches(s)) return e; return null; }
    contains(n) { for (; n; n = n.parentNode) if (n === this) return true; return false; }
    querySelectorAll(s) { const sel = parseSelector(s), out = [], go = (e) => { for (const c of e.children) { if (sel.some((x) => fits(c, x))) out.push(c); go(c); } }; go(this); return out; }
    querySelector(s) { return this.querySelectorAll(s)[0] ?? null; }
    // ---- behaviour ----
    dispatchEvent(e) {
      const up = [this]; while (up.at(-1).parentNode) up.push(up.at(-1).parentNode); if (up.at(-1) === root) up.push(doc, win);
      return travel(e, this, up);
    }
    click() { if (!this.disabled) this.dispatchEvent(fakeEvent('click', { detail: 1 })); }
    select() {}
    focus() { if (!this.isConnected || this.closest('[hidden]') || this.disabled) return; const was = document.activeElement; if (was === this) return; document.activeElement = this; if (was !== root) was?.dispatchEvent(fakeEvent('blur')); this.dispatchEvent(fakeEvent('focus')); }
    blur() { if (document.activeElement === this) document.activeElement = root; }
    getBoundingClientRect() { // the figure fills the page; everything else is a small box in the corner
      const none = !this.isConnected || this.closest('[hidden]'), big = this === root || this.querySelector?.('canvas') || this.localName === 'canvas', w = none ? 0 : big ? width : 120, h = none ? 0 : big ? height : 24;
      return { left: 0, top: 0, x: 0, y: 0, width: w, height: h, right: w, bottom: h };
    }
    get clientWidth() { return this.getBoundingClientRect().width; } get clientHeight() { return this.getBoundingClientRect().height; } get offsetWidth() { return this.clientWidth; } get offsetHeight() { return this.clientHeight; }
    getRootNode() { return document; } scrollIntoView() {} scrollTo() {} setPointerCapture() {} releasePointerCapture() {} hasPointerCapture() { return false; }
  }
  for (const [p, a] of Object.entries(PROPS)) Object.defineProperty(Element.prototype, p, { get() { return this.attrs.get(a) ?? ''; }, set(v) { this.attrs.set(a, String(v)); } });
  for (const p of ['hidden', 'disabled', 'checked', 'open', 'selected']) Object.defineProperty(Element.prototype, p, { get() { return this.attrs.has(p); }, set(v) { this.toggleAttribute(p, !!v); } });

  const fakeEvent = (type, more) => ({ type, bubbles: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, stopImmediatePropagation() {}, clientX: 0, clientY: 0, button: 0, buttons: 0, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, ...more });
  function travel(e, target, path) {
    e.stopped = e.stoppedNow = false; const stop = e.stopPropagation, stopNow = e.stopImmediatePropagation; Object.defineProperty(e, 'target', { value: target, configurable: true, writable: true }); Object.defineProperty(e, 'currentTarget', { value: null, configurable: true, writable: true });
    e.stopPropagation = function () { e.stopped = true; stop?.call(e); }; e.stopImmediatePropagation = function () { e.stopped = e.stoppedNow = true; stopNow?.call(e); };
    for (const x of [...path].reverse()) if (!e.stopped) x.call(e, true);
    for (const x of ['focus', 'blur', 'pointerleave', 'pointerenter'].includes(e.type) ? path.slice(0, 1) : path) if (!e.stopped) x.call(e, false);
    return !e.defaultPrevented;
  }

  function parse(text, into) {
    const open = [into]; let raw = null;
    for (const m of text.matchAll(/<!--[\s\S]*?-->|<!doctype[^>]*>|<\/([a-z][\w:-]*)\s*>|<([a-z][\w:-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?|\s*\/(?=\s*>))*)\s*>|[^<]+|</gi)) {
      const at = open.at(-1);
      if (raw) { if (m[1]?.toLowerCase() === raw) { raw = null; open.pop(); } continue; }
      if (m[1]) { const t = m[1].toLowerCase(); if (at === into || at.localName !== t) throw new Error(`</${t}> closes ${at === into ? 'nothing' : `<${at.localName}${at.id ? ` id="${at.id}"` : ''}>`}: ${text.slice(Math.max(0, m.index - 60), m.index + 12)}`); open.pop(); }
      else if (m[2]) {
        const e = new Element(m[2]); at.append(e);
        for (const a of m[3].matchAll(/([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) e.attrs.set(a[1], decode(a[2] ?? a[3] ?? a[4] ?? ''));
        if (['script', 'style'].includes(e.localName)) { raw = e.localName; open.push(e); } else if (!VOID.has(e.localName) && !/\/\s*$/.test(m[3])) open.push(e);
      } else if (!m[0].startsWith('<!')) { if (m[0] === '<') throw new Error(`stray "<": ${text.slice(m.index, m.index + 60)}`); at.append(new Text(decode(m[0]))); }
    }
    if (open.length > 1) throw new Error(`<${open.at(-1).localName}${open.at(-1).id ? ` id="${open.at(-1).id}"` : ''}> is never closed`);
  }

  // selectors: tag, *, #id, .class, [attr], [attr=value], :not(), :scope-free combinators " ", ">", "+", "~", and lists
  const cache = new Map();
  function parseSelector(s) {
    if (cache.has(s)) return cache.get(s);
    const list = [[{ by: '', tests: [] }]]; let i = 0; const eat = (re) => { re.lastIndex = i; const m = re.exec(s); if (m) i = re.lastIndex; return m; }, bad = () => { throw new Error(`the selector "${s}" is not supported by tools/verify/fake-tree.mjs`); };
    s = s.trim(); if (!s) bad();
    while (i < s.length) {
      const chain = list.at(-1), tests = chain.at(-1).tests; let m;
      if ((m = eat(/\s*,\s*/y))) { if (!tests.length) bad(); list.push([{ by: '', tests: [] }]); }
      else if ((m = eat(/\s*([>+~])\s*|\s+/y))) { if (!tests.length) bad(); chain.push({ by: m[1] ?? ' ', tests: [] }); }
      else if ((m = eat(/#((?:[\w-]|\\.)+)/y))) { const v = m[1].replace(/\\(.)/g, '$1'); tests.push((e) => e.id === v); }
      else if ((m = eat(/\.([\w-]+)/y))) { const v = m[1]; tests.push((e) => e.classList.contains(v)); }
      else if ((m = eat(/\[([\w:-]+)(?:([~|^$*]?=)(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([\w-]+)))?\]/y))) {
        const [, k, op, a, b, c] = m, v = (a ?? b ?? c)?.replace(/\\(.)/g, '$1'); tests.push((e) => { const x = e.attrs.get(k); return x !== undefined && (!op || (op === '=' ? x === v : op === '^=' ? x.startsWith(v) : op === '$=' ? x.endsWith(v) : op === '*=' ? x.includes(v) : op === '~=' ? x.split(/\s+/).includes(v) : bad())); });
      } else if ((m = eat(/:not\(([^()]*)\)/y))) { const inner = parseSelector(m[1]); tests.push((e) => !inner.some((x) => fits(e, x))); }
      else if ((m = eat(/:(checked|disabled)/y))) { const k = m[1]; tests.push((e) => e[k]); }
      else if (!tests.length && (m = eat(/\*|[a-z][\w-]*/iy))) { const t = m[0].toLowerCase(); tests.push((e) => t === '*' || e.localName === t); }
      else bad();
    }
    if (list.some((c) => c.some((x) => !x.tests.length))) bad(); cache.set(s, list); return list;
  }
  function fits(e, chain, n = chain.length - 1) {
    if (!chain[n].tests.every((t) => t(e))) return false; if (!n) return true;
    const by = chain[n].by; if (by === '>') return !!e.parentElement && fits(e.parentElement, chain, n - 1); if (by === '+') return !!e.previousElementSibling && fits(e.previousElementSibling, chain, n - 1);
    for (let x = by === '~' ? e.previousElementSibling : e.parentElement; x; x = by === '~' ? x.previousElementSibling : x.parentElement) if (fits(x, chain, n - 1)) return true; return false;
  }

  let root; const document = Object.assign(doc, { nodeType: 9, hidden: false, visibilityState: 'visible', baseURI: 'http://local/', parentNode: null, isConnected: true, hasFocus: () => true,
    createElement: (t) => new Element(t), createElementNS: (_, t) => new Element(t), createTextNode: (s) => new Text(s), createComment: () => Object.assign(new Text(''), { nodeType: 8, replaceWith(...n) { const p = this.parentNode; p.put(p.childNodes.indexOf(this), n); this.remove(); } }),
    querySelector: (s) => document.querySelectorAll(s)[0] ?? null, querySelectorAll: (s) => (root.matches(s) ? [root] : []).concat(root.querySelectorAll(s)), getElementById: (id) => root.querySelectorAll('[id]').find((e) => e.id === id) ?? null, contains: (n) => root.contains(n),
    dispatchEvent: (e) => travel(e, document, [doc, win]) });
  root = new Element('body'); Object.assign(document, { body: root, activeElement: root, documentElement: new Element('html') });
  parse(html, root);
  return { document, Element, fakeEvent, window: { addEventListener: (...a) => win.addEventListener(...a), removeEventListener: (...a) => win.removeEventListener(...a), dispatchEvent: (e) => travel(e, window, [win]) } };
}

/** For startApp's `setup`: puts the markup of a page on the fake page. Returns helpers to use it like a reader. */
export function useTree(page, gl, html) {
  const body = /<body>([\s\S]*)<\/body>/.exec(html)[1], t = makeTree(body, { window: globalThis, canvasContext: () => gl });
  const set = (o) => { for (const [k, v] of Object.entries(o)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true }); }, store = new Map();
  set({ document: t.document, ...t.window, Element: t.Element, HTMLElement: t.Element, Node: t.Element, CSS: { escape: (s) => String(s).replace(/[^\w-]/g, '\\$&') }, scrollTo() {},
    Option: class { constructor(text, value) { const e = t.document.createElement('option'); e.textContent = text; e.setAttribute('value', value); return e; } },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } } });
  page.document = t.document; page.canvas = gl.canvas = t.document.querySelector('canvas');
  const one = (s, from = t.document) => { const e = typeof s === 'string' ? from.querySelector(s) : s; if (!e) throw new Error(`${s} is not on the page`); return e; };
  return { ...t, $: one, all: (s, from = t.document) => from.querySelectorAll(s),
    /** Click like a reader: the element has to be on the page, visible and enabled. */
    click(s, from) { const e = one(s, from), off = e.closest('[hidden]'); if (!e.isConnected || off || e.disabled) throw new Error(`"${e.textContent.trim().slice(0, 40)}" cannot be clicked: ${!e.isConnected ? 'not on the page' : off ? `hidden with ${off.id || off.className || off.localName}` : 'disabled'}`); e.focus(); e.click(); return e; },
    type(s, value, event = 'input') { const e = one(s); e.value = value; e.dispatchEvent(t.fakeEvent(event)); return e; },
    key(key, on = t.document.activeElement) { on.dispatchEvent(t.fakeEvent('keydown', { key })); } };
}
