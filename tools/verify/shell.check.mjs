// The frame of the page: the sheet of a phone and what it holds, the key says what the colours mean, and help, the two skip links and the note of a first
// visit work as a reader uses them. Only src/ui runs here, on a fake page; how it looks can only be seen in a browser.
import { bundle, read, report, styles } from './lib.mjs';
import { fakeGL, fakePage } from './fake-page.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'shell';

export async function run() {
  const bad = [], eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }, has = (what, ok) => { if (!ok) bad.push(what); };
  const css = styles().replace(/\/\*[\s\S]*?\*\//g, ''), html = read('src/index.html');

  /* ---- a phone: the figure has the whole screen, and only the page in the sheet scrolls ---- */
  has('what gets the focus may stop behind the figure: html needs scroll-padding', /html\{scroll-padding:[^;}]*var\(--top\)[^;}]*var\(--fig\)/.test(css));
  const PHONE = '(max-width:699.98px),(max-width:1079.98px) and (max-height:500px)', from = css.replace(/\r/g, '').indexOf(`@media ${PHONE}{\n  :root`), phone = css.replace(/\r/g, '').slice(from).split('\n}')[0];
  has('styles: no block for a phone', from > 0); has('src/ui/layout.ts and styles/sheet.css give a phone other widths', read('src/ui/layout.ts').includes(`PHONE = '${PHONE}'`));
  for (const [what, re] of [['the figure has the whole screen', /\.stage\{position:fixed;inset:0;height:auto/], ['the page itself does not scroll', /html,body\{height:100%;overflow:hidden\}/], ['the page in the sheet scrolls, and at its end nothing else', /\.facts\{[^}]*overflow:hidden auto;overscroll-behavior:contain/],
    ['the strip takes a finger from the browser', /\.shead\{[^}]*touch-action:none/], ['its buttons are large enough', /\.shead button\{[^}]*min-width:48px;min-height:48px/], ['the strip is as high as they are', /--strip:5[6-9]px/]]) has(`a phone: ${what}`, re.test(phone));

  /* ---- the colours: the key and the figure use the same marks, and each stands for one thing ---- */
  const marks = [...css.matchAll(/\.col\.(\w+)\{--c:var\((--[\w-]+)\)\}/g)].map((m) => [m[1], m[2]]);
  eq('marks', marks, [['sel', '--chosen'], ['near', '--touches'], ['held', '--bone'], ['rest', '--faded']]);
  for (const [k] of [...marks, ['all']]) has(`"${k}" of the key is never shown`, new RegExp(`body:[^{}]*\\.col\\.${k}[,{]`).test(css.replace(/\n/g, '')));

  /* ---- as a reader uses it ---- */
  const page = fakePage({ gl: fakeGL() }), gl = fakeGL(), ui = useTree(page, gl, html), { $, all, click, key, document } = ui;
  globalThis.matchMedia = globalThis.window.matchMedia = (q) => ({ matches: /max-width/.test(q), media: q, addEventListener() {} });
  const U = await bundle(`export * from './ui/layout'; export * from './ui/help'; export * from './ui/about'; export * from './ui/welcome'; export * from './ui/view-controls'; export * from './ui/sheet';`);
  const root = document.documentElement, scale = () => [root.style.getPropertyValue('--ts'), root.style.getPropertyValue('--rows'), root.classList.contains('bigtext'), root.classList.contains('wraps')];
  const active = () => document.activeElement, about = $('#about');
  about.showModal = () => { about.open = true; $('#about-close').focus(); }; about.close = () => { about.open = false; about.dispatchEvent(ui.fakeEvent('close')); };
  const sized = []; globalThis.ResizeObserver = class { constructor(f) { sized.push(f); } observe() {} unobserve() {} disconnect() {} };
  U.initAbout(); const help = U.initHelp(), box = $('#nav-help'); U.initLayout();

  /* ---- the sheet of a phone, moved without a finger ---- */
  for (const [side, value] of [['clientWidth', 400], ['clientHeight', 800]]) Object.defineProperty(root, side, { value });
  const told = [], lit = { on: false, page: false, before: null }, sheet = U.createSheet({ title: () => (lit.page ? 'Soleus' : 'Muscles'), paged: () => lit.page, lit: () => lit.on, before: () => lit.before, back: () => told.push('back'), list: () => { told.push('list'); lit.page = false; }, clear: () => { told.push('clear'); lit.on = lit.page = false; }, shutKey: () => { told.push('key'); sheet.open('menu'); }, cover() {}, moved() {}, rested() {} });
  const st = () => { const s = sheet.state(); return `${s.at} ${s.page}`; }, strip = () => [$('#grip-t').textContent, $('#grip').getAttribute('aria-expanded'), $('#up').hidden ? null : $('#up').textContent, !$('#sheet-x').hidden], said = () => told.splice(0).join(' ');
  const inMenu = (s) => !!$(s).closest('#menu'); eq('the menu holds what stands around the figure elsewhere', ['#places', '.hist', '.camrow', '#layers-btn', '.foot'].map(inMenu), [true, true, true, true, true]); eq('the key is a page beside it', $('#lpop').parentNode === $('#facts'), true);
  eq('at the start', [st(), strip(), $('#sheet-in').inert], ['low menu', ['Swipe up for the menu', 'false', null, false], true]);
  click('#grip'); eq('a tap on the strip', [st(), strip(), $('#sheet-in').inert], ['half menu', ['Menu', 'true', null, true], false]); click('#grip'); eq('again', st(), 'full menu'); click('#grip'); eq('and again', st(), 'low menu');
  $('#grip').focus(); key('ArrowUp'); eq('up', st(), 'half menu'); key('ArrowUp'); key('ArrowUp'); eq('no further than full', st(), 'full menu'); key('ArrowDown'); key('ArrowDown'); eq('down', st(), 'low menu');
  click('#grip'); sheet.open('place'); eq('a list', [st(), strip()], ['half place', ['Muscles', 'true', '‹ Menu', true]]); lit.on = lit.page = true; lit.before = 'Muscles'; sheet.show(); eq('one thing', strip(), ['Soleus', 'true', '‹ Muscles', true]);
  click('#up'); eq('a step back goes where the reader was', said(), 'back'); lit.before = null; sheet.sync(); eq('without that to the list', strip()[2], '‹ List'); click('#up'); eq('and there', [said(), strip()[2]], ['list', '‹ Menu']);
  eq('Back of the phone, from the list', [sheet.step(), st()], [true, 'half menu']); eq('from the menu', [sheet.step(), st(), strip()[3]], [true, 'low menu', true]); eq('to the whole figure', [sheet.step(), said(), st()], [true, 'clear', 'low menu']); eq('then the app is left', sheet.step(), false);
  const asked = ui.fakeEvent('bodymap:back', { detail: { leave: false } }); U.onBack(() => sheet.step()); document.dispatchEvent(asked); eq('and that is said', asked.detail.leave, true);
  sheet.open('key'); sheet.reveal(); sheet.open('key'); eq('the key', strip()[2], '‹ Menu'); sheet.step(); eq('back from it', [said(), st()], ['key', 'half menu']);
  lit.on = lit.page = true; sheet.show(); click('#grip'); click('#grip'); eq('put away while something is chosen: its name stays', [st(), strip()], ['low place', ['Soleus', 'false', null, true]]);
  sheet.quiet(() => sheet.show()); eq('another tap on the figure leaves it low', st(), 'low place'); sheet.show(); eq('a name in the search does not', st(), 'half place'); click('#sheet-x'); eq('Close: the whole figure', [said(), st()], ['clear', 'low menu']);
  const T = (y, x = 200) => ({ type: 'pointermove', timeStamp: 1, pointerId: 7, clientX: x, clientY: y, pointerType: 'touch' }), H = document.documentElement.clientHeight;
  eq('a swipe up near the lower edge is the sheet’s', sheet.take(T(H - 80), 200, H - 60), true); eq('further up it turns the figure', sheet.take(T(H / 2 - 20), 200, H / 2), false);

  /* ---- help, about, the skip links ---- */
  eq('help is no place: outside the tablist', all('.tablist [data-open]').length, 0);
  eq('one thing on the page is called Back', all('button').filter((b) => b.textContent.trim() === 'Back').map((b) => b.id), ['h-back']);
  click('#grip'); click('#about-open'); eq('about opens', about.open, true); click('#about-close'); eq('and goes back to its button', [about.open, active().id], [false, 'about-open']);
  click('#help-open'); eq('Back of the phone closes the help', [help.shut(), active().id, help.shut()], [true, 'help-open', false]);
  $('#gl').focus(); key('?'); eq('"?" opens the help', box.hidden, false); key('?'); eq('and gives the focus back', [box.hidden, active().id], [true, 'gl']);
  const first = $('tbody', box), rest = $('#nav-help-rest'), wider = $('.helpmore', box); eq('five gestures first', [first.querySelectorAll('tr:not(.onphone)').length, wider.getAttribute('aria-expanded'), rest.children.length > 5], [5, 'false', true]);
  click('#help-open'); click(wider); eq('the rest', wider.getAttribute('aria-expanded'), 'true'); key('Escape');
  const text = box.textContent, keyed = $('#lpop').textContent; for (const m of text.matchAll(/“([^”]+)” in the key/g)) if (m[1] !== 'Previous' && m[1] !== 'Body map') has(`the help names “${m[1]}”, which is not in the key`, keyed.includes(m[1]));

  for (const [i, id] of ['gl', 'facts'].entries()) { const a = all('a.skip')[i], e = ui.fakeEvent('click'); let kept = true; e.preventDefault = () => { kept = false; }; a.dispatchEvent(e); eq(`the link to #${id}: focus, and the address stays`, [a.getAttribute('href'), active().id, kept], ['#' + id, id, false]); }

  /* ---- the system draws the text larger (Android): measured, because no width changes ---- */
  const box0 = (top, height) => () => ({ left: 0, right: 40, top, bottom: top + height, width: 40, height }), tabs = all('#places [role=tab]'), fit = (h, tops) => { $('.probe').getBoundingClientRect = box0(0, h); tabs.forEach((b, i) => { b.getBoundingClientRect = box0(tops[i] ?? 0, tops[i] === undefined ? 0 : 44); }); sized.forEach((f) => f([])); };
  fit(100, [700, 700, 700, 700]); eq('text of its own size', scale(), ['1', '1', false, false]);
  fit(115, [700, 700, 700, 700]); eq('a little larger: the layout stays', scale(), ['1.15', '1', false, false]);
  fit(200, [700, 700, 700, 746]); eq('twice as large', scale(), ['2', '1', true, false]);
  fit(200, []); eq('the menu is closed', scale(), ['2', '1', true, false]);
  fit(100, [700, 700, 700, 700]); eq('and back', scale(), ['1', '1', false, false]);

  /* ---- the key ---- */
  const S = { peel: 0, ghostRemoved: true, labels: false, sex: 'm', spin: false }, none = () => {}, calls = [];
  const view = U.createViewControls({ S, hasViewer: true, depth: none, peel: (n) => { calls.push(n); S.peel = n; view.peeled(); }, peelBy: none, layer: none, nerves: none, ghosts: none, map: none, sex: none, names: none, side: none, spin: none, smooth: none, key: none });
  click('#layers-btn'); eq('the key opens', $('#lpop').classList.contains('on'), true); click('[data-peel="2"]'); eq('layers off: one control', [calls, all('#peel [aria-pressed=true]').map((b) => b.textContent), all('[data-depth]').length], [[2], ['1–2'], 0]);

  /* ---- the note of a first visit ---- */
  const note = $('#welcome'), welcome = U.createWelcome(none), words = note.querySelector('p').textContent; welcome.show();
  eq('shown once, in the menu', [note.hidden, note.parentNode === $('#menu')], [false, true]); has(`the note is long: ${words.length} letters`, words.length <= 110); has('the note does not say "Tap" and "Click", one for each device', note.querySelector('.tap') && note.querySelector('.click'));
  click('button', note); welcome.show(); eq('gone for good', [note.hidden, localStorage.getItem('bodymap.hint')], [true, '1']);

  report(bad);
  return 'sheet, key, help, skip links and first visit work';
}
