// The frame of the page: the focus stops beside the bar of a phone, the key says what the colours mean, and help, the two skip links and the note of a first
// visit work as a reader uses them. Only src/ui runs here, on a fake page; how it looks can only be seen in a browser.
import { bundle, read, report, styles } from './lib.mjs';
import { fakeGL, fakePage } from './fake-page.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'shell';

export async function run() {
  const bad = [], eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); }, has = (what, ok) => { if (!ok) bad.push(what); };
  const css = styles().replace(/\/\*[\s\S]*?\*\//g, ''), html = read('src/index.html');

  /* ---- the bar at the bottom of a phone is as high as its rows, and everything that keeps clear of it uses that ---- */
  const heights = [...css.matchAll(/--row:(\d+)px/g)].map((m) => +m[1]);
  eq('a row of the bar: a phone upright, the same with two rows for large text, on its side, very low', heights, [57, 46, 45, 45]);
  eq('heights of the bar', [...css.matchAll(/--places:([^;}]+)/g)].map((m) => m[1]), ['0px', 'calc(var(--rows)*var(--row) + 1px)']);
  has('what gets the focus may stop behind the bar: html needs scroll-padding with --places', /html\{scroll-padding:[^;}]*var\(--top\)[^;}]*var\(--fig\)[^;}]*var\(--places\)[^;}]*\}/.test(css));
  has('the end of the page is not clear of the bar', /body\{[^}]*padding-bottom:var\(--places\)/.test(css));
  has('the bar is not as high as --places says', /\.tabs button\{min-height:var\(--row\)/.test(css) && !/\.tabs button\{min-height:(?!44px;color)\d+px/.test(css.slice(css.indexOf('--row:57px'))));
  eq('ways to end the open key other than at the bar', [...css.matchAll(/\.stage \.key\.on\{([^}]*)\}/g)].map((m) => /bottom:([^;}]*)/.exec(m[1])?.[1]).filter((b) => b && b !== 'var(--places)' && b !== '0'), []);

  /* ---- the colours: the key and the figure use the same marks, and each stands for one thing ---- */
  const marks = [...css.matchAll(/\.col\.(\w+)\{--c:var\((--[\w-]+)\)\}/g)].map((m) => [m[1], m[2]]);
  eq('marks', marks, [['sel', '--chosen'], ['near', '--touches'], ['held', '--bone'], ['rest', '--faded']]);
  for (const [k] of [...marks, ['all']]) has(`"${k}" of the key is never shown`, new RegExp(`body:[^{}]*\\.col\\.${k}[,{]`).test(css.replace(/\n/g, '')));

  /* ---- as a reader uses it ---- */
  const page = fakePage({ gl: fakeGL() }), gl = fakeGL(), ui = useTree(page, gl, html), { $, all, click, key, document } = ui;
  globalThis.matchMedia = globalThis.window.matchMedia = (q) => ({ matches: /max-width/.test(q), media: q, addEventListener() {} });
  const U = await bundle(`export * from './ui/layout'; export * from './ui/help'; export * from './ui/about'; export * from './ui/welcome'; export * from './ui/view-controls';`);
  const root = document.documentElement, scale = () => [root.style.getPropertyValue('--ts'), root.style.getPropertyValue('--rows'), root.classList.contains('bigtext'), root.classList.contains('wraps')];
  const active = () => document.activeElement, about = $('#about'), rows = () => all('[data-more]').filter((b) => !b.hidden);
  about.showModal = () => { about.open = true; $('#about-close').focus(); }; about.close = () => { about.open = false; about.dispatchEvent(ui.fakeEvent('close')); };
  const sized = []; globalThis.ResizeObserver = class { constructor(f) { sized.push(f); } observe() {} unobserve() {} disconnect() {} };
  U.initAbout(); const help = U.initHelp(), { shutMore } = U.initLayout(), box = $('#nav-help'), more = $('#more-btn');

  eq('rows of More', rows().map((b) => b.textContent), ['My session', 'Learn', 'Help', 'About and credits']);
  eq('help is no place: outside the tablist', all('.tablist [data-open]').length, 0);
  const press = (e) => { e.focus(); e.dispatchEvent(ui.fakeEvent('click', { detail: 0 })); };
  press(more); eq('pressed with a key, More goes on in its rows', [more.getAttribute('aria-expanded'), active().textContent], ['true', 'My session']);
  for (const want of ['Learn', 'Help', 'About and credits', 'My session']) { key('ArrowDown'); eq('down', active().textContent, want); } key('ArrowUp'); eq('up', active().textContent, 'About and credits');
  eq('Escape', [shutMore(), active() === more, shutMore()], [true, true, false]);
  const fwd = $('#h-fwd'), again = $('[data-open=fwd]'); let went = 0; fwd.addEventListener('click', () => { went++; }); fwd.setAttribute('aria-disabled', 'false'); click(more);
  eq('Forward is a row of More while there is something ahead', [again.hidden, rows().length], [false, 5]); click(again); eq('and goes there', [went, more.getAttribute('aria-expanded')], [1, 'false']); fwd.setAttribute('aria-disabled', 'true'); click(more); eq('and is gone with it', again.hidden, true); click(more);
  eq('one thing on the page is called Back', all('button').filter((b) => b.textContent.trim() === 'Back').map((b) => b.id), ['h-back']);
  click(more); click('[data-open=help]'); eq('help opens', [box.hidden, active().textContent, $('#help-open').getAttribute('aria-expanded')], [false, 'Close', 'true']); key('Escape'); eq('and goes back to More', [box.hidden, active() === more], [true, true]);
  click('[data-open=about]'); eq('about opens', about.open, true); click('#about-close'); eq('and goes back to More', [about.open, active() === more], [false, true]);
  click('#help-open'); eq('Back of the phone closes the help', [help.shut(), active().id, help.shut()], [true, 'help-open', false]);
  $('#gl').focus(); key('?'); eq('"?" opens the help', box.hidden, false); key('?'); eq('and gives the focus back', [box.hidden, active().id], [true, 'gl']);
  const first = $('tbody', box), rest = $('#nav-help-rest'), wider = $('.helpmore', box); eq('five gestures first', [first.children.length, wider.getAttribute('aria-expanded'), rest.children.length > 5], [5, 'false', true]);
  click('#help-open'); click(wider); eq('the rest', wider.getAttribute('aria-expanded'), 'true'); key('Escape');
  const text = box.textContent, keyed = $('#lpop').textContent; for (const m of text.matchAll(/“([^”]+)” in the key/g)) if (m[1] !== 'Previous' && m[1] !== 'Body map') has(`the help names “${m[1]}”, which is not in the key`, keyed.includes(m[1]));

  for (const [i, id] of ['gl', 'facts'].entries()) { const a = all('a.skip')[i], e = ui.fakeEvent('click'); let kept = true; e.preventDefault = () => { kept = false; }; a.dispatchEvent(e); eq(`the link to #${id}: focus, and the address stays`, [a.getAttribute('href'), active().id, kept], ['#' + id, id, false]); }

  /* ---- the system draws the text larger (Android): measured, because no width changes ---- */
  const box0 = (top, height) => () => ({ left: 0, right: 40, top, bottom: top + height, width: 40, height }), tabs = all('#places [role=tab]'), fit = (h, tops) => { $('.probe').getBoundingClientRect = box0(0, h); tabs.forEach((b, i) => { b.getBoundingClientRect = box0(tops[i] ?? 0, tops[i] === undefined ? 0 : 44); }); sized.forEach((f) => f([])); };
  fit(100, [700, 700, 700, 700]); eq('text of its own size', scale(), ['1', '1', false, false]);
  fit(115, [700, 700, 700, 700]); eq('a little larger: the layout stays', scale(), ['1.15', '1', false, false]);
  fit(200, [700, 700, 700, 746, 500, 550]); eq('twice as large, the words in two rows; those of "More" do not count', scale(), ['2', '2', true, true]);
  fit(200, []); eq('the bar is away while the keyboard is open: its rows are kept', scale(), ['2', '2', true, true]);
  fit(100, [700, 700, 700, 700]); eq('and back', scale(), ['1', '1', false, false]);

  /* ---- the key ---- */
  const S = { peel: 0, ghostRemoved: true, labels: false, sex: 'm', spin: false }, none = () => {}, calls = [];
  const view = U.createViewControls({ S, hasViewer: true, depth: none, peel: (n) => { calls.push(n); S.peel = n; view.peeled(); }, peelBy: none, layer: none, nerves: none, ghosts: none, map: none, sex: none, names: none, side: none, spin: none, smooth: none });
  click('#layers-btn'); eq('the key opens', $('#lpop').classList.contains('on'), true); click('[data-peel="2"]'); eq('layers off: one control', [calls, all('#peel [aria-pressed=true]').map((b) => b.textContent), all('[data-depth]').length], [[2], ['1–2'], 0]);
  $('#lines').dispatchEvent(ui.fakeEvent('focusin')); eq('the focus goes to the facts: the key does not lie over it', $('#lpop').classList.contains('on'), false);

  /* ---- the note of a first visit ---- */
  const note = $('#welcome'), welcome = U.createWelcome(none), words = note.querySelector('p').textContent; welcome.show();
  eq('shown once, above the list', [note.hidden, note.parentNode === $('aside.panel')], [false, true]); has(`the note is long: ${words.length} letters`, words.length <= 110); has('the note does not say "Tap" and "Click", one for each device', note.querySelector('.tap') && note.querySelector('.click'));
  click('button', note); welcome.show(); eq('gone for good', [note.hidden, localStorage.getItem('bodymap.hint')], [true, '1']);

  report(bad);
  return 'bar, key, help, skip links and first visit work';
}
