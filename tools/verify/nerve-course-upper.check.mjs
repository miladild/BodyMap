// src/nerve/courses-upper.json: every nerve is there, connected, under the cover that nerve-cover.mjs computes over the muscles and bones, outside the bones, its branches end inside
// their muscle, and it passes the landmarks that the textbook course names. The model is read from dist/*.json (male figure).
//   node tools/verify/nerve-course-upper.check.mjs --list   prints every finding and the closest calls
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { has, home, read, report, root } from './lib.mjs';
const { Model, dist, lerp, nearestOnPath, pathLength, sub, unit, dot } = await import(new URL('../../pipeline/nerves_geo.mjs', import.meta.url).href);

export const name = 'nerve-u';
const FILE = 'src/nerve/courses-upper.json', mm = 0.001;
const IDS = ['spinal-cord-cervical', 'cervical-plexus', 'ansa-cervicalis', 'phrenic', 'accessory', 'facial', 'mandibular', 'hypoglossal', 'glossopharyngeal', 'vagus', 'brachial-plexus', 'dorsal-scapular', 'long-thoracic', 'suprascapular', 'subclavian-nerve', 'lateral-pectoral', 'medial-pectoral', 'upper-subscapular', 'lower-subscapular', 'thoracodorsal', 'musculocutaneous', 'axillary', 'radial', 'posterior-interosseous', 'median', 'anterior-interosseous', 'ulnar', 'cervical-dorsal-rami'];
// These begin where the model gives them nothing to start from: the cord at the skull, the cranial nerves at their opening in the skull base
const FREE = ['spinal-cord-cervical', 'facial', 'mandibular', 'hypoglossal', 'glossopharyngeal', 'vagus'];
// Muscles a branch has to reach. When src/nerve/nerves-upper.json is there, its muscles are added.
const SUPPLY = {
  'cervical-plexus': ['Levator scapulae', 'Scalenus medius', 'Longus capitis', 'Longus colli', 'Rectus capitis anterior', 'Rectus capitis lateralis'], 'ansa-cervicalis': ['Omohyoid', 'Sternohyoid', 'Sternothyroid'], phrenic: ['Diaphragm'], accessory: ['Sternocleidomastoid', 'Trapezius'],
  facial: ['Frontalis', 'Occipitalis', 'Orbicularis oculi', 'Corrugator supercilii', 'Procerus', 'Nasalis', 'Depressor septi nasi', 'Levator labii superioris', 'Levator labii superioris alaeque nasi', 'Zygomaticus major', 'Zygomaticus minor', 'Levator anguli oris', 'Buccinator', 'Orbicularis oris', 'Risorius', 'Depressor anguli oris', 'Depressor labii inferioris', 'Mentalis', 'Stylohyoid', 'Digastric', 'Temporoparietalis'],
  mandibular: ['Masseter', 'Temporalis', 'Lateral pterygoid', 'Medial pterygoid', 'Mylohyoid', 'Digastric'], hypoglossal: ['Geniohyoid', 'Thyrohyoid'], 'brachial-plexus': ['Scalenus anterior', 'Scalenus medius', 'Scalenus posterior', 'Longus colli'],
  'dorsal-scapular': ['Rhomboid major', 'Rhomboid minor', 'Levator scapulae'], 'long-thoracic': ['Serratus anterior'], suprascapular: ['Supraspinatus', 'Infraspinatus'], 'subclavian-nerve': ['Subclavius'], 'lateral-pectoral': ['Pectoralis major'], 'medial-pectoral': ['Pectoralis minor', 'Pectoralis major'], 'upper-subscapular': ['Subscapularis'], 'lower-subscapular': ['Subscapularis', 'Teres major'], thoracodorsal: ['Latissimus dorsi'],
  musculocutaneous: ['Coracobrachialis', 'Biceps brachii', 'Brachialis'], axillary: ['Deltoid', 'Teres minor'], radial: ['Triceps brachii', 'Anconeus', 'Brachioradialis', 'Extensor carpi radialis longus'],
  'posterior-interosseous': ['Extensor carpi radialis brevis', 'Supinator', 'Extensor digitorum', 'Extensor digiti minimi', 'Extensor carpi ulnaris', 'Abductor pollicis longus', 'Extensor pollicis brevis', 'Extensor pollicis longus', 'Extensor indicis'],
  median: ['Pronator teres', 'Flexor carpi radialis', 'Palmaris longus', 'Flexor digitorum superficialis', 'Abductor pollicis brevis', 'Opponens pollicis', 'Flexor pollicis brevis', 'Lumbricals of hand'], 'anterior-interosseous': ['Flexor pollicis longus', 'Flexor digitorum profundus', 'Pronator quadratus'],
  ulnar: ['Flexor carpi ulnaris', 'Flexor digitorum profundus', 'Abductor digiti minimi of hand', 'Flexor digiti minimi brevis of hand', 'Opponens digiti minimi of hand', 'Adductor pollicis', 'Palmar interossei of hand', 'Dorsal interossei of hand', 'Lumbricals of hand'],
  'cervical-dorsal-rami': ['Semispinalis capitis', 'Semispinalis cervicis', 'Splenius capitis', 'Splenius cervicis', 'Longissimus capitis', 'Longissimus cervicis', 'Iliocostalis cervicis', 'Spinalis cervicis', 'Multifidus', 'Cervical rotator', 'Interspinales cervicis', 'Obliquus capitis inferior', 'Obliquus capitis superior', 'Rectus capitis posterior major', 'Rectus capitis posterior minor'],
};
// Muscles that a main trunk pierces, or passes between the parts of; everywhere else it may touch a muscle, not run through it.
// Radial nerve: in the body it passes below the tendon of latissimus dorsi; in the model that tendon overlaps coracobrachialis, so there is no gap.
const PIERCED = { 'dorsal-scapular': ['Scalenus medius', 'Scalenus posterior'], 'long-thoracic': ['Scalenus medius'], suprascapular: ['Supraspinatus'], 'medial-pectoral': ['Pectoralis minor'], musculocutaneous: ['Coracobrachialis'], radial: ['Latissimus dorsi'], 'posterior-interosseous': ['Supinator'], accessory: ['Sternocleidomastoid'], 'cervical-dorsal-rami': ['Semispinalis capitis', 'Trapezius'] };
const IN_BONE = 0.3 * mm, IN_MUSCLE = 2.5 * mm, STEP = 1.5 * mm;
// Under the skin a nerve lies on the muscles and bones, not in the air beside them: a point less than SHALLOW below the cover is at most LOOSE away from them.
const SHALLOW = 5 * mm, LOOSE = 9 * mm;

const walkPath = (ps, step) => { const out = []; for (let i = 1; i < ps.length; i++) { const n = Math.max(1, Math.ceil(dist(ps[i - 1], ps[i]) / step)); for (let k = i === 1 ? 0 : 1; k <= n; k++) out.push(lerp(ps[i - 1], ps[i], k / n)); } return out; };

// Signed distance along a path. Which side a point is on is only worked out again when the surface is near enough to have been crossed since the last point.
const along = () => { const last = new Map(); return (part, q, limit) => {
  if (part.boxDistance(q) > limit) { last.delete(part); return limit; }
  const d = Math.min(part.nearest(q, limit).d, limit), was = last.get(part), inside = was && was.d + d > dist(was.q, q) + 1e-6 ? was.inside : part.inside(q);
  last.set(part, { q, d, inside }); return inside ? -d : d;
}; };

export async function run({ list = false } = {}) {
  if (!has(FILE)) return { skip: `${FILE} is not there` };
  const { courses } = JSON.parse(read(FILE)), M = new Model(root), P = (n) => M.part(n), bad = [], f = (p) => p.map((v) => v.toFixed(3)).join(' ');
  const bases = new Set(Object.keys(JSON.parse(read('src/muscle/attachments.json')))), ids = Object.keys(courses ?? {});
  for (const id of IDS) if (!courses[id]?.paths?.length) bad.push(`${id} is missing`); for (const id of ids) if (!IDS.includes(id)) bad.push(`${id} is not in the list of nerves`);
  report(bad);

  /* shape, connection, depth */
  let paths = 0, length = 0, boneMin = { d: 1 }, coverMin = { d: 1 }, far = { d: 0 }, worst = [];
  const parts = [...M.bones, ...M.muscles], all = ids.flatMap((id) => courses[id].paths.map((p, k) => ({ id, k, p, who: `${id}[${k}]${p.to ? ' to ' + p.to : ''}` })));
  for (const { id, k, p, who } of all) {
    paths++; const ps = p.points;
    if (!Array.isArray(ps) || ps.length < 3 || ps.some((q) => q.length !== 3 || q.some((v) => !Number.isFinite(v)))) { bad.push(`${who}: needs at least three points of three numbers`); continue; }
    if (!(p.r0 > 0.0002 && p.r0 <= 0.005 && p.r1 > 0.0002 && p.r1 <= 0.005)) bad.push(`${who}: radius ${p.r0} to ${p.r1}`);
    if (typeof p.to !== 'string' || (p.to && !bases.has(p.to))) bad.push(`${who}: "${p.to}" is not a muscle of attachments.json`);
    const L = pathLength(ps); length += L; if (L < 0.001 || L > 0.65) bad.push(`${who}: ${Math.round(L * 1000)} mm long`);
    ps.forEach((q, i) => { if (i && dist(q, ps[i - 1]) > 0.012) bad.push(`${who}: gap of ${(dist(q, ps[i - 1]) * 1000).toFixed(1)} mm at ${f(q)}`); if (i && i < ps.length - 1 && dot(unit(sub(q, ps[i - 1])), unit(sub(ps[i + 1], q))) < -0.35) bad.push(`${who}: sharp turn at ${f(q)}`); });
    if (ps.some((q) => q[0] > (id === 'spinal-cord-cervical' ? 0.001 : 0.004))) bad.push(`${who}: crosses to the left side`);
    if (!(FREE.includes(id) && k === 0)) { const near = Math.min(...all.filter((o) => (o.id === id ? o.k < k : true) && o.p !== p).map((o) => nearestOnPath(o.p.points, ps[0]).d)); if (near > 0.6 * mm) bad.push(`${who}: starts ${(near * 1000).toFixed(1)} mm away from every other path`); }
    const through = PIERCED[id] ?? [], signed = along(); let deep = { d: 0 };
    walkPath(ps, STEP).forEach((q) => {
      for (const b of M.bones) if (b.boxDistance(q) < 2 * mm) { const d = signed(b, q, 9 * mm); if (d < boneMin.d) boneMin = { d, who, part: b.name }; if (d < -IN_BONE) bad.push(`${who}: ${(-d * 1000).toFixed(1)} mm inside ${b.name} at ${f(q)}`); }
      const s = -signed(M.cover, q, 1); if (s < coverMin.d) coverMin = { d: s, who }; if (s < p.r1) bad.push(`${who}: ${s < 0 ? 'outside the body' : 'comes through the cover'} (${(s * 1000).toFixed(1)} mm) at ${f(q)}`);
      if (s < SHALLOW) { const d = Math.min(LOOSE * 2, ...parts.map((b) => (b.boxDistance(q) < LOOSE * 2 ? b.nearest(q, LOOSE * 2).d : 1))); if (d > far.d) far = { d, who, q }; if (d > LOOSE) bad.push(`${who}: hangs ${(d * 1000).toFixed(1)} mm off the muscles and bones at ${f(q)}`); }
      if (k === 0) for (const m of M.muscles) if (m.base !== p.to && !through.includes(m.base) && m.boxDistance(q) === 0) { const d = -signed(m, q, 0.02); if (d > deep.d) deep = { d, part: m.name, q }; }
    });
    if (deep.d > 1 * mm) worst.push({ ...deep, who }); if (deep.d > IN_MUSCLE) bad.push(`${who}: the trunk runs ${(deep.d * 1000).toFixed(1)} mm deep in ${deep.part} at ${f(deep.q)}`);
    if (p.to && !M.muscle(p.to).some((m) => m.inside(ps.at(-1)))) bad.push(`${who}: ends ${(Math.min(...M.muscle(p.to).map((m) => m.nearest(ps.at(-1)).d)) * 1000).toFixed(1)} mm outside the muscle`);
  }

  /* which muscles are reached */
  const want = Object.entries(SUPPLY).flatMap(([id, ms]) => ms.map((m) => [id, m])), notes = [];
  if (has('src/nerve/nerves-upper.json')) for (const [m, s] of Object.entries(JSON.parse(read('src/nerve/nerves-upper.json')).supply ?? {})) for (const id of s.nerves) if (IDS.includes(id) && !want.some(([a, b]) => a === id && b === m) && !courses[id].paths.some((p) => p.to === m)) notes.push(`${id} -> ${m}`);
  for (const [id, m] of want) if (!courses[id].paths.some((p) => p.to === m)) bad.push(`${id} has no branch to ${m}`);

  /* the landmarks of the textbook course */
  const pathOf = (id, k = 0) => walkPath(courses[id].paths[k].points, 0.5 * mm), atY = (ps, y) => ps.reduce((a, b) => (Math.abs(b[1] - y) < Math.abs(a[1] - y) ? b : a)), near = (id, n, k = 0) => Math.min(...pathOf(id, k).map((q) => P(n).nearest(q).d)), inMuscle = (id, n, k = 0) => pathOf(id, k).some((q) => P(n).inside(q));
  const rule = (ok, text) => { rules++; if (!ok) bad.push(`course: ${text}`); }; let rules = 0;
  const mid = (n, y) => P(n).section(y)?.c, H = P('Humerus'), arm = (t) => H.hi[1] + (H.lo[1] - H.hi[1]) * t;
  { const cord = pathOf('spinal-cord-cervical'), ring = ['Atlas', 'Third cervical vertebra', 'Fifth cervical vertebra', 'Seventh cervical vertebra'];
    for (const n of ring) { const v = P(n), y = (v.lo[1] + v.hi[1]) / 2, q = atY(cord, y), s = v.section(y); rule(q[0] > s.x0 && q[0] < s.x1 && q[2] < s.z1 && v.nearest(q).d > 4 * mm, `the cord lies in the canal of ${n}`); } }
  for (const [k, n] of [[1, 5], [2, 6], [0, 7]]) { const ps = courses['brachial-plexus'].paths[k].points, a = P('Scalenus anterior'), m = P('Scalenus medius'); rule(walkPath(ps, mm).some((q) => { const s = a.section(q[1])?.c, t = m.section(q[1])?.c; return s && t && q[2] < s[2] + mm && q[2] > t[2] - mm && a.nearest(q).d + m.nearest(q).d < 0.012; }), `root C${n} passes between scalenus anterior and medius`); }
  { const ps = pathOf('brachial-plexus').filter((q) => q[0] < P('First rib').lo[0] && q[0] > -0.1), c = P('Clavicle'); rule(ps.length && ps.every((q) => { const s = c.section(Math.max(c.lo[1] + mm, Math.min(c.hi[1] - mm, q[1]))); return s.z1 > q[2]; }), 'the plexus passes behind the clavicle'); rule(near('brachial-plexus', 'First rib') < 0.008, 'the plexus crosses the first rib'); rule(pathOf('brachial-plexus').some((q) => { const s = mid('Pectoralis minor', q[1]); return s && s[2] > q[2] + 4 * mm && Math.abs(s[0] - q[0]) < 0.012; }), 'the cords pass behind pectoralis minor'); }
  { const ps = pathOf('phrenic').filter((q) => q[1] < P('Scalenus anterior').hi[1] - 0.045 && q[1] > P('Scalenus anterior').lo[1] + 0.004); rule(ps.length && ps.every((q) => q[2] > mid('Scalenus anterior', q[1])[2]) && near('phrenic', 'Scalenus anterior') < 0.004, 'the phrenic nerve runs down the front of scalenus anterior'); }
  rule(inMuscle('accessory', 'Sternocleidomastoid'), 'the accessory nerve passes through sternocleidomastoid'); rule(near('accessory', 'Levator scapulae') < 0.006, 'the accessory nerve crosses levator scapulae');
  { const m = P('Mandible'), y = m.lo[1] + 0.62 * (m.hi[1] - m.lo[1]), back = m.section(y).z0; rule(pathOf('facial').some((q) => q[2] < back + 2 * mm && q[0] < -0.03 && Math.abs(q[1] - y) < 0.012), 'the facial nerve enters the face behind the jaw'); }
  rule(near('mandibular', 'Lateral pterygoid (lower head)') < 0.005 && near('mandibular', 'Medial pterygoid') < 0.004, 'the mandibular nerve descends between the pterygoid muscles');
  { const h = P('Hyoid bone'); rule(pathOf('hypoglossal').some((q) => q[1] > h.hi[1] && q[1] < h.hi[1] + 0.012 && dist(q, [h.lo[0], h.hi[1], h.centre[2]]) < 0.012), 'the hypoglossal nerve turns forward just above the hyoid bone'); }
  rule(near('suprascapular', 'Scapula') < 0.005, 'the suprascapular nerve passes the scapular notch'); { const s = P('Scapula'), ps = pathOf('suprascapular', 1); rule(ps[0][1] > ps.at(-1)[1], 'the suprascapular nerve goes round the base of the scapular spine down to infraspinatus'); const c = s.verts((p) => H.nearest(p, 6 * mm).d < 6 * mm), socket = c.reduce((a, p) => a + p[0], 0) / c.length; rule([0, 1].every((k) => pathOf('suprascapular', k).every((q) => q[0] > socket + 5 * mm)), 'the suprascapular nerve stays on the inner side of the shoulder socket, off the head of the humerus'); }
  // 8 mm: between two slips of the muscle the nerve crosses a gap about 13 mm wide
  { const S = P('Serratus anterior'), ps = pathOf('long-thoracic').filter((q) => q[1] < S.hi[1] - 0.05 && q[1] > S.lo[1] + 0.06); rule(ps.length && ps.every((q) => S.nearest(q).d < 0.008) && ps.every((q) => q[0] < mid('Serratus anterior', q[1])[0]), 'the long thoracic nerve runs down the outer surface of serratus anterior'); }
  { const ps = pathOf('axillary'), y = P('Teres major').hi[1]; rule(ps.some((q) => q[2] < mid('Humerus', q[1])?.[2] - 0.008 && H.nearest(q).d < 0.006) && ps.some((q) => q[0] < H.section(q[1])?.x0 && H.nearest(q).d < 0.008), 'the axillary nerve goes round the back of the surgical neck'); rule(ps.some((q) => q[1] >= y - 0.004 && P('Triceps brachii (long head)').nearest(q).d < 0.012 && H.nearest(q).d < 0.012), 'the axillary nerve passes between the humerus and the long head of triceps, above teres major'); }
  { const ps = pathOf('radial'), at = (t) => atY(ps, arm(t)); rule(H.nearest(at(0.5)).d < 0.005 && at(0.5)[2] < mid('Humerus', arm(0.5))[2] - 0.006, 'the radial nerve lies behind the middle of the humerus'); rule(at(0.4)[0] > mid('Humerus', arm(0.4))[0] && at(0.7)[0] < mid('Humerus', arm(0.7))[0], 'the radial nerve winds from the inner to the outer side of the humerus'); rule(at(0.93)[2] > mid('Humerus', arm(0.93))[2] && at(0.93)[0] < mid('Humerus', arm(0.93))[0], 'the radial nerve crosses the elbow in front of the lateral epicondyle'); }
  rule(inMuscle('musculocutaneous', 'Coracobrachialis'), 'the musculocutaneous nerve pierces coracobrachialis'); { const q = atY(pathOf('musculocutaneous'), arm(0.65)); rule(P('Biceps brachii (long head)').nearest(q).d < 0.004 && P('Brachialis').nearest(q).d < 0.004, 'the musculocutaneous nerve runs between biceps and brachialis'); }
  rule(inMuscle('posterior-interosseous', 'Supinator'), 'the posterior interosseous nerve passes through supinator');
  { const ps = pathOf('median'), r = P('Flexor retinaculum of wrist'), q = atY(ps, r.centre[1]), s = r.section(r.centre[1]); rule(q[0] > s.x0 && q[0] < s.x1 && q[2] < s.z1 && q[2] > P('Capitate').section(q[1]).z1 && r.nearest(q).d < 0.006, 'the median nerve passes the carpal tunnel'); const y = arm(0.65), h = mid('Humerus', y), a = atY(ps, y); rule(a[0] > h[0] && a[2] > h[2], 'the median nerve runs on the inner front side of the upper arm'); const t = atY(ps, P('Radius').hi[1] - 0.029); rule(P('Pronator teres (humeral head)').nearest(t).d < 0.005 && P('Pronator teres (ulnar head)').nearest(t).d < 0.005, 'the median nerve passes between the heads of pronator teres'); }
  { const ps = pathOf('ulnar'), e = H.verts((p) => p[1] < arm(0.88)).reduce((a, b) => (b[0] > a[0] ? b : a)), q = atY(ps, e[1]); rule(q[2] < e[2] && Math.abs(q[0] - e[0]) < 0.014 && H.nearest(q).d < 0.005, 'the ulnar nerve lies behind the medial epicondyle'); const p = P('Pisiform'), w = atY(ps, p.centre[1]); rule(w[0] < p.centre[0] && p.nearest(w).d < 0.005, 'the ulnar nerve passes on the thumb side of the pisiform'); const y = P('Radius').hi[1] - 0.12, m = atY(ps, y); rule(P('Flexor carpi ulnaris (humeral head)').nearest(m).d < 0.004 && P('Flexor digitorum profundus').nearest(m).d < 0.004, 'the ulnar nerve runs between flexor carpi ulnaris and flexor digitorum profundus'); }
  { const q = atY(pathOf('anterior-interosseous'), P('Radius').hi[1] - 0.12); rule(P('Interosseous membrane of forearm').nearest(q).d < 0.008, 'the anterior interosseous nerve lies on the interosseous membrane'); }

  if (list) { console.log(bad.join('\n') || 'no findings'); console.log('closest to a bone:', boneMin, '\nclosest to the cover:', coverMin, '\nfurthest from the tissue under it:', far); worst.sort((a, b) => b.d - a.d).slice(0, 25).forEach((w) => console.log(`  ${w.who}: ${(w.d * 1000).toFixed(1)} mm in ${w.part} at ${f(w.q)}`)); if (notes.length) console.log('in the data, but without a branch:', notes.join('; ')); }
  report([...new Set(bad)]);
  return `${ids.length} nerves, ${paths} paths, ${length.toFixed(1)} m, ${rules} landmarks${notes.length ? `; without a branch: ${notes.slice(0, 5).join(', ')}${notes.length > 5 ? ', ...' : ''}` : ''}`;
}
if (process.argv[1] && fileURLToPath(import.meta.url) === join(home, 'tools', 'verify', 'nerve-course-upper.check.mjs') && process.argv.includes('--list')) await run({ list: true }).then(console.log, (e) => { console.log(e.name === 'CheckError' ? '' : e.stack); process.exitCode = 1; });
