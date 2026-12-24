const ROWS = new Map();
function depthOf(p) { const n = p.n.toLowerCase(); for (const [k, d] of DEPTH_BY_NAME) if (n.includes(k)) return d; return DEPTH[p.k] || 2; }
function rowName(n) { return n.replace(/\s*\(.*?\)\s*/g, '').trim(); }
function initDissect() {
  // per-part metadata + rows (left/right merged)
  const bv = []; BONEP.forEach(b => { for (let i = 0; i < b.nv; i += 9) bv.push(b.pm[i * 3], b.pm[i * 3 + 1], b.pm[i * 3 + 2]); });
  MUSP.forEach(p => {
    p.depth = depthOf(p); p.region = REGION[p.k] || 'Chest & abdomen'; p.row = rowName(p.n);
    const id = p.row.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    if (!ROWS.has(id)) ROWS.set(id, { id, name: p.row, region: p.region, depth: p.depth, parts: [], key: p.k, size: 0, side: 'B' });
    const r = ROWS.get(id); r.parts.push(p); r.depth = Math.min(r.depth, p.depth); r.size += p.r; p.rowRef = r;
    // lift direction: away from the nearest bone point (outward from the skeleton)
    let best = 1e9, bx = 0, by = 0, bz = 0; const [cx, cy, cz] = p.c;
    for (let i = 0; i < bv.length; i += 3) { const d = (bv[i] - cx) ** 2 + (bv[i + 1] - cy) ** 2 + (bv[i + 2] - cz) ** 2; if (d < best) { best = d; bx = bv[i]; by = bv[i + 1]; bz = bv[i + 2]; } }
    const dir = new THREE.Vector3(cx - bx, (cy - by) * 0.3, cz - bz); if (dir.lengthSq() < 1e-8) dir.set(cx, 0, cz - 0.07); dir.normalize();
    const o = (STW + p.gid) * 4; td[o] = (dir.x * 0.5 + 0.5) * 255; td[o + 1] = (dir.y * 0.5 + 0.5) * 255; td[o + 2] = (dir.z * 0.5 + 0.5) * 255;
  });
  BONEP.forEach(p => { p.depth = 5; });
  tintTex.needsUpdate = true;
  renderMuscleList();
  updPeelUI();
}

/* ---- peel ---- */
const peelEl = $('#peel');
function topNames(depth, n) {
  const rs = [...ROWS.values()].filter(r => r.depth === depth && r.parts.some(p => p.d !== 1)).sort((a, b) => b.size - a.size);
  return rs.slice(0, n).map(r => r.name.toLowerCase());
}
function updPeelUI() {
  peelEl.querySelectorAll('[data-peel]').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.peel === S.peel)));
  $('#peel-prev').disabled = S.peel <= 0; $('#peel-next').disabled = S.peel >= 4;
  document.querySelectorAll('[data-depth]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.depth === (S.peel === 0 ? 's' : 'd'))));
}
function setPeel(n, opt = {}) {
  n = Math.max(0, Math.min(4, n)); const prev = S.peel; S.peel = n; updPeelUI();
  if (!V || !ALLP.length) return;
  applyAll();
  if (n === prev) return;
  let msg;
  if (n === 4) msg = 'Bones only: all four muscle layers removed.';
  else {
    const names = topNames(n + 1, 4);
    msg = `Layer ${n + 1} of 4 on top${names.length ? ': ' + names.join(', ') + '…' : ''}`;
    if (n > prev) pulseParts(MUSP.filter(p => p.depth === n + 1 && p._st === 'solid'));
  }
  if (!opt.silent) { showPeelCaption(msg); announce(msg); }
}
function showPeelCaption(msg) {
  capEl.style.setProperty('--lc', '#d6b88a'); capEl.innerHTML = `<b>PEEL</b>${msg}`; capEl.classList.add('on');
  clearTimeout(capTimer); capTimer = setTimeout(() => capEl.classList.remove('on'), 4200);
}
peelEl.querySelectorAll('[data-peel]').forEach(b => b.addEventListener('click', () => { S.autoPeeled = false; setPeel(+b.dataset.peel); }));
$('#peel-prev').addEventListener('click', () => setPeel(S.peel - 1));
$('#peel-next').addEventListener('click', () => setPeel(S.peel + 1));
$('#ghostrm').addEventListener('click', e => { S.ghostRemoved = !S.ghostRemoved; e.currentTarget.setAttribute('aria-pressed', String(S.ghostRemoved)); applyAll(); announce(S.ghostRemoved ? 'Removed layers shown as ghosts' : 'Removed layers hidden'); });
$('#mlabels').addEventListener('click', e => { S.labels = !S.labels; e.currentTarget.setAttribute('aria-pressed', String(S.labels)); queueMuscleLabels(0); announce(S.labels ? 'Muscle name labels on' : 'Muscle name labels off'); });

/* ---- row helpers ---- */
function rowParts(r, side) { return r.parts.filter(p => side === 'B' || p.s === side || p.s === 'C'); }
function sideTxt(side) { return side === 'L' ? 'left side' : side === 'R' ? 'right side' : 'both sides'; }
function focusParts(ps, pulse = true) {
  if (!ps.length) return;
  const md = Math.min(...ps.map(p => p.depth)); if (md <= S.peel && !S.solo.size) setPeel(md - 1, { silent: true });
  ps.forEach(p => S.hidden.delete(p.gid));
  const box = new THREE.Box3(); ps.forEach(p => { const c = new THREE.Vector3(...p.c).lerp(new THREE.Vector3(...p.cf), S.m); box.expandByPoint(c.clone().addScalar(p.r * 0.8)); box.expandByPoint(c.clone().addScalar(-p.r * 0.8)); });
  const c = box.getCenter(new THREE.Vector3());
  const back = ['Back', 'Hip & glute'].includes(ps[0].region) || /gluteus|hamstring|biceps femoris|semi|gastroc|soleus|triceps|infraspinatus|teres|rhomboid|erector|iliocostalis|longissimus|spinalis|multifidus|levator scapulae|splenius|trapezius|latissimus|popliteus|piriformis|gemellus|quadratus/i.test(ps[0].row);
  let az = Math.atan2(c.x * (Math.abs(c.x) > 0.12 ? 1.6 : 0.8), back ? -0.25 : 0.25); if (back && Math.abs(c.x) < 0.12) az = Math.PI + (c.x > 0 ? -0.35 : 0.35);
  frameBox(box, az);
  applyAll(); if (pulse) pulseParts(ps);
}
function focusRow(r, side, quiet) { focusParts(rowParts(r, side), true); if (!quiet) announce(`Focused on ${r.name}`); }
function isolateRow(r, side) {
  const ps = rowParts(r, side); const same = ps.length === S.solo.size && ps.every(p => S.solo.has(p.gid));
  S.solo.clear(); if (!same) ps.forEach(p => { S.solo.add(p.gid); S.hidden.delete(p.gid); });
  applyAll(); renderMuscleListState();
  if (!same) { focusParts(ps, true); announce(`Isolated ${r.name}, ${sideTxt(side)}; everything else is ghosted`); } else announce('Isolation cleared');
}
function toggleRowHidden(r, side) {
  const ps = rowParts(r, side); const allHidden = ps.every(p => S.hidden.has(p.gid));
  ps.forEach(p => allHidden ? S.hidden.delete(p.gid) : S.hidden.add(p.gid));
  applyAll(); renderMuscleListState(); announce(`${r.name} ${allHidden ? 'shown' : 'hidden'} (${sideTxt(side)})`);
}
function lev(a, b) { const m = a.length, n = b.length; const d = Array.from({ length: m + 1 }, (_, i) => [i]); for (let j = 1; j <= n; j++) d[0][j] = j; for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
function findRows(q) {
  q = q.toLowerCase().trim(); if (!q) return { hits: [...ROWS.values()], fuzzy: false };
  const hits = [...ROWS.values()].filter(r => r.name.toLowerCase().includes(q) || nameOf(r.key).toLowerCase().includes(q) || r.parts.some(p => p.n.toLowerCase().includes(q)));
  if (hits.length || q.length < 4) return { hits, fuzzy: false };
  const sc = [...ROWS.values()].map(r => { const words = r.name.toLowerCase().split(/\s+/); const s = Math.min(lev(q, r.name.toLowerCase()), ...words.map(w => lev(q, w))); return { r, s }; }).sort((a, b) => a.s - b.s);
  return { hits: sc.filter(x => x.s <= Math.max(3, q.length * 0.5)).slice(0, 5).map(x => x.r), fuzzy: true };
}

/* ---- muscles tab ---- */
const ICON = {
  eye: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1 8s2.6-4.5 7-4.5S15 8 15 8s-2.6 4.5-7 4.5S1 8 1 8z" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2" fill="currentColor"/></svg>',
  solo: '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>',
  focus: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
};
const mlist = $('#mlist'), mfind = $('#mfind');
function renderMuscleList() {
  const q = mfind.value; const { hits, fuzzy } = findRows(q); const set = new Set(hits);
  let html = fuzzy ? `<p class="mnote">No exact match for “${q.replace(/[<>&]/g, '')}”. Closest names:</p>` : '';
  REGIONS.forEach(reg => {
    const rs = [...ROWS.values()].filter(r => r.region === reg && set.has(r)).sort((a, b) => a.depth - b.depth || b.size - a.size);
    if (!rs.length) return;
    html += `<h3 class="mreg">${reg}<span>${rs.length}</span></h3><ul class="mrows">` + rs.map(r => {
      const hasSides = r.parts.some(p => p.s !== 'C');
      return `<li class="mrow" data-r="${r.id}"><button type="button" class="mname" title="Open ${r.name}">${r.name}</button><span class="lv l${r.depth}" title="Dissection layer ${r.depth} of 4">L${r.depth}</span>` +
        (hasSides ? `<button type="button" class="mside" aria-label="Side for ${r.name}: both sides">L+R</button>` : '<span class="mside na" aria-hidden="true">mid</span>') +
        `<button type="button" class="mi eye" aria-pressed="true" aria-label="Show or hide ${r.name}">${ICON.eye}</button><button type="button" class="mi solo" aria-pressed="false" aria-label="Isolate ${r.name}">${ICON.solo}</button><button type="button" class="mi foc" aria-label="Focus camera on ${r.name}">${ICON.focus}</button></li>`;
    }).join('') + '</ul>';
  });
  if (!hits.length) html += '<p class="mnote">No muscle matches. Try another name.</p>';
  if (!q) html += `<h3 class="mreg">Not in this model</h3><ul class="nim">${NOT_IN_MODEL.map(t => `<li>${t}</li>`).join('')}</ul>`;
  mlist.innerHTML = html;
  mlist.querySelectorAll('.mrow').forEach(li => {
    const r = ROWS.get(li.dataset.r);
    li.querySelector('.mname').addEventListener('click', e => { const ps = rowParts(r, r.side); focusParts(ps); openCard(ps[0] || r.parts[0], e.currentTarget); });
    const sb = li.querySelector('button.mside');
    if (sb) sb.addEventListener('click', () => { r.side = r.side === 'B' ? 'L' : r.side === 'L' ? 'R' : 'B'; renderMuscleListState(); announce(`${r.name}: ${sideTxt(r.side)}`); });
    li.querySelector('.eye').addEventListener('click', () => toggleRowHidden(r, r.side));
    li.querySelector('.solo').addEventListener('click', () => isolateRow(r, r.side));
    li.querySelector('.foc').addEventListener('click', () => focusRow(r, r.side));
  });
  renderMuscleListState();
}
function renderMuscleListState() {
  mlist.querySelectorAll('.mrow').forEach(li => {
    const r = ROWS.get(li.dataset.r); const ps = rowParts(r, r.side);
    const sb = li.querySelector('button.mside'); if (sb) { sb.textContent = r.side === 'B' ? 'L+R' : r.side; sb.setAttribute('aria-label', `Side for ${r.name}: ${sideTxt(r.side)}`); }
    li.querySelector('.eye').setAttribute('aria-pressed', String(!ps.every(p => S.hidden.has(p.gid))));
    li.querySelector('.solo').setAttribute('aria-pressed', String(ps.length && ps.every(p => S.solo.has(p.gid))));
    li.classList.toggle('peeled', r.depth <= S.peel);
  });
  $('#solo-chip').hidden = !S.solo.size;
}
mfind.addEventListener('input', () => renderMuscleList());
$('#m-all').addEventListener('click', () => { S.hidden.clear(); S.solo.clear(); applyAll(); renderMuscleListState(); announce('All muscles shown'); });
$('#m-reset').addEventListener('click', () => { S.hidden.clear(); S.solo.clear(); S.autoPeeled = false; mfind.value = ''; renderMuscleList(); setPeel(0, { silent: true }); applyAll(); camPreset('q'); announce('Dissection reset: all muscles, no isolation'); });
$('#solo-chip').addEventListener('click', () => { S.solo.clear(); applyAll(); renderMuscleListState(); announce('Isolation cleared'); });
document.querySelectorAll('[role=tab]').forEach(t => t.addEventListener('click', () => selectTab(t.dataset.tab)));
function selectTab(id) {
  document.querySelectorAll('[role=tab]').forEach(t => { const on = t.dataset.tab === id; t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1; });
  document.querySelectorAll('[role=tabpanel]').forEach(p => p.hidden = p.id !== 'tab-' + id);
}
$('.tabs').addEventListener('keydown', e => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { const ts = [...document.querySelectorAll('[role=tab]')]; const i = ts.findIndex(t => t.getAttribute('aria-selected') === 'true'); const n = ts[(i + (e.key === 'ArrowRight' ? 1 : ts.length - 1)) % ts.length]; selectTab(n.dataset.tab); n.focus(); } });

/* ---- card actions ---- */
function renderCardActs(p) {
  const el = card.querySelector('.acts');
  if (p.grp === 'b') { el.innerHTML = `<button type="button" data-a="focus">${ICON.focus}Focus</button>`; el.querySelector('button').addEventListener('click', () => { const c = new THREE.Vector3(...p.c).lerp(new THREE.Vector3(...p.cf), S.m); frameBox(new THREE.Box3().setFromCenterAndSize(c, new THREE.Vector3(p.r * 2, p.r * 2, p.r * 2)), null); }); return; }
  const r = p.rowRef, side = p.s === 'C' ? 'B' : p.s; const hidden = S.hidden.has(p.gid), solo = S.solo.has(p.gid);
  el.innerHTML = `<button type="button" data-a="hide">${ICON.eye}${hidden ? 'Show' : 'Hide'}</button><button type="button" data-a="solo" aria-pressed="${solo}">${ICON.solo}${solo ? 'Un-isolate' : 'Isolate'}</button><button type="button" data-a="focus">${ICON.focus}Focus</button><button type="button" data-a="peel">Peel to here</button><button type="button" data-a="beneath">What’s beneath</button>`;
  el.querySelector('[data-a=hide]').addEventListener('click', () => { toggleRowHidden(r, side); renderCardActs(p); });
  el.querySelector('[data-a=solo]').addEventListener('click', () => { isolateRow(r, side); renderCardActs(p); });
  el.querySelector('[data-a=focus]').addEventListener('click', () => focusRow(r, side));
  el.querySelector('[data-a=peel]').addEventListener('click', () => { S.solo.clear(); rowParts(r, side).forEach(q => S.hidden.delete(q.gid)); setPeel(p.depth - 1, { silent: true }); applyAll(); pulseParts(rowParts(r, side)); const m = `Peeled to layer ${p.depth}: ${r.name} is now on top`; showPeelCaption(m); announce(m); renderMuscleListState(); });
  el.querySelector('[data-a=beneath]').addEventListener('click', () => whatsBeneath(p));
}
function whatsBeneath(p) {
  const r = p.rowRef, side = p.s === 'C' ? 'B' : p.s; const mine = rowParts(r, side);
  mine.forEach(q => S.hidden.add(q.gid)); S.solo.clear();
  const cs = mine.map(q => new THREE.Vector3(...q.c));
  const cand = MUSP.filter(q => q.rowRef !== r && q.depth >= p.depth && !S.hidden.has(q.gid) && q.depth > S.peel && q.d !== 1)
    .map(q => { const c = new THREE.Vector3(...q.c); const d = Math.min(...cs.map(x => x.distanceTo(c))); return { q, d, lim: (p.r + q.r) * 0.75 }; })
    .filter(x => x.d < x.lim).sort((a, b) => (a.q.depth - b.q.depth) || a.d - b.d).slice(0, 7).map(x => x.q);
  applyAll(); renderMuscleListState(); renderCardActs(p);
  if (cand.length) pulseParts(cand);
  const names = [...new Set(cand.map(q => q.row.toLowerCase()))].slice(0, 5);
  const m = names.length ? `Beneath ${r.name.toLowerCase()}: ${names.join(', ')}` : `Nothing deeper nearby in the model under ${r.name.toLowerCase()}; bone lies beneath.`;
  showPeelCaption(m); announce(m + `. ${r.name} hidden.`);
}

/* ---- muscle name labels (from an ID render: largest visible areas first) ---- */
const mlab = $('#mlabels-layer'); const MLMAX = 20; let mlTimer = 0, mlEls = [];
const labRT = new THREE.WebGLRenderTarget(1, 1); let labBuf = null;
function queueMuscleLabels(ms = 220) { clearTimeout(mlTimer); if (!S.labels) { mlab.innerHTML = ''; mlEls = []; return; } mlab.classList.add('moving'); mlTimer = setTimeout(computeMuscleLabels, ms); }
if (V) V.controls.addEventListener('change', () => { if (S.labels) { mlab.classList.add('moving'); queueMuscleLabels(260); } });
function computeMuscleLabels() {
  if (!S.labels || !ALLP.length) return;
  const r = canvas.getBoundingClientRect(); const W = r.width, H = r.height; const sc = 4;
  const w = Math.max(1, Math.round(W / sc)), h = Math.max(1, Math.round(H / sc));
  if (labRT.width !== w || labRT.height !== h) { labRT.setSize(w, h); labBuf = new Uint8Array(w * h * 4); }
  const rd = V.renderer; rd.setRenderTarget(labRT); rd.setClearColor(0, 0); rd.clear(); rd.render(labelScene, V.camera); rd.readRenderTargetPixels(labRT, 0, 0, w, h, labBuf); rd.setRenderTarget(null); rd.setClearColor(0, 0);
  const acc = new Map();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; const id = labBuf[i] + labBuf[i + 1] * 256; if (!id) continue;
    const p = partByGid.get(id - 1); if (!p || p.grp !== 'm' || p.d === 1) continue;
    const key = p.row + '|' + p.s; let a = acc.get(key); if (!a) { a = { n: 0, sx: 0, sy: 0, name: p.row }; acc.set(key, a); }
    a.n++; a.sx += x; a.sy += (h - 1 - y);
  }
  const items = [...acc.values()].filter(a => a.n > 6).sort((a, b) => b.n - a.n);
  const placed = []; document.querySelectorAll('.controls .ctl, .camrow, .peel, .card.on, .lb:not(.hide)').forEach(e => { const b = e.getBoundingClientRect(); if (b.width) placed.push([b.left - r.left, b.top - r.top, b.right - r.left, b.bottom - r.top]); });
  const seen = new Set(); const out = [];
  for (const a of items) {
    if (out.length >= MLMAX) break;
    const x = a.sx / a.n * sc, y = a.sy / a.n * sc; const tw = Math.min(150, a.name.length * 6.4 + 14), th = 18;
    const rect = [x - tw / 2, y - th / 2, x + tw / 2, y + th / 2];
    if (rect[0] < 2 || rect[2] > W - 2 || rect[1] < 2 || rect[3] > H - 2) continue;
    if (placed.some(q => !(rect[2] < q[0] || rect[0] > q[2] || rect[3] < q[1] || rect[1] > q[3]))) continue;
    // same name twice only if far apart (left and right)
    if (seen.has(a.name) && out.some(o => o.name === a.name && Math.abs(o.x - x) < 120)) continue;
    placed.push(rect); seen.add(a.name); out.push({ x, y, name: a.name });
  }
  mlab.innerHTML = out.map(o => `<span class="ml" style="transform:translate(${(o.x).toFixed(0)}px,${(o.y).toFixed(0)}px) translate(-50%,-50%)">${o.name}</span>`).join('');
  mlab.classList.remove('moving');
}
