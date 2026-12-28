// The names around a selected part stand beside it, not on it, while there is room; and the facts of a muscle and an empty list say what to do next.
import { bundle, need, read, report } from './lib.mjs';
import { startApp } from './fake-app.mjs';
import { useTree } from './fake-tree.mjs';

export const name = 'names';

export async function run() {
  const bad = [], eq = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) bad.push(`${what}: ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`); };
  const step = async (what, f) => { try { await f(); } catch (e) { bad.push(`${what}: ${e.stack.split('\n').slice(0, 3).join(' ')}`); } };
  const { placeNames, spread } = await bundle(`export { placeNames, spread } from './render/line-map';`);

  /* ---- where the names stand ---- */
  const W = 1000, H = 700, w = 150, h = 40, FACTS = [0, 0, 300, H];
  // dots all around the middle of a part between x0 and x1, as a name has them; dx: seen from a little further round
  const chips = (n, x0, x1, dx = 0) => Array.from({ length: n }, (_, i) => ({ w, h, at: -1, side: 1, dots: Array.from({ length: 8 }, (_, k) => ({ x: (x0 + x1) / 2 + 20 * Math.cos(k + i) + dx, y: 60 + (H - 120) * (i + 0.5) / n + 6 * Math.sin(k), facing: Math.cos(k + i), off: false })) }));
  const place = (cs, o, covers = [FACTS]) => placeNames(cs, W, H, covers, { gap: 40, through: true, ...o }).map((p) => p && [p.x - w / 2, p.y - h / 2, p.x + w / 2, p.y + h / 2]);
  const over = (r, x0, x1) => r[0] < x1 && r[2] > x0;
  await step('beside the part', () => {
    const wide = [500, 720], on = place(chips(6, ...wide), {}), off = place(chips(6, ...wide), { lit: wide });
    need(on.some((r) => r && over(r, ...wide)), 'the case is too easy: without the extent of the part no name lies on it');
    eq('every name has a place', off.filter((r) => r).length, 6); need(off.every((r) => !over(r, ...wide)), `a name lies on the part: ${JSON.stringify(off.find((r) => over(r, ...wide)))}`);
  });
  await step('little room', () => {
    const wide = [310, 990], cs = place(chips(6, ...wide), { lit: wide }); eq('names over the edge of a part are better than none', cs.filter((r) => r).length, 6);
    need(cs.every((r) => r[0] >= FACTS[2] && r[2] <= W), 'a name lies under the facts or leaves the picture');
  });
  await step('a small phone', () => { // hardly any room: fewer names, but none over another
    for (let x0 = 0; x0 < 200; x0 += 20) for (const width of [60, 120, 240]) { const cs = chips(6, x0, x0 + width).map((c) => ({ ...c, w: 100, h: 24, dots: c.dots.map((d) => ({ ...d, y: d.y * 0.3 })) }));
      const at = placeNames(cs, 320, 210, [[200, 0, 320, 160], [0, 0, 110, 90]], { gap: 14, through: true, most: 6, lit: [x0, Math.min(320, x0 + width)] }).map((p) => p && [p.x - 50, p.y - 12, p.x + 50, p.y + 12]).filter((r) => r);
      if (at.some((a, i) => at.some((b, k) => k > i && a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]))) bad.push(`part from ${x0} to ${x0 + width}: two names overlap`); }
  });
  await step('the empty side', () => { const cs = chips(5, 500, 720); place(cs, { lit: [500, 720], first: 1 }); eq('names go where the ground is empty', cs.map((c) => c.side), [1, 1, 1, 1, 1]); });
  await step('turning', () => { // step by step, as the figure does: no name changes its side or its dot
    const cs = chips(6, 500, 720), all = []; for (let k = 0; k <= 30; k++) { const next = chips(6, 500, 720, k); cs.forEach((c, i) => { c.dots = next[i].dots; }); const at = place(cs, { lit: [500 + k, 720 + k] }); all.push({ at, how: cs.map((c) => `${c.at}${c.side}`).join() }); }
    eq('ways to stand', new Set(all.map((a) => a.how)).size, 1); for (let k = 1; k < all.length; k++) all[k].at.forEach((r, i) => { if (Math.abs(r[0] - all[k - 1].at[i][0]) > 13) bad.push(`name ${i} jumps from ${all[k - 1].at[i][0]} to ${r[0]}`); });
  });
  await step('the chosen one comes first', () => { // it had no name before, and as many others as fit stand there already
    const cs = chips(7, 500, 720), late = cs[0]; place(cs.slice(1), { most: 6 }); eq('the others stand', cs.map((c) => c.at >= 0), [false, true, true, true, true, true, true]);
    place(cs, { most: 6 }); eq('without it, it finds no room', late.at, -1); const at = place(cs, { most: 6, chief: true }); need(at[0] && late.at >= 0, 'the chosen part has no name'); eq('names in all', at.filter((r) => r).length, 6);
  });
  await step('no two leader lines cross', () => {
    for (let n = 2; n <= 10; n++) { const cs = chips(n, 500, 720), at = place(cs, { lit: [500, 720] }), lines = cs.map((c, i) => at[i] && { side: c.side, a: [c.side > 0 ? at[i][0] : at[i][2], (at[i][1] + at[i][3]) / 2], b: [c.dots[c.at].x, c.dots[c.at].y] });
      const turn = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
      lines.forEach((p, i) => lines.slice(i + 1).forEach((q) => { if (p && q && p.side === q.side && turn(p.a, p.b, q.a) * turn(p.a, p.b, q.b) < 0 && turn(q.a, q.b, p.a) * turn(q.a, q.b, p.b) < 0) bad.push(`${n} names: two lines cross`); })); }
  });
  for (const nv of [1, 7, 60, 61, 5000]) { const s = spread({ nv }); need(s.length && s.length <= 121 && s.every((i) => i < nv), `${s.length} points for ${nv} vertices`); }

  /* ---- in the app ---- */
  let ui; const { settle } = await startApp({ stub: { './train': null, './nav': null, './movement/panel': null }, setup: (p, gl) => { ui = useTree(p, gl, read('src/index.html')); } }), { $, all, click, type, document } = ui;
  await step('the facts of a muscle', async () => {
    click('#t-mus'); type('#mfind', 'biceps brachii'); click('#mlist .mname'); await settle(); eq('the title has the focus, not the way out', document.activeElement === $('#card-h'), true);
    const order = $('#card').children, at = (s) => { const i = order.indexOf($(`#card ${s}`)); need(i >= 0, `no ${s} in the card`); return i; };
    need(at('.act') < at('.first') && at('.first') < at('.figacts') && at('.figacts') < at('.near'), 'the actions do not stand in order'); need($('#card .first .fav') && $('#card .first [aria-controls=card-guide]'), 'how to train it and the favourite do not stand first');
    eq('on the figure', all('#card .figacts button').map((b) => b.textContent), ['Centre it', 'Isolate', 'Fade others', 'Hide', 'Peel to here', 'What’s beneath']); eq('what is on, is marked', $('#card [data-a=fade]').getAttribute('aria-pressed'), 'true');
    click('#card .first [aria-controls=card-guide]'); eq('the guide opens under its button', [$('#card-guide').hidden, order.indexOf($('#card-guide'))], [false, at('.first') + 1]); click('#card .x');
    $('#mv-q').focus(); type('#mv-q', 'clavicle'); ui.key('Enter', $('#mv-q')); await settle(); eq('a bone', [$('#card h3').textContent, $('#card .first').hidden, all('#card .figacts button').map((b) => b.textContent)], ['Clavicle', true, ['Centre it']]); click('#card .x'); click('#t-mus');
  });
  await step('the corner of a phone', async () => { // its element tree gives every box 120 x 24: the whole name fits
    const mm = globalThis.matchMedia, { LINES } = JSON.parse(read('src/content.json')); globalThis.matchMedia = (q) => ({ ...mm(q), matches: /max-width:699/.test(q) });
    try { for (const { id, st } of LINES) { click('#t-lines'); if ($('#tab-lines').dataset.view === 'page') click('#allln'); click(`#lines [data-id="${id}"] .pick`); await settle(1500);
      for (let i = 0; i < st.length; i++) { click(all('#detail [data-st]')[i]); await settle(1500); const at = $('#labels .stname'), text = at.textContent; need(text.startsWith(String(i + 1)) && text.length > String(i + 1).length + 2, `${id} ${i + 1}: "${text}"`); if (/TFL|SCM|FDL|FHL|\(|undefined/.test(text)) bad.push(`${id} ${i + 1} is not written out: "${text}"`); if (id === 'LL' && i === 3) eq('in full', text, '4Tensor fasciae latae & gluteus maximus\u00a0/ medius'); } }
    } finally { globalThis.matchMedia = mm; } click('#home'); click('#t-mus');
  });
  await step('nothing is called that', async () => {
    type('#mfind', 'zzzz'); const text = $('#mlist').textContent; need(!/Closest|No exact match/.test(text) && text.includes('No muscle of the model is called “zzzz”'), text); const b = $('#mlist button'); eq('one way on', [all('#mlist button').length, b.textContent], [1, 'Search the whole atlas for “zzzz”']);
    type('#mfind', '<b>sciatic x</b>'); eq('markup is text', all('#mlist b').length, 0); type('#mfind', 'c6 zz'); click('#mlist button'); await settle(200); eq('the search has it', [$('#mv-q').value, document.activeElement === $('#mv-q'), $('#mv-list').hidden], ['c6 zz', true, false]);
    type('#mfind', 'soleos'); need($('#mlist').textContent.includes('Closest names') && all('#mlist .mname').length > 0, 'a slip finds nothing');
  });
  report(bad);
  return 'names keep off the parts they name, do not jump or cross, and the facts and an empty list show the way on';
}
