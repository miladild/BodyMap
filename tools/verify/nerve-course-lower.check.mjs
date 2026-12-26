// The nerve courses of the lower half against the model: every id is there, every path is joined to its nerve or to the nerve it comes
// from, runs on the right side, outside the bones and under the cover that pipeline/nerve-cover.mjs computes over muscles and bones, ends inside the muscle it is meant for, and passes the
// landmarks the textbook names. The same tests, less strict, on the female figure, where the points are moved with the body.
//   node tools/verify/nerve-course-lower.check.mjs    prints what was measured
import { pathToFileURL } from 'node:url';
import { read, has, report, need, root } from './lib.mjs';
import { Mesh, loadBody, curve, dist, sub, dot, length, warp } from '../../pipeline/nerve-geometry-lower.mjs';

export const name = 'nerves lower';

const IDS = ['spinal-cord-thoracolumbar', 'intercostal', 'subcostal', 'iliohypogastric', 'ilioinguinal', 'thoracolumbar-dorsal-rami', 'lumbar-plexus', 'genitofemoral', 'femoral', 'saphenous', 'obturator', 'sacral-plexus', 'superior-gluteal', 'inferior-gluteal', 'nerve-to-piriformis', 'nerve-to-obturator-internus', 'nerve-to-quadratus-femoris', 'pudendal', 'sciatic', 'tibial', 'common-fibular', 'deep-fibular', 'superficial-fibular', 'medial-plantar', 'lateral-plantar', 'sural'];
// the nerve or nerves a course comes from
const FROM = { intercostal: ['spinal-cord-thoracolumbar'], subcostal: ['spinal-cord-thoracolumbar'], 'thoracolumbar-dorsal-rami': ['intercostal', 'subcostal', 'lumbar-plexus', 'spinal-cord-thoracolumbar'], 'lumbar-plexus': ['spinal-cord-thoracolumbar'], 'sacral-plexus': ['spinal-cord-thoracolumbar', 'lumbar-plexus'], iliohypogastric: ['lumbar-plexus'], ilioinguinal: ['lumbar-plexus'], genitofemoral: ['lumbar-plexus'], femoral: ['lumbar-plexus'], obturator: ['lumbar-plexus'], saphenous: ['femoral'], 'superior-gluteal': ['sacral-plexus'], 'inferior-gluteal': ['sacral-plexus'], 'nerve-to-piriformis': ['sacral-plexus'], 'nerve-to-obturator-internus': ['sacral-plexus'], 'nerve-to-quadratus-femoris': ['sacral-plexus'], pudendal: ['sacral-plexus'], sciatic: ['sacral-plexus'], tibial: ['sciatic'], 'common-fibular': ['sciatic'], 'deep-fibular': ['common-fibular'], 'superficial-fibular': ['common-fibular'], 'medial-plantar': ['tibial'], 'lateral-plantar': ['tibial'], sural: ['tibial', 'common-fibular'] };
// muscle -> nerve that must reach it with a branch
const REACH = { 'Tensor fasciae latae': 'superior-gluteal', 'Gluteus medius': 'superior-gluteal', 'Gluteus minimus': 'superior-gluteal', 'Gluteus maximus': 'inferior-gluteal', Piriformis: 'nerve-to-piriformis', 'Obturator internus': 'nerve-to-obturator-internus', 'Gemellus superior': 'nerve-to-obturator-internus', 'Gemellus inferior': 'nerve-to-quadratus-femoris', 'Quadratus femoris': 'nerve-to-quadratus-femoris', 'Psoas major': 'lumbar-plexus', Iliacus: 'femoral', Pectineus: 'femoral', Sartorius: 'femoral', 'Rectus femoris': 'femoral', 'Vastus lateralis': 'femoral', 'Vastus intermedius': 'femoral', 'Vastus medialis': 'femoral', 'Obturator externus': 'obturator', 'Adductor longus': 'obturator', 'Adductor brevis': 'obturator', 'Adductor magnus': 'obturator', Gracilis: 'obturator', Semitendinosus: 'sciatic', Semimembranosus: 'sciatic', 'Biceps femoris': 'sciatic', Gastrocnemius: 'tibial', Soleus: 'tibial', Plantaris: 'tibial', Popliteus: 'tibial', 'Tibialis posterior': 'tibial', 'Flexor digitorum longus': 'tibial', 'Flexor hallucis longus': 'tibial', 'Tibialis anterior': 'deep-fibular', 'Extensor digitorum longus': 'deep-fibular', 'Extensor hallucis longus': 'deep-fibular', 'Fibularis tertius': 'deep-fibular', 'Extensor digitorum brevis': 'deep-fibular', 'Extensor hallucis brevis': 'deep-fibular', 'Fibularis longus': 'superficial-fibular', 'Fibularis brevis': 'superficial-fibular', 'Abductor hallucis': 'medial-plantar', 'Flexor digitorum brevis': 'medial-plantar', 'Flexor hallucis brevis': 'medial-plantar', 'First lumbrical of foot': 'medial-plantar', 'Flexor accessorius': 'lateral-plantar', 'Abductor digiti minimi of foot': 'lateral-plantar', 'Adductor hallucis': 'lateral-plantar', 'Dorsal interossei of foot': 'lateral-plantar', 'Rectus abdominis': 'intercostal', Pyramidalis: 'subcostal', 'Quadratus lumborum': 'subcostal', Multifidus: 'thoracolumbar-dorsal-rami', 'Longissimus thoracis': 'thoracolumbar-dorsal-rami', 'Iliocostalis lumborum': 'thoracolumbar-dorsal-rami' };
// The model has no canal in the sacrum: the roots to its openings and their first centimetre cross it.
const THROUGH = { 'spinal-cord-thoracolumbar': ['Sacrum', 'Intervertebral disk of fifth lumbar vertebra'], 'sacral-plexus': ['Sacrum'] };
const TOL = { bone: 0.0005, muscle: 0.0002, cover: 0.0009, join: 0.0015, shallow: 0.005, loose: 0.009 }; // metres: into bone, out of the muscle at the end, under the cover, gap where paths meet;
// a point less than `shallow` below the cover lies at most `loose` away from a muscle or a bone: a nerve under the skin runs on them, not in the air beside them

const mm = (x) => (x * 1000).toFixed(1) + ' mm', seg = (p, a, b) => { const d = sub(b, a), t = Math.max(0, Math.min(1, dot(sub(p, a), d) / (dot(d, d) || 1))); return dist(p, [0, 1, 2].map((k) => a[k] + d[k] * t)); };
const off = (p, line) => { let m = Infinity; for (let i = 1; i < line.length; i++) m = Math.min(m, seg(p, line[i - 1], line[i])); return m; };

/** Depth in bone, depth under the cover, distance to the tissue and the end in its muscle, for all paths. */
function measure(B, courses, move = (p) => p) {
  const bones = B.bones.filter((b) => b.side !== 'L'), tissue = B.all.filter((b) => b.side !== 'L'), out = [];
  for (const id of IDS) courses[id].paths.forEach((path, i) => {
    const line = curve(path.points.map(move), 0.002), r = { id, i, to: path.to, bone: 0, in: '', cover: Infinity, loose: 0, out: -1, end: null }, whole = length(line); let run = 0;
    for (const [k, p] of line.entries()) {
      if (k) run += dist(p, line[k - 1]); const radius = path.r0 + (path.r1 - path.r0) * run / whole;
      for (const b of bones) { if (THROUGH[id]?.includes(b.n) || [0, 1, 2].some((k) => p[k] < b.lo[k] || p[k] > b.hi[k]) || !b.inside(p)) continue; const d = b.closest(p).d; if (d > r.bone) { r.bone = d; r.in = b.n; r.at = p; } }
      const s = B.cover.closest(p, 0.008), inside = B.cover.inside(p), under = inside ? s?.d ?? 1 : -(s?.d ?? 1); r.cover = Math.min(r.cover, under);
      if (under < TOL.shallow) { let d = 0.03; for (const b of tissue) if ([0, 1, 2].every((k) => p[k] > b.lo[k] - d && p[k] < b.hi[k] + d)) d = b.closest(p, d)?.d ?? d; if (d > r.loose) { r.loose = d; r.off = p; } } r.out = Math.max(r.out, radius - under);
    }
    if (path.to) { const p = line.at(-1); r.end = Math.min(...B.heads(path.to).map((m) => (m.inside(p) ? 0 : m.closest(p).d))); }
    out.push(r);
  });
  return out;
}

export async function run(log) {
  need(has('src/nerve/courses-lower.json'), 'src/nerve/courses-lower.json is missing: run node pipeline/nerves_lower.mjs');
  const { courses } = JSON.parse(read('src/nerve/courses-lower.json')), muscles = Object.keys(JSON.parse(read('src/muscle/attachments.json'))), bad = [], here = pathToFileURL(root + '/');
  const ids = Object.keys(courses); for (const id of IDS) if (!courses[id]) bad.push(`${id} has no course`); for (const id of ids) if (!IDS.includes(id)) bad.push(`${id} is not a nerve of the lower half`); report(bad);

  // shape of the data
  for (const id of IDS) courses[id].paths.forEach((p, i) => {
    const at = `${id} ${i}`; if (!(p.points?.length >= 2) || !p.points.flat().every(Number.isFinite) || p.points.some((q) => q.length !== 3)) { bad.push(`${at}: bad points`); return; }
    if (p.to !== '' && !muscles.includes(p.to)) bad.push(`${at}: "${p.to}" is not in attachments.json`);
    if (!(p.r0 >= p.r1 * 0.5 && p.r1 >= 0.0004 && p.r0 <= 0.005)) bad.push(`${at}: radii ${p.r0}, ${p.r1}`); if (i === 0 && p.r0 < 0.001) bad.push(`${at}: trunk too thin`);
    if (p.points.some((q) => q[0] > 0.0005)) bad.push(`${at}: crosses to the left side`);
    for (let k = 1; k < p.points.length; k++) if (dist(p.points[k], p.points[k - 1]) < 0.0004) bad.push(`${at}: two points in one place`);
    const c = curve(p.points, 0.002); for (let k = 3; k < c.length - 3; k++) { const a = sub(c[k], c[k - 3]), b = sub(c[k + 3], c[k]); if (dot(a, b) < -0.2 * Math.hypot(...a) * Math.hypot(...b)) { bad.push(`${at}: turns back on itself at ${c[k].map((v) => v.toFixed(3))}`); break; } }
  });
  report(bad);

  // every path starts on its own nerve or on the one it comes from; so everything leads back to the cord
  const lines = Object.fromEntries(IDS.map((id) => [id, courses[id].paths.map((p) => curve(p.points, 0.002))])); let gap = 0;
  for (const id of IDS) lines[id].forEach((l, i) => { if (id === IDS[0] && i === 0) return; const on = [...lines[id].slice(0, i), ...(FROM[id] ?? []).flatMap((f) => lines[f])], d = Math.min(...on.map((o) => off(l[0], o))); gap = Math.max(gap, d); if (d > TOL.join) bad.push(`${id} ${i}: starts ${mm(d)} away from any nerve it can come from`); });

  for (const [m, id] of Object.entries(REACH)) if (!courses[id].paths.some((p) => p.to === m)) bad.push(`${id} has no branch to ${m}`);

  // the male figure
  const B = loadBody(here), male = measure(B, courses);
  for (const r of male) {
    if (r.bone > TOL.bone) bad.push(`${r.id} ${r.i}${r.to ? ' to ' + r.to : ''}: ${mm(r.bone)} inside ${r.in} at ${r.at.map((v) => v.toFixed(3))}`);
    if (r.cover < TOL.cover) bad.push(`${r.id} ${r.i}: ${mm(r.cover)} under the cover`); if (r.out > 0) bad.push(`${r.id} ${r.i}: its tube comes ${mm(r.out)} out of the cover`);
    if (r.loose > TOL.loose) bad.push(`${r.id} ${r.i}: hangs ${mm(r.loose)} off the muscles and bones at ${r.off.map((v) => v.toFixed(3))}`);
    if (r.end > TOL.muscle) bad.push(`${r.id} ${r.i}: ends ${mm(r.end)} outside ${r.to}`);
  }

  // the big trunks run between the muscles, not through them; the ones they really pierce or that cover them are listed
  const PIERCES = { femoral: ['Psoas major'], obturator: ['Psoas major'], 'superior-gluteal': ['Gluteus medius', 'Tensor fasciae latae'], 'common-fibular': ['Fibularis longus'], 'deep-fibular': ['Fibularis longus', 'Extensor digitorum longus'], 'superficial-fibular': ['Fibularis longus'] };
  for (const id of ['femoral', 'saphenous', 'obturator', 'superior-gluteal', 'pudendal', 'sciatic', 'tibial', 'common-fibular', 'deep-fibular', 'superficial-fibular', 'sural', 'medial-plantar', 'lateral-plantar']) for (const m of B.muscles) {
    if (m.side === 'L' || PIERCES[id]?.includes(m.base)) continue; let deep = 0; for (const p of lines[id][0]) if (m.inside(p)) deep = Math.max(deep, m.closest(p).d); if (deep > 0.0045) bad.push(`${id} runs ${mm(deep)} deep through ${m.n}`);
  }

  // landmarks
  const { get } = B, trunk = (id, i = 0) => lines[id][i], y = (id, h) => trunk(id).filter((p) => Math.abs(p[1] - h) < 0.0025), mid = (n, h) => get(n).middle(h), must = (ok, text) => { if (!ok) bad.push(text); };
  const nearTo = (id, n, max, text) => { const m = get(n), d = Math.min(...trunk(id).map((p) => m.closest(p)?.d ?? 1)); must(d <= max, `${text}: ${mm(d)}`); };
  const lig = get('Inguinal ligament'), hip = get('Hip bone'), piri = get('Piriformis'), fib = get('Fibula'), tib = get('Tibia'), fem = get('Femur');
  { const p = y('femoral', (lig.lo[1] + lig.hi[1]) / 2)[0], l = p && mid('Inguinal ligament', p[1]); must(p && p[2] < l[2], 'the femoral nerve does not pass under the inguinal ligament'); }
  { const p = trunk('sciatic').filter((q) => q[0] > piri.lo[0] && q[0] < piri.hi[0] && q[1] > hip.lo[1]), c = p.map((q) => [q, piri.cut(q[0], 0)]).filter(([, k]) => k.length); must(c.some(([q, k]) => q[1] < Math.min(...k.map((v) => v[1]))), 'the sciatic nerve does not pass below piriformis'); }
  { const h = get('Quadratus femoris'), m = (h.lo[1] + h.hi[1]) / 2, p = y('sciatic', m)[0], t = Math.min(...hip.cut(m).map((v) => v[0])), g = Math.min(...fem.cut(m).map((v) => v[0])); must(p && p[0] < t && p[0] > g && p[2] < h.middle(m)[2], 'the sciatic nerve does not run behind quadratus femoris between sit bone and trochanter'); }
  { const h = fib.hi[1] - (fib.hi[1] - fib.lo[1]) * 0.085, c = mid('Fibula', h), p = y('common-fibular', h)[0] ?? trunk('common-fibular').at(-1); must(p[0] < c[0] && dist(p, c) < 0.02, 'the common fibular nerve does not round the neck of the fibula'); }
  { const h = tib.lo[1] + 0.008, p = y('tibial', h)[0], c = mid('Tibia', h); must(p && p[2] < c[2], 'the tibial nerve does not pass behind the inner ankle'); }
  { const h = tib.lo[1] + 0.008, p = y('saphenous', h)[0], c = mid('Tibia', h); must(p && p[2] > c[2], 'the saphenous nerve does not pass in front of the inner ankle'); }
  { const h = fib.lo[1] + 0.008, p = y('sural', h)[0], c = mid('Fibula', h); must(p && p[2] < c[2], 'the sural nerve does not pass behind the outer ankle'); }
  nearTo('superior-gluteal', 'Gluteus minimus', 0.002, 'superior gluteal nerve to gluteus minimus'); nearTo('obturator', 'Obturator externus', 0.006, 'obturator nerve to obturator externus'); nearTo('deep-fibular', 'Interosseous membrane of leg', 0.006, 'deep fibular nerve to the membrane of the leg');
  // obturator foramen: a sheet spanned over the hole, from the upper branch of the pubis to the sit bone; the nerve has to go through it
  { const at = (k, f) => hip.lo[k] + (hip.hi[k] - hip.lo[k]) * f, pts = [], idx = []; for (let x = -0.049; x < -0.027; x += 0.002) { const c = hip.cut(x, 0), up = c.filter((p) => p[2] > at(2, 0.62)), low = c.filter((p) => p[1] < at(1, 0.24) && p[2] < at(2, 0.62)), pick = (q, s) => q.reduce((u, p) => (s * (p[1] + p[2]) > s * (u[1] + u[2]) ? p : u)); if (up.length && low.length) pts.push(...pick(up, -1), ...pick(low, 1)); }
    need(pts.length > 48, 'no hole found in the hip bone'); for (let i = 0; i + 3 < pts.length / 3; i += 2) idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
    const sheet = new Mesh({ n: 'foramen', l: 'bone', s: 'R' }, pts, idx); let n = 0; for (const l of [trunk('obturator'), trunk('obturator', 1)]) for (let i = 1; i < l.length; i++) { const d = sub(l[i], l[i - 1]); n += sheet.hits(l[i - 1], d.map((v) => v || 1e-12)).filter((t) => t <= 1).length; }
    must(n === 1, `the obturator nerve crosses the obturator foramen ${n} times`); }
  { const s = hip.extreme([0.51, 0, -0.86], (p) => p[1] > hip.hi[1] - 0.72 * (hip.hi[1] - hip.lo[1]) && p[1] < hip.hi[1] - 0.58 * (hip.hi[1] - hip.lo[1])), d = off(s, trunk('pudendal')); must(d < 0.012, `the pudendal nerve passes ${mm(d)} from the ischial spine`); }
  const TH = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth', 'Seventh', 'Eighth', 'Ninth', 'Tenth', 'Eleventh', 'Twelfth'];
  const long = lines.intercostal.filter((l) => dist(l[0], [0, l[0][1], l[0][2]]) < 0.002); need(long.length === 11, `${long.length} intercostal trunks instead of 11`); long.sort((a, b) => b[0][1] - a[0][1]); long.push(trunk('subcostal'));
  long.forEach((l, i) => { const rib = get(TH[i] + ' rib'), next = i < 11 ? get(TH[i + 1] + ' rib') : null, on = l.filter((p) => p[0] < rib.lo[0] * 0.5 && rib.closest(p, 0.006)); must(length(on) > length(l) * 0.2, `T${i + 1} does not follow its rib`); const below = on.filter((p) => { const c = rib.closest(p); return c.q[1] >= p[1] - 0.002; }); must(below.length > on.length * 0.8, `T${i + 1} is not at the lower edge of its rib`); if (next) { const bad2 = on.filter((p) => next.closest(p).q[1] > p[1] + 0.001).length; must(bad2 < on.length * 0.15, `T${i + 1} sinks below the next rib`); } });
  { const inside = trunk(IDS[0]).filter((p) => Math.abs(p[0]) < 0.002).length; must(inside === trunk(IDS[0]).length, 'the spinal cord leaves the midline'); }
  report(bad);

  // the female figure: the points move with the bones and muscles around them
  const F = loadBody(here, true), female = measure(F, courses, warp(B, F));
  const worst = (list, f) => list.reduce((a, b) => (f(b) > f(a) ? b : a)), fb = worst(female, (r) => r.bone), fs = worst(female, (r) => -r.cover), fe = worst(female.filter((r) => r.to), (r) => r.end);
  const fo = worst(female, (r) => r.out); if (fo.out > 0.0005) bad.push(`female: the tube of ${fo.id} ${fo.i} comes ${mm(fo.out)} out of the cover`);
  if (fb.bone > 0.002) bad.push(`female: ${fb.id} ${fb.i} runs ${mm(fb.bone)} inside ${fb.in}`); if (fs.cover < 0.0005) bad.push(`female: ${fs.id} ${fs.i} is ${mm(fs.cover)} under the cover`); if (fe.end > 0.002) bad.push(`female: ${fe.id} ${fe.i} ends ${mm(fe.end)} outside ${fe.to}`);
  report(bad);

  const mb = worst(male, (r) => r.bone), ms = worst(male, (r) => -r.cover), ml = worst(male, (r) => r.loose); log?.({ male, female, gap });
  return `${IDS.length} nerves, ${male.length} paths, ${male.filter((r) => r.to).length} end in their muscle; at most ${mm(mb.bone)} into bone, at least ${mm(ms.cover)} under the cover, at most ${mm(ml.loose)} off the tissue under it (female ${mm(fb.bone)}, ${mm(fs.cover)})`;
}

if (process.argv[1]?.endsWith('nerve-course-lower.check.mjs')) run().then(console.log, (e) => { console.error(e.message); process.exitCode = 1; });
