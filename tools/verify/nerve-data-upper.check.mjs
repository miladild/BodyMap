// src/nerve/nerves-upper.json: the nerves of head, neck, shoulder, arm and hand, and the muscles they supply.
// Every id and muscle name exists, every muscle of the region has a nerve, the roots fit the nerves, and every source is in the file.
import { has, need, read, report } from './lib.mjs';

export const name = 'nerve-upper';
const FILE = 'src/nerve/nerves-upper.json', OTHER = 'src/nerve/nerves-lower.json';
const IDS = `spinal-cord-cervical cervical-plexus ansa-cervicalis phrenic accessory facial mandibular hypoglossal glossopharyngeal vagus brachial-plexus dorsal-scapular
  long-thoracic suprascapular subclavian-nerve lateral-pectoral medial-pectoral upper-subscapular lower-subscapular thoracodorsal musculocutaneous axillary radial
  posterior-interosseous median anterior-interosseous ulnar cervical-dorsal-rami`.split(/\s+/);
const BRAIN = ['facial', 'mandibular', 'hypoglossal', 'glossopharyngeal', 'vagus']; // start in the brain stem, which has no id
const NO_MUSCLE = ['glossopharyngeal', 'vagus', 'spinal-cord-cervical'];             // nothing they move is in the model
const NOT_MUSCLE = ['Aponeurosis of epicranius', 'Flexor retinaculum of wrist', 'Interosseous membrane of forearm', 'Intermediate tendon']; // fascia and tendon: no motor nerve
const NECK_AND_TRUNK = `Diaphragm; Latissimus dorsi; Levator scapulae; Pectoralis major; Pectoralis minor; Rhomboid major; Rhomboid minor; Serratus anterior; Subclavius; Trapezius;
  Iliocostalis cervicis; Longissimus capitis; Longissimus cervicis; Spinalis cervicis; Semispinalis capitis; Semispinalis cervicis; Interspinales cervicis; Cervical rotator;
  Anterior cervical intertransversarii; Posterior cervical intertransversarii`.split(';').map((s) => s.trim()); // in muscles-trunk.json, but with a nerve from the neck
const ROOT = /^(C[1-8]|T1|CN (V3|VII|IX|X|XI|XII))$/, LONGEST = { name: 70, summary: 330, feels: 230, note: 230, title: 300, ref: 300 };

export function run() {
  need(has(FILE), `${FILE} is missing`);
  const { nerves = {}, supply = {}, sources = {}, ...rest } = JSON.parse(read(FILE)), problems = [], cited = new Set();
  const table = JSON.parse(read('src/muscle/attachments.json')), upper = JSON.parse(read('src/info/muscles-upper.json')), meta = JSON.parse(read('dist/muscles.json')).meta;
  const only = (who, o, keys) => { for (const k of Object.keys(o)) if (!keys.includes(k)) problems.push(`${who}: ${k} is not in the contract`); };
  const text = (who, field, s, empty) => {
    if (typeof s !== 'string' || (!s && !empty)) return problems.push(`${who}: ${field} is ${JSON.stringify(s)}`);
    if (s.length > LONGEST[field]) problems.push(`${who}: ${field} has ${s.length} characters (at most ${LONGEST[field]})`);
    if (s !== s.trim() || /\s{2,}|\n|&\w+;|<|\ufffd|\u00e2\u20ac/.test(s)) problems.push(`${who}: ${field} has stray spaces, markup or broken characters`);
  };
  const list = (who, field, l, ok) => {
    if (!Array.isArray(l) || !l.length) return problems.push(`${who}: ${field} is empty or not a list`), [];
    if (new Set(l).size !== l.length) problems.push(`${who}: ${field} names something twice`);
    for (const x of l) if (!ok(x)) problems.push(`${who}: ${field}: "${x}" is unknown`);
    return l;
  };
  const cites = (who, l) => { for (const s of list(who, 'sources', l, (x) => Object.hasOwn(sources, x))) cited.add(s); };

  only(FILE, rest, []);
  for (const id of IDS) if (!nerves[id]) problems.push(`nerve ${id} is missing`);
  for (const [id, n] of Object.entries(nerves)) {
    const who = `nerve ${id}`; if (!IDS.includes(id)) problems.push(`${who} is not an id of the upper half`);
    only(who, n, ['name', 'roots', 'from', 'summary', 'feels', 'sources']);
    text(who, 'name', n.name); text(who, 'summary', n.summary); text(who, 'feels', n.feels, true); list(who, 'roots', n.roots, (r) => ROOT.test(r)); cites(who, n.sources);
    const top = id === 'spinal-cord-cervical' || BRAIN.includes(id);
    if (top ? n.from !== '' : !nerves[n.from]) problems.push(`${who}: from is ${JSON.stringify(n.from)}`);
    const seen = new Set([id]); for (let p = n.from; p; p = nerves[p]?.from) { if (seen.has(p)) { problems.push(`${who}: from runs in a circle`); break; } seen.add(p); }
    if (!top && !seen.has('spinal-cord-cervical')) problems.push(`${who} does not lead back to the spinal cord`);
    const parent = nerves[n.from]; if (parent && !['spinal-cord-cervical', 'cervical-plexus', 'brachial-plexus'].includes(n.from)) for (const r of n.roots ?? []) if (!parent.roots.includes(r)) problems.push(`${who}: root ${r} is not in ${n.from}`);
  }
  const moves = new Set();
  for (const [k, m] of Object.entries(supply)) {
    if (!Object.hasOwn(table, k)) problems.push(`muscle "${k}" is not in attachments.json`);
    only(k, m, ['nerves', 'roots', 'note', 'sources']); if ('note' in m) text(k, 'note', m.note);
    const own = list(k, 'nerves', m.nerves, (x) => IDS.includes(x)), all = new Set(own.flatMap((x) => nerves[x]?.roots ?? [])); own.forEach((x) => moves.add(x));
    const r = list(k, 'roots', m.roots, (x) => ROOT.test(x)); cites(k, m.sources);
    for (const x of r) if (!all.has(x)) problems.push(`${k}: root ${x} is in none of its nerves`);
    for (const x of own) if (nerves[x] && x !== 'hypoglossal' && !nerves[x].roots.some((y) => r.includes(y))) problems.push(`${k}: no root of ${x} is listed`); // hypoglossal: only carries fibres of C1
  }
  for (const id of IDS) if (!moves.has(id) && !NO_MUSCLE.includes(id)) problems.push(`nerve ${id} supplies nothing`);
  const base = (n) => n.replace(/ \(.*\)$/, ''), wanted = new Set([...NECK_AND_TRUNK, ...meta.filter((m) => upper[m.k]).map((m) => base(m.n))]);
  for (const k of wanted) if (!supply[k] && !NOT_MUSCLE.includes(k)) problems.push(`${k} has no nerve`);
  for (const k of NOT_MUSCLE) if (supply[k]) problems.push(`${k} is not a muscle`);

  for (const [id, s] of Object.entries(sources)) {
    only(id, s, ['title', 'ref', 'url', 'book', 'tested']); text(id, 'title', s.title); text(id, 'ref', s.ref);
    if (!/^nerve-[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) problems.push(`source "${id}" should look like "nerve-median"`);
    if (!/^https:\/\/pubmed\.ncbi\.nlm\.nih\.gov\/\d{6,8}\/$/.test(s.url)) problems.push(`${id}: the url is not a PubMed record`);
    if (!cited.has(id)) problems.push(`${id} is not cited`);
  }
  const urls = Object.values(sources).map((s) => s.url); if (new Set(urls).size !== urls.length) problems.push('two sources have the same url');
  let shared = [];
  if (has(OTHER)) { // whoever joins the two files has to merge these
    const low = JSON.parse(read(OTHER)); shared = Object.keys(low.supply ?? {}).filter((k) => supply[k]);
    for (const id of Object.keys(low.nerves ?? {})) if (nerves[id]) problems.push(`nerve ${id} is in both files`);
    for (const [id, s] of Object.entries(low.sources ?? {})) if (sources[id] && sources[id].url !== s.url) problems.push(`source ${id} means two different things in the two files`);
  }
  report(problems);
  return `${Object.keys(nerves).length} nerves, ${Object.keys(supply).length} muscles, ${urls.length} sources${shared.length ? `; also in the lower file, to be merged: ${shared.join(', ')}` : ''}`;
}
