// The Learn tab. The quiz: the right answer is always among four different choices, and no wrong answer is also right.
// The tab: a tour and a question put something on the figure, and take it away again when the tab is left.
import { bundle, need, read, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'learn';

// "Which lies deeper?": every pair the quiz may ask, upper muscle first, compared one by one with the anatomy. A pair that is not here must be checked before it is added.
const DEEPER = `extOblique: intercostals intOblique transAbd; intOblique: transAbd; pecMajor: intercostals; serratus: intercostals; scm: hyoid
  lat: serratusPost erector intercostals transAbd; rhomboids: serratusPost semispinalis erector; serratusPost: multifidus; splenius: semispinalis multifidus
  erector: multifidus; semispinalis: multifidus; levator: serratusPost; trapezius: multifidus serratusPost erector; deltoid: infraspinatus
  gluteMax: gluteMed piriformis; gluteMed: gluteMin; sartorius: adductorMagnus; semitend: semimem adductorMagnus; semimem: adductorMagnus; bicepsFem: adductorMagnus
  adductorBrevis: obtExt; adductorLongus: adductorBrevis; gracilis: semimem adductorMagnus; rectusFem: vastInt; vastLat: vastInt; vastMed: vastInt
  gastrocnemius: plantaris soleus tibPost fdl; soleus: fhl fdl tibPost; plantaris: fdl tibPost
  abductorHallucis: footIntrinsic; shortToeFlexors: footIntrinsic fdl; abductorDigMin: footIntrinsic; hypothenar: handIntrinsic
  biceps: brachialis; brachioradialis: supinator fpl; pronatorTeres: supinator brachialis; fcr: fds fdp; palmaris: fds fdp; fcu: fds fdp; fds: fdp`;

export async function run() {
  const m = await bundle(`export * from './learn/quiz'; export * from './learn/figure'; export * from './learn/progress'; export { REGION } from './dissect-data';`);
  const json = (f) => JSON.parse(read('src', f)), exercises = json('info/exercises.json'), MUS = json('content.json').MUS;
  const keys = ['upper', 'trunk', 'lower'].flatMap((f) => Object.keys(json(`info/muscles-${f}.json`)));
  const names = { name: (k) => (MUS[k] || [k])[0], region: (k) => m.REGION[k] || '' };
  let seed = 1; const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647; // the same questions every run
  const bad = new Set();
  const check = (what, q) => {
    if (!q) return void bad.add(`${what}: no question`);
    if (q.choices.length !== m.CHOICES) bad.add(`${what}: ${q.choices.length} choices`);
    if (!q.choices.includes(q.answer)) bad.add(`${what}: the answer ${q.answer} is not a choice`);
    if (new Set(q.choices).size !== q.choices.length || new Set(q.choices.map((k) => names.name(k).toLowerCase())).size !== q.choices.length) bad.add(`${what}: a choice twice (${q.choices})`);
  };

  const trained = exercises.filter((e) => e.pattern !== 'Mobility'), N = 20;
  const askedM = new Set(), askedE = new Set(), seenM = new Set(), seenE = new Set();
  for (let i = 0; i < keys.length * N; i++) {
    const q = m.muscleQuestion(keys, names, askedM, random); check('muscle', q); if (q && i < keys.length) seenM.add(q.answer);
  }
  for (let i = 0; i < trained.length * N; i++) {
    const q = m.exerciseQuestion(exercises, keys, names, askedE, random); check('exercise', q); if (!q) continue;
    if (i < trained.length) seenE.add(q.ex.id);
    if (q.ex.pattern === 'Mobility') bad.add(`${q.ex.id}: mobility work must not be asked about`);
    if (!q.ex.primary.includes(q.answer)) bad.add(`${q.ex.id}: ${q.answer} is not a main muscle`);
    const listed = [...q.ex.primary, ...q.ex.secondary].map(names.name);
    for (const k of q.choices) if (k !== q.answer && listed.includes(names.name(k))) bad.add(`${q.ex.id}: wrong answer ${k} is listed by the exercise`);
  }
  if (seenM.size !== keys.length) bad.add(`one round asked ${seenM.size} of ${keys.length} muscles`);
  if (seenE.size !== trained.length) bad.add(`one round asked ${seenE.size} of ${trained.length} exercises`);
  if (m.muscleQuestion(keys.slice(0, 3), names, new Set(), random)) bad.add('a question was made from three muscles');
  // wrong answers are plausible: of the same area or one beside it
  const beside = (a, b) => m.REGION[a] === m.REGION[b] || m.NEAR_REGIONS[m.REGION[a]].includes(m.REGION[b]);
  for (let i = 0; i < 2000; i++) for (const [what, q] of [['muscle', m.muscleQuestion(keys, names, askedM, random)], ['exercise', m.exerciseQuestion(exercises, keys, names, askedE, random)]])
    for (const k of q.choices) if (!beside(q.answer, k)) bad.add(`${what} ${q.answer}: ${k} is from far away`);
  // and wrong: not a muscle that an exercise of the same kind works together with one of this exercise's
  const works = (e) => [...e.primary, ...e.secondary];
  for (let i = 0; i < trained.length * 20; i++) { const { ex, answer, choices } = m.exerciseQuestion(exercises, keys, names, askedE, random);
    for (const k of choices) if (k !== answer && trained.some((e) => e.pattern === ex.pattern && works(e).includes(k) && works(e).some((x) => works(ex).includes(x)))) bad.add(`${ex.id}: ${k} may well work in it too`); }
  for (let i = 0; i < 200; i++) { const q = m.muscleQuestion(['temporalis', ...keys.filter((k) => /^(temporoparietalis|occipitalis|masseter|frontalis)$/.test(k))], names, new Set(), random); if (q.choices.includes('temporalis') && q.choices.includes('temporoparietalis') && /^temporo?/.test(q.answer)) bad.add('temporalis and temporoparietalis are offered together'); }
  const near = m.muscleQuestion(['fcr', ...keys], names, new Set(), () => 0, () => ['orbOculi', 'scm', 'masseter']);
  if (!['orbOculi', 'scm', 'masseter'].every((k) => near.choices.includes(k))) bad.add('the touching muscles are not offered first');
  // the next station: the one after, among other stations of the same line
  const lineData = json('content.json').LINES, askedS = new Set(), seenS = new Set(), pairs = lineData.reduce((a, l) => a + l.st.length - 1, 0);
  for (let i = 0; i < pairs; i++) {
    const q = m.stationQuestion(lineData, askedS, random); if (!q) { bad.add('no station question'); break; }
    seenS.add(`${q.line.id}:${q.at}`);
    if (q.answer !== q.at + 1 || !q.choices.includes(q.answer) || q.choices.includes(q.at) || new Set(q.choices.map((c) => q.line.st[c]?.[0])).size !== m.CHOICES) bad.add(`${q.line.id} after ${q.at}: ${q.choices}`);
  }
  if (seenS.size !== pairs) bad.add(`one round asked ${seenS.size} of ${pairs} stations`);
  // what is remembered survives, and broken or forbidden storage is no error
  const mem = new Map(), had = globalThis.localStorage, store = (v) => Object.defineProperty(globalThis, 'localStorage', { value: v, configurable: true, writable: true });
  store({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) });
  const kept = { best: 7, at: { SBL: 3 }, toured: ['LL'] }; m.saveProgress(kept);
  if (JSON.stringify(m.loadProgress()) !== JSON.stringify(kept)) bad.add('progress does not come back');
  m.clearProgress(); if (mem.size || JSON.stringify(m.loadProgress()) !== JSON.stringify(m.noProgress())) bad.add('progress is not reset');
  for (const k of ['{', 'null', '{"best":"9","at":{"SBL":-1},"toured":5}']) { store({ getItem: () => k }); if (JSON.stringify(m.loadProgress()) !== JSON.stringify(m.noProgress())) bad.add(`stored ${k} is taken over`); }
  store({ getItem() { throw new Error('forbidden'); }, setItem() { throw new Error('full'); }, removeItem() { throw new Error('forbidden'); } });
  try { m.loadProgress(); m.saveProgress(kept); m.clearProgress(); } catch (e) { bad.add(`forbidden storage: ${e.message}`); }
  store(had);

  let ui; const { app, settle } = await startApp({ stub: { './train': null, './nav': null, './movement/panel': null }, setup: (p, gl) => { ui = useTree(p, gl, read('src/index.html')); } });
  const { S } = app, { $, all, click } = ui, lines = json('content.json').LINES;
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.add(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  const step = async (what, f) => { try { await f(); } catch (e) { bad.add(`${what}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } };
  const soon = () => settle(100), button = (text, where = '#learn-body') => { const b = all(`${where} button`).find((x) => x.textContent.startsWith(text)); need(b, `no button "${text}"`); return b; };
  const hidden = () => !!document.querySelector('#tab-learn:not([hidden]) .lq-hide'), figure = () => ({ sel: [...S.sel], primary: S.primary, train: S.train, peel: S.peel });
  await settle(200);
  // which lies deeper: never both ways round, always later in the order of dissection, and some textbook pairs
  const parts = [...app.rows().values()].flatMap((r) => r.parts), fig = m.figure([...parts], 0), under = new Map(keys.map((k) => [k, fig.deeper(k)])), depth = (k) => parts.filter((p) => p.k === k).map((p) => p.depth);
  for (const [k, list] of under) for (const u of list) { if (under.get(u)?.includes(k)) bad.add(`${k} and ${u} lie deeper than each other`); if (Math.min(...depth(u)) <= Math.max(...depth(k))) bad.add(`${u} under ${k} against the dissection order`); }
  const known = new Set(DEEPER.split(/[;\n]/).flatMap((l) => { const [a, b] = l.split(':'); return b.trim().split(' ').map((u) => `${a.trim()}>${u}`); }));
  for (const at of [0, 0.5, 1]) { const f = m.figure([...parts], at); for (const k of keys) for (const u of f.deeper(k)) if (!known.has(`${k}>${u}`)) bad.add(`the quiz would say that ${u} lies deeper than ${k} (form ${at}): check it with an anatomy book, then add it here or to UNSURE in src/learn/figure.ts`); }
  const asks = [...under].filter(([, l]) => l.length).length, sure = [...under.values()].reduce((a, l) => a + l.length, 0);
  if (asks < 10) bad.add(`only ${asks} muscles have a sure deeper one`);
  for (const [a, b] of [['trapezius', 'supraspinatus'], ['gastrocnemius', 'soleus'], ['psoas', 'rectusAbd'], ['pterygoids', 'zygomaticus']]) if (under.get(b).includes(a)) bad.add(`${a} is said to lie under ${b}`);
  if (!under.get('gastrocnemius').includes('soleus')) bad.add('soleus is not found under gastrocnemius');
  const dq = m.depthQuestion(keys, (k) => under.get(k), names, new Set(), random); if (!dq || dq.choices.length !== 2 || !under.get(dq.shallow).includes(dq.answer)) bad.add('the depth question is wrong');
  click('#clear'); click('#lines [data-id="LL"] .pick'); await soon(); const before = figure();
  await step('every tour', async () => {
    for (const l of lines) {
      click('#t-learn'); click(`#learn-body [data-line="${l.id}"]`);
      for (let i = 0; i < l.st.length; i++) {
        await soon(); eq(`${l.id} station ${i + 1}`, [S.sel, S.step, $('#learn-body h2').textContent], [[l.id], i, l.st[i][0]]);
        const t = $('#learn-body').textContent; need(t.includes(l.evText) && t.includes('not settled anatomy'), `${l.id} station ${i + 1}: how sure it is does not show`); need(!/undefined|NaN|\[object /.test(t), `${l.id} station ${i + 1}: broken text`);
        if (i < l.st.length - 1) click(button('Next station'));
      }
      if (l.id === 'DFL') { click('#t-mus'); await soon(); eq('leaving the tab', figure(), before); click('#t-learn'); await soon(); eq('and coming back', [S.sel, S.step], [['DFL'], l.st.length - 1]); }
      click(button('Finish the tour')); await soon(); eq(`${l.id}: after the tour`, figure(), before);
    }
  });
  await step('from a tour to an exercise', async () => {
    click('#learn-body [data-line="DFL"]'); await soon(); const b = all('#learn-body .kv .tbtns button')[0], name = b.textContent; click(b); await soon();
    eq('the exercise', [$('#tab-move').hidden, $('#mv-body h2').textContent, S.sel, !!S.train], [false, name, before.sel, true]); click('.trainbar .x'); await soon(); eq('and cleared', figure(), before);
    click('#t-learn'); await soon(); eq('back at the station', S.sel, ['DFL']); const q = $('#mv-q'); q.focus(); ui.type('#mv-q', 'squat'); ui.key('Enter', q); await soon();
    eq('a search from the tour', [$('#tab-move').hidden, S.sel, !!S.train?.chain], [false, before.sel, true]); click('.trainbar .x'); await soon(); eq('and that cleared', figure(), before); click('#t-learn'); click(button('‹ All lines')); await soon();
  });
  await step('the line of the tour, picked from a card', async () => {
    click('#t-learn'); click('#learn-body [data-line="DFL"]'); await soon(); const pick = app.V.pick, c = document.querySelector('canvas'); app.V.pick = () => parts.find((p) => p.k === 'popliteus').gid; for (const t of ['pointerdown', 'pointerup']) c.dispatchEvent(Object.assign(ui.fakeEvent(t), { isPrimary: true, pointerType: 'mouse' })); await soon(); app.V.pick = pick; click('#card .ln[data-l="DFL"]'); await soon();
    click('#t-mus'); await soon(); eq('it stays when Learn is left', S.sel, ['DFL']); click('#t-lines'); click('#clear'); click('#lines [data-id="LL"] .pick'); await soon(); eq('and as before', figure(), before);
    click('#t-learn'); await soon(); click(button('‹ All lines')); await soon();
  });
  await step('the other questions and what is remembered', async () => {
    click('#learn-body [data-line="SBL"]'); await soon(); click(button('Next station')); click(button('Next station')); await soon(); click(button('‹ All lines'));
    need($('#learn-body [data-line="SBL"]').textContent.includes('At 3 of 11') && $('#learn-body [data-line="LL"]').textContent.includes('Toured'), 'tour places do not show');
    click('#learn-body [data-line="SBL"]'); await soon(); eq('the tour goes on where it was', S.step, 2); click(button('‹ All lines'));
    click(button('Which lies deeper')); await soon(); eq('a depth question', [all('.lchoices button').length, figure(), hidden()], [2, before, false]);
    click(all('.lchoices button')[0]); await soon(); eq('its two muscles are lit', [S.train.primary.size, S.train.secondary.size], [1, 1]); click('#t-lines'); await soon(); eq('and cleared', figure(), before); click('#t-learn'); await soon(); need(S.train, 'not lit again');
    need(!$('#learn-body [role=status]').querySelector('button'), 'a button is read out as part of the answer'); eq('both of two choices stay', all('.lchoices .rest').length, 0);
    click(button('Next question')); await soon(); eq('the next leaves the figure alone', figure(), before); click(button('‹ Leave quiz')); eq('the focus after Back', document.activeElement.dataset.quiz, 'depth');
    const chance = Math.random, first = lines.slice(0, lines.findIndex((l) => l.id === 'SBL')).reduce((a, l) => a + l.st.length - 1, 0); Math.random = () => (first + 5.5) / pairs; // a question about the line whose place was kept above
    try { click(button('What comes next')); } finally { Math.random = chance; } await soon(); eq('a station question', [all('.lchoices button').length, figure()], [4, before]); click(all('.lchoices button')[0]); click(button('Show it on the line')); await soon(); eq('on the line', [S.sel, S.step], [['SBL'], 6]); click(button('‹ All lines')); await soon();
    need(localStorage.getItem('bodymap-learn')?.includes('"SBL":2'), 'the place in the tour is not stored, or a look at a station from the quiz changed it'); click(button('Reset score')); eq('reset', [localStorage.getItem('bodymap-learn'), $('#learn-body [data-line="SBL"]').textContent.includes('At 3'), document.activeElement.dataset.quiz], [null, false, 'muscle']);
  });
  await step('the quiz', async () => {
    for (let i = 0; i < 10; i++) {
      if (i) click(button('Next question')); else click(button('Which muscle is this?')); await soon();
      const [k] = S.train.primary, name = names.name(k); eq('one muscle lit', [S.train.primary.size, hidden(), $('#card').classList.contains('on')], [1, true, false]);
      need(!$('#learn-body').textContent.includes('What it does') && $('.lnext').hidden && !$('.lres').textContent, 'the answer shows before it is given'); eq('choices', all('.lchoices button').length, 4);
      click('#t-lines'); await soon(); eq('leaving the question', figure(), before); click('#t-learn'); await soon(); eq('and coming back', [[...S.train.primary], hidden()], [[k], true]);
      click(all('.lchoices button').find((b) => (b.textContent === name) === !!(i % 2))); eq('answered', [hidden(), all('.lchoices .ok').length, all('.lchoices .no').length], [false, 1, i % 2 ? 0 : 1]);
      const parts = $('#learn-body').children, at = (s) => parts.indexOf($(`#learn-body ${s}`)), next = $('.lnext'); need(at('h2.lq') < at('.lres') && at('.lres') < at('.lnext') && at('.lnext') < at('.lchoices'), 'the result and the way on do not stand between the question and the choices'); eq('Enter goes on', [document.activeElement === next, next.hidden], [true, false]);
      const held = ui.fakeEvent('keydown', { key: 'Enter', repeat: true }); next.dispatchEvent(held); eq('but not while it is held down from the answer', held.defaultPrevented, true); eq('what was neither right nor chosen', all('.lchoices .rest').length, i % 2 ? 3 : 2);
      need($('#learn-body').textContent.includes(i % 2 ? `Right. It is ${name}.` : `Not this one. It is ${name}.`), `answer text for ${k}`);
    }
    need(['5 right of 10', 'Best round: 5 of 10', 'Round finished', 'New round'].every((s) => $('#learn-body').textContent.includes(s)), 'the score is wrong'); click(button('‹ Leave quiz')); await soon(); eq('after the quiz', figure(), before);
    click(button('Which muscle does this')); await soon(); eq('the exercise question leaves the figure alone', [figure(), hidden()], [before, false]);
    click(all('.lchoices button')[0]); click(button('Show the exercise')); await soon(); eq('its exercise', [$('#tab-move').hidden, !!S.train], [false, true]);
  });
  await step('tab keys and what is announced', async () => {
    const live = $('#live'); $('#t-train').focus(); click('#t-train'); ui.key('End'); eq('End', document.activeElement.id, 't-learn'); ui.key('Home'); eq('Home', [document.activeElement.id, $('#tab-mus').hidden], ['t-mus', false]);
    click('#t-mus'); await soon(); ui.type('#mfind', 'soleus'); await soon(); eq('not while typing', live.textContent, ''); await settle(700); eq('the count', live.textContent, '1 matching muscle listed');
    const eye = $('#mlist .eye'), side = $('#mlist .mside'); eq('labels', [eye.getAttribute('aria-label'), eye.getAttribute('aria-pressed'), side.getAttribute('aria-label')], ['Show Soleus', 'true', 'L+R: Soleus, both sides']);
    ui.type('#mfind', 'sol'); await soon(); click(eye.isConnected ? eye : $('#mlist .eye')); await soon(); need(!live.textContent.includes('matching'), 'a count is read out after something else was done');
    click('#m-all'); ui.type('#mfind', '');
    const q = $('#mv-q'); q.focus(); ui.type('#mv-q', 'squat'); await soon(); eq('suggestions wait', live.textContent, ''); await settle(700); need(/^\d+ suggestions/.test(live.textContent), 'the suggestions are not announced'); ui.type('#mv-q', 'zzzz');
    need(all('#mv-list > *').every((e) => e.getAttribute('role') === 'option' || e.getAttribute('aria-hidden') === 'true'), 'the list of suggestions holds something that is no option'); ui.type('#mv-q', ''); q.blur();
  });
  report([...bad]);
  return `${keys.length} muscles and ${trained.length} exercises, ${(keys.length + trained.length) * N} questions; ${pairs} station and ${sure} depth pairs; ${lines.length} tours, exercises and questions leave the figure as it was`;
}
