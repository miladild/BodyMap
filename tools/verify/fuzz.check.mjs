// Random but reproducible use of the whole app (the real panels on an element tree made from src/index.html): clicks, typing,
// keys, taps and hovers on the figure, also before the model has loaded and as on a narrow page. After every few actions what
// is on screen, what the app holds and what the shaders read have to agree; after closing everything nothing may stay lit,
// faded or hidden. A failure names the seed and the last actions.  FUZZ_SEED=7 FUZZ_RUNS=40 FUZZ_STEPS=200 hunts longer.
import { read, report, need } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'fuzz';

const env = (k, d) => (process.env[k] ? +process.env[k] : d);
const QUERIES = ['', 's', 'psoas', 'soleus', 'glut', 'biceps', 'squat', 'chest press', 'pull up', 'push up', 'squat vs deadlift', 'row vs', 'row vs row', 'hamstring stretch', 'bench', 'zzzz', 'quadrisceps', 'rectus', 'deltoid', 'plank'];
const KEYS = ['Escape', 'Escape', 'Escape', 'Enter', '/', ']', '[', 'Backspace', '0', '1', '2', '?', '+', '-', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End'];
const CONTROLS = 'button, [role=option], [data-region], summary, input[type=checkbox]';
// what takes layers or muscles away on purpose and stays after Escape: runs without it must end with all of them back
const BY_HAND = '[data-peel], #peel-prev, #peel-next, #deeper, [data-depth], [data-a=peel], [data-a=beneath], [data-a=hide], .eye';

export async function run() {
  const seed0 = env('FUZZ_SEED', 1), RUNS = env('FUZZ_RUNS', 6), STEPS = env('FUZZ_STEPS', 60), budget = env('FUZZ_SECONDS', 30);
  let seed = seed0;
  const rand = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (a) => a[Math.floor(rand() * a.length)];
  Math.random = rand; // the quiz

  const bad = [], trail = [];
  let narrow = false, ui, page, problem = () => {};
  const log = (s) => { trail.push(s); if (trail.length > 25) trail.shift(); };
  const { error } = console; console.error = (...a) => problem('console.error ' + a.map((x) => x?.stack ?? x).join(' ').slice(0, 300));
  const fail = (what) => { const key = what.replace(/\d+/g, 'n').slice(0, 90); if (!fail.seen.has(key)) { fail.seen.add(key); bad.push(`${what}\n      after: ${trail.slice(-14).join(' | ')}`); } };
  fail.seen = new Set(); problem = fail;

  /* ---------------- acting like a reader ---------------- */
  const shown = (e) => e.isConnected && !e.closest('[hidden]') && !e.disabled && !(e.closest('#card') && !e.closest('#card').classList.contains('on')) && !(narrow && e.closest('#lpop') && !e.closest('#lpop').classList.contains('on')) && !e.closest('#loading') && !(e.closest('#tab-lines[data-view=page]') && !e.closest('#detail, .lnote'));
  const name = (e) => { const at = e.closest('[id]'), tag = [...e.attrs].find(([k]) => k.startsWith('data-')); return `${at && at !== e ? '#' + at.id + ' ' : ''}${e.id ? '#' + e.id : e.localName}${tag ? `[${tag[0]}=${tag[1]}]` : ''} "${e.textContent.trim().slice(0, 20)}"`; };
  let manual = false, allowManual = true, gids = [];
  const fire = (on, type, more) => on.dispatchEvent(ui.fakeEvent(type, more));
  function click(e) {
    if (e.closest(BY_HAND)) manual = true;
    fire(e, 'pointerdown', { isPrimary: true, pointerType: 'mouse' }); if (e.getAttribute('role') !== 'option') e.focus(); /* a suggestion cannot take the focus */ fire(e, 'pointerup', { isPrimary: true, pointerType: 'mouse' }); e.click();
    if (e.localName === 'summary') { const d = e.parentElement; d.open = !d.open; fire(d, 'toggle'); }
    if (e.localName === 'input') { e.checked = !e.checked; fire(e, 'change'); }
  }
  function someControl() { // a region of the page first, then a control in it: the long lists must not get all the clicks
    const groups = new Map();
    for (const e of ui.document.querySelectorAll(CONTROLS)) {
      if (!shown(e) || (!allowManual && e.closest(BY_HAND))) continue;
      const g = e.closest('#card, #detail, #lines, #mlist, #tr-list, #mv-body, #mv-list, #tab-session, #tab-learn, .nav-map, .nav, .trainbar, .tablist, #peel, .camrow, .controls, .search, .msec') ?? ui.document.body;
      (groups.get(g) ?? groups.set(g, []).get(g)).push(e);
    }
    return pick(pick([...groups.values()]));
  }
  function field() {
    const all = ui.document.querySelectorAll('#find, #mfind, #mv-q, #tr-find, #mv-cmp-q, #ses-find').filter(shown), f = pick(all), q = pick(QUERIES);
    log(`type ${f.id} "${q}"`); f.focus(); f.value = q; fire(f, 'input');
    if (rand() < 0.35) { log('Enter'); fire(f, 'keydown', { key: 'Enter' }); }
  }
  function key() {
    const k = pick(KEYS), r = rand(), on = r < 0.6 ? ui.document.activeElement : r < 0.8 ? ui.$('#gl') : ui.document.body;
    if (!allowManual && (k === '[' || k === ']')) return;
    if (k === '[' || k === ']') manual = true;
    log(`key ${k} on ${on === ui.document.body ? 'body' : name(on)}`);
    if (k === 'Escape' && globalThis.READY) return escape(on);
    fire(on, 'keydown', { key: k });
    if (k === 'Enter' && on.localName === 'button' && shown(on)) click(on);
  }
  // Escape takes one thing at a time, the one in front first
  function escape(on) {
    const S = globalThis.__S, $ = (s) => ui.document.querySelector(s), typed = (on.localName === 'input' && on.type === 'search' && on.value) || on.closest('[role=combobox]') && (on.value || !$('#mv-list').hidden) || on.id === 'mv-cmp-q' || on.id === 'mv-q' && !$('#mv-list').hidden;
    const layers = () => ({ help: !!$('#nav-help') && !$('#nav-help').hidden, more: $('.tabs').classList.contains('more'), menu: $('#lpop').classList.contains('on'), rail: narrow && $('#rail').classList.contains('open'), card: $('#card').classList.contains('on'), muscle: !!S.mus, nerve: !!S.nerve && !S.nerve.layer, layer: !!S.nerve?.layer, playing: S.playing, exercise: !!S.train, lines: !!S.sel.length });
    const before = layers(); fire(on, 'keydown', { key: 'Escape' }); const after = layers();
    const gone = Object.keys(before).filter((k) => before[k] && !after[k]), back = Object.keys(before).filter((k) => !before[k] && after[k]), top = Object.keys(before).find((k) => before[k]);
    if (typed && !before.help) { if (gone.length && !(on.id === 'find' && gone.join() === 'muscle')) fail(`Escape in a search field also closed: ${gone}`); return; } // clearing #find puts its own highlight out
    if (narrow && on.closest('.nav-map, [data-nav=map]')) return; // closes the map that covers the figure
    const want = !top ? [] : top === 'card' ? ['card', 'muscle'] : [top];
    if (gone.includes('nerve') && back.includes('layer')) back.splice(back.indexOf('layer'), 1); // under one nerve lies the whole layer, if it is switched on
    if (['card', 'muscle'].includes(top) && gone.includes('nerve')) gone.splice(gone.indexOf('nerve'), 1); // the nerves drawn from a card go with it
    if (['nerve', 'layer'].includes(top) && back.join() === 'lines') back.pop(); // the fascia map comes back when all nerves go
    if (back.length || gone.join() !== want.filter((k) => before[k]).join()) fail(`Escape with ${Object.keys(before).filter((k) => before[k])} open closed [${gone}]${back.length ? ` and opened [${back}]` : ''}`);
    seen('escape ' + (top ?? 'nothing'));
  }
  function figure() {
    const c = ui.$('#gl'), gid = gids.length && rand() < 0.85 ? pick(gids) : -1, at = { clientX: 5 + Math.floor(rand() * 800), clientY: 5 + Math.floor(rand() * 600), pointerId: 1, pointerType: rand() < 0.3 ? 'touch' : 'mouse', isPrimary: true };
    if (globalThis.__app) globalThis.__app.V.pick = () => gid;
    const r = rand(), chips = ui.document.querySelectorAll('#labels .lb');
    if (r < 0.2) { log(`hover part ${gid}`); fire(c, 'pointermove', at); }
    else if (r < 0.3) { log('pointer leaves'); fire(c, 'pointerleave', at); }
    else if (r < 0.4 && chips.length) { const i = Math.floor(rand() * chips.length); log(`tap label ${i}`); fire(chips[i], 'pointerdown', at); fire(c, 'pointerup', { ...at, clientX: 0, clientY: 0 }); }
    else { log(`tap part ${gid}`); c.focus(); fire(c, 'pointerdown', at); fire(c, 'pointerup', at); if (rand() < 0.15) { log('again'); fire(c, 'pointerdown', at); fire(c, 'pointerup', at); } }
  }
  function hoverList() {
    const els = ui.document.querySelectorAll('button').filter((e) => shown(e) && e.closest('#card .near, #card .cl, #card .depth, #mv-body')), e = els.length && pick(els);
    if (!e) return figure();
    const r = rand(); if (r < 0.4) { log(`point at ${name(e)}`); fire(e, 'pointermove'); } else if (r < 0.7) { log(`focus ${name(e)}`); e.focus(); } else { log('pointer leaves list'); for (let x = e; x; x = x.parentElement) fire(x, 'pointerleave'); e.blur(); }
  }
  function act() {
    const r = rand();
    if (r < 0.56) { const e = someControl(); log(name(e)); click(e); }
    else if (r < 0.68) field();
    else if (r < 0.8) key();
    else if (r < 0.9) figure();
    else if (r < 0.93) hoverList();
    else if (r < 0.95) { const b = ui.document.querySelectorAll('#play, #detail [data-st]').filter(shown); if (b.length) { const e = pick(b); log(name(e)); click(e); } else figure(); }
    else { const s = pick([...ui.document.querySelectorAll('select').filter(shown), null]); if (s) { const o = pick(s.querySelectorAll('option')); log(`${s.id} = ${o.value}`); s.value = o.value; fire(s, 'change'); } else { const b = pick(ui.document.querySelectorAll('[data-sex]')); log(name(b)); click(b); } }
  }
  const safely = (f) => { try { f(); } catch (e) { fail(`threw: ${e.stack.split('\n').slice(0, 4).join(' ')}`); } };

  /* ---------------- what has to hold ---------------- */
  const listeners = new Map(); let counting = false;
  const reached = new Map(), seen = (k) => reached.set(k, (reached.get(k) ?? 0) + 1);
  const app = await startApp({
    stub: { './train': null, './nav': null, './movement/panel': null },
    setup: (p, g) => {
      page = p; ui = useTree(p, g, read('src/index.html'));
      // a listener that is added again each time something opens: counted on what is on the page from the start
      const note = (on, type) => { if (counting) listeners.set(on, [...(listeners.get(on) ?? []), type]); };
      const fixed = new Set(ui.document.querySelectorAll('*')), proto = Object.getPrototypeOf(ui.Element.prototype), add = proto.addEventListener;
      ui.Element.prototype.addEventListener = function (type, ...a) { if (fixed.has(this)) note(this, type); return add.call(this, type, ...a); };
      for (const [on, label] of [[globalThis, 'window'], [ui.document, 'document']]) {
        const own = on.addEventListener.bind(on), drop = on.removeEventListener.bind(on), live = new Map(); // OrbitControls listens only while a pointer is down
        on.addEventListener = (type, f, ...a) => { const k = live.get(type) ?? live.set(type, new Set()).get(type); if (!k.has(f)) { k.add(f); note(label, type); } return own(type, f, ...a); };
        on.removeEventListener = (type, f, ...a) => { if (live.get(type)?.delete(f) && counting) { const l = listeners.get(label), i = l?.indexOf(type) ?? -1; if (i >= 0) l.splice(i, 1); } return drop(type, f, ...a); };
      }
      const mm = globalThis.matchMedia; globalThis.matchMedia = (q) => { const m = mm(q); if (/max-width/.test(q)) m.matches = narrow; if (/min-width/.test(q)) m.matches = !narrow; return m; };
      // before the model is there
      for (let i = 0; i < 25; i++) setTimeout(() => safely(act), 3 + i * 9);
    },
  });
  const { S, state, V, applyAll } = app.app, { all, document } = ui, $ = (s) => document.querySelector(s);
  gids = [...app.app.rows().values()].flatMap((r) => r.parts.map((p) => p.gid));
  const realSettle = app.settle;
  const settle = async (ms) => { try { await realSettle(ms); } catch (e) { fail(`threw in a frame or timer: ${e.stack.split('\n').slice(0, 4).join(' ')}`); } };

  const scene = () => { const out = []; V.scene.traverse((o) => out.push([o.visible, o.material?.uniforms?.uI?.value ?? 0, o.material?.uniforms?.uCover?.value ?? 0, o.material?.userData?.op?.value ?? 0, o.material?.color?.getHex?.() ?? 0])); return JSON.stringify(out); };
  const lit = () => { let n = 0, f = 0; for (let g = 0; g < 1024; g++) { if (state[g * 4 + 3]) n++; if (state[g * 4]) f++; } return { marked: n, coloured: f }; };
  async function invariants(when) {
    await settle(2600);
    const say = (ok, what) => { if (!ok) fail(`${when}: ${what}`); };
    const card = $('#card').classList.contains('on'), bar = !$('.trainbar').hidden, cmp = !$('.cmpbar').hidden, m = S.mus, find = $('#find').value.trim();
    say(card === !!(m && !m.quiet), `card ${card ? 'open' : 'closed'} but explored muscle is ${m ? (m.quiet ? 'quiet' : 'not quiet') : 'none'}`);
    say(!m?.quiet || find.length >= 3, `a muscle stays lit from a search although the field holds "${find}"`);
    say(!S.found.size || !!find, `${S.found.size} search hits stay marked with an empty field`);
    say(bar === !!(S.train && !S.train.both) || !bar && !$('#tab-learn').hidden, `exercise bar ${bar ? 'shown' : 'hidden'}, exercise on the figure: ${!!S.train}, comparison: ${!!S.train?.both}`);
    say(cmp === !!S.train?.both, `comparison bar ${cmp ? 'shown' : 'hidden'}, comparison on the figure: ${!!S.train?.both}`);
    say(!S.hot.size || !$('#tab-move').hidden || !$('#card').hidden && card, `${S.hot.size} muscles stay lit green from a list that is not open`);
    say($('#solo-chip').hidden === !S.solo.size, 'the isolation chip does not match what is isolated');
    say((ui.$('#tab-lines').dataset.view === 'page') <= !!S.primary, 'the page of a line is open but no line is in front');
    say(!$('.lnote').hidden === !!(S.sel.length && (m || S.train || S.nerve && !S.nerve.over || !S.primary && S.solo.size)), `the note about lines that are not drawn is ${$('.lnote').hidden ? 'missing' : 'shown without need'}`);
    say(S.playing === ($('#play span')?.textContent === 'Stop') || !$('#play'), `playing ${S.playing} but the button says ${$('#play span')?.textContent}`);
    say(all('[data-sex]').every((b) => (b.getAttribute('aria-pressed') === 'true') === (b.dataset.sex === S.sex)), 'the form buttons do not match the form');
    say(S.m === (S.sex === 'f' ? 1 : 0), `the figure is at ${S.m} for sex ${S.sex}`);
    say(all('[data-peel]').every((b) => (b.getAttribute('aria-pressed') === 'true') === (+b.dataset.peel === S.peel)), 'the peel buttons do not match the level');
    say(all('[role=tab]').filter((t) => t.getAttribute('aria-selected') === 'true').length === 1 && all('[role=tabpanel]').filter((p) => !p.hidden).length === 1, 'not exactly one tab is open');
    const at = document.activeElement; say(at === document.body || at.isConnected && !at.closest('[hidden]') && !(at.closest('#card') && !card), `the keyboard focus is on something that is gone: ${name(at)}`);
    say(!all('#labels .lb').length || S.sel.length || S.train || S.mus || S.nerve, 'names stay on the figure although nothing is selected');
    const pressed = all('#tr-list [data-ex][aria-pressed=true]').length, c = S.train?.chain;
    say(!pressed || !!S.train && !S.train.both, 'an exercise stays marked as shown in the Train list');
    say($('#tr-clear').disabled || !!S.train && !S.train.both, 'the Clear button of the Train tab is on although no exercise is shown');
    say(!$('.walk') || $('.walk').hidden === !(c && c.step >= 0), `station buttons over the figure ${$('.walk')?.hidden ? 'hidden' : 'shown'} at station ${c?.step}`);
    say(!c || c.draw.includes(c.focus) && !S.train.both, 'lines of a movement are drawn without their focus line');
    say(S.tipless || !$('#tip').classList.contains('on') || S.hover >= 0, 'the tooltip stays without a hovered part');
    say(!card || !$('#card .cback').hidden === /Back to/.test($('#card .cback').textContent) || $('#card .cback').hidden, 'the back button of the card has no target');
    say(!S.playing || S.sel.length && !S.train && !m, 'a line plays while something else is in front');
    for (const [k, v] of Object.entries({ card, quiet: m?.quiet, exercise: bar, comparison: cmp, chain: c, walking: c?.step >= 0, playing: S.playing, isolated: S.solo.size, hidden: S.hidden.size, female: S.sex === 'f', hot: S.hot.size, back: card && !$('#card .cback').hidden, quiz: $('#learn-body .lq-hide, #learn-body.lq-hide'), learn: !$('#tab-learn').hidden, movement: !$('#tab-move').hidden, peeled: S.peel, labels: S.labels })) if (v) seen(k);
    say([...V.camera.position.toArray(), ...V.controls.target.toArray()].every(Number.isFinite), 'the camera is not at a number');
    const bytes = Buffer.from(state).toString('base64'), was = scene(); safely(applyAll);
    say(Buffer.from(state).toString('base64') === bytes, `the shader state was stale (${diff(Buffer.from(bytes, 'base64'), state)})`);
    say(scene() === was, 'lines on screen were stale');
  }
  function diff(a, b) { const at = []; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) at.push(`row ${i >> 12} part ${(i >> 2) & 1023} channel ${'rgba'[i & 3]}: ${a[i]} -> ${b[i]}`); return at.length + ' bytes, ' + at.slice(0, 3).join('; '); }

  /** Close everything the way a reader does. */
  async function closeAll(when) {
    log('-- close all --');
    const tab = $('#t-lines'); safely(() => click(tab));
    if (app.app.V) app.app.V.pick = () => -1;
    for (const f of ['#find', '#mfind', '#tr-find', '#mv-q']) { const e = $(f); if (e.value) { e.value = ''; safely(() => fire(e, 'input')); } }
    safely(() => fire($('#mv-q'), 'blur')); safely(() => fire($('#gl'), 'pointerleave'));
    for (let i = 0; i < 9; i++) { safely(() => { $('#gl').focus(); fire($('#gl'), 'keydown', { key: 'Escape' }); }); await settle(50); }
    if (!$('#solo-chip').hidden) safely(() => click($('#solo-chip')));
    await settle(100);
    const say = (ok, what) => { if (!ok) fail(`${when}, after closing everything: ${what}`); };
    say(!S.mus, 'a muscle is still explored'); say(!S.train, 'an exercise is still on the figure'); say(!S.sel.length, `lines are still selected: ${S.sel}`);
    say(!S.hot.size, 'muscles are still lit green'); say(!S.found.size, 'search hits are still marked'); say(!S.playing, 'still playing'); say(!S.solo.size, 'still isolated');
    say($('.trainbar').hidden && $('.cmpbar').hidden && !$('#card').classList.contains('on') && !all('#labels .lb').length, 'a bar, card or label is still shown');
    if (!manual) { say(S.peel === 0, `layer ${S.peel} stays peeled although no layer was peeled by hand`); say(!S.hidden.size, `${S.hidden.size} parts stay hidden although none was hidden by hand`); }
    // then by hand what stays on purpose
    safely(() => click($('#t-mus'))); safely(() => click($('#m-all'))); safely(() => click($('[data-peel="0"]'))); safely(() => click($('#t-lines')));
    for (const id of ['#ly-fas', '#ly-bone', '#ly-mus']) if ($(id).getAttribute('aria-pressed') !== 'true') safely(() => click($(id)));
    if (!S.ghostRemoved) safely(() => click($('#ghostrm')));
    safely(() => { $('#gl').focus(); }); await settle(3500);
    const l = lit(); say(!l.marked && !l.coloured, `${l.coloured} parts stay coloured and ${l.marked} marked`);
    const faded = []; for (let g = 0; g < 1024; g++) if (state[g * 4 + 1] || state[(1024 + g) * 4 + 1] || state[(1024 + g) * 4 + 3]) faded.push(g);
    say(!faded.length, `${faded.length} parts stay faded, ghosted or removed (first ${faded.slice(0, 3)}) ${process.env.FUZZ_DEBUG ? JSON.stringify({ peel: S.peel, hidden: S.hidden.size, train: !!S.train, mus: !!S.mus, layers: S.layers, sel: S.sel, ghostRm: S.ghostRemoved, st: faded.slice(0, 3).map((g) => [0, 1, 2, 3].map((c) => state[g * 4 + c] + '/' + state[(1024 + g) * 4 + c]).concat(app.app.rows && [...app.app.rows().values()].flatMap((r) => r.parts).filter((p) => p.gid === g).map((p) => p.n + ' ' + p._st))) }) : ''}`);
    say(!gids.some((g) => !state[g * 4 + 2]), 'parts stay invisible');
  }

  await settle(500);
  await invariants('after loading');
  await closeAll('the actions while loading');
  counting = true;

  /* ---------------- what was found this way, step by step ---------------- */
  const say = (ok, what) => { if (!ok) fail(what); }, go = (s) => { const e = $(s); log(name(e)); click(e); return e; };
  const press = (k, on) => { log(`key ${k}`); fire(on, 'keydown', { key: k }); };
  const search = (text) => { const q = $('#mv-q'); q.focus(); q.value = text; fire(q, 'input'); press('Enter', q); };
  const lifted = () => gids.filter((g) => state[(1024 + g) * 4]).length;
  const scripted = async (what, f) => { trail.length = 0; log(what); try { await f(); } catch (e) { fail(`${what}: ${e.stack.split('\n').slice(0, 4).join(' ')}`); } await closeAll(what); };
  await scripted('smooth motion with layers peeled', async () => {
    if ($('#smooth').getAttribute('aria-pressed') !== 'true') go('#smooth'); // the actions while loading may have switched it off
    go('[data-peel="2"]'); await settle(1500); say(lifted() > 0, 'no peeled layer floats aside');
    go('#smooth'); await settle(100); say(lifted() === 0, 'peeled layers stay aside after smooth motion was switched off');
    go('#smooth'); await settle(100); say(lifted() > 0, 'peeled layers do not move aside again when smooth motion is switched on');
  });
  await scripted('a lit list entry and another tab', async () => {
    search('squat'); await settle(1500); const b = $('#mv-body button[data-k]'); fire(b, 'pointermove'); say(S.hot.size > 0, 'pointing at a muscle lights nothing');
    go('#t-train'); say(!S.hot.size, 'the muscle stays lit when the list is put away');
  });
  await scripted('show on figure from the keyboard', async () => {
    search('squat'); await settle(1500); go('.trainbar .x'); await settle(100); go('#mv-body .play'); await settle(100);
    const at = document.activeElement; say(at === document.body || !at.closest('[hidden]'), 'the focus is left on the button that went away');
  });
  await scripted('male and female with a muscle open', async () => {
    go('[data-sex="m"]'); go('[data-cam=front]'); await settle(3000); go('#t-mus'); await settle(100); const from = V.controls.target.clone(); go('#mlist .mname'); await settle(3000);
    go('[data-sex="f"]'); await settle(3000); go('#card .x'); await settle(3000);
    say(Math.abs(V.controls.target.x - from.x) < 0.01 && Math.abs(V.controls.target.y - from.y * 0.955) < 0.01, `closing the card does not bring the camera back after the form changed (${V.controls.target.toArray().map((v) => v.toFixed(2))}, was ${from.toArray().map((v) => v.toFixed(2))})`);
    go('[data-sex="m"]'); await settle(1500);
  });
  await scripted('smooth motion off while the form changes', async () => {
    go('[data-sex="f"]'); await settle(100); go('#smooth'); go('[data-sex="m"]'); await settle(1500); say(S.m === 0, `the figure ends at ${S.m} although Male was chosen last`); go('#smooth');
  });
  await scripted('body map on a narrow page', async () => {
    narrow = true; const map = $('[data-nav=map]'), shut = () => $('.nav-map').hidden, inMap = () => $('.nav-map').contains(document.activeElement);
    if (shut()) go('[data-nav=map]'); const r = $('#nav-map [data-region]'), from = V.controls.target.clone(); r.focus(); press('Enter', r); await settle(1500);
    say(V.controls.target.distanceTo(from) > 0.01, 'a region picked on the body map does not move the view'); say(!shut() && inMap(), 'the body map or its focus is gone after a pick: the next region cannot be picked');
    press('Escape', document.activeElement); say(shut() && document.activeElement === map, 'Escape in the body map does not close it and go to its button');
    go('[data-nav=map]'); $('#nav-map [data-region]').focus(); map.click(); say(shut() && !inMap() && !document.activeElement.closest('[hidden]'), 'the focus stays in the map that closed'); narrow = false;
  });
  await scripted('an exercise from the muscle guide on a narrow page', async () => {
    search('squat'); await settle(1500); narrow = true; go('#mv-body button[data-k]'); await settle(1500); go('#card .acts [aria-controls=card-guide]'); go('#card-guide .tbtns button:not(.more)'); await settle(1500);
    say(!document.activeElement.closest('[hidden]'), 'the focus is left in a tab that is not open'); narrow = false;
  });
  const clock = process.uptime(); let done = 0, actions = 0;
  for (let n = 0; n < RUNS && !bad.length && process.uptime() - clock < budget; n++, done++) {
    const runSeed = seed0 + n * 1000; seed = runSeed; manual = false; allowManual = n % 2 === 0; narrow = n % 5 === 4; trail.length = 0; log(`seed ${runSeed}${narrow ? ', narrow' : ''}`);
    for (let i = 0; i < STEPS && !bad.length; i++) {
      safely(act); actions++;
      await settle(rand() < 0.12 ? 1500 : rand() < 0.5 ? 420 : 34);
      if (i % 9 === 8) await invariants(`seed ${runSeed}, action ${i + 1}`);
    }
    await closeAll(`seed ${runSeed}`);
  }
  // the panels that are drawn again may add listeners to their new elements, never to the ones that stay
  const grown = [...listeners].filter(([, l]) => l.length > 2).map(([on, l]) => `${typeof on === 'string' ? on : name(on)}: ${l.length} more (${[...new Set(l)]})`);
  if (grown.length) fail(`listeners pile up: ${grown.slice(0, 5).join('; ')}`);
  console.error = error;
  if (process.env.FUZZ_DEBUG) process.stderr.write(JSON.stringify(Object.fromEntries(reached)) + '\n');
  report(bad);
  need(done > 0, 'no run was made');
  return `${actions} random actions in ${done} seeded runs and the fixed cases leave the panels, the figure and the shader state consistent`;
}
