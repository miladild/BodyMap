// Nerves: the lookups and the search on a small made-up set, the Nerves tab, card section and movement section on an element tree
// made from src/index.html, and, once main.ts is wired to them, the same in the real app with the real data. Not how it looks.
import { bundle, has, read, report } from './lib.mjs';
import { fakeGL, fakePage } from './fake-page.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'nerve-ui';

const nerve = (name, roots, from, more = {}) => ({ name, roots: roots.split(' ').filter(Boolean), from, summary: `Course of the ${name.toLowerCase()}.`, feels: '', sources: ['nerve-a'], ...more });
const supply = (nerves, roots, more = {}) => ({ nerves: nerves.split(' '), roots: roots.split(' '), sources: ['nerve-b'], ...more });
const source = (author, more = {}) => ({ title: `Made-up title by ${author}`, ref: `${author} A. Made-up journal 2020.`, url: `https://example.org/${author}`, ...more });
export const UPPER = {
  nerves: {
    'spinal-cord-cervical': nerve('Spinal cord, neck part', 'C1 C2 C3 C4 C5 C6 C7 C8', ''), 'brachial-plexus': nerve('Brachial plexus', 'C5 C6 C7 C8 T1', 'spinal-cord-cervical'), facial: nerve('Facial nerve', '', ''),
    'lateral-pectoral': nerve('Lateral pectoral nerve', 'C5 C6 C7', 'brachial-plexus'), 'medial-pectoral': nerve('Medial pectoral nerve', 'C8 T1', 'brachial-plexus'), axillary: nerve('Axillary nerve', 'C5 C6', 'brachial-plexus', { feels: 'Skin over the lower deltoid.' }),
    radial: nerve('Radial nerve', 'C5 C6 C7 C8 T1', 'brachial-plexus'), 'posterior-interosseous': nerve('Posterior interosseous nerve', 'C7 C8', 'radial'),
  },
  supply: {
    'Pectoralis major': supply('lateral-pectoral medial-pectoral', 'C5 C6 C7 C8 T1'), Deltoid: supply('axillary', 'C5 C6', { note: 'A made-up note.' }), 'Triceps brachii': supply('radial', 'C6 C7 C8'),
    'Extensor carpi radialis longus': supply('radial', 'C6 C7'), 'Extensor carpi ulnaris': supply('posterior-interosseous', 'C7 C8'),
  },
  sources: { 'nerve-a': source('Alpha'), 'nerve-b': source('Beta') },
};
export const LOWER = {
  nerves: {
    'spinal-cord-thoracolumbar': nerve('Spinal cord, trunk part', 'L4 L5 S1 S2 S3', 'spinal-cord-cervical'), sciatic: nerve('Sciatic nerve', 'L4 L5 S1 S2 S3', 'spinal-cord-thoracolumbar'),
    tibial: nerve('Tibial nerve', 'L4 L5 S1 S2 S3', 'sciatic'), 'common-fibular': nerve('Common fibular nerve', 'L4 L5 S1 S2', 'sciatic'), sural: nerve('Sural nerve', 'S1 S2', 'tibial'),
  },
  supply: { 'Biceps femoris': supply('tibial common-fibular', 'L5 S1 S2'), Semitendinosus: supply('tibial', 'L5 S1 S2') },
  sources: { 'nerve-c': source('Gamma') },
};

export async function run() {
  const bad = [];
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  const step = (what, f) => { try { f(); } catch (e) { bad.push(`${what}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } };
  const clean = (what, e) => { const m = /undefined|NaN|\[object |\bnull\b/.exec(e.textContent); if (m) bad.push(`${what}: shows "${e.textContent.slice(Math.max(0, m.index - 30), m.index + 30)}"`); };
  /** Every control has a name and is a real control. */
  const named = (what, e, all) => { for (const b of all('button, input, a', e)) if (!(b.getAttribute('aria-label') || b.textContent.trim())) bad.push(`${what}: a ${b.localName} without a name`); };

  /* ---- lookups and search ---- */
  const N = await bundle(`export * from './nerve/model'; export * from './nerve/panel';`, { stub: { '../viewer': 'export const reduceMotion = false' } });
  N.useNerves(UPPER, LOWER);
  eq('supply', [N.supplyOf('Deltoid').nerves, N.supplyOf('Achilles tendon')], [['axillary'], undefined]);
  eq('muscles, own and through branches', [N.suppliedBy('radial'), N.musclesOf('radial'), N.musclesOf('sciatic'), N.musclesOf('sural')], [['Triceps brachii', 'Extensor carpi radialis longus'], ['Triceps brachii', 'Extensor carpi radialis longus', 'Extensor carpi ulnaris'], ['Biceps femoris', 'Semitendinosus'], []]);
  eq('way to the cord', [N.pathToCord('posterior-interosseous'), N.pathToCord('facial'), N.pathToCord('nope')], [['posterior-interosseous', 'radial', 'brachial-plexus', 'spinal-cord-cervical'], ['facial'], []]);
  eq('for a movement', N.nervesForMuscles(['Pectoralis major', 'Triceps brachii', 'Linea alba', 'Triceps brachii']), [{ id: 'lateral-pectoral', muscles: ['Pectoralis major'] }, { id: 'medial-pectoral', muscles: ['Pectoralis major'] }, { id: 'radial', muscles: ['Triceps brachii'] }]);
  eq('root levels in words', [['C5', 'C6', 'C7'], ['C6', 'C5'], ['C7', 'T1', 'C8', 'L4'], ['CN VII'], []].map((r) => N.rootsText(r)), ['C5–C7', 'C5, C6', 'C7–T1, L4', 'CN VII', '']);
  eq('not a nerve', ['constructor', '__proto__', 'nope'].map(N.nerveOf), [undefined, undefined, undefined]);
  N.useNerves({ nerves: { a: nerve('A', 'C5', 'b'), b: nerve('B', 'C5', 'a') }, supply: { X: supply('a', 'C5') }, sources: {} });
  eq('a circle in the data ends', [N.pathToCord('a'), N.musclesOf('b')], [['a', 'b'], ['X']]);
  N.useNerves(UPPER, LOWER);
  const ROWS = [['Pectoralis major', 'pecMajor'], ['Deltoid', 'deltoid'], ['Triceps brachii', 'triceps'], ['Extensor carpi radialis longus', 'wristExtensors'], ['Extensor carpi ulnaris', 'wristExtensors'], ['Biceps femoris', 'bicepsFem'], ['Semitendinosus', 'semitend'], ['Linea alba', 'lineaAlba']];
  const MUS = JSON.parse(read('src/content.json')).MUS, about = (m) => { const r = ROWS.find((x) => x[0] === m); return r && { key: r[1], group: MUS[r[1]][0] }; };
  const find = (q, a = about) => { const f = N.searchNerves(q, a); return [f.nerves, f.rows.map((r) => r.id + ':' + r.muscles.length)]; };
  eq('by nerve', [find('radial nerve'), find('the pectoral')[0], find('PIN')[0], find('cranial nerve 7')[0], find('trigeminal')], [[['radial'], ['radial:1']], ['lateral-pectoral', 'medial-pectoral'], ['posterior-interosseous'], ['facial'], [[], []]]);
  eq('older names', find('peroneal')[0], ['common-fibular']);
  eq('by muscle', [find('deltoid'), find('hamstrings')[1], find('hamstrings', () => undefined)[1]], [[[], ['axillary:1']], ['tibial:2', 'common-fibular:1'], []]);
  eq('by root level', [find('C6')[1], find('c5 and t1')[1], N.searchNerves('T1', about).levels], [['spinal-cord-cervical:0', 'brachial-plexus:0', 'lateral-pectoral:1', 'axillary:1', 'radial:2'], ['brachial-plexus:0', 'radial:0'], ['T1']]);
  eq('no such level', [N.searchNerves('C9', about).badLevel, N.searchNerves('L6', about).badLevel, N.searchNerves('S5', about).badLevel], ['C9', 'L6', '']);
  eq('spelling', [N.searchNerves('axilary', about).nerves, N.searchNerves('axilary', about).close, find('xyzzy'), find('  '), find('nerve')], [['axillary'], true, [[], []], [[], []], [[], []]]);

  /* ---- the panel by itself ---- */
  const gl = fakeGL(), page = fakePage({ gl }), ui = useTree(page, gl, read('src/index.html')), { $, all, click, type, key, document } = ui;
  const body = document.createElement('section'); $('aside.panel').append(body); $('#detail').append(document.createElement('h2'));
  const log = [], said = [], rows = new Map(ROWS.map(([name, k]) => [name, { id: name, name, key: k, parts: [{ s: 'R', n: name }, { s: 'L', n: name }] }])); let loaded = false, view = null, tab = 'lines', nerves;
  const api = { canvas: page.canvas, rows: () => (loaded ? rows : new Map()), parts: () => (loaded ? [1] : []), nameOf: (k) => MUS[k][0], announce: (t) => said.push(t), openCard: (p, from) => log.push(['card', p.n, p.s, !!from]), selectLine: (id) => log.push(['line', id]) };
  nerves = N.initNerves(api, {
    body, alone: () => log.push(['alone']), selectTab: (id) => { tab = id; if (id === 'nerves') nerves?.tab(); }, showStage() {}, openMovement: (ex) => log.push(['movement', ex.id]), seen: (id) => log.push(['seen', id]),
    figure: { show: (v) => { view = v; nerves.sync(); }, shown: () => view, preview: (m) => log.push(['preview', m]) },
    musclesOn: () => ['Deltoid', 'Triceps brachii', 'Linea alba'], linesOf: (m) => (m === 'Deltoid' ? [{ id: 'SBAL', name: 'Superficial Back Arm Line', color: '#fff' }] : []), star: (id) => { const b = document.createElement('button'); b.textContent = 'star ' + id; return b; },
  });
  const last = () => log.at(-1), texts = (s, from = body) => all(s, from).map((x) => x.textContent), title = () => $('.nvpage h2', body).textContent, bar = () => $('.nvbar'), btn = (text, from = body) => { const b = all('button', from).find((x) => x.textContent.startsWith(text) && !x.closest('[hidden]')); if (!b) throw new Error(`no button "${text}"`); return b; };
  step('the list', () => {
    eq('every nerve once', texts('.trow .tn').length, 13); eq('levels to choose', texts('.nvl').length, 14); eq('nothing drawn', [view, bar().hidden], [null, true]); clean('list', body); named('list', body, all);
    eq('it says that the courses are schematic', body.textContent.includes('schematic'), true);
    eq('range for the eye and for a screen reader', [$('[data-nerve=radial] [aria-hidden]', body).textContent, $('[data-nerve=radial] .sr', body).textContent], ['C5–T1', 'C5 to T1']);
  });
  step('before the model is there', () => { nerves.open('axillary'); eq('page', title(), 'Axillary nerve'); eq('no claim about the figure', said.at(-1).includes('figure'), false); click(btn('Deltoid')); eq('no card yet', said.at(-1), 'Deltoid is not on the figure yet'); });
  step('then it arrives', () => { btn('Deltoid').focus(); loaded = true; nerves.loaded(); eq('focus kept in the page', document.activeElement.textContent, 'Axillary nerve'); eq('movements are listed now', texts('.nvpage .tbtns button').length > 1, true); });
  step('one nerve', () => {
    click(btn('‹ All nerves')); eq('back on its row', document.activeElement.dataset.nerve, 'axillary'); click('[data-nerve=radial]', body);
    eq('in front, noted, read out', [tab, log.findLast((x) => x[0] === 'seen'), document.activeElement.textContent, said.at(-1)], ['nerves', ['seen', 'radial'], 'Radial nerve', 'Radial nerve, schematic course on the figure. Supplies 3 muscles.']);
    eq('on the figure', view, { key: 'nerve radial', title: 'Radial nerve', ids: ['radial', 'posterior-interosseous'], muscles: N.musclesOf('radial'), over: false });
    eq('the bar names it, as schematic', [bar().hidden, $('b', bar()).textContent, bar().textContent.includes('schematic')], [false, 'Radial nerve', true]);
    const t = $('.nvpage', body).textContent; for (const s of [N.SCHEMATIC, 'Course of the radial nerve.', 'Its way to the spinal cord', 'Alpha 2020', 'Sources for its muscles (1)', 'Triceps brachii']) if (!t.includes(s)) bad.push(`the page of a nerve does not show "${s}"`);
    eq('its way', all('.nvchain > li', body).map((li) => [li.getAttribute('aria-current'), li.querySelector('.nvn').firstChild.textContent]), [['true', 'Radial nerve'], [null, 'Brachial plexus'], [null, 'Spinal cord, neck part']]);
    eq('muscles through a branch', $('.nvrows > li', body).textContent.includes('Extensor carpi ulnaris'), true); clean('page', body); named('page', body, all);
    eq('nothing for skin that is not in the data', t.includes('Skin and joints'), false);
  });
  step('from a nerve to a muscle, a movement, a line and another nerve', () => {
    const chip = btn('Triceps brachii'); document.dispatchEvent(ui.fakeEvent('keydown', { key: 'Tab' })); chip.focus(); eq('lit by the keyboard', last(), ['preview', ['Triceps brachii']]); btn('Clear').focus(); eq('and not after', last(), ['preview', null]);
    document.dispatchEvent(ui.fakeEvent('pointerdown')); log.length = 0; chip.focus(); eq('not by a click', log, []); chip.dispatchEvent(ui.fakeEvent('pointermove')); eq('lit by the pointer', last(), ['preview', ['Triceps brachii']]);
    click(chip); eq('card of the left one', last(), ['card', 'Triceps brachii', 'L', true]);
    click(all('.nvpage .tbtns button', body)[0]); eq('movement', last()[0], 'movement');
    click('.nvchain [data-nerve=brachial-plexus]', body); eq('up the chain', title(), 'Brachial plexus'); click('.nvbranches [data-nerve=axillary]', body); eq('down a branch', title(), 'Axillary nerve');
    eq('skin', $('.nvpage', body).textContent.includes('Skin over the lower deltoid.'), true);
    click('.tline', body); eq('line', [last(), tab], [['line', 'SBAL'], 'lines']); eq('the nerve stays, over the line', [view.over, view.ids, view.title], [true, ['axillary'], 'Axillary nerve with the Superficial Back Arm Line']);
  });
  step('taking it off', () => {
    nerves.open('axillary'); const play = $('.nvpage .play', body); eq('shown', play.getAttribute('aria-pressed'), 'true'); $('.x', bar()).focus(); click('.x', bar());
    eq('gone, the focus on the figure', [view, bar().hidden, play.getAttribute('aria-pressed'), document.activeElement === page.canvas], [null, true, 'false', true]); click(play); eq('again', view.key, 'nerve axillary'); click(btn('Clear')); eq('cleared', view, null);
    click(btn('‹ All nerves')); const marks = () => all('.nvkey', body).filter((x) => !x.closest('[hidden]')).map((x) => all('li', x).length); eq('no marks to explain yet', marks(), []); log.length = 0; click('[data-nv=all]', body); eq('the marks are explained', marks(), [3]); eq('all nerves, with room made for them', [view.ids, view.over, $('[data-nv=all]', body).getAttribute('aria-pressed'), log], [null, true, 'true', [['alone'], ['seen', 'all']]]); click('[data-nv=all]', body); eq('and off', view, null);
    nerves.open('axillary'); tab = 'lines'; log.length = 0; nerves.open('all'); eq('opened as a view: the list, not the page of a nerve', [tab, nerves.listed(), $('.nvpage', body).hidden, view.key, log.findLast((x) => x[0] === 'seen'), document.activeElement.textContent], ['nerves', true, true, 'all', ['seen', 'all'], 'Nerves']); nerves.open('axillary'); click(btn('Clear')); click(btn('‹ All nerves'));
  });
  step('a cranial nerve, one without muscles, the cord', () => {
    nerves.open('facial'); const t = $('.nvpage', body).textContent; eq('it does not come from the cord', [t.includes('from the brain, not from the spinal cord'), t.includes('Its way to the spinal cord'), t.includes('no muscle of the model')], [true, false, true]); eq('nor does the key', $('.nvpage .nvkey', body).textContent.includes('spinal cord'), false);
    nerves.open('sural'); eq('no muscle', said.at(-1).includes('No muscle of the model listed'), true); nerves.open('spinal-cord-cervical'); eq('no list of nearly every movement', $('.nvpage', body).textContent.includes('Movements with'), false); clean('cord', body);
    const at = title(); nerves.open('nope'); eq('an unknown nerve changes nothing', title(), at);
  });
  step('search', () => {
    click(btn('‹ All nerves')); const input = $('#nv-find'); input.focus(); type(input, 'deltoid'); eq('by muscle', texts('.nvlist .nvrows > li').length, 1); eq('read out', said.at(-1), '1 nerve listed'); clean('hits', body);
    key('Enter', input); eq('Enter opens it', title(), 'Axillary nerve'); click(btn('‹ All nerves')); eq('back to a title when the row is not there', document.activeElement.textContent.startsWith('Axillary') || document.activeElement.localName === 'h2', true);
    type(input, 'C6'); eq('by level', $('.nvlist', body).textContent.includes('Nerves that carry C6'), true); key('Enter', input); eq('Enter does not pick one of a level', $('.nvpage', body).hidden, true);
    type(input, 'C9'); eq('a level nobody has', [$('.nvlist', body).textContent.includes('no root level C9'), said.at(-1)], [true, 'There is no root level C9']);
    type(input, 'axilary'); eq('a slip', $('.nvlist', body).textContent.includes('No exact match'), true); type(input, '<img>'); eq('markup is text', all('img', body).length, 0); type(input, '');
    nerves.open('axillary'); click(all('.nvpage .nvl', body)[1]); eq('a level of a nerve', [input.value, document.activeElement.textContent, $('.nvpage', body).hidden], ['C6', 'Nerves', true]); type(input, '');
  });
  step('the muscle card', () => {
    eq('nothing listed', nerves.cardSection('Linea alba')[0].textContent, 'Nerve supply: the atlas lists no nerve for it.'); const [d] = nerves.cardSection('Deltoid'); $('#card .near').append(d);
    for (const s of ['Nerve supply', 'C5, C6', 'Axillary nerve', 'On to: Brachial plexus → Spinal cord, neck part', 'A made-up note.', 'schematic', 'Beta 2020']) if (!d.textContent.includes(s)) bad.push(`the card does not show "${s}"`);
    clean('card', d); named('card', d, all); eq('open at first', d.open, true); const b = btn('Draw its path to the spinal cord', d); click(b); eq('over the card, only the branch to it', [view.over, view.ids, view.to, view.muscles, b.getAttribute('aria-pressed')], [true, ['axillary'], ['Deltoid'], [], 'true']); click(b); eq('off', [view, b.getAttribute('aria-pressed')], [null, 'false']);
    N.useNerves({ nerves: { ...UPPER.nerves }, supply: { ...UPPER.supply, Frontalis: supply('facial', '') }, sources: UPPER.sources }, LOWER); eq('a cranial nerve', !!btn('Draw its path from the brain', nerves.cardSection('Frontalis')[0]), true); N.useNerves(UPPER, LOWER);
    d.open = false; d.dispatchEvent(ui.fakeEvent('toggle')); eq('stays closed on the next card', nerves.cardSection('Triceps brachii')[0].open, false); click('[data-nerve=axillary]', d); eq('to the page', title(), 'Axillary nerve');
  });
  step('a fascial line', () => {
    const el = document.createElement('div'); body.append(el); el.append(...nerves.lineSection({ id: 'SBAL', name: 'Superficial Back Arm Line', color: '#fff' }));
    eq('its nerves', all('.nvrows > li', el).map((li) => all('button', li).map((b) => b.firstChild.textContent)), [['Axillary nerve', 'Deltoid'], ['Radial nerve', 'Triceps brachii']]); eq('levels and the caution', [el.textContent.includes('muscles: C5–C8'), el.textContent.includes('need not share a nerve'), el.textContent.includes('schematic')], [true, true, true]); clean('line', el); named('line', el, all);
    click(btn('Draw them', el)); eq('over the line, the branches to its muscles', [view.over, view.ids, view.to, view.title], [true, ['axillary', 'radial'], ['Deltoid', 'Triceps brachii', 'Linea alba'], 'Nerves: Superficial Back Arm Line']); click(btn('Draw them', el)); eq('off', view, null);
  });
  step('a movement', () => {
    const ex = { id: 'press', name: 'Press', pattern: 'Push', primary: ['pecMajor'], secondary: ['deltoid', 'triceps', 'wristExtensors'] }, order = []; const el = document.createElement('div'); body.append(el); el.append(...nerves.atWork(ex, () => order.push('exercise')));
    eq('rows', all('.nvrows > li', el).map((li) => all('button', li).map((b) => b.firstChild.textContent + (b.className === 'main' ? '*' : ''))), [['Lateral pectoral nerve', 'Pectoralis major*'], ['Medial pectoral nerve', 'Pectoralis major*'], ['Axillary nerve', 'Deltoid'], ['Radial nerve', 'Triceps brachii', 'Extensor carpi radialis longus'], ['Posterior interosseous nerve', 'Extensor carpi ulnaris']]);
    eq('levels of the main muscles', el.textContent.includes('main muscles: C5–T1'), true); eq('no claim about activity', el.textContent.includes('does not show how active'), true); clean('movement', el); named('movement', el, all);
    click(btn('Draw them', el)); eq('the exercise first, then the nerves over it', [order, view.over, view.title, view.ids], [['exercise'], true, 'Nerves: Press', ['lateral-pectoral', 'medial-pectoral', 'axillary', 'radial', 'posterior-interosseous']]); eq('to its muscles only', view.to, ['Pectoralis major', 'Deltoid', 'Triceps brachii', 'Extensor carpi radialis longus', 'Extensor carpi ulnaris']);
    eq('stretched', nerves.atWork({ ...ex, pattern: 'Mobility' }, () => {})[0].textContent, 'Nerves of the stretched muscles'); eq('nothing to say', nerves.atWork({ ...ex, primary: ['lineaAlba'], secondary: [] }, () => {}), []);
  });
  step('long lists fold', () => {
    const el = document.createElement('div'); body.append(el); el.append(...nerves.atWork({ id: 'x', name: 'X', pattern: 'Pull', primary: ['pecMajor', 'deltoid', 'triceps', 'bicepsFem'], secondary: ['wristExtensors'] }, () => {})); const lis = all('.nvrows > li', el);
    eq('rows shown', [lis.length, lis.filter((li) => !li.hidden).length], [7, 5]); click(btn('Show all 7', el)); eq('all, with the focus on the first new one', [lis.every((li) => !li.hidden), lis[5].contains(document.activeElement)], [true, true]);
  });

  const files = ['src/nerve/nerves-upper.json', 'src/nerve/nerves-lower.json'], wired = read('src/index.html').includes('id="nv-body"') && files.every((f) => has(f));
  if (wired) await inTheApp({ N, eq, step, clean, named, bad, files: files.map((f) => JSON.parse(read(f))) });
  report(bad);
  return `lookups, search, tab, card and movement sections on a made-up set${wired ? '; every nerve, links, Escape and layers in the app' : '; not wired into the app yet'}`;
}

/** The real app with the real data. */
async function inTheApp({ N, eq, step, clean, named, bad, files }) {
  N.useNerves(...files);
  let ui; const address = { pathname: '/', search: '', hash: '#nerve=axillary' };
  const { app, settle } = await startApp({ stub: { './train': null, './nav': null, './movement/panel': null, './nerve/panel': null }, setup: (p, gl) => {
    ui = useTree(p, gl, read('src/index.html')); globalThis.location = address;
    globalThis.history = { state: null, replaceState: (_s, _t, url) => { address.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; } };
  } });
  const { S } = app, { $, all, click, type, key, document } = ui, bar = () => $('.nvbar'), solid = () => [...app.rows().values()].flatMap((r) => r.parts).filter((p) => p._st === 'solid').map((p) => p.row), title = () => $('#nv-body .nvpage h2').textContent;
  await settle(100);
  step('a link opens a nerve', () => { eq('page and figure', [$('#tab-nerves').hidden, title(), S.nerve?.key, bar().hidden, address.hash], [false, 'Axillary nerve', 'nerve axillary', false, '#nerve=axillary']); eq('only its muscles are solid', [...new Set(solid())].sort(), N.musclesOf('axillary').sort()); eq('the tick box says so', $('#ly-nerve').checked, true); });
  step('every nerve', () => {
    click('#nv-body .tnav button'); eq('the group of the nerve is open, the others are not', all('#nv-body .fold ul').filter((x) => !x.hidden).map((x) => !!$('[data-nerve=axillary]', x)), [true]); click('#nv-body .mvall'); const ids = all('#nv-body .trow').map((b) => b.dataset.nerve); eq('listed', ids.length, N.nerveIds().length);
    for (const id of ids) {
      click(`#nv-body .trow[data-nerve="${id}"]`); clean(id, $('#nv-body')); named(id, $('#nv-body'), all); const end = N.pathToCord(id).at(-1);
      if (!N.isCord(end) && !N.isCranial(end) && end !== 'accessory') bad.push(`${id}: its way ends at ${end}, neither the spinal cord nor a cranial nerve`);
      const lit = new Set(solid()), absent = N.musclesOf(id).filter((m) => !lit.has(m)); if (absent.length) bad.push(`${id}: not lit on the figure: ${absent.join(', ')}`); click('#nv-body .tnav button');
    }
  });
  step('Escape and the lines', () => {
    click('#t-lines'); click(all('#lines .pick')[0]); click('#t-nerves'); click('#nv-body .trow[data-nerve=radial]'); eq('no line over it', app.V.scene.children.some((o) => o.isGroup && o.visible && S.sel.length && o.children.length > 3 && o.children[0].material?.uniforms?.uFlow), false); key('Escape', $('#gl')); eq('gone', [S.nerve, bar().hidden, S.sel.length > 0], [null, true, true]);
    click('#nv-body .nvpage .play'); eq('again', S.nerve.key, 'nerve radial'); click('#t-lines'); click(all('#lines .pick')[0]); eq('a line ends it', [S.nerve, bar().hidden], [null, true]);
    const line = S.primary, draw = $('#detail .nvdraw button'); click(draw); eq('the nerves of a line are drawn over it', [S.nerve?.key, S.nerve?.over, S.nerve?.ids.length > 1, S.primary, draw.getAttribute('aria-pressed')], ['line ' + line, true, true, line, 'true']); click(all('#lines .pick')[1]); eq('the next line starts without them', [S.nerve, S.primary !== line], [null, true]);
    click('#t-nerves'); click('#nv-body .tline'); eq('from a nerve to a line, both on the figure', [S.nerve?.key, S.nerve?.over, S.sel.length, title()], ['nerve radial', true, 1, 'Radial nerve']); key('Escape', $('#gl')); eq('the line stays', [S.nerve, S.sel.length], [null, 1]);
  });
  step('the muscle card', () => {
    click('#t-nerves'); click('#nv-body .tnav button'); type('#nv-find', 'deltoid'); click(all('#nv-body .nvm')[0]); eq('card', [$('#card').classList.contains('on'), $('#card-h').textContent], [true, 'Deltoid']);
    const sec = $('#card [data-sec=nerves]'); eq('supply', sec.textContent.includes('Axillary'), true); click('.nvdraw button', sec); eq('drawn over the card', [S.nerve?.over, !!S.mus], [true, true]);
    click('#card .x'); eq('gone with the card', [S.nerve, S.mus], [null, null]);
  });
  step('a movement', () => {
    $('#mv-q').focus(); type('#mv-q', 'chest press'); key('Enter', $('#mv-q')); const rows = all('#mv-body .nvrows > li').map((li) => li.textContent).join('|'); for (const s of ['ectoral', 'Axillary', 'Radial']) if (!rows.includes(s)) bad.push(`chest press: no ${s} nerve among "${rows}"`);
    click(all('#mv-body .fold .mreg button').find((b) => b.textContent.startsWith('Nerves at work'))); click('#mv-body .nvdraw button'); eq('over the exercise', [S.nerve?.over, !!S.train, all('.trainbar').filter((b) => !b.hidden).length], [true, true, 2]);
    key('Escape', $('#gl')); eq('first the nerves', [S.nerve, !!S.train], [null, true]); key('Escape', $('#gl')); eq('then the exercise', S.train, null);
    click('#mv-body .nvdraw button'); eq('brings the exercise back', [S.nerve?.over, !!S.train], [true, true]); click('.trainbar .x'); eq('both gone', [S.nerve, S.train], [null, null]);
  });
  step('the session', () => { click('#mv-body [data-ses]'); click('#t-session'); eq('its nerves', $('#ses-body').textContent.includes('Nerves at work'), true); clean('session', $('#ses-body')); });
  step('the whole network', () => {
    const lights = app.V.scene.children.find((o) => o.name === 'nerves').material.userData.lights.image.data, count = () => { const n = { chosen: 0, way: 0, dim: 0 }; for (let i = 0; i < lights.length; i += 4) n[lights[i] === 1 ? 'chosen' : lights[i] ? 'way' : lights[i + 2] ? 'dim' : 'rest'] = (n[lights[i] === 1 ? 'chosen' : lights[i] ? 'way' : lights[i + 2] ? 'dim' : 'rest'] ?? 0) + 1; return n; };
    click('#t-lines'); click(all('#lines .pick')[0]); click('#t-nerves'); if (!$('#nv-body .nvpage').hidden) click('#nv-body .tnav button'); type('#nv-find', ''); click('#nv-body [data-nv=all]'); eq('alone on the figure, nothing dimmed', [S.nerve?.key, S.sel.length, S.train, S.mus, count().dim, count().chosen], ['all', 0, null, null, 0, 0]);
    type('#nv-find', 'deltoid'); click(all('#nv-body .nvm')[0]); const card = count(); eq('a muscle lights its way in it', [S.nerve?.ids, !!S.mus, card.chosen > 0 && card.chosen < 12, card.way > 0, card.dim > 500], [null, true, true, true, true]);
    click('#card .x'); eq('and lets go of it', [S.nerve?.key, count().chosen, count().dim], ['all', 0, 0]); type('#nv-find', ''); click('#nv-body [data-nv=all]'); eq('off: the lines are back', [S.nerve, S.sel.length], [null, 11]);
    click('#nv-body .trow[data-nerve=axillary]'); eq('a nerve lights all its branches', count().chosen >= 6 && count().way > 0, true); key('Escape', $('#gl')); click('#nv-body .tnav button');
  });
  step('all nerves, and back', () => {
    const tick = $('#ly-nerve'); tick.checked = true; tick.dispatchEvent(ui.fakeEvent('change')); eq('all, over what is there', [S.nerve.ids, S.nerve.over, bar().hidden], [null, true, false]); click('#t-lines'); click(all('#lines .pick')[1]); eq('a line keeps them', S.nerve?.ids, null);
    tick.checked = false; tick.dispatchEvent(ui.fakeEvent('change')); eq('off', S.nerve, null); click('#t-nerves'); type('#nv-find', ''); click('#nv-body .trow[data-nerve=ulnar]'); click('#nv-body .fav'); click('#t-lines'); click(all('#lines .pick')[2]); click('#h-back'); eq('Back', [title(), address.hash, S.nerve?.key], ['Ulnar nerve', '#nerve=ulnar', 'nerve ulnar']);
  });
}
