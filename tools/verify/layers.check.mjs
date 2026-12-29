// Muscle navigation (src/muscle) against textbook anatomy, on the real body data: what lies over and under a muscle, what touches it, from where it
// shows, and how long each answer takes, male and female, one side and both. The attachment table names real bones that its muscle reaches in the model.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, report, root } from './lib.mjs';

export const name = 'layers';
const LIMIT = 60; // ms for the best of three; about 30 is wanted on an idle PC, and the other checks run at the same time

export async function run() {
  const N = await bundle(`export * from './muscle/geometry'; export { contacts } from './movement/contact'; export { attachments, boneNames, NOT_OVER, OVER } from './muscle/anatomy'; export { default as TABLE } from './muscle/attachments.json'; export { DEPTH, DEPTH_BY_NAME, rowName } from './dissect-data'; export { fetchPack } from './mesh/decode'; export { mergePack, attachViews } from './mesh/merge';`);
  globalThis.fetch = async (url) => { const b = readFileSync(join(root, 'dist', String(url).split('/').pop())); return new Response(b, { headers: { 'content-length': String(b.length) } }); };
  const load = async (k, base) => N.attachViews(N.mergePack(await N.fetchPack(k + '.json', () => {}), base)).parts;
  const muscles = await load('muscles', 0), bones = await load('bones', 512);
  for (const p of muscles) { const n = p.n.toLowerCase(); p.depth = (N.DEPTH_BY_NAME.find(([k]) => n.includes(k)) ?? [0, N.DEPTH[p.k] || 2])[1]; p.row = N.rowName(p.n); } // as makeRows in src/muscle/rows.ts
  for (const p of bones) { p.depth = 5; p.row = p.n; }

  const bad = [], pick = (row, side) => muscles.filter((p) => p.row === row && (side === 'B' || p.s === side));
  let slowest = 0, slowWhat = '', calls = 0;
  const timed = (what, f) => { let best = Infinity, out; for (let i = 0; i < 3; i++) { const t = performance.now(); out = f(); best = Math.min(best, performance.now() - t); } calls++; if (best > slowest) { slowest = best; slowWhat = what; } return out; };
  const rows = (list) => [...new Set(list.map((o) => o.part.row))];

  for (const [side, m] of [['L', 0], ['R', 1], ['B', 0.5]]) {
    const at = `(${side}, m ${m})`;
    const ask = (row) => {
      const sel = pick(row, side); if (!sel.length) throw new Error(`no muscle ${row}`);
      const l = timed(`layering ${row}`, () => N.layering(sel, muscles, bones, m)), nb = timed(`neighbours ${row}`, () => N.neighbours(sel, muscles, m));
      const view = timed(`bestView ${row}`, () => N.bestView(sel, muscles, bones, m));
      l.next.forEach((p, i) => { if (!p !== !(i ? l.under : l.over).length || (p && !(i ? l.under : l.over).some((o) => o.part === p))) bad.push(`${row} ${at}: the next layer is not in the list`); });
      for (const o of [...l.over, ...l.under, ...nb]) {
        if (sel.includes(o.part)) bad.push(`${row} ${at}: lists itself`);
        if (!(o.share > 0 && o.share <= 1)) bad.push(`${row} ${at}: share ${o.share}`);
        if (side !== 'B' && o.part.s !== 'C' && o.part.s !== side && !(nb.includes(o) && /Rhomboid|Trapezius/.test(row))) bad.push(`${row} ${at}: lists ${o.part.n} of the other side`); // those meet their twin at the spine
      }
      if ([...l.over, ...l.under].some((o) => o.part.d === 1)) bad.push(`${row} ${at}: a tendon or fascia is listed as a layer`);
      if (Math.abs(Math.hypot(...view.dir) - 1) > 1e-6 || Math.abs(view.dir[1]) > 0.35 || !(view.seen >= 0 && view.seen <= 1)) bad.push(`${row} ${at}: view ${view.dir} ${view.seen}`);
      return { over: rows(l.over), under: rows(l.under), near: rows(nb), next: l.next.map((p) => p?.row), floor: l.floor?.n, view };
    };
    const has = (what, list, ...want) => { for (const w of want) if (!list.some((x) => (w instanceof RegExp ? w.test(x) : x === w))) bad.push(`${what} ${at}: ${w} is missing from [${list.join(', ')}]`); };
    const not = (what, list, ...unwanted) => { for (const w of unwanted) if (list.some((x) => (w instanceof RegExp ? w.test(x) : x === w))) bad.push(`${what} ${at}: ${w} does not belong in [${list.join(', ')}]`); };
    const wall = ['External oblique', 'Internal oblique', 'Transversus abdominis'];

    const psoas = ask('Psoas major');
    has('over psoas', psoas.over, ...wall); not('under psoas', psoas.under, ...wall, 'Rectus abdominis');
    has('next to psoas', psoas.near, 'Iliacus', ...(side === 'B' ? [] : ['Quadratus lumborum'])); // a small contact, lost when the samples are spread over both sides
    const vint = ask('Vastus intermedius');
    has('over vastus intermedius', vint.over, 'Rectus femoris'); if (vint.over[0] !== 'Rectus femoris') bad.push(`over vastus intermedius ${at}: ${vint.over[0]} is outermost`);
    not('under vastus intermedius', vint.under, 'Rectus femoris');
    const rect = ask('Rectus femoris');
    has('under rectus femoris', rect.under, 'Vastus intermedius'); not('over rectus femoris', rect.over, /Vastus/);
    for (const r of ['Rhomboid major', 'Rhomboid minor']) { const x = ask(r); has(`over ${r}`, x.over, 'Trapezius'); not(`under ${r}`, x.under, 'Trapezius'); if (!(x.view.dir[2] < -0.7)) bad.push(`${r} ${at}: best seen from ${x.view.dir}, not from behind`); }
    const trap = ask('Trapezius'); not('over trapezius', trap.over, /Rhomboid|Erector|Splenius|Supraspinatus/); has('under trapezius', trap.under, 'Rhomboid major', 'Supraspinatus');
    const sol = ask('Soleus');
    has('over soleus', sol.over, 'Gastrocnemius'); not('under soleus', sol.under, 'Gastrocnemius'); has('under soleus', sol.under, 'Tibialis posterior'); has('next to soleus', sol.near, 'Gastrocnemius');
    const gas = ask('Gastrocnemius');
    has('under gastrocnemius', gas.under, 'Soleus'); not('over gastrocnemius', gas.over, 'Soleus', 'Tibialis posterior'); if (!(gas.view.dir[2] < -0.5 && gas.view.seen > 0.8)) bad.push(`gastrocnemius ${at}: view ${gas.view.dir} shows ${gas.view.seen}`);
    const bi = ask('Biceps brachii');
    has('under biceps', bi.under, 'Brachialis'); not('over biceps', bi.over, 'Brachialis'); has('next to biceps', bi.near, 'Brachialis'); if (!(bi.view.dir[2] > 0.7)) bad.push(`biceps ${at}: best seen from ${bi.view.dir}, not from the front`);
    const bra = ask('Brachialis'); has('over brachialis', bra.over, 'Biceps brachii'); not('under brachialis', bra.under, 'Biceps brachii');
    const pm = ask('Pectoralis minor'); has('over pectoralis minor', pm.over, 'Pectoralis major'); not('under pectoralis minor', pm.under, 'Pectoralis major');
    const gm = ask('Gluteus minimus'); has('over gluteus minimus', gm.over, 'Gluteus medius'); not('under gluteus minimus', gm.under, 'Gluteus medius', 'Gluteus maximus');
    const tp = ask('Tibialis posterior'); has('over tibialis posterior', tp.over, 'Soleus'); not('over tibialis posterior', tp.over, 'Tibialis anterior', /Extensor/);
    const sub = ask('Subscapularis'); if (sub.over.length) bad.push(`over subscapularis ${at}: only the shoulder blade lies there, not ${sub.over.join(', ')}`); has('under subscapularis', sub.under, 'Serratus anterior');
    not('over gluteus minimus', gm.over, ...wall); if (gm.under.length || gm.floor !== 'Hip bone') bad.push(`under gluteus minimus ${at}: ${gm.under.join(', ')} ${gm.floor}`);
    for (const r of ['Supraspinatus', 'Infraspinatus']) { const x = ask(r); has(`over ${r}`, x.over, 'Trapezius', 'Deltoid'); if (x.under.length || x.floor !== 'Scapula') bad.push(`under ${r} ${at}: ${x.under.join(', ')} ${x.floor}`); }
    not('over rhomboid major', ask('Rhomboid major').over, 'Infraspinatus'); not('over brachialis', bra.over, /Triceps|Flexor/); not('over soleus', sol.over, /Fibularis/);
    const gmax = ask('Gluteus maximus'); has('under gluteus maximus', gmax.under, 'Gluteus medius', 'Piriformis', 'Quadratus femoris'); if (gmax.over.length) bad.push(`over gluteus maximus ${at}: ${gmax.over.join(', ')}`);
    const pma = ask('Pectoralis major'); has('under pectoralis major', pma.under, 'Pectoralis minor', 'Subclavius');
    const al = ask('Adductor longus'); has('under adductor longus', al.under, 'Adductor brevis', 'Adductor magnus'); has('over adductor magnus', ask('Adductor magnus').over, 'Adductor longus', 'Adductor brevis');
    const eo = ask('External oblique'); if (eo.next[1] !== 'Internal oblique') bad.push(`external oblique ${at}: deeper leads to ${eo.next[1]}`);
    for (const [row, up, down] of [['Gluteus medius', 'Gluteus maximus', 'Gluteus minimus'], ['Soleus', 'Gastrocnemius'], ['Internal oblique', 'External oblique', 'Transversus abdominis'], ['Vastus intermedius'], ['Flexor digitorum superficialis', undefined, 'Flexor digitorum profundus'], ['Semimembranosus', 'Semitendinosus', 'Adductor magnus']]) { const x = ask(row); if ((up && x.next[0] !== up) || (down && x.next[1] !== down)) bad.push(`${row} ${at}: the next layers are ${x.next.join(' and ')}`); }
    const ta = ask('Transversus abdominis'); has('over transversus', ta.over, 'Internal oblique', 'External oblique'); if (ta.over.indexOf('External oblique') > ta.over.indexOf('Internal oblique')) bad.push(`over transversus ${at}: not outermost first: ${ta.over.join(', ')}`);
  }
  // every muscle of the model is in the table, its bones exist, and in the model they lie at the muscle (the tendons named here are parts of their own, or not modelled)
  const FAR = { Gastrocnemius: 'Calcaneus', Soleus: 'Calcaneus', 'Tensor fasciae latae': 'Tibia' }, SHORT = new Set(['Extensor digiti minimi', 'Iliocostalis lumborum', 'Longissimus capitis', 'Lumbricals of hand', 'Semispinalis capitis', 'Thoracolumbar fascia']) /* drawn shorter than in the textbook */, rowsOf = new Set(muscles.map((p) => p.row)); let bonesNamed = 0;
  for (const row of rowsOf) if (!N.TABLE[row]) bad.push(`attachments.json: ${row} is missing`);
  for (const [row, [start, end, note]] of Object.entries(N.TABLE)) {
    if (!rowsOf.has(row)) { bad.push(`attachments.json: ${row} is not in the model`); continue; }
    if (!start && !end && !note) bad.push(`attachments.json: ${row} says nothing`);
    const sel = muscles.filter((p) => p.row === row && p.s !== 'R'), named = [...N.boneNames(start), ...N.boneNames(end)], shown = N.attachments(sel[0], bones);
    if ([...shown.start, ...shown.end].reduce((n, g) => n + g.bones.length, 0) !== named.length) bad.push(`attachments.json ${row}: a bone is not in the model: ${named.map((b) => b.name).join(', ')}`);
    for (const { name } of named) {
      const b = bones.find((x) => x.n === name && x.s !== 'R'); if (!b || FAR[row] === name) continue; bonesNamed++;
      let best = Infinity; for (const p of sel) for (let i = 0; i < p.pm.length; i += 9) for (let k = 0; k < b.pm.length; k += 9) { const d = (p.pm[i] - b.pm[k]) ** 2 + (p.pm[i + 1] - b.pm[k + 1]) ** 2 + (p.pm[i + 2] - b.pm[k + 2]) ** 2; if (d < best) best = d; }
      if (Math.sqrt(best) > 0.03 && !SHORT.has(row)) bad.push(`attachments.json ${row}: ${name} is ${(Math.sqrt(best) * 1000).toFixed(0)} mm away in the model`);
    }
  }
  for (const pair of [...N.OVER, ...N.NOT_OVER]) { for (const row of pair.split('>')) if (!rowsOf.has(row)) bad.push(`anatomy.ts: no muscle ${row}`); if (N.OVER.has(pair) && N.NOT_OVER.has(pair)) bad.push(`anatomy.ts: ${pair} is in both lists`); }
  // the touching muscles of the movement search: true neighbours are found with the bones they share, muscles that only hang side by side are not
  for (const m of [0, 1]) {
    const pairs = (...keys) => new Map(timed(`contacts of ${keys.length} muscles`, () => N.contacts(keys, muscles, m)).map((c) => [`${c.a} ${c.b}`, c]));
    const want = (got, pair, ...bones) => { const c = got.get(pair); if (!c) bad.push(`contacts (m ${m}): ${pair} is missing`); else for (const b of bones) if (!c.bones.includes(b)) bad.push(`contacts (m ${m}): ${pair} share [${c.bones}], not ${b}`); };
    const no = (got, ...list) => { for (const p of list) if (got.has(p)) bad.push(`contacts (m ${m}): ${p} do not touch`); };
    const press = pairs('pecMajor', 'triceps', 'deltoid'); want(press, 'pecMajor deltoid', 'clavicle', 'humerus'); want(press, 'triceps deltoid', 'scapula'); no(press, 'pecMajor triceps');
    const pull = pairs('lat', 'biceps', 'brachialis', 'teresMajor', 'trapezius'); want(pull, 'lat teresMajor', 'humerus'); want(pull, 'biceps brachialis'); want(pull, 'lat trapezius', 'thoracic vertebrae'); no(pull, 'lat biceps', 'biceps trapezius');
    const squat = pairs('vastLat', 'vastMed', 'vastInt', 'gluteMax', 'rectusFem', 'soleus'); want(squat, 'vastInt rectusFem', 'patella'); no(squat, 'gluteMax rectusFem', 'gluteMax soleus', 'vastLat soleus');
  }
  for (const f of ['layering', 'neighbours', 'bestView']) { const out = f === 'neighbours' ? N[f]([], muscles, 0) : N[f]([], muscles, bones, 0); if (f === 'neighbours' ? out.length : f === 'layering' ? out.over.length + out.under.length : out.seen) bad.push(`${f} of nothing is not empty`); }
  if (slowest > LIMIT) bad.push(`${slowWhat} takes ${slowest.toFixed(0)} ms`);
  report([...new Set(bad)]);
  return `${calls} answers and ${bonesNamed} attachments agree with the anatomy, the slowest ${slowWhat} in ${slowest.toFixed(0)} ms`;
}
