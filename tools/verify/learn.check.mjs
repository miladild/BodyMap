// The Learn tab. The quiz: the right answer is always among four different choices, and no wrong answer is also right.
// The tab: a tour and a question put something on the figure, and take it away again when the tab is left.
import { bundle, need, read, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'learn';

export async function run() {
  const m = await bundle(`export * from './learn/quiz'; export { REGION } from './dissect-data';`);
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

  let ui; const { app, settle } = await startApp({ stub: { './train': null, './nav': null, './movement/panel': null }, setup: (p, gl) => { ui = useTree(p, gl, read('src/index.html')); } });
  const { S } = app, { $, all, click } = ui, lines = json('content.json').LINES;
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.add(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  const step = async (what, f) => { try { await f(); } catch (e) { bad.add(`${what}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } };
  const soon = () => settle(100), button = (text, where = '#learn-body') => { const b = all(`${where} button`).find((x) => x.textContent.startsWith(text)); need(b, `no button "${text}"`); return b; };
  const hidden = () => !!document.querySelector('#tab-learn:not([hidden]) .lq-hide'), figure = () => ({ sel: [...S.sel], primary: S.primary, train: S.train, peel: S.peel });
  await settle(200); click('#clear'); click('#lines [data-id="LL"] .pick'); await soon(); const before = figure();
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
    eq('the exercise', [$('#tab-train').hidden, $('#tr-detail h2').textContent, S.sel, !!S.train], [false, name, before.sel, true]); click('.trainbar .x'); await soon(); eq('and cleared', figure(), before);
    click('#t-learn'); await soon(); eq('back at the station', S.sel, ['DFL']); const q = $('#mv-q'); q.focus(); ui.type('#mv-q', 'squat'); ui.key('Enter', q); await soon();
    eq('a search from the tour', [$('#tab-move').hidden, S.sel, !!S.train?.chain], [false, before.sel, true]); click('.trainbar .x'); await soon(); eq('and that cleared', figure(), before); click('#t-learn'); click(button('‹ All lines')); await soon();
  });
  await step('the quiz', async () => {
    for (let i = 0; i < 6; i++) {
      if (i) click(button('Next question')); else click(button('Which muscle is this?')); await soon();
      const [k] = S.train.primary, name = names.name(k); eq('one muscle lit', [S.train.primary.size, hidden(), $('#card').classList.contains('on')], [1, true, false]);
      need(!$('#learn-body').textContent.includes('What it does'), 'the answer shows before it is given'); eq('choices', all('.lchoices button').length, 4);
      click('#t-lines'); await soon(); eq('leaving the question', figure(), before); click('#t-learn'); await soon(); eq('and coming back', [[...S.train.primary], hidden()], [[k], true]);
      click(all('.lchoices button').find((b) => (b.textContent === name) === !!(i % 2))); eq('answered', [hidden(), all('.lchoices .ok').length, all('.lchoices .no').length], [false, 1, i % 2 ? 0 : 1]);
      need($('#learn-body').textContent.includes(i % 2 ? `Right: ${name}.` : `The answer: ${name}.`), `answer text for ${k}`);
    }
    need($('#learn-body').textContent.includes('3 right of 6'), 'the score is wrong'); click(button('‹ Back')); await soon(); eq('after the quiz', figure(), before);
    click(button('Which muscle does this')); await soon(); eq('the exercise question leaves the figure alone', [figure(), hidden()], [before, false]);
    click(all('.lchoices button')[0]); click(button('Show the exercise')); await soon(); eq('its exercise', [$('#tab-train').hidden, !!S.train], [false, true]);
  });
  report([...bad]);
  return `${keys.length} muscles and ${trained.length} exercises, ${(keys.length + trained.length) * N} questions; ${lines.length} tours, exercises and questions leave the figure as it was`;
}
