// "My session": what a set of movements is counted to cover, and adding, removing and undoing it on the real app and an
// element tree made from src/index.html. Shows that the flow works, not how it looks.
import { bundle, read, report, styles } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'session';

export async function run() {
  const bad = [];
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };

  /* ---- the counting, on a small made-up atlas ---- */
  const { coverage, asExercise, cleanIds, readLink, linkHash, stationMarks } = await bundle(`export * from './session/coverage';`);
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
  eq('a link', [linkHash(['row', 'press']), readLink('row%2Cpress,row,,nope,<img>', data.exercises)], ['#session=row,press', { ids: ['row', 'press'], unknown: 2 }]);
  eq('a broken link', readLink('%', data.exercises), { ids: [], unknown: 1 });
  eq('station marks', stationMarks(asExercise(c), [['x', ['triceps']], ['y', ['deltoid', 'triceps']], ['z', ['lat']]]), ['assist', 'main', 'passes']);
  const finger = [...styles().matchAll(/@media \(pointer:coarse\),\(max-width:699\.98px\)\{([^{}]*\{[^{}]*\})+\s*\}/g)].flatMap((m) => [...m[0].slice(m[0].indexOf('{') + 1).matchAll(/([^{}]*)\{([^{}]*)\}/g)]).filter(([, , set]) => /min-height:(4[4-9]|[5-9]\d)px/.test(set)).flatMap(([, on]) => on.split(/,(?![^(]*\))/).map((s) => s.trim()));
  if (![':is(.seg,.nav-seg) button', '.key :is(.seg,.nav-seg) button', '.key #peel button', '.ticks label'].every((s) => finger.includes(s))) bad.push('form, depth and peel buttons are not 44 px high on narrow and touch screens');

  /* ---- as a reader uses it ---- */
  let ui; const address = { pathname: '/', search: '', hash: '' };
  const { app, settle } = await startApp({ stub: { './train': null, './nav': null, './movement/panel': null }, setup: (p, gl) => {
    ui = useTree(p, gl, read('src/index.html'));
    globalThis.location = address;
    globalThis.history = { state: null, replaceState: (_s, _t, url) => { address.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; } };
  } });
  const { S } = app, { $, all, click, type, key, document } = ui;
  const step = (what, f) => { try { f(); } catch (e) { bad.push(`${what}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } };
  const frame = (t) => all('#ses-body .playrow .frame').find((b) => b.textContent === t), lit = () => [!!S.train, S.train ? $('.trainbar b').textContent : ''];
  const saved = () => JSON.parse(localStorage.getItem('bodymap.session'));
  await settle(100);
  step('nothing added yet', () => { click('#t-session'); eq('what it is for, and ways to start', [$('#tab-session .mvnote').hidden, all('#ses-body .sesstart button').length], [false, 7]); click('#ses-body .sesstart button'); eq('one tap adds, the introduction makes room', [saved().length, $('#tab-session .mvnote').hidden, $('#ses-body h3').textContent], [1, true, 'Movements (1)']); if (!$('#ses-body').textContent.includes('not a training prescription')) bad.push('the counts do not say what they are not'); click('#ses-body .ses-rm'); });
  step('add from a movement result', () => {
    $('#mv-q').focus(); type('#mv-q', 'squat'); key('Enter', $('#mv-q')); click('#mv-body [data-ses]');
    eq('saved', saved().length, 1); eq('the buttons say so', [$('#mv-body [data-ses]').textContent, $('#t-session').textContent], ['✓ My session', 'My session (1)']);
  });
  step('add by search', () => {
    click('#t-session'); eq('open', [$('#tab-session').hidden, $('#t-session').hidden], [false, false]);
    $('#ses-find').focus(); type('#ses-find', 'push up'); key('Enter', $('#ses-find')); eq('two', saved().length, 2);
    for (const s of ['Not listed', 'Fascial lines', 'Listed for', 'Movement patterns not in the set', 'Hinge']) if (!$('#ses-body').textContent.includes(s)) bad.push(`the session does not show "${s}"`);
  });
  step('figure, remove, undo, clear', () => {
    click(frame('Show on figure')); eq('on the figure, its button goes and leaves the focus to the one beside it', [...lit(), frame('Show on figure').hidden, document.activeElement === frame('Copy link')], [true, 'My session', true, true]);
    click('#ses-body .ses-rm'); eq('removed, focus kept in the panel', [saved().length, $('#tab-session').contains(document.activeElement)], [1, true]);
    click('#ses-msg button'); eq('undone', saved().length, 2);
    click(frame('Clear all')); eq('cleared, figure too', [saved().length, S.train], [0, null]);
    click('#ses-msg button'); eq('undone again', saved().length, 2);
  });
  step('leaving, its tab stays', () => {
    click('#t-lines'); eq('tab', [$('#t-session').hidden, $('#tab-session').hidden], [false, true]);
    click('#t-session'); eq('back by the tab', $('#tab-session').hidden, false);
    $('#mv-q').focus(); type('#mv-q', 'biceps curl'); key('Enter', $('#mv-q')); click('#mv-body [data-ses]'); // changed while the panel is hidden
    click('#t-session'); if (!$('#ses-body').textContent.includes('Biceps curl')) bad.push('the panel is not up to date when its tab is opened');
  });
  step('a line over the session', () => {
    click('#t-session'); const line = () => $('#ses-body button[data-line=SBL]');
    click(line()); eq('drawn', [S.train?.chain?.draw, S.train?.chain?.focus, line().getAttribute('aria-pressed')], [['SBL'], 'SBL', 'true']);
    eq('over the session', $('.trainbar b').textContent, 'My session');
    click(line()); eq('taken off, the session stays', [S.train?.chain ?? null, !!S.train, line().getAttribute('aria-pressed')], [null, true, 'false']);
    click(line()); click('.trainbar .x'); eq('cleared from the figure', [S.train, line().getAttribute('aria-pressed'), frame('Show on figure').hidden], [null, 'false', false]);
  });
  const shared = async (hash) => { address.hash = hash; globalThis.dispatchEvent(ui.fakeEvent('hashchange')); await settle(50); };
  const offer = () => document.querySelector('#ses-body .sesoffer'), take = (i) => click(all('#ses-body .sesoffer button')[i]);
  const mine = saved();
  await shared('#session=deadlift,nope');
  eq('a link does not overwrite', [saved(), !!offer(), address.hash, $('#tab-session').hidden], [mine, true, '#session', false]);
  eq('its movements are on the figure, under a name of their own', [...lit(), frame('Show on figure').hidden], [true, 'Shared session', true]);
  step('ignore the link', () => { take(2); eq('ignored, off the figure', [saved(), offer(), S.train], [mine, null, null]); });
  await shared('#session=deadlift');
  step('add to mine', () => { take(0); eq('added', [saved(), ...lit()], [[...mine, 'deadlift'], true, 'My session']); click('#ses-msg button'); eq('added, undone', saved(), mine); });
  await shared('#session=deadlift');
  step('replace mine', () => { take(1); eq('replaced', saved(), ['deadlift']); click('#ses-msg button'); eq('replaced, undone', saved(), mine); });
  step('clear', () => click(frame('Clear all')));
  await shared('#session=deadlift,goblet-squat');
  eq('an empty session takes the link and shows it', [saved(), ...lit(), frame('Show on figure').hidden], [['deadlift', 'goblet-squat'], true, 'My session', true]);
  step('and can undo it', () => { click('#ses-msg button'); eq('undone to empty', saved(), []); });
  await shared('#session=nope');
  eq('a link with nothing known', [saved(), $('#ses-msg').textContent.includes('no exercise')], [[], true]);
  await shared('#session=deadlift');
  const copy = () => click(all('#ses-body .playrow .frame').find((b) => b.textContent === 'Copy link'));
  let copied = null; const clipboard = (writeText) => Object.defineProperty(globalThis.navigator, 'clipboard', { value: { writeText }, configurable: true });
  clipboard(async (t) => { copied = t; }); step('copy', copy); await settle(50);
  eq('copied', [copied?.endsWith('#session=deadlift'), $('#ses-msg span').textContent, document.querySelector('#ses-body .sescopy')], [true, 'Link copied.', null]);
  clipboard(async () => { throw new Error('refused'); }); step('copy refused', copy); await settle(50);
  eq('the text to copy by hand', [$('#ses-body .sescopy')?.value.endsWith('#session=deadlift'), $('#ses-body .sescopy')?.readOnly], [true, true]);
  clipboard(() => new Promise(() => {})); step('copy, never answered', () => { click('#t-train'); click('#t-session'); copy(); }); await settle(1700);
  eq('the text to copy when the browser does not answer', $('#ses-msg span').textContent.includes('could not be copied'), true);
  address.hostname = '0.0.0.1'; step('in the desktop app', () => { click('#t-train'); click('#t-session'); click(frame('Clear all')); click('#ses-msg button'); eq('no link from the desktop app', all('#ses-body .playrow .frame').map((b) => b.textContent), ['Show on figure', 'Clear all']); });
  report(bad);
  return 'coverage counting, the session panel, its lines and links';
}
