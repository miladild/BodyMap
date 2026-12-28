// src/nerve/nerves-lower.json: the nerves of chest, back, abdomen, pelvis, leg and foot, and the muscles they supply.
// Every id and muscle name exists, every muscle of the region has a nerve, the roots fit the nerves, and every source is in the file.
import { has, need, read, report } from './lib.mjs';

export const name = 'nerve-lower';
const FILE = 'src/nerve/nerves-lower.json', OTHER = 'src/nerve/nerves-upper.json', CORD = 'spinal-cord-thoracolumbar';
const IDS = `spinal-cord-thoracolumbar intercostal subcostal iliohypogastric ilioinguinal thoracolumbar-dorsal-rami lumbar-plexus genitofemoral femoral saphenous obturator
  sacral-plexus superior-gluteal inferior-gluteal nerve-to-piriformis nerve-to-obturator-internus nerve-to-quadratus-femoris pudendal sciatic tibial common-fibular deep-fibular
  superficial-fibular medial-plantar lateral-plantar sural`.split(/\s+/);
const list = (s) => s.split(';').map((x) => x.trim());
const NO_MUSCLE = [CORD, 'genitofemoral', 'saphenous', 'common-fibular'];           // nothing they move by themselves is in the model
const NO_NERVE = list('Linea alba; Inguinal ligament; Iliotibial tract; Patellar tendon; Sacrotuberous ligament; Tendinous arch of levator ani'); // no source names a nerve for certain
const FEELING = list('Thoracolumbar fascia; Plantar fascia; Long plantar ligament; Calcaneal tendon; Interosseous membrane of leg'); // the note has to say so
const FROM_NECK = list(`Diaphragm; Latissimus dorsi; Levator scapulae; Pectoralis major; Pectoralis minor; Rhomboid major; Rhomboid minor; Serratus anterior; Subclavius; Trapezius;
  Iliocostalis cervicis; Longissimus capitis; Longissimus cervicis; Spinalis cervicis; Semispinalis capitis; Semispinalis cervicis; Interspinales cervicis; Cervical rotator;
  Anterior cervical intertransversarii; Posterior cervical intertransversarii`); // in muscles-trunk.json, but with a nerve from the neck: nerves-upper.json
const BOTH = { Multifidus: ['cervical-dorsal-rami'], 'Levatores costarum breves': ['cervical-dorsal-rami'], 'Levatores costarum longi': ['cervical-dorsal-rami'] };                               // muscles with a nerve of the other file
const EXTRA_ROOT = { Coccygeus: ['S5'] };                                            // S5 has no nerve id of its own
const ROOT = /^(T([1-9]|1[0-2])|[LS][1-5])$/, NECK = /^C[1-8]$/, LONGEST = { name: 70, summary: 330, feels: 230, note: 230, title: 300, ref: 300 };

export function run() {
  need(has(FILE), `${FILE} is missing`);
  const { nerves = {}, supply = {}, sources = {}, ...rest } = JSON.parse(read(FILE)), problems = [], cited = new Set(), moves = new Set();
  const table = JSON.parse(read('src/muscle/attachments.json')), meta = JSON.parse(read('dist/muscles.json')).meta;
  const region = { ...JSON.parse(read('src/info/muscles-trunk.json')), ...JSON.parse(read('src/info/muscles-lower.json')) };
  const only = (who, o, keys) => { for (const k of Object.keys(o)) if (!keys.includes(k)) problems.push(`${who}: ${k} is not in the contract`); };
  const text = (who, field, s, empty) => {
    if (typeof s !== 'string' || (!s && !empty)) return problems.push(`${who}: ${field} is ${JSON.stringify(s)}`);
    if (s.length > LONGEST[field]) problems.push(`${who}: ${field} has ${s.length} characters (at most ${LONGEST[field]})`);
    if (s !== s.trim() || /\s{2,}|\n|&#?\w+;|<[a-z/!]|\ufffd|\u00e2\u20ac/i.test(s)) problems.push(`${who}: ${field} has stray spaces, markup or broken characters`);
  };
  const items = (who, field, l, ok) => {
    if (!Array.isArray(l) || !l.length) return problems.push(`${who}: ${field} is empty or not a list`), [];
    if (new Set(l).size !== l.length) problems.push(`${who}: ${field} names something twice`);
    for (const x of l) if (!ok(x)) problems.push(`${who}: ${field}: "${x}" is unknown`);
    return l;
  };
  const cites = (who, l) => { for (const s of items(who, 'sources', l, (x) => Object.hasOwn(sources, x))) cited.add(s); };

  only(FILE, rest, []);
  for (const id of IDS) if (!nerves[id]) problems.push(`nerve ${id} is missing`);
  for (const [id, n] of Object.entries(nerves)) {
    const who = `nerve ${id}`; if (!IDS.includes(id)) problems.push(`${who} is not an id of the lower half`);
    only(who, n, ['name', 'roots', 'from', 'summary', 'feels', 'sources']);
    text(who, 'name', n.name); text(who, 'summary', n.summary); text(who, 'feels', n.feels, true); cites(who, n.sources);
    const roots = items(who, 'roots', n.roots, (r) => ROOT.test(r)), parent = nerves[n.from];
    if (id === CORD ? n.from !== '' : !parent) problems.push(`${who}: from is ${JSON.stringify(n.from)}`);
    const seen = new Set([id]); for (let p = n.from; p; p = nerves[p]?.from) { if (seen.has(p)) { problems.push(`${who}: from runs in a circle`); break; } seen.add(p); }
    if (!seen.has(CORD)) problems.push(`${who} does not lead back to the spinal cord`);
    if (parent) for (const r of roots) if (!parent.roots?.includes(r)) problems.push(`${who}: root ${r} is not in ${n.from}`);
  }
  for (const [k, m] of Object.entries(supply)) {
    if (!Object.hasOwn(table, k)) problems.push(`muscle "${k}" is not in attachments.json`);
    only(k, m, ['nerves', 'roots', 'note', 'sources']); if ('note' in m) text(k, 'note', m.note); cites(k, m.sources);
    const other = BOTH[k] ?? [], own = items(k, 'nerves', m.nerves, (x) => IDS.includes(x) || other.includes(x)), all = new Set(own.flatMap((x) => nerves[x]?.roots ?? []));
    own.forEach((x) => moves.add(x));
    const roots = items(k, 'roots', m.roots, (x) => ROOT.test(x) || (other.length && NECK.test(x)));
    for (const x of roots) if (!all.has(x) && !NECK.test(x) && !EXTRA_ROOT[k]?.includes(x)) problems.push(`${k}: root ${x} is in none of its nerves`);
    for (const x of own) if (nerves[x] && !nerves[x].roots.some((y) => roots.includes(y))) problems.push(`${k}: no root of ${x} is listed`);
    if (FEELING.includes(k) !== /^Feeling only\b/.test(m.note ?? '')) problems.push(`${k}: a part that is no muscle, and only that, has a note that starts with "Feeling only"`);
  }
  for (const id of IDS) if (moves.has(id) === NO_MUSCLE.includes(id)) problems.push(`nerve ${id} ${moves.has(id) ? 'supplies a muscle, but is in NO_MUSCLE' : 'supplies nothing'}`);

  const base = (n) => n.replace(/ \(.*\)$/, '').replace(/riuss$/, 'rii'), wanted = new Set(meta.filter((m) => region[m.k]).map((m) => base(m.n)));
  for (const k of wanted) {
    if (!Object.hasOwn(table, k)) problems.push(`"${k}" of dist/muscles.json is not in attachments.json`);
    const elsewhere = NO_NERVE.includes(k) || FROM_NECK.includes(k); if (!!supply[k] === elsewhere) problems.push(elsewhere ? `${k} does not belong in this file` : `${k} has no nerve`);
  }
  for (const k of Object.keys(supply)) if (!wanted.has(k)) problems.push(`${k} is not a muscle of the lower half`);

  for (const [id, s] of Object.entries(sources)) {
    only(id, s, ['title', 'ref', 'url', 'book', 'tested']); text(id, 'title', s.title); text(id, 'ref', s.ref);
    if (!/^nerve-[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) problems.push(`source "${id}" should look like "nerve-median"`);
    if (!/^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d{6,8}\/$/.test(s.url)) problems.push(`${id}: the url is not a PubMed record`);
    if (!cited.has(id)) problems.push(`${id} is not cited`);
  }
  const urls = Object.values(sources).map((s) => s.url); if (new Set(urls).size !== urls.length) problems.push('two sources have the same url');

  let joined = '';
  if (has(OTHER)) { // together the two files have every muscle of the region once, apart from the ones in BOTH
    const up = JSON.parse(read(OTHER)), shared = Object.keys(supply).filter((k) => up.supply?.[k]);
    for (const k of FROM_NECK) if (!up.supply?.[k]) problems.push(`${k} has no nerve in either file`);
    for (const k of shared) if (!BOTH[k]) problems.push(`${k} is in both files`);
    for (const id of Object.keys(up.nerves ?? {})) if (nerves[id]) problems.push(`nerve ${id} is in both files`);
    for (const [id, s] of Object.entries(up.sources ?? {})) if (sources[id] && sources[id].url !== s.url) problems.push(`source ${id} means two different things in the two files`);
    joined = '; fits the upper file';
  }
  report(problems);
  return `${Object.keys(nerves).length} nerves, ${Object.keys(supply).length} muscles and fascia parts, ${urls.length} sources${joined}`;
}
