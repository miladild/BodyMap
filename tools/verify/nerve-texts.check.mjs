// The muscle texts and the nerve data are shown on the same card: every root level the data gives for a muscle is in the text of its group,
// unless that text names no level at all; every lit muscle of a fascial line has a nerve or is known to have none.
import { read, report } from './lib.mjs';

export const name = 'nerve texts';
const LEVELS = [['C', 8], ['T', 12], ['L', 5], ['S', 5]].flatMap(([p, n]) => Array.from({ length: n }, (_, i) => p + (i + 1)));
/** Root levels a sentence names; "C5–C7" and "L2 to L4" stand for all between. */
export function levelsIn(text) {
  const out = new Set(text.match(/\b[CTLS]\d{1,2}\b/g)?.filter((l) => LEVELS.includes(l)));
  for (const [, a, b] of text.matchAll(/\b([CTLS]\d{1,2})(?:–| to )([CTLS]\d{1,2})\b/g)) LEVELS.slice(LEVELS.indexOf(a), LEVELS.indexOf(b) + 1).forEach((l) => out.add(l));
  return out;
}
export async function run() {
  const json = (f) => JSON.parse(read(f)), supply = { ...json('src/nerve/nerves-upper.json').supply, ...json('src/nerve/nerves-lower.json').supply }, bad = []; let compared = 0;
  const texts = Object.assign({}, ...['upper', 'trunk', 'lower'].map((f) => json(`src/info/muscles-${f}.json`))), { meta } = json('dist/muscles.json');
  const muscles = new Map(meta.map((m) => [m.n.replace(/ \(.*?\)$/, '').replace(/transversariuss$/, 'transversarii'), m.k]));
  if ([...levelsIn('L2 to L4, C8–T1, S2')].sort().join() !== 'C8,L2,L3,L4,S2,T1') bad.push('the levels are not read from the texts');
  for (const [muscle, key] of muscles) {
    const s = supply[muscle], text = texts[key]?.nerve; if (!s || s.note?.startsWith('Feeling only') || text === undefined) continue;
    if (!text) { bad.push(`${muscle}: the data names a nerve, the text of ${key} none`); continue; }
    const said = levelsIn(text), gone = s.roots.filter((r) => LEVELS.includes(r) && !said.has(r)); if (!said.size) continue; compared++;
    if (gone.length) bad.push(`${muscle}: the data gives ${gone.join(', ')}, the text of ${key} does not: "${text}"`);
  }
  for (const l of Object.values(json('src/lines3d.json'))) for (const i of l.hl) { const m = meta[i].n.replace(/ \(.*?\)$/, '').replace(/transversariuss$/, 'transversarii'); if (!supply[m] && !NONE.includes(m)) bad.push(`${m} is on a line, but has no nerve in the data`); }
  report([...new Set(bad)]); return `${compared} muscles with the same roots in text and data`;
}
// no source that was read names a nerve for these (see the notes in README, "Content and evidence")
const NONE = ['Linea alba', 'Inguinal ligament', 'Iliotibial tract', 'Patellar tendon', 'Sacrotuberous ligament', 'Tendinous arch of levator ani', 'Aponeurosis of epicranius', 'Flexor retinaculum of wrist', 'Interosseous membrane of forearm', 'Intermediate tendon'];
