// Getting back: the URL hash, the Back/Forward list and the favourites, then the same in the real app on the element tree.
import { bundle, read, need, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'history';

export async function run() {
  const bad = [];
  const eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };

  /* ---- the model ---- */
  const M = await bundle(`export * from './history/model';`);
  const views = [{ kind: 'movement', id: 'bench-press' }, { kind: 'muscle', id: 'psoas' }, { kind: 'muscle', id: 'soleus', side: 'L' }, { kind: 'line', id: 'SBL' }, { kind: 'compare', id: 'squat', b: 'deadlift' }, { kind: 'learn', id: 'SPL', step: 2 }, { kind: 'session', id: '' }];
  eq('a link from when a movement had two pages', [M.fromHash('#exercise=squat'), M.badHash('#exercise=squat'), M.readKept('{"recent":[{"kind":"exercise","id":"squat"},{"kind":"movement","id":"squat"}]}').recent], [{ kind: 'movement', id: 'squat' }, false, [{ kind: 'movement', id: 'squat' }]]);
  for (const v of views) eq('hash round trip', M.fromHash(M.toHash(v)), v);
  eq('hashes', [M.toHash(views[0]), M.toHash(views[1]), M.toHash(views[3]), M.toHash(M.HOME)], ['#movement=bench-press', '#muscle=psoas', '#line=SBL', '']);
  for (const h of ['', '#', '#panel', '#muscle=', '#muscle=<img>', '#nothing=1', '#compare=squat', '#compare=squat,squat', '#home', '#muscle=../x', '#muscle=%3Cimg%3E', '#muscle=' + 'a'.repeat(81), '#__proto__=1', '#movement=a b', '#='.repeat(9999)]) eq(`"${h}" is no view`, M.fromHash(h), null);
  for (const n of ['Infinity', '-4', '1e9', '0', 'x']) eq(`step ${n}`, M.fromHash(`#learn=SPL&step=${n}`).step, 0);
  eq('a session link', M.fromHash('#session=squat,deadlift'), { kind: 'session', id: '', b: 'squat,deadlift' });
  eq('bad and not', ['#muscle=', '#muscle', '#nothing=1', '#compare=squat', '', '#', '#panel', '#line=SBL', '#session=x'].map(M.badHash), [true, true, true, true, false, false, false, false, false]);
  const t = new M.Trail(4), [a, b, c] = views;
  eq('at the start', [t.canBack, t.canForward], [false, false]);
  t.push(a); t.push(a); t.push(b); eq('back and forward', [t.back(), t.back(), t.back(), t.forward()], [a, M.HOME, null, a]);
  t.push(c); eq('a new view drops what was ahead', [t.canForward, t.back()], [false, a]);
  t.push(b); t.closed(); eq('closing a card goes back under it', [t.here, t.forward()], [a, b]);
  for (const v of views) t.push(v); let n = 0; while (t.back()) n++; eq('the list is capped', n, 3);
  eq('the whole nerve network', [M.toHash(M.NETWORK), M.fromHash('#nerve=all'), M.starrable(M.NETWORK), M.starrable({ kind: 'nerve', id: 'radial' })], ['#nerve=all', M.NETWORK, false, true]);
  const k = M.readKept('{"recent":[{"kind":"movement","id":"squat"},{"kind":"x","id":"y"},null,{"kind":"muscle"}],"favs":7}');
  eq('broken storage', [k, M.readKept('{').recent], [{ recent: [{ kind: 'movement', id: 'squat' }], favs: [] }, []]);
  M.visit(k, a); M.visit(k, { kind: 'movement', id: 'squat' }); eq('recent, newest first, once each', k.recent.map((v) => v.id), ['squat', 'bench-press']);
  M.toggleFav(k, a); eq('favourite', [M.isFav(k, a), M.toggleFav(k, a), k.favs], [true, false, []]);

  /* ---- in the app ---- */
  let ui; const address = { pathname: '/', search: '', hash: '#movement=bench-press' }, store = new Map();
  const { app, settle } = await startApp({
    stub: { './train': null, './nav': null, './movement/panel': null },
    setup: (p, gl) => {
      ui = useTree(p, gl, read('src/index.html'));
      globalThis.location = address;
      globalThis.history = { state: null, replaceState: (_s, _t, url) => { need(url.startsWith('/'), `the URL "${url}" would be resolved against <base>`); address.hash = url.includes('#') ? url.slice(url.indexOf('#')) : ''; } };
      globalThis.localStorage = { getItem: (key) => store.get(key) ?? null, setItem: (key, v) => store.set(key, String(v)), removeItem: (key) => store.delete(key) };
    },
  });
  const { S } = app, { $, all, click, type, document } = ui;
  const alt = (k) => document.body.dispatchEvent(ui.fakeEvent('keydown', { key: k, altKey: true }));
  await settle(200);
  const title = () => $('#mv-body h2')?.textContent, card = () => ($('#card').classList.contains('on') ? $('#card h3').textContent : null);
  const back = () => click('#h-back'), fwd = () => click('#h-fwd');
  eq('a reload restores the URL', [title(), $('#tab-move').hidden, !!S.train, address.hash], ['Bench press', false, true, '#movement=bench-press']);
  eq('buttons after it', [$('#h-back').getAttribute('aria-disabled'), $('#h-fwd').getAttribute('aria-disabled')], ['false', 'true']);

  click(all('#mv-body .mvms button').find((x) => x.dataset.k === 'pecMajor'));
  const muscle = card(); need(muscle, 'no muscle card'); need(address.hash.startsWith('#muscle='), `URL with a card: ${address.hash}`);
  click('#card .fav');
  eq('starred', [$('#card .fav').getAttribute('aria-pressed'), JSON.parse(store.get('bodymap.views')).favs.length], ['true', 1]);
  click('#card .x'); eq('closing the card', address.hash, '#movement=bench-press'); fwd(); eq('Forward opens it again', card(), muscle);
  click('#t-lines'); click(all('#lines .pick')[1]); const line = S.primary; eq('URL of a line', address.hash, '#line=' + line);
  back(); eq('Back to the list the line was chosen from', [card(), $('#tab-lines').hidden, $('#tab-lines').dataset.view, !!S.train, address.hash], [null, false, 'list', true, '#movement=bench-press']);
  back(); eq('Back to the card', [card(), address.hash.startsWith('#muscle=')], [muscle, true]);
  back(); eq('Back to the movement', [card(), title(), $('#tab-move').hidden, address.hash], [null, 'Bench press', false, '#movement=bench-press']); eq('the focus is on the muscle that was pressed', [document.activeElement.dataset.k, !!document.activeElement.closest('#mv-body')], ['pecMajor', true]);
  back(); eq('Back to the start', [address.hash, S.primary, S.train], ['', null, null]);
  eq('nothing before the start', $('#h-back').getAttribute('aria-disabled'), 'true'); back(); eq('and it stays', address.hash, '');
  alt('ArrowRight'); eq('Alt+Right', address.hash, '#movement=bench-press');
  fwd(); fwd(); fwd(); eq('Forward to the line', [S.primary, card()], [line, null]);
  alt('ArrowLeft'); alt('ArrowLeft'); eq('Alt+Left', card(), muscle);

  const q = $('#mv-q'), options = () => all('.msopt', $('#mv-list')).map((o) => o.textContent);
  q.focus(); q.value = ''; type('#mv-q', '');
  const under = (label) => { const g = all('[role=group]', $('#mv-list')).find((x) => all('.msgrp', x)[0].textContent === label); return g ? all('.msopt', g).map((o) => o.textContent) : []; };
  need(under('Favourites').some((o) => o.startsWith(muscle)) && under('Opened before').some((o) => o.startsWith('Bench press')) && under('Examples').length > 0 && options()[0] === under('Favourites')[0] && options().at(-1) === under('Examples').at(-1), `empty search box: ${options()}`);
  click(all('.msopt', $('#mv-list')).find((o) => o.textContent.includes('Bench press'))); eq('a recent view from the box', [title(), address.hash], ['Bench press', '#movement=bench-press']);
  eq('a star on the movement', !!$('#mv-body .fav'), true);
  click('#t-session'); eq('URL of the session', address.hash, '#session'); click('#t-train'); eq('URL of the movement', address.hash, '#movement=bench-press'); click('#t-lines'); click(all('#lines .pick')[1]); back(); back(); back(); eq('Back to the session', [address.hash, $('#tab-session').hidden], ['#session', false]);
  const go = (hash) => { address.hash = hash; globalThis.dispatchEvent(ui.fakeEvent('hashchange')); return address.hash; };
  for (const h of ['#movement=nope', '#muscle=constructor', '#line=toString', '#compare=squat,__proto__', '#learn=XYZ&step=2']) { const at = $('#h-back').getAttribute('aria-disabled') + title(); const was = address.hash; go(h); eq(`"${h}" is ignored`, $('#h-back').getAttribute('aria-disabled') + title(), at); eq(`"${h}" leaves the address`, address.hash, was); }
  const was = address.hash; eq('a mistyped hash is taken out', [go('#muscle=<img>'), go('#panel')], [was, '#panel']);
  const said = () => [$('#caption').classList.contains('on'), $('#caption').textContent.includes('This link names nothing in the atlas')]; eq('and said', said(), [true, true]); await settle(9000); eq('for some seconds', said()[0], false);

  /* ---- Back to the list it left, as far down as it was ---- */
  const panel = $('aside.panel'), open = () => all('[role=tabpanel]').find((x) => !x.hidden).id, look = () => app.V.camera.position.toArray().map((v) => +v.toFixed(2)).join();
  click('#home'); await settle(3000); const whole = look();
  const walk = async (what, tab, list, item, page, tabId) => {
    click(tab); if (!list()) click(tab); click('#home'); await settle(3000); click(tab); eq(`${what}: the list`, list(), true); panel.scrollTop = 300; const from = address.hash; click(item()); await settle(3000); eq(`${what}: opened`, page(), true); need(look() !== whole, `${what}: the camera stayed`); const at = address.hash; panel.scrollTop = 40;
    back(); await settle(3000); eq(`${what}: Back`, [open(), list(), panel.scrollTop, address.hash, look()], [tabId, true, 300, from, whole]);
    fwd(); await settle(3000); eq(`${what}: Forward`, [page(), address.hash], [true, at]); alt('ArrowLeft'); await settle(3000); eq(`${what}: Back with a key`, [open(), list(), panel.scrollTop, document.activeElement.closest('[hidden]')], [tabId, true, 300, null]);
  };
  for (const [tab, list] of [['#t-mus', '#mlist'], ['#t-nerves', '#nv-body'], ['#t-train', '#tr-list']]) { click(tab); if ($(`${list} .mvall`).closest('[hidden]')) click(tab); click(`${list} .mvall`); } // their sections stand open
  await walk('muscles', '#t-mus', () => !$('#tab-mus').hidden, () => $('#mlist .mname'), () => !!card(), 'tab-mus');
  await walk('nerves', '#t-nerves', () => !$('#nv-find').closest('[hidden]'), () => $('#nv-body [data-nerve="radial"]'), () => !$('.nvpage').hidden, 'tab-nerves');
  await walk('movements', '#t-train', () => !$('#tr-browse').closest('[hidden]'), () => $('#tr-list [data-ex="leg-press"]'), () => !$('#tab-move').hidden && !!S.train, 'tab-train');
  await walk('lines', '#t-lines', () => $('#tab-lines').dataset.view === 'list', () => $('#lines [data-id="SBL"] .pick'), () => $('#tab-lines').dataset.view === 'page', 'tab-lines');
  // the whole nerve network is a view: an address, one step in Back and Forward, and gone once it is taken off
  const all3 = () => [S.nerve?.key ?? null, address.hash], net = () => $('#nv-body [data-nv=all]'), pressed = () => $('#ly-nerve').getAttribute('aria-pressed') === 'true', layer = (on) => { need(pressed() !== on, `the nerves are ${on ? 'on' : 'off'} already`); click('#ly-nerve'); };
  click('#home'); await settle(3000); go('#nerve=radial'); await settle(3000); click('#nv-body .tnav button'); click(net()); await settle(3000); eq('network', all3(), ['all', '#nerve=all']);
  back(); await settle(3000); eq('Back to the list it was pressed on, over the nerve before it', [...all3(), $('.nvpage').hidden], ['nerve radial', '#nerve=radial', true]); back(); await settle(3000); eq('and to that nerve', [...all3(), $('.nvpage').hidden], ['nerve radial', '#nerve=radial', false]); fwd(); await settle(3000); fwd(); await settle(3000); eq('Forward to the network', [...all3(), $('.nvpage').hidden, pressed()], ['all', '#nerve=all', true, true]);
  click('#t-lines'); click('#lines [data-id="SBL"] .pick'); eq('a line has its own address', [address.hash, S.primary], ['#line=SBL', 'SBL']); back(); await settle(3000); eq('back at the lines, over the network', [...all3(), open(), S.sel.length], ['all', '#nerve=all', 'tab-lines', 0]); back(); eq('and at the network', [...all3(), open()], ['all', '#nerve=all', 'tab-nerves']);
  click(net()); eq('switched off', [...all3(), S.sel.length], [null, '', 11]); back(); await settle(3000); eq('and Back to it', all3(), ['all', '#nerve=all']);
  click('#t-mus'); click($('#mlist .mname')); await settle(3000); layer(false); eq('taken off under a card', [S.nerve, !!card()], [null, true]); click('#card .x'); eq('it is not claimed after that', all3(), [null, '']);
  click('#home'); await settle(3000); click('#t-lines'); layer(true); eq('as a layer it is no view: the address and the lines stay', [...all3(), open(), S.sel.length], ['all', '', 'tab-lines', 11]); layer(false); eq('and off', [...all3(), S.sel.length], [null, '', 11]);
  click('#lines [data-id="LL"] .pick'); layer(true); eq('over a line too', [...all3(), S.sel], ['all', '#line=LL', ['LL']]); back(); await settle(3000); eq('Back does not touch it', [...all3(), S.sel.length], ['all', '', 11]); fwd(); await settle(3000); eq('nor does Forward', [...all3(), S.sel], ['all', '#line=LL', ['LL']]);
  go('#nerve=ulnar'); await settle(3000); eq('one nerve goes before it', S.nerve?.key, 'nerve ulnar'); const escape = () => document.body.dispatchEvent(ui.fakeEvent('keydown', { key: 'Escape' })); escape(); eq('Escape: the layer is back', [S.nerve?.key, S.nerve?.layer, pressed()], ['all', true, true]); escape(); eq('and goes with the next', [S.nerve, pressed()], [null, false]); click('#nv-body .tnav button'); /* the list, not the page of that nerve */ click('#home'); await settle(3000);
  q.focus(); type('#mv-q', ''); need(under('Opened before').some((o) => o.startsWith('Whole nerve network')), `the network is not among what was opened before: ${under('Opened before')}`); q.blur();
  // from a muscle to the page it was pressed on: the focus, and the page as it was left, also when it was drawn anew meanwhile
  go('#exercise=bench-press'); eq('an old link', [title(), address.hash], ['Bench press', '#movement=bench-press']); click($('#mv-body .mvall')); const chip = () => all('#mv-body .mvtouch button').find((b) => b.dataset.k === 'triceps'), was2 = chip(); panel.scrollTop = 222; click(was2); await settle(3000);
  alt('ArrowLeft'); await settle(3000); eq('Back with a key: the button that was pressed', [document.activeElement === was2, was2.isConnected, panel.scrollTop, title()], [true, true, 222, 'Bench press']);
  fwd(); await settle(3000); back(); await settle(3000); eq('and after Forward', document.activeElement === was2, true); click(was2); go('#movement=squat-to-bench'); await settle(3000); alt('ArrowLeft'); await settle(3000); need(card(), 'no card on the way back'); alt('ArrowLeft'); await settle(3000);
  eq('on a page drawn anew: its like', [document.activeElement === was2, document.activeElement === chip(), title()], [false, true, 'Bench press']); click($('#mv-body .mvall')); click('#t-lines');
  // Back pressed with a key: a second Enter goes on back, it must not open the card again
  const enter = (e) => { e.focus(); e.dispatchEvent(ui.fakeEvent('click', { detail: 0 })); }; go('#movement=deadlift'); await settle(3000); enter($('#mv-body .mvrole button')); await settle(3000); need(card(), 'no card'); enter($('#h-back')); await settle(3000);
  eq('Back with Enter: the focus stays on it', [card(), title(), document.activeElement.id], [null, 'Barbell deadlift', 'h-back']); click('#t-lines');
  // a list gone to by hand keeps the figure, and Back finds it too
  click('#lines [data-id="SBL"] .pick'); click('#t-mus'); panel.scrollTop = 77; click($('#mlist .mname')); await settle(3000); back(); await settle(3000); eq('back at the list over a line', [open(), panel.scrollTop, S.sel, address.hash], ['tab-mus', 77, ['SBL'], '#line=SBL']);
  back(); eq('and to the line', [open(), $('#tab-lines').dataset.view], ['tab-lines', 'page']);
  // typing in the search moves the page of a phone (its keyboard makes it smaller): Back goes to where the reader was before
  click('#home'); await settle(3000); click('#t-mus'); panel.scrollTop = 210; q.dispatchEvent(ui.fakeEvent('pointerup')); q.focus(); panel.scrollTop = 55; type('#mv-q', 'leg press'); q.dispatchEvent(ui.fakeEvent('keydown', { key: 'Enter' })); await settle(3000); eq('a movement from the search', title(), 'Leg press'); back(); await settle(3000); eq('Back from a search', [open(), panel.scrollTop], ['tab-mus', 210]);
  // the reader's own view stays
  click('#home'); await settle(3000); click('#t-nerves'); if ($('#nv-find').closest('[hidden]')) click('#t-nerves'); click($('#nv-body [data-nerve="radial"]')); await settle(3000); app.V.camera.position.x += 0.3; const mine = look(); back(); await settle(3000); eq('a view the reader chose stays', look(), mine);
  report(bad);
  return `${views.length} hashes, back and forward in the app`;
}
