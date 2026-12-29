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
  const PHONE = '(max-width:699.98px),(max-width:1079.98px) and (max-height:500px)', pcss = (read('src/styles/phone-frame.css') + read('src/styles/phone-shell.css')).replace(/\r/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
  has('styles: a phone block of its own', pcss.includes(`@media ${PHONE}`)); has('src/ui/layout.ts and styles/phone-frame.css give a phone other widths', read('src/ui/layout.ts').includes(`PHONE = '${PHONE}'`));
  for (const [what, re] of [['the figure has the whole screen', /\.stage\{position:fixed;inset:0;height:auto/], ['the page itself does not scroll', /html,body\{height:100%;overflow:hidden\}/],
    ['the card takes a finger from the browser', /\.ph \.ph-card\s*\{[^}]*touch-action:\s*none/], ['its tabs are large enough', /\.ph \.ph-tab\s*\{[^}]*height:\s*52px/], ['the back pill is 44 high', /\.ph \.ph-back\s*\{[^}]*height:\s*44px/],
    ['the body of the card scrolls', /\.ph \.ph-body\s*\{[^}]*overflow-y:\s*auto/], ['the card is 10 px from the sides and the bottom', /\.ph \.ph-card\s*\{[^}]*left:\s*10px;\s*right:\s*10px;\s*bottom:\s*10px/]]) has(`a phone: ${what}`, re.test(pcss));

  /* ---- the colours: the key and the figure use the same marks, and each stands for one thing ---- */
  const marks = [...css.matchAll(/\.col\.(\w+)\{--c:var\((--[\w-]+)\)\}/g)].map((m) => [m[1], m[2]]);
  eq('marks', marks, [['sel', '--chosen'], ['near', '--touches'], ['held', '--bone'], ['rest', '--faded']]);
  for (const [k] of [...marks, ['all']]) has(`"${k}" of the key is never shown`, new RegExp(`body:[^{}]*\\.col\\.${k}[,{]`).test(css.replace(/\n/g, '')));

  /* ---- as a reader uses it ---- */
  const page = fakePage({ gl: fakeGL() }), gl = fakeGL(), ui = useTree(page, gl, html), { $, all, click, key, document } = ui;
  globalThis.matchMedia = globalThis.window.matchMedia = (q) => ({ matches: /max-width/.test(q), media: q, addEventListener() {} });
  const U = await bundle(`export * from './ui/layout'; export * from './ui/help'; export * from './ui/about'; export * from './ui/welcome'; export * from './ui/view-controls';`);
  const root = document.documentElement, scale = () => [root.style.getPropertyValue('--ts'), root.style.getPropertyValue('--rows'), root.classList.contains('bigtext'), root.classList.contains('wraps')];
  const active = () => document.activeElement, about = $('#about');
  about.showModal = () => { about.open = true; $('#about-close').focus(); }; about.close = () => { about.open = false; about.dispatchEvent(ui.fakeEvent('close')); };
  const sized = []; globalThis.ResizeObserver = class { constructor(f) { sized.push(f); } observe() {} unobserve() {} disconnect() {} };
  U.initAbout(); const help = U.initHelp(), box = $('#nav-help'); U.initLayout();

  /* ---- the card of a phone (src/phone/controller.ts) replaces the old menu sheet: the sheet is gone, the card has the contract main.ts calls ---- */
  const main = read('src/main.ts'), ctl = read('src/phone/controller.ts');
  const gone = (f) => { try { read(f); return false; } catch { return true; } };
  has('the old sheet is gone (src/ui/sheet.ts and styles/sheet.css)', gone('src/ui/sheet.ts') && gone('src/styles/sheet.css'));
  has('main.ts builds the phone card, not the old sheet', main.includes('createPhoneSheet(') && !main.includes('ui/sheet'));
  has('"Swipe up for the menu" is nowhere in the phone code', ![main, ctl, read('src/phone/shell.ts')].some((t) => t.includes('Swipe up')));
  for (const m of ['on', 'state', 'restore', 'open', 'reveal', 'show', 'uncover', 'beside', 'quiet', 'take', 'step', 'away', 'sync', 'arrange', 'rest']) has(`the card has ${m}() of the Sheet contract`, new RegExp(`\\n\\s+${m}[(:]`).test(ctl));
  has('the phone card: nothing is drawn when the desktop runs (the controller is off without the phone query)', /if \(isPhone\(\)\) enter\(\);/.test(ctl));

  /* ---- help, about, the skip links ---- */
  eq('help is no place: outside the tablist', all('.tablist [data-open]').length, 0);
  eq('one thing on the page is called Back', all('button').filter((b) => b.textContent.trim() === 'Back').map((b) => b.id), ['h-back']);
  click('#about-open'); eq('about opens', about.open, true); click('#about-close'); eq('and goes back to its button', [about.open, active().id], [false, 'about-open']);
  click('#help-open'); eq('Back of the phone closes the help', [help.shut(), active().id, help.shut()], [true, 'help-open', false]);
  $('#gl').focus(); key('?'); eq('"?" opens the help', box.hidden, false); key('?'); eq('and gives the focus back', [box.hidden, active().id], [true, 'gl']);
  const first = $('tbody', box), rest = $('#nav-help-rest'), wider = $('.helpmore', box); eq('five gestures first', [first.querySelectorAll('tr:not(.onphone)').length, wider.getAttribute('aria-expanded'), rest.children.length > 5], [5, 'false', true]);
  click('#help-open'); click(wider); eq('the rest', wider.getAttribute('aria-expanded'), 'true'); key('Escape');
  const text = box.textContent, keyed = $('#lpop').textContent; for (const m of text.matchAll(/“([^”]+)” in the key/g)) if (m[1] !== 'Previous' && m[1] !== 'Body map') has(`the help names “${m[1]}”, which is not in the key`, keyed.includes(m[1]));

  for (const [i, id] of ['gl', 'facts'].entries()) { const a = all('a.skip')[i], e = ui.fakeEvent('click'); let kept = true; e.preventDefault = () => { kept = false; }; a.dispatchEvent(e); eq(`the link to #${id}: focus, and the address stays`, [a.getAttribute('href'), active().id, kept], ['#' + id, id, false]); }

  /* ---- the system draws the text larger (Android): measured, because no width changes. On a phone the card is on (src/phone/controller.ts): the tabs of the page are out of sight there ---- */
  U.useSheet({ on: () => true, show() {}, uncover() {} });
  const box0 = (top, height) => () => ({ left: 0, right: 40, top, bottom: top + height, width: 40, height }), tabs = all('#places [role=tab]'), fit = (h, tops) => { $('.probe').getBoundingClientRect = box0(0, h); tabs.forEach((b, i) => { b.getBoundingClientRect = box0(tops[i] ?? 0, tops[i] === undefined ? 0 : 44); }); sized.forEach((f) => f([])); };
  fit(100, [700, 700, 700, 700]); eq('text of its own size', scale(), ['1', '1', false, false]);
  fit(115, [700, 700, 700, 700]); eq('a little larger: the layout stays', scale(), ['1.15', '1', false, false]);
  fit(200, [700, 700, 700, 746]); eq('twice as large', scale(), ['2', '1', true, false]);
  fit(200, []); eq('the menu is closed', scale(), ['2', '1', true, false]);
  fit(100, [700, 700, 700, 700]); eq('and back', scale(), ['1', '1', false, false]);

  /* ---- the key ---- */
  const S = { peel: 0, ghostRemoved: true, labels: false, sex: 'm', spin: false }, none = () => {}, calls = [];
  const view = U.createViewControls({ S, hasViewer: true, depth: none, peel: (n) => { calls.push(n); S.peel = n; view.peeled(); }, peelBy: none, ghosts: none, sex: none, names: none, side: none, spin: none, smooth: none, key: none });
  click('#layers-btn'); eq('the key opens', $('#lpop').classList.contains('on'), true); click('[data-peel="2"]'); eq('muscles off: one control', [calls, all('#peel [aria-pressed=true]').map((b) => b.textContent), all('[data-depth]').length], [[2], ['1–2'], 0]);

  /* ---- the note of a first visit ---- */
  const note = $('#welcome'), welcome = U.createWelcome(none), words = note.querySelector('p').textContent; welcome.show();
  eq('shown once, in the menu', [note.hidden, note.parentNode === $('#menu')], [false, true]); has(`the note is long: ${words.length} letters`, words.length <= 110); has('the note does not say "Tap" and "Click", one for each device', note.querySelector('.tap') && note.querySelector('.click'));
  click('button', note); welcome.show(); eq('gone for good', [note.hidden, localStorage.getItem('bodymap.hint')], [true, '1']);

  report(bad);
  return 'sheet, key, help, skip links and first visit work';
}
