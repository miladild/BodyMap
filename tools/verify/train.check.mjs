// The real app with the real list of movements and their pages on an element tree made from src/index.html (fake-tree.mjs). First what an exercise does
// to the figure (part states, peel level, what ends it), then the panels as a reader uses them. Shows that it works, not how it looks.
import { read, need, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'train';
// keeps the real src/train and notes what goes in and out of it
const SPY = `import { initTrain as real } from './train/index'; export function initTrain(api, hooks) { const ui = real(api, hooks), t = globalThis.__t = { api, hooks, ended: 0 }, { ended, cardGuide } = ui; ui.ended = () => { t.ended++; ended(); }; ui.cardGuide = (p, acts) => { t.card = p.k; cardGuide(p, acts); }; return ui; }`;

export async function run() {
  const json = (f) => JSON.parse(read('src/info', f)), exercises = json('exercises.json'), lineTexts = json('lines-training.json'), muscles = { ...json('muscles-upper.json'), ...json('muscles-trunk.json'), ...json('muscles-lower.json') };
  let ui; const { app, page, settle } = await startApp({ stub: { './train': SPY, './nav': null, './movement/panel': null }, setup: (p, gl) => { ui = useTree(p, gl, read('src/index.html')); } });
  const { S } = app, { api } = globalThis.__t, { $, all, click, type, key, document } = ui, bad = [], problem = (what, m) => { bad.push(`${what}: ${m}`); };
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) problem(what, `${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  const step = (what, f) => { try { f(); } catch (e) { problem(what, e.stack.split('\n').slice(0, 3).join(' ')); } }; // go on, so that one run shows everything
  const muscleParts = api.parts().filter((p) => p.grp === 'm'), byName = Object.fromEntries(exercises.map((e) => [e.name, e])), names = (ks) => ks.map(api.nameOf);
  const states = (k) => [...new Set(muscleParts.filter((p) => p.k === k).map((p) => p._st))].join('/');
  const show = (n) => { need(byName[n], `exercises.json has no "${n}" any more; choose another example in tools/verify/train.check.mjs`); api.setTrain({ primary: new Set(byName[n].primary), secondary: new Set(byName[n].secondary) }); };
  const escape = () => { document.activeElement.blur(); key('Escape'); };
  /** Text that comes from a missing value. */
  const clean = (what, e) => { const m = /undefined|NaN|\[object |\bnull\b/.exec(e.textContent); if (m) problem(what, `shows "${e.textContent.slice(Math.max(0, m.index - 30), m.index + 30)}"`); };

  /** What the shaders read has to say the same as the state of each part: ghosted, drawn, and how strongly it glows. Only after everything has settled. */
  const sameBytes = (what) => {
    const d = app.state, wrong = [];
    for (const p of api.parts()) {
      const o = p.gid * 4, ghost = p._st !== 'solid', drawn = p._st !== 'hidden' && p._st !== 'rhidden', role = p.grp === 'm' && S.train && [S.train.primary, S.train.secondary, S.train.both].some((k) => k?.has(p.k));
      if (d[o + 1] !== (ghost ? 255 : 0) || d[o + 2] !== (drawn ? 255 : 0)) wrong.push(`${p.n} is ${p._st}, but the texture says ghost ${d[o + 1]}, visible ${d[o + 2]}`);
      if (S.train && (d[o] > 0) !== !!role) wrong.push(`${p.n}: glow ${d[o]}`);
    }
    if (wrong.length) problem(what, `${wrong.length} parts: ${wrong.slice(0, 3).join('; ')}`);
  };
  sameBytes('state texture at the start');

  /* ---- on the figure ---- */
  step('figure', () => {
    eq('at the start: no exercise, the map of all lines', [S.peel, S.train, S.sel.length, S.primary], [0, null, 11, null]); api.selectLine('SPL');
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

  // meshes of a worked muscle that are not among the named parts
  const MESH = { front: 'clavicular', side: 'acromial', rear: 'spinal' }, mesh = (q) => { const [k, w] = q.split('.'); return k === 'deltoid' ? MESH[w] : { trapezius: { upper: 'descending', middle: 'transverse', lower: 'ascending' }, pecMajor: { upper: 'clavicular', middle: 'sternocostal', lower: 'abdominal' } }[k][w]; };
  const resting = (e, k) => { const mine = (e.parts ?? []).filter((q) => q.startsWith(k + '.')); return mine.length ? muscleParts.filter((p) => p.k === k && !mine.some((q) => p.n.includes(`(${mesh(q)} part)`))) : []; };
  step('parts of a muscle', () => {
    const before = states('deltoid'); api.setTrain({ primary: new Set(['deltoid']), secondary: new Set(), parts: new Set(['deltoid.side']) });
    const lit = (p) => p._st === 'solid'; eq('only the side part is solid', [...new Set(muscleParts.filter((p) => p.k === 'deltoid' && lit(p)).map((p) => p.n))], ['Deltoid (acromial part)']);
    eq('the rest is faint', [...new Set(muscleParts.filter((p) => p.k === 'deltoid' && !lit(p)).map((p) => p._st))], ['ghost']); api.setTrain(null); eq('afterwards the whole muscle is as before', states('deltoid'), before);
  });

  for (const [what, t] of [['one part of a muscle', { primary: ['deltoid'], secondary: ['pecMajor'], parts: ['deltoid.side'] }], ['two exercises', { primary: ['triceps'], secondary: ['lat'], both: ['pecMajor'], parts: [] }], ['a deep muscle', { primary: ['psoas'], secondary: [], parts: [] }]]) {
    api.setTrain(Object.fromEntries(Object.entries(t).map(([k, v]) => [k, new Set(v)]))); await settle(); sameBytes(`state texture, ${what}`);
    if (t.both) eq('compared muscles are coloured as a whole', ['triceps', 'lat', 'pecMajor'].map((k) => app.state[muscleParts.find((p) => p.k === k).gid * 4]), [200, 200, 200]);
    if (t.parts[0]) eq('glow of the working and the resting parts', ['acromial', 'clavicular', 'spinal'].map((w) => app.state[muscleParts.find((p) => p.n === `Deltoid (${w} part)`).gid * 4]), [255, 90, 90]);
  }
  app.setPeel(3); S.ghostRemoved = false; app.applyAll(); await settle(); sameBytes('state texture, removed layers hidden'); S.ghostRemoved = true; api.setTrain(null); app.setPeel(0); app.applyAll(); await settle(); sameBytes('state texture afterwards');

  /* ---- the list and one exercise ---- */
  const rows = () => all('#tr-list [data-ex]'), rowOf = (id) => $(`#tr-list [data-ex="${id}"]`), open = (e) => { if (!$('#tab-move').hidden) click('#mv-body .tnav button'); return click(rowOf(e.id)); };
  const heads = () => all('#tr-list .mreg button'), shut = () => heads().filter((b) => b.getAttribute('aria-expanded') !== 'true').length, shown = () => rows().filter((b) => !b.closest('[hidden]')), kinds = (p) => exercises.filter((e) => e.pattern === p).length;
  step('kinds of movement open and close', () => {
    click('#t-train'); const n = new Set(exercises.map((e) => e.pattern)).size; eq('all closed at first', [heads().length, shut()], [n, n]);
    const e = byName['Bench press']; globalThis.__t.hooks.page(e); click('#mv-body .tnav button'); eq('back from a movement found elsewhere: its kind is open, its row has the focus', [n - shut(), document.activeElement.dataset.ex, localStorage.getItem('bodymap.movements.open')], [1, e.id, null]);
    click(heads()[0]); eq('opened by hand it is kept', [n - shut(), JSON.parse(localStorage.getItem('bodymap.movements.open'))], [2, ['Squat']]);
    click('.trainbar .x'); click(rowOf('back-squat')); click('#mv-body .tnav button'); eq('from an open kind nothing else closes', n - shut(), 2); click('.trainbar .x');
    click('#tr-list .mvall'); eq('all open', [shut(), shown().length, $('#tr-list .mvall').textContent], [0, exercises.length, 'Close all kinds']);
  });
  step('Train tab', () => {
    click('#t-train'); eq('visible tab', all('[role=tabpanel]').filter((p) => !p.hidden).map((p) => p.id), ['tab-train']);
    eq('listed exercises', rows().map((b) => b.dataset.ex).sort(), exercises.map((e) => e.id).sort()); need($('#tr-count').textContent.includes(String(exercises.length)), `the count says "${$('#tr-count').textContent}"`); eq('Clear without an exercise', $('#tr-clear').disabled, true); clean('list', $('#tab-train'));
  });
  for (const e of exercises) step(`exercise ${e.id}`, () => {
    open(e); const d = $('#mv-body'), text = d.textContent;
    eq(`${e.id}: detail, list and bar visible`, [!d.closest('[hidden]'), !$('#tab-train').hidden, !$('.trainbar').hidden], [true, false, true]); eq(`${e.id}: title`, $('h2', d).textContent, e.name); if (document.activeElement !== $('h2', d)) problem(e.id, 'the title does not get the focus');
    for (const t of [...e.how, e.feel, e.avoid, ...names([...e.primary, ...e.secondary])]) if (!text.includes(t)) problem(e.id, `"${t.slice(0, 50)}" is not shown`); clean(e.id, d); clean(e.id, $('.trainbar'));
    if (!S.train) return problem(e.id, 'is not on the figure'); eq(`${e.id}: muscles on the figure`, [[...S.train.primary], [...S.train.secondary]], [e.primary, e.secondary]);
    for (const k of e.primary) if (states(k) !== (resting(e, k).length ? 'ghost/solid' : 'solid') && states(k) !== (resting(e, k).length ? 'solid/ghost' : 'solid')) problem(e.id, `${k} is ${states(k)} on the figure`);
    for (const k of [...e.primary, ...e.secondary]) {
      eq(`${e.id}: faint parts of ${k}`, resting(e, k).filter((p) => p._st === 'solid').map((p) => p.n), []);
      const words = (e.parts ?? []).filter((q) => q.startsWith(k + '.')).map((q) => q.split('.')[1]);
      if (words.length && !text.includes(`(${words.join(', ')})`)) problem(e.id, `the parts of ${k} are not named`);
    }
    eq(`${e.id}: marked in the list`, rows().filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.ex), [e.id]);
  });
  step('back, clear and Escape', () => {
    const e = byName['Barbell back squat']; open(e); click('#mv-body .tnav button'); eq('back: list and page visible', [!$('#tab-train').hidden, !$('#tab-move').hidden], [true, false]); eq('back: focus', document.activeElement.dataset.ex, e.id); eq('back: still on the figure', !!S.train, true);
    click('#tr-clear'); eq('Clear', [S.train, $('.trainbar').hidden, $('#tr-clear').disabled, rows().some((b) => b.getAttribute('aria-pressed') === 'true')], [null, true, true, false]);
    open(e); key('Escape'); eq('Escape', [S.train, $('.trainbar').hidden], [null, true]); click('#mv-body .play'); eq('Show on figure', !!S.train, true); click('.trainbar .x'); eq('the × of the bar', [S.train, $('.trainbar').hidden], [null, true]);
    click('#mv-body .play'); click(all('#mv-body .mvrole button').find((b) => b.textContent === api.nameOf(e.primary[0]))); eq('a muscle of the exercise opens its card', [$('#card').classList.contains('on'), globalThis.__t.card], [true, e.primary[0]]);
    key('Escape'); eq('Escape closes the card first', [$('#card').classList.contains('on'), !!S.train], [false, true]); key('Escape'); eq('and then the exercise', S.train, null); click('#mv-body .tnav button');
  });
  step('search and filters', () => {
    type('#tr-find', 'xyzzy'); eq('no match: rows', rows().length, 0); if (!/no exercise matches/i.test($('#tr-count').textContent)) problem('no match', `says "${$('#tr-count').textContent}"`);
    type('#tr-find', 'gastrocnemeus'); if (!rows().length || !/no exact match/i.test($('#tr-count').textContent)) problem('misspelt muscle', `${rows().length} rows, says "${$('#tr-count').textContent}"`);
    type('#tr-find', 'glutes'); if (!rows().length || !rows().every((b) => { const x = exercises.find((q) => q.id === b.dataset.ex); return /glute/i.test(x.name) || [...x.primary, ...x.secondary].some((k) => k.startsWith('glute')); })) problem('search "glutes"', 'finds nothing or something without a glute muscle');
    type('#tr-find', ''); type('#tr-pat', 'Hinge', 'change'); eq('filter Hinge', rows().map((b) => b.dataset.ex).sort(), exercises.filter((e) => e.pattern === 'Hinge').map((e) => e.id).sort());
    type('#tr-eq', 'Barbell', 'change'); eq('and Barbell', rows().map((b) => b.dataset.ex).sort(), exercises.filter((e) => e.pattern === 'Hinge' && e.equipment.includes('Barbell')).map((e) => e.id).sort());
    const chips = () => all('.tapplied button').map((b) => b.textContent); eq('the filters are named', [chips(), $('.tapplied').hidden, $('#tr-count').textContent.startsWith(`${rows().length} of ${exercises.length} `)], [['Hinge ×', 'Barbell ×', 'Clear filters'], false, true]);
    eq('the heading names the equipment', $('#tr-list .mreg').textContent, `Hinge ${rows().length} of ${kinds('Hinge')} · Barbell`);
    click('.tapplied button'); eq('one comes off, its field gets the focus', [$('#tr-pat').value, $('#tr-eq').value, chips(), document.activeElement.id], ['', 'Barbell', ['Barbell ×'], 'tr-pat']);
    type('#tr-pat', 'Carry', 'change'); type('#tr-eq', 'Machine', 'change'); eq('nothing left', [rows().length, $('#tr-count').textContent], [0, 'No exercise matches. Remove a filter.']);
    click(all('.tapplied button')[2]); eq('both come off', [$('#tr-pat').value, $('#tr-eq').value, $('.tapplied').hidden, rows().length], ['', '', true, exercises.length]);
    click('#tr-list .mvall'); type('#tr-pat', 'Pull', 'change'); eq('a chosen kind is open', [shown().length, shut()], [kinds('Pull'), 0]); type('#tr-pat', '', 'change'); eq('and closed as before without it', shown().length, 0); click('#tr-list .mvall');
  });

  /* ---- guide in the muscle card ---- */
  let guides = 0; const GUIDE = ['How to train it', 'About it'], fascia = (k) => muscleParts.every((p) => p.k !== k || p.d === 1), trained = (k) => !!muscles[k]?.train || exercises.some((e) => [...e.primary, ...e.secondary].includes(k) && e.pattern !== 'Mobility');
  for (const k of new Set(muscleParts.map((p) => p.k))) step(`guide ${k}`, () => {
    api.openCard(muscleParts.find((p) => p.k === k)); const b = all('#card .acts button').find((x) => GUIDE.includes(x.textContent)), g = document.querySelector('#card-guide'), used = exercises.some((e) => [...e.primary, ...e.secondary].includes(k));
    if (!b) { if (muscles[k] || used) problem(`guide ${k}`, 'the card has no Guide button'); return; }
    eq(`guide ${k}: its button`, b.textContent, GUIDE[+(fascia(k) || !trained(k))]);
    if (g.hidden) click(b); eq(`guide ${k}: open`, [g.hidden, b.getAttribute('aria-expanded')], [false, 'true']); clean(`guide ${k}`, g); guides++;
    const m = muscles[k]; if (m) for (const t of [m.origin, m.insertion, m.nerve, ...m.actions, m.daily, m.feel, m.train, m.stretch, m.fascia]) if (t && !g.textContent.includes(t)) problem(`guide ${k}`, `"${t.slice(0, 50)}" is not shown`);
  });
  step('from the guide to an exercise', () => {
    api.openCard(muscleParts.find((p) => p.k === 'gluteMax')); const b = all('#card-guide .tbtns button').find((x) => !x.classList.contains('more')); need(b, 'the guide for gluteMax offers no exercise'); click(b);
    eq('card closed, exercise open', [$('#card').classList.contains('on'), $('#tab-move').hidden], [false, false]); if (!b.textContent.startsWith($('#mv-body h2').textContent)) problem('from the guide', `"${b.textContent}" opened "${$('#mv-body h2').textContent}"`);
    api.openCard(muscleParts.find((p) => p.k === 'gluteMax')); const more = document.querySelector('#card-guide .more'); if (more) { click(more); eq('all exercises for a muscle', [$('#tab-train').hidden, $('#tr-find').value, rows().length > 0], [false, api.nameOf('gluteMax'), true]); type('#tr-find', ''); }
    const bone = api.parts().find((p) => p.grp === 'b'); api.openCard(bone); eq('a bone has no guide', [$('#card-guide').hidden, all('#card .acts button').some((x) => GUIDE.includes(x.textContent))], [true, false]); click('#card .x');
  });

  /* ---- under the line detail ---- */
  for (const id of Object.keys(lineTexts)) step(`line ${id}`, () => {
    api.setTrain(null); click('#t-lines'); click(`#lines [data-id="${id}"] .pick`); const s = $('#detail .ltrain'), t = lineTexts[id]; clean(`line ${id}`, $('#detail'));
    if (!s.textContent.includes('Training this line')) problem(`line ${id}`, 'no heading "Training this line"'); for (const x of [t.idea, t.evidence]) if (!s.textContent.includes(x)) problem(`line ${id}`, `"${x.slice(0, 50)}" is not shown`);
    const buttons = all('button', s), wanted = [...t.load, ...t.lengthen].map((x) => exercises.find((e) => e.id === x)?.name); eq(`line ${id}: exercises`, buttons.map((b) => b.textContent), wanted);
    if (buttons[0]) { click(buttons[0]); eq(`line ${id}: opens the exercise`, [$('#mv-body h2').textContent, $('#tab-move').hidden, !!S.train], [wanted[0], false, true]); }
  });
  step('from an exercise to a line', () => { open(byName['Bench press']); click('#mv-body .mvall'); const id = S.train.chain.focus; click('#mv-body .mvline'); eq('line of the exercise', [S.primary, S.train, $('#tab-lines').hidden], [id, null, false]); });

  try { await settle(1500); } catch (e) { problem('drawing afterwards', e.message); } // timers and frames that were started above
  report([...new Set(bad)]);
  return `${exercises.length} exercises, ${guides} muscle guides and ${Object.keys(lineTexts).length} lines open with their full text and light up the right muscles; search, filters, back and Escape work`;
}
