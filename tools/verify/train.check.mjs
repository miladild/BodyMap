// The real app with the real training UI on an element tree made from src/index.html (fake-tree.mjs). First what an exercise does
// to the figure (part states, peel level, what ends it), then the panels as a reader uses them. Shows that it works, not how it looks.
import { read, need, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'train';
// keeps the real src/train and notes what goes in and out of it
const SPY = `import { initTrain as real } from './train/index'; export function initTrain(api, hooks) { const ui = real(api, hooks), t = globalThis.__t = { api, hooks, ended: 0 }, { ended, cardGuide } = ui; ui.ended = () => { t.ended++; ended(); }; ui.cardGuide = (p, acts) => { t.card = p.k; cardGuide(p, acts); }; return ui; }`;

export async function run() {
  const json = (f) => JSON.parse(read('src/info', f)), exercises = json('exercises.json'), lineTexts = json('lines-training.json'), muscles = { ...json('muscles-upper.json'), ...json('muscles-trunk.json'), ...json('muscles-lower.json') };
  let ui; const { app, page, settle } = await startApp({ stub: { './train': SPY, './nav': null }, setup: (p, gl) => { ui = useTree(p, gl, read('src/index.html')); } });
  const { S } = app, { api } = globalThis.__t, { $, all, click, type, key, document } = ui, bad = [], problem = (what, m) => { bad.push(`${what}: ${m}`); };
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) problem(what, `${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  const step = (what, f) => { try { f(); } catch (e) { problem(what, e.stack.split('\n').slice(0, 3).join(' ')); } }; // go on, so that one run shows everything
  const muscleParts = api.parts().filter((p) => p.grp === 'm'), byName = Object.fromEntries(exercises.map((e) => [e.name, e])), names = (ks) => ks.map(api.nameOf);
  const states = (k) => [...new Set(muscleParts.filter((p) => p.k === k).map((p) => p._st))].join('/');
  const show = (n) => { need(byName[n], `exercises.json has no "${n}" any more; choose another example in tools/verify/train.check.mjs`); api.setTrain({ primary: new Set(byName[n].primary), secondary: new Set(byName[n].secondary) }); };
  const escape = () => { document.activeElement.blur(); key('Escape'); };
  /** Text that comes from a missing value. */
  const clean = (what, e) => { const m = /undefined|NaN|\[object |\bnull\b/.exec(e.textContent); if (m) problem(what, `shows "${e.textContent.slice(Math.max(0, m.index - 30), m.index + 30)}"`); };

  /* ---- on the figure ---- */
  step('figure', () => {
    eq('at the start', [S.peel, S.train, S.sel], [0, null, ['SPL']]);
    show('Barbell back squat'); eq('squat: peel level', S.peel, 1); eq('squat: main muscles', ['vastLat', 'vastInt', 'gluteMax'].map(states), ['solid', 'solid', 'solid']);
    eq('squat: other solid muscles', muscleParts.filter((p) => p._st === 'solid' && !S.train.primary.has(p.k) && !S.train.secondary.has(p.k)).map((p) => p.n), []);
    eq('squat: bones', [...new Set(api.parts().filter((p) => p.grp === 'b').map((p) => p._st))], ['ghost']); eq('squat: superficial muscles that do not work', states('sartorius'), 'rghost');
    show('Band march'); eq('march: peel level', S.peel, 3); eq('march: psoas', states('psoas'), 'solid');
    app.setPeel(4); eq('peeled further by hand', states('psoas'), 'ghost'); app.setPeel(3); eq('and back', states('psoas'), 'solid');
    escape(); eq('Escape ends the exercise first', [S.train, S.sel, S.peel], [null, ['SPL'], 0]); escape(); eq('and then clears the line', S.sel, []);
  });
  step('figure and lines', () => {
    api.selectLine('DFL'); eq('deep line', [S.peel, S.autoPeeled], [2, true]); show('Push-up'); eq('push-up after the deep line', S.peel, 0); api.selectLine('SBL'); eq('a line ends the exercise', [S.train, S.sel, S.peel, S.autoPeeled], [null, ['SBL'], 0, false]);
    api.selectLine('DFL'); show('Adductor rock-back'); eq('same peel level', S.peel, 2); api.setTrain(null); eq('the line gets its level back', [S.peel, S.autoPeeled], [2, true]); api.selectLine('SFL'); eq('a superficial line after it', S.peel, 0);
  });
  step('figure and dissection', () => {
    const row = [...api.rows().values()].find((r) => r.key === 'rectusFem'); show('Leg extension'); app.isolateRow(row.id); eq('isolating ends the exercise', [S.train, S.solo.size > 0], [null, true]); show('Leg extension'); eq('an exercise ends the isolation', [!!S.train, S.solo.size], [true, 0]);
    S.hidden = new Set(muscleParts.filter((p) => p.k === 'rectusFem').map((p) => p.gid)); show('Leg extension'); eq('a hidden muscle that works comes back', states('rectusFem'), 'solid');
    S.hidden.add(muscleParts.find((p) => p.k === 'vastLat').gid); app.applyAll(); eq('hiding one side', states('vastLat').split('/').sort(), ['hidden', 'solid']); S.hidden.clear();
    app.setPeel(2); show('Leg extension'); api.setTrain(null); eq('a level chosen by hand', S.peel, 2); app.setPeel(0);
    show('Leg extension'); api.focusParts(muscleParts.filter((p) => p.k === 'vastInt')); eq('looking at a working muscle keeps the level', S.peel, 1);
    api.openCard(muscleParts.find((p) => p.k === 'vastInt')); eq('the card asks for its guide', globalThis.__t.card, 'vastInt'); click('#card .x'); api.setTrain(null); eq('src/train hears that it ended', globalThis.__t.ended > 0, true);
  });

  /* ---- the list and one exercise ---- */
  const rows = () => all('#tr-list [data-ex]'), rowOf = (id) => $(`#tr-list [data-ex="${id}"]`), open = (e) => { if (!$('#tr-detail').hidden) click('#tr-detail .tnav button'); return click(rowOf(e.id)); };
  step('Train tab', () => {
    click('#t-train'); eq('visible tab', all('[role=tabpanel]').filter((p) => !p.hidden).map((p) => p.id), ['tab-train']);
    eq('listed exercises', rows().map((b) => b.dataset.ex).sort(), exercises.map((e) => e.id).sort()); need($('#tr-count').textContent.includes(String(exercises.length)), `the count says "${$('#tr-count').textContent}"`); eq('Clear without an exercise', $('#tr-clear').disabled, true); clean('list', $('#tab-train'));
  });
  for (const e of exercises) step(`exercise ${e.id}`, () => {
    open(e); const d = $('#tr-detail'), text = d.textContent;
    eq(`${e.id}: detail, list and bar visible`, [!d.hidden, !$('#tr-browse').hidden, !$('.trainbar').hidden], [true, false, true]); eq(`${e.id}: title`, $('h2', d).textContent, e.name); if (document.activeElement !== $('h2', d)) problem(e.id, 'the title does not get the focus');
    for (const t of [...e.how, e.feel, e.avoid, ...names([...e.primary, ...e.secondary])]) if (!text.includes(t)) problem(e.id, `"${t.slice(0, 50)}" is not shown`); clean(e.id, d); clean(e.id, $('.trainbar'));
    if (!S.train) return problem(e.id, 'is not on the figure'); eq(`${e.id}: muscles on the figure`, [[...S.train.primary], [...S.train.secondary]], [e.primary, e.secondary]);
    for (const k of e.primary) if (states(k) !== 'solid') problem(e.id, `${k} is ${states(k)} on the figure`);
    eq(`${e.id}: marked in the list`, rows().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.ex), [e.id]);
  });
  step('back, clear and Escape', () => {
    const e = byName['Barbell back squat']; open(e); click('#tr-detail .tnav button'); eq('back: list and detail visible', [!$('#tr-browse').hidden, !$('#tr-detail').hidden], [true, false]); eq('back: focus', document.activeElement.dataset.ex, e.id); eq('back: still on the figure', !!S.train, true);
    click('#tr-clear'); eq('Clear', [S.train, $('.trainbar').hidden, $('#tr-clear').disabled, rows().some((b) => b.getAttribute('aria-pressed') === 'true')], [null, true, true, false]);
    open(e); key('Escape'); eq('Escape', [S.train, $('.trainbar').hidden], [null, true]); click('#tr-detail .play'); eq('Show on figure', !!S.train, true); click('.trainbar .x'); eq('the × of the bar', [S.train, $('.trainbar').hidden], [null, true]);
    click('#tr-detail .play'); click(all('#tr-detail .tbtns button').find((b) => b.textContent === api.nameOf(e.primary[0]))); eq('a muscle of the exercise opens its card', [$('#card').classList.contains('on'), globalThis.__t.card], [true, e.primary[0]]);
    key('Escape'); eq('Escape closes the card first', [$('#card').classList.contains('on'), !!S.train], [false, true]); key('Escape'); eq('and then the exercise', S.train, null); click('#tr-detail .tnav button');
  });
  step('search and filters', () => {
    type('#tr-find', 'xyzzy'); eq('no match: rows', rows().length, 0); if (!/no exercise matches/i.test($('#tr-count').textContent)) problem('no match', `says "${$('#tr-count').textContent}"`);
    type('#tr-find', 'gastrocnemeus'); if (!rows().length || !/no exact match/i.test($('#tr-count').textContent)) problem('misspelt muscle', `${rows().length} rows, says "${$('#tr-count').textContent}"`);
    type('#tr-find', 'glutes'); if (!rows().length || !rows().every((b) => { const x = exercises.find((q) => q.id === b.dataset.ex); return /glute/i.test(x.name) || [...x.primary, ...x.secondary].some((k) => k.startsWith('glute')); })) problem('search "glutes"', 'finds nothing or something without a glute muscle');
    type('#tr-find', ''); type('#tr-pat', 'Hinge', 'change'); eq('filter Hinge', rows().map((b) => b.dataset.ex).sort(), exercises.filter((e) => e.pattern === 'Hinge').map((e) => e.id).sort());
    type('#tr-eq', 'Barbell', 'change'); eq('and Barbell', rows().map((b) => b.dataset.ex).sort(), exercises.filter((e) => e.pattern === 'Hinge' && e.equipment.includes('Barbell')).map((e) => e.id).sort());
    type('#tr-pat', '', 'change'); type('#tr-eq', '', 'change'); eq('without filters', rows().length, exercises.length);
  });

  /* ---- guide in the muscle card ---- */
  let guides = 0;
  for (const k of new Set(muscleParts.map((p) => p.k))) step(`guide ${k}`, () => {
    api.openCard(muscleParts.find((p) => p.k === k)); const b = all('#card .acts button').find((x) => x.textContent === 'Guide'), g = document.querySelector('#card-guide'), used = exercises.some((e) => [...e.primary, ...e.secondary].includes(k));
    if (!b) { if (muscles[k] || used) problem(`guide ${k}`, 'the card has no Guide button'); return; }
    if (g.hidden) click(b); eq(`guide ${k}: open`, [g.hidden, b.getAttribute('aria-expanded')], [false, 'true']); clean(`guide ${k}`, g); guides++;
    const m = muscles[k]; if (m) for (const t of [m.origin, m.insertion, m.nerve, ...m.actions, m.daily, m.feel, m.train, m.stretch, m.fascia]) if (t && !g.textContent.includes(t)) problem(`guide ${k}`, `"${t.slice(0, 50)}" is not shown`);
  });
  step('from the guide to an exercise', () => {
    api.openCard(muscleParts.find((p) => p.k === 'gluteMax')); const b = all('#card-guide .tbtns button').find((x) => !x.classList.contains('more')); need(b, 'the guide for gluteMax offers no exercise'); click(b);
    eq('card closed, exercise open', [$('#card').classList.contains('on'), $('#tr-detail').hidden, $('#tab-train').hidden], [false, false, false]); if (!b.textContent.startsWith($('#tr-detail h2').textContent)) problem('from the guide', `"${b.textContent}" opened "${$('#tr-detail h2').textContent}"`);
    api.openCard(muscleParts.find((p) => p.k === 'gluteMax')); const more = document.querySelector('#card-guide .more'); if (more) { click(more); eq('all exercises for a muscle', [$('#tr-browse').hidden, $('#tr-find').value, rows().length > 0], [false, api.nameOf('gluteMax'), true]); type('#tr-find', ''); }
    const bone = api.parts().find((p) => p.grp === 'b'); api.openCard(bone); eq('a bone has no guide', [$('#card-guide').hidden, all('#card .acts button').some((x) => x.textContent === 'Guide')], [true, false]); click('#card .x');
  });

  /* ---- under the line detail ---- */
  for (const id of Object.keys(lineTexts)) step(`line ${id}`, () => {
    api.setTrain(null); click('#t-lines'); click(`#lines [data-id="${id}"] .pick`); const s = $('#detail .ltrain'), t = lineTexts[id]; clean(`line ${id}`, $('#detail'));
    if (!s.textContent.includes('Training this line')) problem(`line ${id}`, 'no heading "Training this line"'); for (const x of [t.idea, t.evidence]) if (!s.textContent.includes(x)) problem(`line ${id}`, `"${x.slice(0, 50)}" is not shown`);
    const buttons = all('button', s), wanted = [...t.load, ...t.lengthen].map((x) => exercises.find((e) => e.id === x)?.name); eq(`line ${id}: exercises`, buttons.map((b) => b.textContent), wanted);
    if (buttons[0]) { click(buttons[0]); eq(`line ${id}: opens the exercise`, [$('#tr-detail h2').textContent, $('#tab-train').hidden, !!S.train], [wanted[0], false, true]); }
  });
  step('from an exercise to a line', () => { const b = document.querySelector('#tr-detail .tline'); if (!b) return; const id = $('b', b).textContent; click(b); eq('line of the exercise', [S.primary, S.train, $('#tab-lines').hidden], [id, null, false]); });

  try { await settle(1500); } catch (e) { problem('drawing afterwards', e.message); } // timers and frames that were started above
  report([...new Set(bad)]);
  return `${exercises.length} exercises, ${guides} muscle guides and ${Object.keys(lineTexts).length} lines open with their full text and light up the right muscles; search, filters, back and Escape work`;
}
