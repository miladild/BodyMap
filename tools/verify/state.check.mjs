// What one feature leaves behind for the next: peel level, card, labels, Escape order and keyboard focus. Also how the app starts: no big job on
// the main thread, and the panels work while the model loads, without WebGL, after a failed download and after a lost graphics context.
import { read, need, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'state';
const REAL = { './train': null, './nav': null, './movement/panel': null }, html = read('src/index.html');
let runs = 0; const fresh = () => ({ code: `import './main'; export * as THREE from 'three'; globalThis.__run = ${++runs};` }); // another text, so that node loads the module again
const forget = () => { for (const k of ['READY', 'FAIL', '__app']) delete globalThis[k]; };

export async function run() {
  const bad = [], eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  const step = async (what, f) => { try { await f(); } catch (e) { bad.push(`${what}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } };
  /** Everything in the panels that a reader can press while there is no model. */
  const pressAll = (ui, what) => { for (const s of ['#t-mus', '#m-all', '#m-reset', '#t-lines', '#ghostrm', '#mlabels', '#mlabels', '[data-peel="2"]', '[data-peel="0"]', '#all', '#clear', '#lines [data-id="SBL"] .pick', '#play', '#frameln', '[data-st="1"]', '[data-sex="f"]', '[data-sex="m"]'])
    try { ui.click(s); } catch (e) { bad.push(`${what}: pressing ${s}: ${e.message}`); } eq(`${what}: playing`, globalThis.__S.playing, false); };

  /* ---- without WebGL ---- */
  const { error } = console; let ui, page, gl; console.error = () => {};
  const first = startApp({ ...fresh(), stub: REAL, setup: (p, g) => { ui = useTree(p, g, html); p.canvas.getContext = () => null; } }).catch(() => {}); // it never gets ready
  for (const end = process.uptime() + 30; !ui?.$('#tr-list').childElementCount && process.uptime() < end;) await new Promise(setImmediate); // startApp turns the frames
  console.error = error;
  await step('without WebGL', () => { need(ui.document.querySelector('.nogl'), 'no message is shown'); eq('without WebGL: no line looks drawn', ui.all('#lines [aria-pressed=true]').length, 0); pressAll(ui, 'without WebGL'); eq('without WebGL: auto-rotate', ui.$('#spin').disabled, true); ui.click('#t-mus'); need(/not available/.test(ui.$('#mlist').textContent), 'the Muscles tab does not say why it is empty'); ui.click('#t-lines'); });
  globalThis.FAIL = true; await first; forget(); // ends the first start

  /* ---- a failed download ---- */
  await step('failed download', async () => {
    let failed = ''; console.error = () => {};
    await startApp({ ...fresh(), stub: REAL, setup: (p, g) => { page = p; ui = useTree(p, g, html); globalThis.fetch = async () => new Response('', { status: 503 }); } }).catch((e) => { failed = e.message; });
    console.error = error; need(/HTTP 503/.test(failed), `the page says "${failed}"`); eq('failed download: message visible', [ui.$('#ld-err').hidden, ui.$('#loading').classList.contains('done')], [false, false]);
    eq('failed download: what it says', [ui.$('#loading .t').textContent, ui.$('#ld-err button').textContent, ui.$('#ld-s').hidden, ui.$('#ld-p').hidden], ['The figure could not be loaded', 'Try again', true, true]); let again = 0; globalThis.location = { ...globalThis.location, reload() { again++; } }; ui.click('#ld-err button'); eq('Try again loads the page again', again, 1);
    eq('failed download: no line looks drawn', [ui.all('#lines [aria-pressed=true]').length, ui.$('#fmap').getAttribute('aria-pressed')], [0, 'false']); ui.click('#home'); ui.click('#fmap'); ui.click('#all'); eq('also after Show all', ui.all('#lines [aria-pressed=true]').length, 0);
    ui.click('#lines [data-id="SBL"] .pick'); eq('the text of a line can be read', [ui.$('#tab-lines').dataset.view, ui.$('#detail h2').textContent], ['page', 'Superficial Back Line']); ui.click('#allln'); ui.click('#clear');
    pressAll(ui, 'failed download');
    page.canvas.dispatchEvent(ui.fakeEvent('webglcontextlost')); page.canvas.dispatchEvent(ui.fakeEvent('webglcontextrestored')); need(/503/.test(ui.$('#ld-err').textContent) && !ui.$('#ld-err').hidden, 'a lost context replaces the message');
  }); forget();

  /* ---- a normal start ---- */
  let sent = 0, most = 0, total = 0, early, blockedBy = 0; const uploads = new Map();
  const app = await startApp({ ...fresh(), stub: REAL, setup: (p, g) => {
    page = p; gl = g; ui = useTree(p, g, html); const { fetch } = globalThis; globalThis.fetch = (...a) => { early ??= g.programs.length; return fetch(...a); };
    gl.bufferData = (_t, d) => { const n = d?.byteLength ?? 0; total += n; const at = p.now; uploads.set(at, (uploads.get(at) ?? 0) + n); };
    p.document.querySelector('#find').value = 'soleus'; setTimeout(() => { pressAll(ui, 'while loading'); ui.click('#lines [data-id="SPL"] .pick'); ui.$('#play').focus(); }, 5);
  } });
  const { S } = app.app, { $, all, click, type, document } = ui, { page: pg, settle } = app, active = () => document.activeElement, key = (k, on = active(), more) => on.dispatchEvent(ui.fakeEvent('keydown', { key: k, ...more }));
  const blur = () => active().blur(), solid = (k) => app.app.rows().get(k), figure = $('#gl');
  most = Math.max(...uploads.values());
  eq('programs compiled before the first download', early, 0); if (!(total > 3e7 && most < 8e6)) bad.push(`up to ${(most / 1e6).toFixed(1)} MB of ${(total / 1e6).toFixed(1)} MB are sent to the GPU at once while loading`);
  eq('a search typed while loading', S.found.size > 0, true); eq('focus after loading', active().id, 'play'); type('#find', ''); app.app.setPeel(0); await settle();
  const programs = gl.programs.length;

  await step('deep line', () => {
    click('#lines [data-id="DFL"] .pick'); eq('deep line peels', S.peel, 2); click('#clear'); eq('Clear brings the muscles back', S.peel, 0);
    click('#lines [data-id="DFL"] .pick'); blur(); key('Escape'); eq('Escape brings the muscles back', [S.sel, S.peel], [[], 0]);
    click('#lines [data-id="SBL"] .add'); click('#lines [data-id="DFL"] .add'); eq('adding a deep line', S.peel, 2); click('#lines [data-id="DFL"] .add'); eq('taking it off', [S.sel, S.peel], [['SBL'], 0]);
    click('#lines [data-id="DFL"] .pick'); click('#peel-next'); click('#lines [data-id="SBL"] .pick'); eq('a level chosen by hand stays', S.peel, 3); app.app.setPeel(0);
    figure.focus(); key(']', figure, { metaKey: true }); eq('Cmd + ] belongs to the browser', S.peel, 0); key(']', figure, { ctrlKey: true, altKey: true }); eq('AltGr + ] peels', S.peel, 1); app.app.setPeel(0);
  });
  await step('the page of a line and the list', async () => {
    const view = () => $('#tab-lines').dataset.view, ticked = () => all('#lines .lrow').filter((r) => $('.add', r).getAttribute('aria-checked') === 'true' || $('.add', r).getAttribute('aria-pressed') === 'true' || $('.add', r).checked).map((r) => r.dataset.id), pageButton = (t) => all('#detail .tnav button').find((b) => b.textContent.includes(t));
    click('#lines [data-id="SBL"] .pick'); eq('a chosen line shows its page', [view(), active() === $('#detail h2')], ['page', true]);
    click(pageButton('All lines')); eq('"All lines" keeps the line', [view(), S.sel, S.primary, active() === $('#lines [data-id="SBL"] .pick')], ['list', ['SBL'], 'SBL', true]);
    click('#openln'); eq('and its page again', view(), 'page'); click(pageButton('Compare')); eq('"Compare" shows the boxes', [view(), active() === $('#lines [data-id="SBL"] .add')], ['list', true]);
    click('#lines [data-id="SFL"] .add'); eq('comparing stays in the list', [view(), S.sel, ticked()], ['list', ['SBL', 'SFL'], ['SBL', 'SFL']]); need($('#detail h2').textContent && !document.querySelector('#play'), 'no short word on the line in front');
    click('#lines [data-id="SBL"] .pick'); click('#t-lines'); eq('the marked name leads to the list', [view(), S.sel], ['list', ['SBL']]);
    click('#t-mus'); type('#mfind', 'soleus'); click('#mlist [data-r="soleus"] .mname'); eq('nothing is ticked while a muscle is in front', ticked(), []); click('#card [data-a=solo]'); need(/^Isolated: Soleus\. Show all$/.test($('#solo-chip').textContent), `the chip says "${$('#solo-chip').textContent}"`); click('#card .x'); eq('a line alone is drawn with an isolated muscle', ticked(), ['SBL']);
    click('#fmap'); click('#fmap'); click('#t-mus'); click('#mlist [data-r="soleus"] .solo'); click('#t-lines'); eq('the map is not', [ticked(), $('.lnote').hidden, $('.lnote').textContent], [[], false, 'The lines are not drawn while a muscle is isolated.']);
    click('#lines [data-id="SFL"] .add'); eq('a box ticked then shows that line alone', [S.sel, ticked(), $('.lnote').hidden], [['SFL'], ['SFL'], true]); click('#solo-chip'); click('#clear'); type('#mfind', ''); await settle();
  });
  await step('peel buttons', () => { click('[data-peel="3"]'); click('#peel-next'); eq('focus at the last layer', [S.peel, active().id, $('#peel-next').disabled], [4, 'peel-next', false]); click('[data-peel="0"]'); });

  await step('card', () => {
    click('#t-mus'); const row = $('#mlist [data-r="soleus"]'), act = (a) => $(`#card [data-a=${a}]`), eye = $('.eye', row); click('.mside', row); click('.mname', row); eq('the card opens', $('#card').classList.contains('on'), true);
    click(act('hide')); eq('focus after Hide', [active() === act('hide'), act('hide').textContent, eye.getAttribute('aria-pressed')], [true, 'Show', 'false']); click(act('focus')); eq('Focus shows it again', [act('hide').textContent, eye.getAttribute('aria-pressed')], ['Hide', 'true']);
    click(act('solo')); eq('Isolate', [active() === act('solo'), act('solo').textContent, act('solo').getAttribute('aria-pressed')], [true, 'Un-isolate', 'true']);
    click('#solo-chip'); eq('the chip updates the card', [act('solo').textContent, act('solo').getAttribute('aria-pressed')], ['Isolate', 'false']); eq('focus after the chip went away', active() === figure, true);
    click(act('beneath')); eq('focus after "What’s beneath"', [active() === act('beneath'), act('hide').textContent], [true, 'Show']); click('#m-all'); eq('Show all updates the card', act('hide').textContent, 'Hide');
    click('[data-peel="2"]'); eq('peeled rows are marked', [$('#mlist [data-r="soleus"]').classList.contains('peeled'), $('#mlist [data-r="psoas-major"]')?.classList.contains('peeled') ?? false], [true, false]); click('[data-peel="0"]');
    type('#mfind', 'psoas'); $('#card .x').focus(); key('Escape'); eq('closing gives the focus to the figure when the old button is gone', active() === figure, true); click('#mlist .mname'); const name = $('#mlist .mname'); key('Escape'); eq('closing gives the focus back', active() === name, true); app.app.setPeel(0);
  });
  await step('exploring a muscle', async () => {
    const { V } = app.app, card = $('#card'), heading = () => $('#card h3').textContent, shown = () => card.classList.contains('on'), pose = () => V.camera.position.toArray().map((v) => +v.toFixed(3));
    click('#t-lines'); click('#lines [data-id="SBL"] .pick'); await settle(); click('#peel-next'); click('#t-mus'); type('#mfind', 'psoas major'); await settle();
    const before = pose(), peel = S.peel; click('#mlist [data-r="psoas-major"] .mname'); await settle(); const x = S.mus;
    need(x && x.data, 'no muscle is explored'); eq('the card', [shown(), heading(), $('#card .cback').hidden], [true, 'Psoas major', true]);
    eq('the rest is faded, nothing is peeled for it', [x.fade, x.sel.size > 0, S.peel], [true, true, peel]);
    need(pose().join() !== before.join(), 'the camera stayed');
    need(all('#card .stack li').length > 1, 'no layer stack'); eq('this muscle in the stack', $('#card .stack [aria-current] .n').textContent, 'Psoas major'); need(all('#card .near .chips button').length > 0, 'nothing is connected'); need(all('#card .cl .flines li').length > 0, 'no fascial line');
    const entry = $('#card .near .chips button'), name = entry.dataset.go; entry.focus(); need(x.preview.size > 0, 'focusing an entry lights nothing up'); $('#card .x').focus(); eq('and leaving it', x.preview.size, 0);
    click(entry); await settle(); eq('hopping to a connected part', [heading(), $('#card .cback').textContent, active() === $('#card h3')], [name, 'Back to Psoas major', true]);
    click('#card .cback'); await settle(); eq('back', [heading(), $('#card .cback').hidden], ['Psoas major', true]);
    const step = all('#card .depth button').find((b) => !b.hasAttribute('aria-disabled')), dir = step.dataset.d; click(step); await settle(); need(heading() !== 'Psoas major', 'one layer on stays on the same muscle'); eq('the stepper keeps the focus', active().dataset.d, dir);
    click('#card [data-a=fade]'); eq('fading can be switched off', [S.mus.fade, $('#card [data-a=fade]').getAttribute('aria-pressed')], [false, 'false']); click('#card [data-a=fade]');
    $('#card .x').focus(); key('Escape'); await settle(); eq('Escape restores', [shown(), S.mus, S.sel, S.peel], [false, null, ['SBL'], peel]); eq('and the camera', pose(), before);
    click('#mlist [data-r="psoas-major"] .mname'); await settle(); click('#card .x'); eq('closing restores', [S.mus, shown()], [null, false]);
    click('#mlist [data-r="psoas-major"] .mname'); click('#card .cl [data-l]'); eq('choosing a line leaves the muscle', [S.mus, shown()], [null, false]);
    click('#t-lines'); type('#find', 'soleus'); need(S.mus?.quiet, 'a search does not light the muscle'); blur(); key('Escape'); eq('Escape ends it', S.mus, null); type('#find', ''); click('#clear'); app.app.setPeel(0); click('#t-mus'); type('#mfind', 'psoas'); await settle();
  });
  await step('card sections and first visit', () => {
    click('#t-mus'); type('#mfind', 'psoas'); click('#mlist [data-r="psoas-major"] .mname');
    const sec = (k) => $(`#card details[data-sec="${k}"]`); eq('open sections', ['layers', 'connects', 'lines'].map((k) => sec(k).open), [true, true, false]);
    sec('lines').open = true; sec('lines').dispatchEvent(ui.fakeEvent('toggle')); click('#card .x'); click('#mlist [data-r="psoas-major"] .mname'); eq('an opened section is remembered', [sec('lines').open, JSON.parse(localStorage.getItem('bodymap.card')).lines], [true, true]); click('#card .x');
    eq('the hint goes once the reader has found their way', [$('#welcome').hidden, localStorage.getItem('bodymap.hint')], [true, '1']); app.app.setPeel(0); type('#mfind', 'psoas');
  });
  await step('regions open and close', async () => {
    const heads = () => all('#mlist .fold .mreg button'), open = () => heads().filter((b) => b.getAttribute('aria-expanded') === 'true').map((b) => $('.fname', b).textContent), head = (name) => heads().find((b) => $('.fname', b).textContent === name), kept = () => JSON.parse(localStorage.getItem('bodymap.muscles.open') ?? '[]');
    eq('a search opens what it found', open().length, heads().length); click(heads()[0]); eq('it can be closed', open().length, heads().length - 1); eq('that is not kept', kept(), []); type('#mfind', '');
    eq('the region of the last muscle is open, the rest is closed', open(), ['Hip & glute']); need(heads().every((b) => !!document.getElementById(b.getAttribute('aria-controls'))), 'a heading names no list');
    click(head('Thigh')); eq('kept', [open(), kept()], [['Hip & glute', 'Thigh'], ['Thigh']]);
    click('#mlist [data-r="rectus-femoris"] .eye'); eq('the heading counts what is hidden', /^Thigh \d+, 1 hidden$/.test(head('Thigh').textContent.trim()), true); click('#mlist [data-r="rectus-femoris"] .eye'); eq('and forgets it', /hidden/.test(head('Thigh').textContent), false);
    click('#t-lines'); $('#mv-q').focus(); type('#mv-q', 'soleus'); key('Enter', $('#mv-q')); await settle(100); click('#card .x'); click('#t-mus'); eq('a muscle chosen elsewhere opens its region', open(), ['Thigh', 'Leg & foot']);
    click('#mlist .mvall'); eq('all', [open().length, $('#mlist .mvall').textContent], [heads().length, 'Close all regions']); click('#mlist .mvall'); eq('none', [open(), kept(), $('#mlist .mvall').textContent], [[], [], 'Open all regions']); type('#mfind', 'psoas');
  });
  await step('Escape order', () => {
    const f = $('#mfind'); f.focus(); S.sel = ['SBL']; S.primary = 'SBL'; app.app.applyAll(); key('Escape'); eq('Escape in a search field only clears it', [f.value, S.sel], ['', ['SBL']]);
    click('#mlist .fold button'); click('#mlist .mname'); click('#layers-btn'); $('[data-peel="0"]').focus(); key('Escape'); eq('the open menu closes before the card', [$('#lpop').classList.contains('on'), $('#card').classList.contains('on'), active().id], [false, true, 'layers-btn']); key('Escape'); app.app.setPeel(0);
  });
  await step('training', async () => {
    click('#t-train'); click('#tr-list .mreg button'); click('#tr-list [data-ex]'); const b = $('#mv-body .mvrole button'); click(b); $('#card .x').focus(); key('Escape'); eq('closing the card goes back to the muscle of the exercise', active() === b, true);
    $('.trainbar .x').focus(); key('Escape'); eq('focus when the bar goes away', [S.train, active() === figure], [null, true]);
    click('#mv-body .mvall'); click('#mv-body .mvline'); eq('from an exercise to its line: focus', active() === $('#detail h2'), true); click('#t-lines'); app.app.setPeel(0); await settle();
  });

  /* ---- labels and per-frame work ---- */
  await step('labels', async () => {
    click('#lines [data-id="SPL"] .pick'); await settle(); const chip = $('#labels .lb'); click('[data-peel="1"]'); eq('labels are kept when only the figure changes', $('#labels .lb') === chip, true); click('[data-peel="0"]'); await settle();
    const P = ui.Element.prototype, { getBoundingClientRect, setAttribute } = P; let reads = 0, writes = 0, frames = 0; P.getBoundingClientRect = function () { reads++; return getBoundingClientRect.call(this); }; P.setAttribute = function (...a) { writes++; setAttribute.apply(this, a); };
    const after = app.app.V.onAfter; app.app.V.onAfter = () => { frames++; after(); }; await settle(1000); P.getBoundingClientRect = getBoundingClientRect; P.setAttribute = setAttribute; app.app.V.onAfter = after;
    need(frames > 10, `only ${frames} frames while the dashes flow`); eq('layout reads and attribute writes while only the dashes flow', [reads, writes], [0, 0]);
  });
  await step('muscle names', async () => {
    let shots = 0; const { readPixels } = gl; gl.readPixels = () => { shots++; }; const { readRenderTargetPixels } = app.app.V.renderer; app.app.V.renderer.readRenderTargetPixels = () => { shots++; };
    click('#mlabels'); await settle(1000); shots = 0; click('[data-sex="f"]'); await settle(2000); need(shots > 0, 'the names stay where they were when the figure changes its form'); click('[data-sex="m"]'); click('#mlabels'); await settle(); app.app.V.renderer.readRenderTargetPixels = readRenderTargetPixels; gl.readPixels = readPixels;
  });
  await step('touch', async () => {
    const at = (type, on, more) => on.dispatchEvent(ui.fakeEvent(type, { clientX: 5, clientY: 5, pointerId: 1, pointerType: 'touch', isPrimary: true, ...more })), chip = all('#labels .lb')[1]; S.step = -1;
    at('pointerdown', chip); at('pointercancel', figure); at('pointerdown', figure); at('pointerup', figure); eq('a tap after a cancelled touch on a label', S.step, -1);
    at('pointerdown', chip); at('pointerup', figure); eq('a tap on a label', S.step, 1);
    await settle(); let taps = 0; const { V } = app.app, { pick } = V, pos = () => V.camera.position.clone(), move = (x) => at('pointermove', figure, { clientX: x, pageX: x, pageY: 5, buttons: 1 }); V.pick = () => { taps++; return -1; };
    let was = pos(); at('pointerdown', figure, { pageX: 5, pageY: 5 }); move(10); move(15); at('pointerup', figure, { clientX: 15 }); await settle(500); eq('a finger that slips 10 px: taps, figure still', [taps, pos().distanceTo(was) < 1e-6], [1, true]);
    was = pos(); at('pointerdown', figure, { pageX: 5, pageY: 5 }); for (const x of [10, 20, 40, 60, 5]) { move(x); await settle(20); if (x === 60) eq('a drag turns the figure', pos().distanceTo(was) > 0.05, true); } at('pointerup', figure); await settle(1000); eq('a drag that ends where it began is no tap', taps, 1); V.pick = pick;
  });
  await step('play', async () => {
    click('#play'); eq('playing', S.playing, true); key('Escape'); eq('Escape stops it', [S.playing, S.sel, $('#play span').textContent], [false, ['SPL'], 'Play the line']);
    click('#play'); for (let i = 0; i < 60 && S.playing; i++) await settle(1000); eq('it ends', S.playing, false); click('[data-peel="1"]'); await settle(3000); eq('its end does not hide the next caption', $('#caption').classList.contains('on'), true); click('[data-peel="0"]');
    eq('current station', all('#detail [aria-current=step]').length, 1);
  });
  await step('lost context', async () => {
    const { V } = app.app; figure.dispatchEvent(ui.fakeEvent('webglcontextlost')); eq('the overlay comes back', [$('#loading').classList.contains('done'), $('#ld-err').hidden, $('#loading .t').textContent, $('#ld-p').hidden], [false, false, 'The figure is paused', true]); const before = total;
    figure.dispatchEvent(ui.fakeEvent('webglcontextrestored')); await settle(); eq('and goes', [$('#loading').classList.contains('done'), $('#ld-err').hidden, V.lost, V.paused, $('#loading .t').textContent, $('#ld-p').hidden], [true, true, false, false, 'Preparing the figure', false]); need(total - before > 3e7, 'the buffers are not sent again');
  });
  need(gl.programs.length <= programs * 2, `${gl.programs.length - programs} shaders were compiled after the start`);
  report([...new Set(bad)]);
  return `panels usable while loading, without WebGL and after errors; at most ${(most / 1e6).toFixed(1)} of ${(uploads.size && total / 1e6 / 2).toFixed(0)} MB per upload step; focus, Escape, card, peel level and labels hold together`;
}
