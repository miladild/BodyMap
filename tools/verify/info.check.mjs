// The files in src/info have the shapes of schema.ts, and every id in them exists.
// The field lists, the allowed values and the counts such as "1-4 short phrases" are read from schema.ts itself.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, read, report, root } from './lib.mjs';

export const name = 'info';
const MUSCLES = ['muscles-upper.json', 'muscles-trunk.json', 'muscles-lower.json'], FILES = [...MUSCLES, 'exercises.json', 'lines-training.json', 'sources.json'];
const LONGEST = { evidence: 900, name: 60, title: 300, ref: 300, url: 300 }, TEXT = 300, STEP = 160; // characters; much longer text than today would not fit the panel

function readSchema() {
  const text = read('src/info/schema.ts') + read('src/types.ts'), enums = {}, shapes = {};
  for (const m of text.matchAll(/export type (\w+) = ((?:'[^']*'(?:\s*\|\s*)?)+);/g)) enums[m[1]] = [...m[2].matchAll(/'([^']*)'/g)].map((x) => x[1]);
  for (const m of text.matchAll(/export interface (MuscleInfo|Exercise|LineTraining|Source) \{([\s\S]*?)\}/g)) {
    shapes[m[1]] = {};
    for (const line of m[2].split('\n')) { const [code, note = ''] = line.split('//'), count = /(\d)-(\d)/.exec(note);
      for (const f of code.matchAll(/(\w+)(\??):\s*([^;]+)/g)) shapes[m[1]][f[1]] = { type: f[3].trim(), optional: !!f[2], empty: /''|\[\] if/.test(note), min: count && +count[1], max: count && +count[2] }; }
  }
  return { enums, shapes };
}

export async function run() {
  const { enums, shapes } = readSchema(), problems = [], data = {}, missing = [];
  report([...['MuscleInfo', 'Exercise', 'LineTraining', 'Source'].filter((s) => !shapes[s]), ...['Pattern', 'Equipment', 'LineId', 'MusclePart'].filter((e) => !enums[e])].map((x) => `schema.ts: ${x} not found; tools/verify/info.check.mjs reads it as text`));
  for (const f of FILES) {
    const file = join(root, 'src/info', f); if (!existsSync(file)) { missing.push(f); continue; }
    let j; try { j = JSON.parse(readFileSync(file, 'utf8')); } catch (e) { problems.push(`${f}: ${e.message}`); continue; }
    if (Array.isArray(j) !== (f === 'exercises.json')) problems.push(`${f}: should be ${f === 'exercises.json' ? 'a list' : 'an object'}`);
    else if (!Object.keys(j).length) missing.push(f); else data[f] = j; // {} is a placeholder
  }
  const meta = JSON.parse(readFileSync(join(root, 'dist/muscles.json'), 'utf8')).meta, keys = new Set(meta.map((m) => m.k));
  const sources = data['sources.json'] ?? {}, exercises = data['exercises.json'] ?? [], ids = new Set(exercises.map((e) => e.id)), cited = new Set();

  const text = (who, field, s, { empty } = {}, max = LONGEST[field] ?? TEXT) => {
    if (typeof s !== 'string') return problems.push(`${who}: ${field} is ${JSON.stringify(s)}, not text`);
    if (!s.trim()) { if (!empty) problems.push(`${who}: ${field} is empty`); return; }
    if (s.length > max) problems.push(`${who}: ${field} has ${s.length} characters (at most ${max})`);
    if (s !== s.trim() || /\s{2,}|\n/.test(s)) problems.push(`${who}: ${field} has stray spaces or line breaks`);
    if (/<[a-z/!]|&(?:\w+|#\d+);|\ufffd|\u00e2\u20ac|\u00c3[\u0080-\u00bf]/i.test(s)) problems.push(`${who}: ${field} contains markup or broken characters`);
    if (/\b(?:TODO|TBD|FIXME|lorem ipsum)\b/i.test(s)) problems.push(`${who}: ${field} is unfinished`);
  };
  const known = { MuscleKey: (x) => keys.has(x), LineId: (x) => enums.LineId.includes(x), Pattern: (x) => enums.Pattern.includes(x), Equipment: (x) => enums.Equipment.includes(x), MusclePart: (x) => enums.MusclePart.includes(x) };
  function shape(who, item, name) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return problems.push(`${who}: not an object`);
    for (const f of Object.keys(item)) if (!shapes[name][f]) problems.push(`${who}: ${f} is not in ${name}`);
    for (const [f, t] of Object.entries(shapes[name])) {
      const v = item[f]; if (v === undefined) { if (!t.optional) problems.push(`${who}: ${f} is missing`); continue; }
      if (t.type === 'true') { if (v !== true) problems.push(`${who}: ${f} is ${JSON.stringify(v)}; leave it out or write true`); }
      else if (t.type === 'string') text(who, f, v, t);
      else if (t.type.endsWith('[]')) {
        if (!Array.isArray(v)) { problems.push(`${who}: ${f} is not a list`); continue; }
        const one = t.type.slice(0, -2); // [] is right where an exercise has no clear answer; the rest needs at least one
        if (!v.length && !t.empty && !['secondary', 'sources', 'load', 'lengthen'].includes(f)) problems.push(`${who}: ${f} is empty`);
        if (t.min && (v.length < t.min || v.length > t.max)) problems.push(`${who}: ${f} has ${v.length} entries, not ${t.min} to ${t.max}`);
        if (new Set(v).size !== v.length) problems.push(`${who}: ${f} names something twice`);
        for (const x of v) {
          if (known[one]) { if (!known[one](x)) problems.push(`${who}: ${f}: "${x}" is not a ${one}`); } else text(who, f, x, {}, STEP);
          if (f === 'sources') { cited.add(x); if (!sources[x]) problems.push(`${who}: source "${x}" is not in sources.json`); }
          if ((f === 'load' || f === 'lengthen') && exercises.length && !ids.has(x)) problems.push(`${who}: ${f}: there is no exercise "${x}"`);
        }
      } else if (known[t.type]) { if (!known[t.type](v)) problems.push(`${who}: ${f}: "${v}" is not a ${t.type}`); }
      else if (/^\d(\s*\|\s*\d)+$/.test(t.type)) { if (!t.type.split('|').map(Number).includes(v)) problems.push(`${who}: ${f} is ${JSON.stringify(v)}, not ${t.type}`); }
      else problems.push(`schema.ts: tools/verify/info.check.mjs does not know the type ${t.type} of ${name}.${f}`);
    }
  }

  // the parts: each is one mesh per side of its muscle, and an exercise names parts of its own muscles only, never all of one
  const { PARTS, partOf } = await bundle(`export * from './info/parts';`);
  for (const id of new Set([...enums.MusclePart, ...Object.keys(PARTS)])) {
    const sides = meta.filter((m) => partOf(m) === id).map((m) => m.s).sort().join('');
    if (!enums.MusclePart.includes(id) || sides !== 'LR') problems.push(`parts.ts: ${id} should be in schema.ts and match one left and one right mesh, matches "${sides}"`);
  }
  for (const e of exercises) for (const id of e.parts ?? []) {
    const k = PARTS[id]?.[0]; if (!k) continue;
    if (![...e.primary, ...e.secondary].includes(k)) problems.push(`exercises.json ${e.id}: ${id}, but ${k} is not one of its muscles`);
    if (Object.keys(PARTS).filter((q) => PARTS[q][0] === k).every((q) => e.parts.includes(q))) problems.push(`exercises.json ${e.id}: every part of ${k} is named; leave them out`);
  }
  for (const e of exercises) if (e.partsStudied) { // what the app shows as measured: only parts it names, and only with a study to show for it
    for (const id of e.partsStudied) if (!e.parts?.includes(id)) problems.push(`exercises.json ${e.id}: ${id} is in partsStudied but not in parts`);
    if (!e.sources?.some((s) => sources[s] && !sources[s].book)) problems.push(`exercises.json ${e.id}: partsStudied without a study in sources`);
  }
  const from = new Map();
  for (const f of MUSCLES) for (const [k, m] of Object.entries(data[f] ?? {})) {
    if (!keys.has(k)) problems.push(`${f}: "${k}" is not a muscle key of the model`);
    if (from.has(k)) problems.push(`${f}: ${k} is also in ${from.get(k)}`); from.set(k, f); shape(`${f} ${k}`, m, 'MuscleInfo');
  }
  exercises.forEach((e, i) => {
    const who = `exercises.json ${e?.id ?? i}`; shape(who, e, 'Exercise');
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e?.id)) problems.push(`${who}: the id should look like "goblet-squat"`);
    if (exercises.findIndex((x) => x.id === e.id) !== i) problems.push(`${who}: the id is used twice`);
    if (exercises.findIndex((x) => x.name === e.name) !== i) problems.push(`${who}: the name "${e.name}" is used twice`);
    for (const k of e?.primary ?? []) if (e.secondary?.includes(k)) problems.push(`${who}: ${k} is both primary and secondary`);
  });
  for (const [k, l] of Object.entries(data['lines-training.json'] ?? {})) { if (!enums.LineId.includes(k)) problems.push(`lines-training.json: "${k}" is not a line`); shape(`lines-training.json ${k}`, l, 'LineTraining'); }
  if (data['lines-training.json']) for (const k of enums.LineId) if (!data['lines-training.json'][k]) problems.push(`lines-training.json: ${k} is missing`);
  for (const [k, s] of Object.entries(sources)) { shape(`sources.json ${k}`, s, 'Source'); if (!/^https:\/\/[^\s"'<>]+$/.test(s?.url)) problems.push(`sources.json ${k}: the url is not an https address`); if (!/^[a-z][a-z0-9-]*$/i.test(k)) problems.push(`sources.json: the id "${k}" should look like "neumann2017"`); }

  report([...new Set(problems)]);
  const without = [...keys].filter((k) => !from.has(k)), unused = Object.keys(sources).filter((k) => !cited.has(k));
  return [`${from.size} of ${keys.size} muscles, ${exercises.length} exercises, ${Object.keys(data['lines-training.json'] ?? {}).length} lines, ${Object.keys(sources).length} sources`,
    missing.length && `not there yet: ${missing.join(', ')}`, !missing.length && without.length && `muscles without text: ${without.slice(0, 6).join(', ')}${without.length > 6 ? ', ...' : ''}`,
    unused.length && `sources not cited: ${unused.slice(0, 6).join(', ')}`].filter(Boolean).join('; ');
}
