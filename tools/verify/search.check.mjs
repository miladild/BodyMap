// The search box finds everything the atlas has, and what it finds opens on the figure; the fascia connection map is there from the
// start and one click away from anywhere. The real app on an element tree: it shows that the flow works, not how it looks.
import { bundle, read, need, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'search';

export async function run() {
  const bad = [], eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  const step = async (what, f) => { try { await f(); } catch (e) { bad.push(`${what}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } };
  const { LINES } = JSON.parse(read('src/content.json')), ALL = LINES.map((l) => l.id);

  /* ---- names on the connection map ---- */
  const { placeNames, fit, marks } = await bundle(`export { placeNames } from './render/line-map'; export { fit, marks } from './search/find';`);
  await step('names beside the figure', () => {
    const chips = Array.from({ length: 11 }, (_, i) => ({ w: 150, h: 22, at: -1, side: 1, dots: Array.from({ length: 8 }, (_, k) => ({ x: 500 + 90 * Math.cos(k + i), y: 100 + 60 * k + 5 * i, facing: Math.sin(k * 2 + i), off: false })) }));
    const covers = [[620, 100, 800, 300]], at = placeNames(chips, 1000, 700, covers), boxes = at.map((p, i) => p && [p.x - 75, p.y - 11, p.x + 75, p.y + 11, i]).filter(Boolean);
    need(boxes.length >= 10, `only ${boxes.length} of 11 names have a place`);
    for (const a of boxes) { need(a[0] >= 0 && a[1] >= 0 && a[2] <= 1000 && a[3] <= 700, `a name leaves the view: ${a}`); for (const b of [...boxes.filter((x) => x[4] > a[4]), ...covers]) need(a[2] <= b[0] || a[0] >= b[2] || a[3] <= b[1] || a[1] >= b[3], `names overlap: ${a} / ${b}`); }
    chips.forEach((c, i) => { if (at[i]) need(c.dots[c.at].facing > 0, 'a name points at a station on the far side'); }); const was = chips.map((c) => c.at); placeNames(chips, 1000, 700, covers); eq('they keep their station', chips.map((c) => c.at), was);
    eq('nothing in view', placeNames([{ w: 9, h: 9, at: 0, side: 1, dots: [{ x: -5, y: 0, facing: 1, off: true }] }], 100, 100, []), [null]);
  });
  eq('how well a name fits', [fit('sciatic', 'Sciatic nerve').rank, fit('facia', 'Fascia').close, fit('xyz', 'Soleus').rank, fit('soleas', 'Soleus').close, fit('scapulas', 'Scapula').close, fit('soleos', 'Soleus').close], [100, false, 0, true, false, true]);

  const marked = (text, name, weak) => { let out = '', at = 0; for (const [a, b] of marks(text, name, weak)) { out += `${name.slice(at, a)}[${name.slice(a, b)}]`; at = b; } return out + name.slice(at); };
  for (const [text, name, want, weak] of [['press', 'Bench press', 'Bench [press]'], ['pullup', 'Pull-up', '[Pull-up]'], ['dead lift', 'Barbell deadlift', 'Barbell [deadlift]'], ['legs', 'Leg squat', '[Leg] squat'], ['leg s', 'Leg squat', '[Leg s]quat'], ['press leg', 'Leg press', '[Leg] [press]'], ['lats', 'Latissimus dorsi', 'Latissimus dorsi'], ['the soleus', 'Soleus', '[Soleus]'],
    ['farmers', "Farmer's walk", "[Farmer's] walk"], ['c5 c6', 'Root levels C5 and C6', 'Root levels [C5] and [C6]'], ['peroneal', 'Common fibular nerve', 'Common fibular nerve'], ['press', 'Depressor', 'Depressor'], ['press', 'Depressor', 'De[press]or', true], ['nerves', 'Ulnar nerve', 'Ulnar [nerve]'], ['ulnar nerve', 'Deep branch of the radial nerve', 'Deep branch of the radial nerve'], ['s', 'Soleus', 'Soleus']]) eq(`"${text}" marked in ${name}`, marked(text, name, weak), want);

  /* ---- in the app ---- */
  let ui, release; const address = { pathname: '/', search: '', hash: '' }; const held = new Promise((r) => { release = r; });
  const loading = startApp({
    stub: { './train': null, './nav': null, './movement/panel': null },
    setup: (p, gl) => { ui = useTree(p, gl, read('src/index.html')); const real = globalThis.fetch; globalThis.fetch = async (...a) => { await held; return real(...a); };
      Object.defineProperty(globalThis, 'location', { value: address, configurable: true, writable: true }); globalThis.history = { state: null, replaceState: (_s, _t, url) => { address.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; } }; },
  });
  while (!ui || !globalThis.__S) await new Promise((r) => setTimeout(r, 20)); await new Promise((r) => setTimeout(r, 60));
  const { $, all, click, type, key, document } = ui, S = globalThis.__S, q = $('#mv-q'), list = $('#mv-list'), options = () => all('.msopt', list), labels = () => all('.msgrp', list).map((x) => x.textContent);
  const search = (text) => { q.focus(); type('#mv-q', text); }, enter = (text) => { search(text); key('Enter', q); }, on = () => $('#fmap').getAttribute('aria-pressed') === 'true';
  const card = () => ($('#card').classList.contains('on') ? $('#card h3').textContent : null), choose = (text, name) => { search(text); const o = options().find((x) => all('span', x)[0].textContent === name); need(o, `"${text}" does not offer "${name}": ${options().map((x) => x.textContent)}`); click(o); };

  await step('while the model loads', () => {
    eq('the map is on', [S.sel, S.primary, on()], [ALL, null, true]); click('#fmap'); eq('and can be switched', [S.sel, on()], [[], false]); click('#fmap'); eq('and back', [S.sel, on()], [ALL, true]);
    for (const text of ['', 's', 'soleus', 'xyzzy', 'C6', 'fascia', 'chest press', 'squat vs']) search(text);
    search('radial'); need(options().some((o) => o.textContent.startsWith('Radial nerve')), 'no nerve before the model is there'); need(list.textContent.includes('still loading'), 'it does not say that the rest is still loading');
    enter('soleus'); eq('a muscle waits for the model', [card(), list.hidden, $('#tab-move').hidden], [null, false, true]);
  });
  release(); const { app, settle } = await loading; await settle(300);
  await step('it opens once the model is there', () => { eq('card', card(), 'Soleus'); eq('no lines in front of a muscle', on(), false); click('#card .x'); eq('the map is back, and the place of the muscles is open', [on(), $('#tab-mus').hidden], [true, false]); click('#t-lines'); });

  const shown = () => app.V.scene.children.filter((o) => o.isGroup && o.visible && o.children.some((c) => c.material?.uniforms?.uFlow)).length, solid = () => [...app.rows().values()].flatMap((r) => r.parts).every((p) => p._st === 'solid');
  await step('the connection map', async () => {
    eq('every line drawn, over the solid figure', [shown(), solid(), all('#labels .lb.map').length], [11, true, 11]); need($('#detail h2').textContent === 'Fascia connection map' && $('#detail').textContent.includes('not settled anatomy'), 'the panel does not say what the map is');
    click('#fmap'); eq('hidden', [shown(), S.sel, on(), all('#labels .lb').length], [0, [], false, 0]); click('#fmap'); eq('shown', [shown(), on()], [11, true]);
    click('#lines [data-id="SBL"] .pick'); eq('one line', [shown(), S.sel, on()], [1, ['SBL'], false]); click('#fmap'); eq('from a line', [shown(), S.primary, on()], [11, null, true]);
    click('#lines [data-id="SBL"] .add'); eq('one ticked off: still a map', [shown(), S.primary, on()], [10, null, false]); click('#all'); eq('Show all', [shown(), S.primary, on()], [11, null, true]);
    click('#lines [data-id="SBL"] .pick'); eq('a line is in the address', address.hash, '#line=SBL'); click('#clear'); eq('Clear', [shown(), on(), solid(), address.hash], [0, false, true, '']); click('#lines [data-id="LL"] .pick'); click('#all'); eq('Show all keeps the line in front', [S.sel.length, S.primary, on()], [11, 'LL', true]); click('#fmap'); click('#fmap'); eq('off and on again: none in front', S.primary, null);
    app.isolateRow('soleus'); eq('isolating a muscle hides it', [shown(), on()], [0, false]); click('#fmap'); eq('and the button brings it back', [shown(), S.solo.size], [11, 0]);
    click('#ly-nerve'); $('#ly-nerve').checked = true; $('#ly-nerve').dispatchEvent(ui.fakeEvent('change')); eq('the map of all nerves takes its place', [shown(), !!S.nerve, on()], [0, true, false]);
    $('#ly-nerve').checked = false; $('#ly-nerve').dispatchEvent(ui.fakeEvent('change')); eq('and gives it back', [shown(), S.nerve, on()], [11, null, true]);
    click(all('#labels .lb.map')[0]); q.blur(); key('Escape', document.body); eq('Escape hides it', [S.sel, on()], [[], false]); click('#fmap');
  });
  const everywhere = async (what, open) => { open(); await settle(60); eq(`${what}: nothing of the map in front`, [shown() === 11, on()], [false, false]); click('#fmap'); eq(`${what}: one click brings it back`, [shown(), on(), S.mus, S.train, S.nerve, card()], [11, true, null, null, null, null]); };
  await step('a muscle', () => everywhere('muscle', () => { enter('soleus'); eq('muscle', card(), 'Soleus'); }));
  await step('a nerve', () => everywhere('nerve', () => { enter('sciatic'); eq('nerve', [$('#tab-nerves').hidden, $('.nvpage h2').textContent, S.nerve?.key], [false, 'Sciatic nerve', 'nerve sciatic']); }));
  await step('a root level', () => { search('C6'); eq('the level, then its nerves', labels().slice(0, 2), ['Root levels', 'Nerves']); need(options()[0].textContent.startsWith('Root level C6'), options()[0].textContent); key('Enter', q); eq('as the Nerves tab lists it', [$('#tab-nerves').hidden, $('#nv-find').value], [false, 'C6']);
    eq('and on the figure', [S.nerve?.key, S.nerve?.muscles.includes('Biceps brachii'), S.mus, address.hash], ['level C6', true, null, '#level=C6']); enter('C5 C6'); eq('two levels', address.hash, '#level=C5-C6'); click('#h-back'); eq('Back to the first', [S.nerve?.key, $('#nv-find').value], ['level C6', 'C6']); search('C9'); need(list.textContent.includes('no root level C9'), list.textContent); });
  await step('a movement', () => everywhere('movement', () => { enter('squat'); eq('movement', [$('#tab-move').hidden, $('#mv-body h2').textContent, !!S.train], [false, 'Barbell back squat', true]); }));
  await step('a line', () => { enter('spiral'); eq('line', [S.sel, S.primary, $('#tab-lines').hidden, $('#detail h2').textContent], [['SPL'], 'SPL', false, 'Spiral Line']); enter('SBL'); eq('by its letters', S.primary, 'SBL'); click('#h-back'); eq('Back', S.primary, 'SPL'); });
  await step('fascia', () => {
    choose('plantar', 'Plantar fascia'); eq('a fascia opens its card', [card(), $('#card .side').textContent.includes('fascia / tendon')], ['Plantar fascia', true]);
    choose('sacral fascia', 'Sacral fascia'); const l = LINES.find((x) => x.id === 'SBL'), at = l.st.findIndex((s) => s[0] === 'Sacral fascia'); eq('a station: its line, and the way there', [S.sel, S.step, card()], [['SBL'], at, null]);
    for (const text of ['fascia', 'facias', 'facia map', 'fascia connection']) { search(text); eq(`"${text}" offers the map first`, all('span', options()[0])[0].textContent, 'Fascia connection map'); } click(options()[0]); eq('and opens it', [S.sel, S.primary, on()], [ALL, null, true]);
  });
  await step('a bone', () => { enter('collarbone'); eq('bone', card(), 'Clavicle'); click('#card .x'); });
  await step('kinds side by side', () => {
    search('deltoid'); eq('one group per kind', labels(), ['Muscles', 'Stations of the lines', 'Movements', 'Nerves']); eq('groups are named', all('[role=group]', list).map((g) => $('#' + g.getAttribute('aria-labelledby')).textContent), labels());
    eq('the typed letters are marked', all('mark', options()[0]).map((x) => x.textContent), ['Deltoid']); search('deltiod'); eq('not after a slip', [options().length > 0, all('mark', list).length], [true, 0]); search('deltoid');
    const n = options().length, more = options().findIndex((o) => o.textContent.startsWith('Show all')); need(more > 0 && n < 16, `${n} options, "Show all" at ${more}`); eq('ids in order', options().map((o) => o.id), options().map((_, i) => 'mv-opt-' + i));
    for (let i = 0; i <= more; i++) key('ArrowDown', q); key('Enter', q); need(options().length > n && !list.hidden, '"Show all" by keyboard does not unfold the kind'); eq('the mark stays', q.getAttribute('aria-activedescendant'), 'mv-opt-' + more);
    key('Escape', q); key('Escape', q); eq('Escape', [list.hidden, q.value], [true, '']);
    const first = (text) => { search(text); const o = options()[0]; return o && `${labels()[0]}: ${all('span', o)[0].textContent}`; };
    eq('what people type', ['bicpes', 'scm', 'tfl', 'fascia lata', 'plantar fasciitis', 'rib 5', 'it band', 'lats'].map(first), ['Muscles: Biceps brachii', 'Muscles: Sternocleidomastoid', 'Muscles: Tensor fasciae latae', 'Fascia: Iliotibial tract', 'Fascia: Plantar fascia', 'Bones: Fifth rib', 'Fascia: Iliotibial tract', 'Muscles: Latissimus dorsi']);
    for (const [text, kind] of [['ulnar nerve', 'Nerves'], ['lateral line', 'Fascial lines'], ['back muscles', 'Muscles'], ['nerves', 'Nerves'], ['bones', 'Bones']]) { search(text); eq(`"${text}" says the kind`, labels(), [kind]); }
    search('press'); eq('not the middle of a word', labels(), ['Movements']); search('glutes'); eq('a group of muscles by its everyday name', labels()[0], 'Muscles'); search('diaphram'); need(list.textContent.includes('No exact match') && options()[0].textContent.startsWith('Diaphragm'), list.textContent);
  });
  await step('nothing typed, nothing found', () => {
    const under = (label) => { const g = all('[role=group]', list).find((x) => all('.msgrp', x)[0].textContent === label); return g ? all('.msopt', g).map((o) => [all('span', o)[0].textContent, all('small', o)[0].textContent]) : null; };
    enter('soleus'); if ($('#card .fav').getAttribute('aria-pressed') !== 'true') click('#card .fav'); enter('collarbone'); click('#card .x'); search('');
    eq('groups', labels(), ['Favourites', 'Opened before', 'Examples']); eq('a favourite, and what it is', under('Favourites'), [['Soleus', 'muscle']]); eq('the last one opened comes first', under('Opened before')[0], ['Clavicle', 'bone']);
    const names = options().map((o) => o.textContent.toLowerCase()); eq('nothing twice', names.length, new Set(names).size); need(!under('Examples').some(([t]) => t === 'soleus'), 'a favourite is an example too');
    click(options()[0]); eq('a favourite opens', card(), 'Soleus'); click('#card .fav'); click('#card .x'); search(''); eq('taken off the favourites', under('Favourites'), null);
    search('xyzzy'); eq('no hit', [options().length, list.textContent], [0, 'Nothing in the atlas is called “xyzzy”. Try an anatomical name, a movement or a root level such as C6.']); search('soleus'); need(/^\d+ found$/.test($('.mscount').textContent), `count: "${$('.mscount').textContent}"`);
  });
  await step('Close search', () => {
    const shut = $('.msclose'), panel = $('.mspanel'), open = () => [!panel.hidden, !list.hidden, q.getAttribute('aria-expanded')], state = [S.sel, S.primary]; eq('the list holds only options', list.contains(shut), false);
    search('soleus'); eq('open', open(), [true, true, 'true']); click(shut); eq('with a pointer', [open(), q.value, document.activeElement === q], [[false, false, 'false'], '', false]);
    const go = (type, on, to) => on.dispatchEvent(ui.fakeEvent(type, { relatedTarget: to }));
    search('soleus'); go('blur', q, shut); eq('Tab to the button leaves it open', open()[0], true); shut.dispatchEvent(ui.fakeEvent('click', { detail: 0 })); eq('with a key', [open()[0], q.value, document.activeElement === q], [false, '', true]);
    search('soleus'); go('blur', q, shut); key('Escape', shut); eq('Escape on the button', [open()[0], document.activeElement === q], [false, true]); search('soleus'); go('focusout', shut, $('#gl')); eq('Tab past the button', open()[0], false);
    search('soleus'); go('blur', q, null); eq('a click elsewhere', open()[0], false); eq('the figure stays as it was', [S.sel, S.primary], state); q.value = ''; q.blur();
    key('/', document.body); eq('"/" opens it', [open()[0], document.activeElement === q], [true, true]); key('ArrowUp', q); eq('up from the field: the last one', q.getAttribute('aria-activedescendant'), options().at(-1).id); key('Escape', q); q.blur();
  });
  await step('all of it can be found by name', () => {
    const miss = [], has = (name) => { search(name); if (!all('.msopt span', list).some((x) => x.textContent === name)) miss.push(name); };
    for (const r of app.rows().values()) has(r.name); for (const l of LINES) { has(l.name); l.st.forEach((s) => has(s[0])); }
    for (const f of ['nerves-upper', 'nerves-lower']) for (const n of Object.values(JSON.parse(read(`src/nerve/${f}.json`)).nerves)) has(n.name);
    for (const e of JSON.parse(read('src/info/exercises.json'))) has(e.name); eq('not found by their own name', miss, []);
  });
  await step('history', () => { enter('soleus'); click('#fmap'); eq('the map is the start view', on(), true); click('#h-back'); eq('Back to the muscle', card(), 'Soleus'); click('#h-fwd'); eq('Forward to the map', [card(), on()], [null, true]); });
  try { await settle(800); } catch (e) { bad.push('drawing afterwards: ' + e.message); }
  report([...new Set(bad)]);
  return 'movements, muscles, nerves, root levels, lines, fascia, stations and bones found and opened, also while loading; favourites and what was opened before; Close search; the map of all lines at the start, over everything and back';
}
