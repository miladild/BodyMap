// The movement search and the page of a movement as a reader uses them: the real app, the list and the search on an element tree made from src/index.html.
// Shows that the flow works and says the right things, not how it looks.
import { bundle, read, need, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'movement-ui';

export async function run() {
  const exercises = JSON.parse(read('src/info/exercises.json')), lines = JSON.parse(read('src/content.json')).LINES;
  let ui; const { app, settle } = await startApp({ stub: { './train': null, './nav': null, './movement/panel': null }, setup: (p, gl) => { ui = useTree(p, gl, read('src/index.html')); } });
  const { S } = app, { $, all, click, type, key, document } = ui, bad = [];
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  const step = (what, f) => { try { f(); } catch (e) { bad.push(`${what}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } };
  // a movement the atlas says it does not have, taken from the data: exercises are added over time
  const { searchMovements, jointActions } = await bundle(`export { searchMovements } from './movement/search'; export { jointActions } from './movement/actions';`), aliases = JSON.parse(read('src/movement/aliases.json'));
  const absent = Object.keys(aliases.missing).find((x) => !searchMovements(x, exercises, aliases, (k) => k).length); need(absent, 'no missing movement left in aliases.json to try');
  await settle(100);
  const q = () => $('#mv-q'), list = () => $('#mv-list'), options = () => all('.msopt', list()), title = () => $('#mv-body h2').textContent;
  const search = (text) => { q().focus(); type('#mv-q', text); }, enter = (text) => { search(text); key('Enter', q()); };
  const clean = (what, e) => { const m = /undefined|NaN|\[object |\bnull\b/.exec(e.textContent); if (m) bad.push(`${what}: shows "${e.textContent.slice(Math.max(0, m.index - 30), m.index + 30)}"`); };

  step('suggestions and keyboard', () => {
    key('/', document.body); eq('"/" goes to the search field', document.activeElement === q(), true);
    eq('an example of every kind for an empty field', [list().hidden, all('.msgrp', list()).map((g) => g.textContent), options().map((o) => all('small', o)[0].textContent)], [false, ['Examples'], ['movement', 'muscle', 'nerve', 'root level', 'fascial line', 'fascia', 'bone']]);
    search('chest press'); eq('expanded', q().getAttribute('aria-expanded'), 'true'); need(options()[0].textContent.startsWith('Bench press'), `first suggestion "${options()[0].textContent}"`);
    key('ArrowDown', q()); key('ArrowDown', q()); key('ArrowUp', q()); eq('arrows', [q().getAttribute('aria-activedescendant'), options().map((o) => o.getAttribute('aria-selected')).indexOf('true')], ['mv-opt-0', 0]);
    key('ArrowUp', q()); eq('up from the first goes to the last', q().getAttribute('aria-activedescendant'), 'mv-opt-' + (options().length - 1)); key('ArrowDown', q());
    key('Enter', q()); eq('Enter', [list().hidden, $('#tab-move').hidden, $('#t-train').getAttribute('aria-selected'), title(), q().value], [true, false, 'true', 'Bench press', '']);
  });
  step('result', () => {
    eq('on the figure', [S.train && [...S.train.primary], S.train?.chain?.focus, S.train?.chain?.step, $('.trainbar').hidden], [['pecMajor'], 'SFAL', -1, false]);
    const c = S.train.chain, l = lines.find((x) => x.id === c.focus); eq('one mark per station', c.marks.length, l.st.length); eq('marks', [c.marks[0], c.marks.includes('passes')], ['main', true]);
    const t = $('#mv-body').textContent, e = exercises.find((x) => x.id === 'bench-press');
    for (const s of [...e.how, e.feel, e.avoid, l.name, l.evText, 'Pectoralis', 'Anatomy Trains', 'does not prove force', 'best match for “chest press”', 'Push-up', 'lies on the Deep Back Arm Line', 'clavicle']) need(t.includes(s), `the result does not show "${s.slice(0, 60)}"`);
    eq('touching muscles', all('#mv-body .mvtouch > li').map((x) => all('button', x).map((b) => b.dataset.k)), [['pecMajor', 'deltoid'], ['triceps', 'deltoid']]);
    eq('no button for what is on the figure already', $('#mv-body .play').hidden, true);
    eq('a station for each of the line', all('#mv-body .mvchain > li').length, l.st.length); clean('result', $('#mv-body'));
  });
  step('the first things first, the rest in sections', () => {
    const heads = () => all('#mv-body .fold .mreg button'), names = () => heads().map((b) => $('.fname', b).textContent), open = () => heads().filter((b) => b.getAttribute('aria-expanded') === 'true').map((b) => $('.fname', b).textContent), t = $('#mv-body').textContent, e = exercises.find((x) => x.id === 'bench-press');
    const order = ['How to do it', e.how[0], 'Where to feel it', 'Common mistake', 'Muscles that work', 'What moves', 'Along the fascial lines', 'Muscles that touch', 'Nerves at work', 'Related studies'].map((s) => t.indexOf(s)); need(order.every((x, i) => x > (order[i - 1] ?? -1)), `the order of the page: ${order}`);
    eq('closed at first', [names(), open()], [['What moves', 'Along the fascial lines', 'Muscles that touch', 'Nerves at work', 'Related studies'], []]); need(heads().every((b) => /\d/.test(b.textContent)), 'a closed section does not say how much is in it');
    for (const x of all('#mv-body .thow, #mv-body .mvrole')) need(!x.closest('[hidden]'), 'how to do it or its muscles are folded away');
    need(t.includes('Push · Intermediate ·'), `the level is missing: "${$('#mv-body .tm').textContent}"`);
    click(heads()[1]); eq('one opens', open(), ['Along the fascial lines']); enter('squat'); eq('and stays open for the next movement', open(), ['Along the fascial lines']); enter('chest press');
    click($('#mv-body .mvall')); eq('all open', open().length, 5);
  });
  step('what moves, and lighting what touches', () => {
    const lit = () => S.hot.size, pointer = (e, t) => e.dispatchEvent(ui.fakeEvent(t));
    const moves = all('#mv-body .mvjoints > li'); eq('one row per joint action', moves.length, jointActions('bench-press').length);
    for (const j of jointActions('bench-press')) { const li = moves.find((m) => m.textContent.includes(j.action)); need(li?.textContent.includes(j.joint), `no joint row shows "${j.joint} ${j.action}"`); eq('its muscles', all('button', li).map((b) => b.dataset.k), j.muscles); }
    need(moves[0].textContent.includes('Shoulder'), 'the bench press does not start with what its main muscle moves');
    const row = all('#mv-body .mvtouch > li')[0], [a, b] = all('button', row);
    eq('nothing lit at first', lit(), 0); pointer(b, 'pointermove'); const pair = lit(); need(pair > 0, 'hovering a touching pair lights nothing'); pointer(row, 'pointerleave'); eq('and leaving it', lit(), 0);
    a.focus(); need(lit() >= pair, 'focusing the muscle of a row does not light it with its partners'); $('#mv-body h2').focus(); eq('and leaving it by keyboard', lit(), 0);
    pointer(document, 'pointerdown'); a.focus(); eq('focus moved by a click or tap lights nothing', lit(), 0); $('#mv-body h2').focus(); pointer(document, 'keydown');
  });
  step('deep and named muscles, and the role on the card', () => {
    const parts = () => [...app.rows().values()].flatMap((r) => r.parts), sd = app.state;
    const solid = () => new Set(parts().filter((p) => sd[p.gid * 4 + 2] && !sd[p.gid * 4 + 1]).map((p) => p.gid)), lit = () => parts().filter((p) => S.hot.has(p.gid)).map((p) => p.n);
    const chip = (where, k, text) => { const b = all(`#mv-body ${where} button`).find((x) => x.dataset.k === k && x.textContent.includes(text)); need(b, `no "${text}" chip of ${k} in ${where}`); return b; };
    const hover = (b) => b.dispatchEvent(ui.fakeEvent('pointermove')), leave = (b) => b.closest('.mvrole, li').dispatchEvent(ui.fakeEvent('pointerleave'));
    enter('seated row');
    const before = solid(), rh = chip('.mvrole', 'rhomboids', ''); hover(rh);
    const faded = parts().filter((p) => before.has(p.gid) && !solid().has(p.gid)); need(lit().length && faded.some((p) => p.k === 'trapezius'), `hovering the rhomboids does not fade the trapezius: ${faded.map((p) => p.n)}`);
    eq('the rhomboids stay solid', parts().filter((p) => S.hot.has(p.gid) && !solid().has(p.gid)).length, 0); leave(rh); eq('and all is back', [...solid()].sort(), [...before].sort());
    for (const where of ['.mvrole', '.mvjoints', '.mvtouch']) { const b = chip(where, 'deltoid', '(rear)'); hover(b); const d = lit().filter((n) => n.startsWith('Deltoid')); need(d.length && d.every((n) => n.includes('(spinal part)')), `${where}: "Deltoid (rear)" lights ${lit()}`); leave(b); }
    click(chip('.mvrole', 'rhomboids', '')); eq('role on the card', [$('#card .role').hidden, $('#card .role').textContent], [false, 'Seated cable row: main']); click('#card .x');
    enter('seated row vs push up'); click(chip('.mvcmp', 'rhomboids', '')); const role = $('#card .role').textContent;
    need(role.startsWith('A only. A, Seated cable row: main. B, Push-up: not listed'), `role of a comparison "${role}"`); click('#card .x'); enter('Bench press');
  });
  step('long lists', () => {
    const all_ = () => $('#mv-body .mvtouch + .mvall'); need(exercises.some((e) => { enter(e.name); return document.querySelector('#mv-body .mvtouch + .mvall'); }), 'no exercise folds its touching muscles'); const rows = () => all('#mv-body .mvtouch > li'), shown = () => rows().filter((r) => !r.hidden).length;
    const b = all_(); need(rows().length > shown(), 'nothing is folded away'); click(b); eq('Show all', [shown(), b.hidden, all('#mv-body .mvtouch button').filter((x) => x.hidden).length], [rows().length, true, 0]); enter('Bench press');
  });
  step('walking the chain', () => {
    const walk = () => $('.trainbar .walk'), at = () => S.train.chain.step, on = () => all('#mv-body .mvchain > li').findIndex((x) => x.classList.contains('on'));
    eq('no step buttons on the figure before walking', walk().hidden, true);
    click('#mv-body .mvwalk button'); eq('starts at the first worked station', [at(), on(), walk().hidden], [0, 0, false]);
    click(all('button', walk())[1]); eq('next on the figure', [at(), on()], [1, 1]); click(all('#mv-body .mvwalk button')[1]); eq('previous in the result', at(), 0);
    click(all('#mv-body .mvwalk button')[1]); eq('stops at the first station', at(), 0); click(all('#mv-body .mvst')[3]); eq('a station of the list', [at(), on()], [3, 3]);
    need($('#caption').textContent.length > 10, 'no caption for the station'); clean('caption', $('#caption'));
  });
  step('muscle card and back', () => {
    const b = all('#mv-body .mvms button').find((x) => x.dataset.k === 'pecMajor'); click(b); eq('card open, exercise kept', [$('#card').classList.contains('on'), !!S.train.chain, !!S.mus], [true, true, true]);
    click('#card .x'); eq('closed', [$('#card').classList.contains('on'), S.mus, document.activeElement === b, $('#tab-move').hidden], [false, null, true, false]);
  });
  step('Escape', () => {
    search('squat'); key('Escape', q()); eq('first closes the list', [list().hidden, q().value, !!S.train], [true, 'squat', true]); key('Escape', q()); eq('then empties the field', [q().value, !!S.train], ['', true]);
    q().blur(); key('Escape', document.body); eq('then ends the highlight', [S.train, $('.trainbar .walk').hidden], [null, true]);
    click('#mv-body .play'); eq('and Show on figure brings the lines back', S.train?.chain?.focus, 'SFAL');
  });
  step('another line ends it', () => {
    click(all('#mv-body .mvwalk button')[0]); click('#mv-body .mvline'); eq('open this line', [S.primary, S.train, $('#tab-lines').hidden, $('.trainbar .walk').hidden], ['SFAL', null, false, true]);
    click('#t-train'); eq('Movements opens it again', $('#tab-move').hidden, false); click(all('#mv-body .mvwalk button')[0]); eq('walking lights it again', [!!S.train?.chain, S.train?.chain?.step >= 0], [true, true]);
  });
  step('not in the atlas', () => {
    search(absent); need(/not in the atlas/.test(list().textContent), 'the suggestions do not say that it is missing'); eq('closest offered', options().length > 0, true);
    key('Enter', q()); need(title().includes('not in the atlas'), `title "${title()}"`); eq('nothing on the figure', [S.train, $('.trainbar').hidden], [null, true]); clean('missing', $('#mv-body'));
    click(all('#mv-body .tbtns button')[0]); eq('a closest one', [title(), !!S.train], [exercises.find((e) => e.id === aliases.missing[absent].closest[0]).name, true]);
    enter('xyzzy'); need(title().includes('Nothing matches'), `title "${title()}"`); clean('nothing', $('#mv-body'));
  });
  step('examples in the empty search', () => { for (const [text, want] of [['chest press', 'Bench press']]) { $('#mv-q').focus(); type('#mv-q', ''); click(all('#mv-list .msopt').find((o) => o.textContent.startsWith(text))); eq(`example ${text}`, title(), want); } });
  step('compare two movements', () => {
    const ex = (id) => exercises.find((x) => x.id === id), a = ex('bench-press'), b = ex('push-up'), bar = () => $('.cmpbar'), both = () => [...S.train.both];
    const all_ = (e) => [...e.primary, ...e.secondary], shared = all_(a).filter((k) => all_(b).includes(k));
    enter('bench press'); click('#mv-body .cmpopen'); eq('the second field gets the focus', document.activeElement === $('#mv-cmp-q'), true);
    need(all('#mv-cmp-list .msopt').length > 0, 'nothing suggested for an empty second field');
    type('#mv-cmp-q', 'push up'); key('ArrowDown', $('#mv-cmp-q')); eq('the arrows move in the second list', $('#mv-cmp-q').getAttribute('aria-activedescendant'), 'mv-cmp-opt-0');
    key('Escape', $('#mv-cmp-q')); key('Escape', $('#mv-cmp-q')); key('Escape', $('#mv-cmp-q')); eq('Escape closes list, text, then box; the figure stays', [$('#mv-body .mvpick').hidden, document.activeElement === $('#mv-body .cmpopen'), !!S.train], [true, true, true]);
    click('#mv-body .cmpopen'); type('#mv-cmp-q', 'push up'); key('Enter', $('#mv-cmp-q'));
    eq('title', title(), `${a.name} vs ${b.name}`); eq('both on the figure', both().sort(), shared.sort()); eq('only A, only B', [[...S.train.primary].sort(), [...S.train.secondary].sort()], [all_(a).filter((k) => !shared.includes(k)).sort(), all_(b).filter((k) => !shared.includes(k)).sort()]);
    eq('its own legend, not the exercise bar', [bar().hidden, $('.trainbar').hidden, S.train.chain, $('#mv-body .play').hidden], [false, true, undefined, true]);
    const t = $('#mv-body').textContent; for (const s of ['does not measure', 'Joint actions that differ', 'Fascial lines', 'Both']) need(t.includes(s), `the comparison does not show "${s}"`); clean('comparison', $('#mv-body'));
    eq('a muscle button for each', all('#mv-body .mvcmp .mvms button').length, new Set([...all_(a), ...all_(b)]).size);
    const chip = $('#mv-body .mvcmp .mvms button'); click(chip); eq('card open, comparison kept', [$('#card').classList.contains('on'), !!S.train.both], [true, true]); click('#card .x'); eq('and back', [!!S.train.both, document.activeElement === chip], [true, true]);
    click(all('#mv-body .playrow .frame').find((x) => x.textContent.startsWith('Back to'))); eq('back to one', [title(), S.train.both, bar().hidden, $('.trainbar').hidden, !!S.train.chain], [a.name, undefined, true, false, true]);
    search('bench press vs push up'); need(options()[0].textContent.startsWith(`${a.name} vs ${b.name}`), `first suggestion "${options()[0].textContent}"`); key('Enter', q()); eq('"vs" opens it', [title(), !!S.train.both], [`${a.name} vs ${b.name}`, true]);
    enter('squat vs deadlift'); clean('squat vs deadlift', $('#mv-body')); click(bar().querySelector('.x')); eq('the legend\'s × leaves it', [title(), S.train.both, bar().hidden], ['Barbell back squat', undefined, true]);
    enter('squat vs deadlift'); q().blur(); key('Escape', document.body); eq('Escape ends the highlight', [S.train, bar().hidden], [null, true]); click('#mv-body .play'); eq('Show on figure brings it back', [!!S.train?.both, bar().hidden], [true, false]);
    enter('bench press vs xyzzy'); need(title().includes('Nothing matches'), `title "${title()}"`); eq('nothing lit', [S.train, bar().hidden], [null, true]);
    enter('plank vs plank'); eq('the same twice is one exercise', [title(), S.train?.both], ['Front plank', undefined]);
  });
  step('one place for movements', () => {
    const nav = (t) => all('#mv-body .tnav button').find((b) => b.textContent.includes(t)), list = () => [$('#tab-train').hidden, $('#tr-browse').hidden], row = () => document.activeElement === $('#tr-list [data-ex="bench-press"]');
    enter('bench press'); click(nav('All movements')); eq('to the list, the figure stays', [...list(), row(), !!S.train], [false, false, true, true]);
    enter('bench press'); click(nav('Clear')); eq('Clear', [...list(), row(), S.train], [false, false, true, null]);
    enter('bench press vs push up'); eq('the field is empty after a comparison', q().value, ''); click('#t-train'); eq('the marked name opens the list', list(), [false, false]);
    enter('xyzzy'); const b = nav('All movements'); need(b, 'no way to the list when nothing matches'); b.focus(); click(b); eq('from there to the list, the focus too', [...list(), document.activeElement.closest('[hidden]')], [false, false, null]);
  });
  step('from the list and back', () => {
    click('#t-train'); if (!$('#tab-move').hidden) click('#t-train'); if ($('#tr-list .mvall').textContent.startsWith('Open')) click('#tr-list .mvall'); click('#tr-list [data-ex="bench-press"]'); eq('one page, from the list too', [$('#tab-move').hidden, title(), S.train?.chain?.focus, document.activeElement === $('#mv-body h2')], [false, 'Bench press', 'SFAL', true]);
    click('#t-train'); click('#tr-list [data-ex="back-squat"]'); click(all('#mv-body .mvlines button')[1]); const line = S.train.chain.focus; need(line !== 'SFL', 'no other line chosen'); click(all('#mv-body .tnav button')[0]); click('#tr-list [data-ex="back-squat"]'); eq('opened again it is as it was left', S.train?.chain?.focus, line);
  });
  let drawn = 0;
  for (const e of exercises) step(`exercise ${e.id}`, () => {
    enter(e.name); eq(`${e.id}: title`, title(), e.name); clean(e.id, $('#mv-body'));
    const t = $('#mv-body').textContent; for (const s of [...e.how, e.feel, e.avoid]) need(t.includes(s), `${e.id}: "${s.slice(0, 40)}" is not shown`);
    for (const k of new Set((e.parts ?? []).map((x) => x.split('.')[0]))) { const w = e.parts.filter((x) => x.startsWith(k + '.')).map((x) => x.split('.')[1]).join(', '); need(all('#mv-body .mvrole button').some((b) => b.dataset.k === k && b.textContent.endsWith(`(${w})`)), `${e.id}: ${k} does not say (${w})`); }
    if (e.parts) need(t.includes(e.partsStudied ? 'Measured in a study below: ' : 'Which part works follows general anatomy knowledge'), `${e.id}: does not say what its parts rest on`); else need(!t.includes('Which part works') && !t.includes('Measured in a study'), `${e.id}: speaks of parts it does not name`);
    const c = S.train?.chain; if (!c) return; drawn++;
    eq(`${e.id}: marks`, c.marks.length, lines.find((x) => x.id === c.focus).st.length); need(e.lines.every((id) => c.draw.includes(id)) && c.draw.includes(c.focus), `${e.id}: draws ${c.draw}`);
    for (const b of all('#mv-body .mvlines button')) click(`#mv-body .mvlines [data-l="${b.dataset.l}"]`);
  });

  try { await settle(1500); } catch (e) { bad.push('drawing afterwards: ' + e.message); }
  report([...new Set(bad)]);
  return `search, keyboard, missing movements, chain walk, muscle card and back; ${exercises.length} exercises open, ${drawn} with lines`;
}
