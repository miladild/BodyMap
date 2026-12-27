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
  back(); eq('Back to the card', [card(), address.hash.startsWith('#muscle=')], [muscle, true]);
  back(); eq('Back to the movement', [card(), title(), $('#tab-move').hidden, address.hash], [null, 'Bench press', false, '#movement=bench-press']);
  back(); eq('Back to the start', [address.hash, S.primary, S.train], ['', null, null]);
  eq('nothing before the start', $('#h-back').getAttribute('aria-disabled'), 'true'); back(); eq('and it stays', address.hash, '');
  alt('ArrowRight'); eq('Alt+Right', address.hash, '#movement=bench-press');
  fwd(); fwd(); eq('Forward to the line', [S.primary, card()], [line, null]);
  alt('ArrowLeft'); eq('Alt+Left', card(), muscle);

  const q = $('#mv-q'), options = () => all('.msopt', $('#mv-list')).map((o) => o.textContent);
  q.focus(); q.value = ''; type('#mv-q', '');
  const under = (label) => { const g = all('[role=group]', $('#mv-list')).find((x) => all('.msgrp', x)[0].textContent === label); return g ? all('.msopt', g).map((o) => o.textContent) : []; };
  need(under('Favourites').some((o) => o.startsWith(muscle)) && under('Opened before').some((o) => o.startsWith('Bench press')) && under('Examples').length > 0 && options()[0] === under('Favourites')[0] && options().at(-1) === under('Examples').at(-1), `empty search box: ${options()}`);
  click(all('.msopt', $('#mv-list')).find((o) => o.textContent.includes('Bench press'))); eq('a recent view from the box', [title(), address.hash], ['Bench press', '#movement=bench-press']);
  eq('a star on the movement', !!$('#mv-body .fav'), true);
  click('#t-session'); eq('URL of the session', address.hash, '#session'); click('#t-move'); eq('URL of the movement tab', address.hash, '#movement=bench-press'); click('#t-lines'); click(all('#lines .pick')[1]); back(); back(); eq('Back to the session', [address.hash, $('#tab-session').hidden], ['#session', false]);
  const go = (hash) => { address.hash = hash; globalThis.dispatchEvent(ui.fakeEvent('hashchange')); return address.hash; };
  for (const h of ['#movement=nope', '#muscle=constructor', '#line=toString', '#compare=squat,__proto__', '#learn=XYZ&step=2']) { const at = $('#h-back').getAttribute('aria-disabled') + title(); const was = address.hash; go(h); eq(`"${h}" is ignored`, $('#h-back').getAttribute('aria-disabled') + title(), at); eq(`"${h}" leaves the address`, address.hash, was); }
  const was = address.hash; eq('a mistyped hash is taken out', [go('#muscle=<img>'), go('#panel')], [was, '#panel']);
  report(bad);
  return `${views.length} hashes, back and forward in the app`;
}
