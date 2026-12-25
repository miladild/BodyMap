// "My session": what a set of movements is counted to cover, and adding, removing and undoing it on the real app and an
// element tree made from src/index.html. Shows that the flow works, not how it looks.
import { bundle, read, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'session';

export async function run() {
  const bad = [];
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };

  /* ---- the counting, on a small made-up atlas ---- */
  const { coverage, asExercise, cleanIds } = await bundle(`export * from './session/coverage';`);
  const ex = (id, pattern, primary, secondary = [], more = {}) => ({ id, name: id, pattern, level: 1, equipment: [], primary, secondary, lines: [], how: [], feel: '', avoid: '', ...more });
  const data = {
    exercises: [ex('press', 'Push', ['deltoid'], ['triceps'], { parts: ['deltoid.front'] }), ex('raise', 'Isolation', ['deltoid'], [], { parts: ['deltoid.side'] }), ex('row', 'Pull', ['lat'], ['deltoid', 'biceps'], { lines: ['A'] }),
      ex('squat', 'Squat', ['quads', 'glute']), ex('stretch', 'Mobility', ['hams'], ['lat'], { lines: ['C'] })],
    lines: [{ id: 'A' }, { id: 'B' }, { id: 'C' }],
    stations: { A: [], B: [['x', ['triceps']], ['y', ['deltoid']]], C: [['z', ['hams']]] },
  };
  eq('ids', cleanIds(['row', 'nope', 3, 'row', 'press'], data.exercises), ['row', 'press']);
  eq('ids from junk', cleanIds({ row: 1 }, data.exercises), []);
  const c = coverage(['press', 'stretch'], data);
  eq('muscles', Object.fromEntries(c.muscles), { deltoid: 'main', triceps: 'assist', lat: 'stretch', biceps: 'none', quads: 'none', glute: 'none', hams: 'stretch' });
  const lines = (x) => Object.fromEntries([...x.lines].map(([id, l]) => [id, [l.status, l.by.map((e) => e.id), l.muscles]]));
  eq('lines', lines(c), { A: ['none', [], []], B: ['assist', [], ['triceps', 'deltoid']], C: ['stretch', ['stretch'], []] });
  eq('a named line, and one worked muscle on another', lines(coverage(['row'], data)), { A: ['main', ['row'], []], B: ['none', [], ['deltoid']], C: ['none', [], []] });
  eq('parts of one exercise', c.parts, ['deltoid.front']);
  eq('parts of two', coverage(['press', 'raise'], data).parts, ['deltoid.front', 'deltoid.side']);
  eq('whole muscle wins', coverage(['press', 'row'], data).parts, []);
  eq('missing patterns', c.missing.map((m) => m.pattern), ['Squat', 'Hinge', 'Lunge', 'Pull', 'Core', 'Carry']);
  eq('suggested for a pattern', c.missing[0].suggestions.map((s) => s.ex.id), ['squat']);
  eq('others to add: nothing twice, no mobility', c.fill.map((s) => s.ex.id), []);
  const full = { ...data, exercises: [...data.exercises, ex('curl', 'Isolation', ['biceps', 'forearm']), ex('faces', 'Isolation', ['a', 'b', 'c'])], aside: (k) => 'abc'.includes(k) };
  eq('others to add', coverage(['press'], full).fill.map((s) => [s.ex.id, s.main, s.assist]), [['curl', ['biceps', 'forearm'], []]]);
  eq('on the figure', [asExercise(c).primary, asExercise(c).secondary], [['deltoid'], ['triceps']]);
  eq('only mobility', [asExercise(coverage(['stretch'], data)).pattern, asExercise(coverage(['stretch'], data)).primary], ['Mobility', ['lat', 'hams']]);
  eq('nothing', asExercise(coverage([], data)), null);

  /* ---- as a reader uses it ---- */
  let ui; const { app, settle } = await startApp({ stub: { './train': null, './nav': null, './movement/panel': null }, setup: (p, gl) => { ui = useTree(p, gl, read('src/index.html')); } });
  const { S } = app, { $, all, click, type, key, document } = ui;
  const step = (what, f) => { try { f(); } catch (e) { bad.push(`${what}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } };
  const saved = () => JSON.parse(localStorage.getItem('bodymap.session'));
  await settle(100);
  step('add from a movement result', () => {
    $('#mv-q').focus(); type('#mv-q', 'squat'); key('Enter', $('#mv-q')); click('#mv-body [data-ses]');
    eq('saved', saved().length, 1); eq('the buttons say so', [$('#mv-body [data-ses]').textContent, $('#ses-open').textContent], ['✓ My session', 'My session (1)']);
  });
  step('add by search', () => {
    click('#ses-open'); eq('open', [$('#tab-session').hidden, $('#t-session').hidden], [false, false]);
    $('#ses-find').focus(); type('#ses-find', 'push up'); key('Enter', $('#ses-find')); eq('two', saved().length, 2);
    for (const s of ['Not listed', 'Fascial lines', 'Listed for', 'Movement patterns not in the set', 'Hinge']) if (!$('#ses-body').textContent.includes(s)) bad.push(`the session does not show "${s}"`);
  });
  step('figure, remove, undo, clear', () => {
    click(all('#ses-body .playrow .frame')[0]); eq('on the figure', [!!S.train, $('.trainbar b').textContent], [true, 'My session']);
    click('#ses-body .ses-rm'); eq('removed, focus kept in the panel', [saved().length, $('#tab-session').contains(document.activeElement)], [1, true]);
    click('#ses-msg button'); eq('undone', saved().length, 2);
    click(all('#ses-body .playrow .frame')[1]); eq('cleared, figure too', [saved().length, S.train], [0, null]);
    click('#ses-msg button'); eq('undone again', saved().length, 2);
  });
  step('leaving, its tab stays', () => {
    click('#t-lines'); eq('tab', [$('#t-session').hidden, $('#tab-session').hidden], [false, true]);
    click('#t-session'); eq('back by the tab', $('#tab-session').hidden, false);
    $('#mv-q').focus(); type('#mv-q', 'biceps curl'); key('Enter', $('#mv-q')); click('#mv-body [data-ses]'); // changed while the panel is hidden
    click('#t-session'); if (!$('#ses-body').textContent.includes('Biceps curl')) bad.push('the panel is not up to date when its tab is opened');
  });
  report(bad);
  return 'coverage counting and the session panel';
}
