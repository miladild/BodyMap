// src/movement: the aliases name real exercises, everyday queries find the right one first, and the analysis of every
// exercise agrees with exercises.json, content.json, lines3d.json and the station table. The joint actions cover every
// exercise with its own muscles only, and joint-action queries find exercises that do that action.
import { bundle, need, read, report } from './lib.mjs';

export const name = 'movement';

// query -> the exercise that must come first
const FIRST = {
  'chest press': 'bench-press', 'press chest': 'bench-press', 'chest pres': 'bench-press', 'benchpress': 'bench-press', 'squat': 'back-squat', 'sqaut': 'back-squat',
  'rdl': 'romanian-deadlift', 'RDLs': 'romanian-deadlift', 'deadlift': 'deadlift', 'dedlift': 'deadlift', 'dead lift': 'deadlift', 'pull up': 'pull-up', 'pullups': 'pull-up',
  'pull-up': 'pull-up', 'plank': 'plank', 'side plank': 'side-plank', 'abs': 'plank', 'glute bridge': 'glute-bridge', 'bridge glute': 'glute-bridge', 'row': 'one-arm-row',
  'press': 'bench-press', 'hinge': 'romanian-deadlift', 'shoulder press': 'overhead-press', 'push ups': 'push-up', 'lat pull down': 'lat-pulldown', 'leg curl': 'leg-curl',
  'bicep curls': 'biceps-curl',
  'incline press': 'incline-press', 'dips': 'dip', 'leg press': 'leg-press', 'nordic curl': 'nordic-curl', 'seated row': 'seated-row', 'skull crusher': 'lying-triceps-extension', 'the goblet squat': 'goblet-squat', 'gobl': 'goblet-squat', "farmer's carry": 'farmers-carry', 'gluteus maximus': 'glute-bridge',
};

// joint-action query -> the exercise that must come first, and the action ("Joint move") every action hit must have
const ACTION_FIRST = {
  'knee extension': ['leg-extension', 'Knee extension'], 'straighten elbow': ['triceps-pushdown', 'Elbow extension'], 'hip hinge': ['romanian-deadlift', 'Hip extension'],
  'shoulder rotation': ['external-rotation', 'Shoulder (internal |external )?rotation'], 'shoulder external rotation': ['external-rotation', 'Shoulder external rotation'],
  'bend the knee': ['leg-curl|nordic-curl', 'Knee flexion'], 'elbow flexion': ['biceps-curl', 'Elbow flexion'], 'hip abduction': ['hip-abduction', 'Hip abduction'],
  'point toes': ['calf-raise', 'Ankle plantarflexion'], 'raise arm to the side': ['lateral-raise', 'Shoulder abduction'], 'trunk flexion': ['crunch|sit-up|hanging-leg-raise|band-chop', 'Spine flexion'],
  'forearm pronation': ['forearm-turns', 'Forearm pronation'], 'arm curl': ['biceps-curl', 'Elbow flexion'], 'straighten arm': ['triceps-pushdown', 'Elbow extension'], 'back bend': ['back-extension', 'Spine extension'], 'raise arm forward': ['front-raise', 'Shoulder flexion'],
  'hip extension': ['glute-bridge|hip-thrust|romanian-deadlift', 'Hip extension'], 'squeeze shoulder blades': ['one-arm-row|face-pull', 'Shoulder blade retraction'],
};

/** Every exercise has joint actions, they name its main and helping muscles and no others, and queries find them. */
function checkActions(m, exercises, search) {
  const problems = [], ids = new Set(exercises.map((e) => e.id));
  for (const id of Object.keys(m.ACTIONS)) if (!ids.has(id)) problems.push(`actions.json: "${id}" is not an exercise`);
  for (const e of exercises) {
    const list = m.jointActions(e.id), own = new Set([...e.primary, ...e.secondary]), named = new Set();
    if (!list.length) problems.push(`actions.json: ${e.id} has no joint actions`);
    for (const a of list) {
      if (!a.joint || !a.action || !a.muscles.length || typeof a.holds !== 'boolean') problems.push(`actions.json: ${e.id} has an incomplete entry`);
      for (const k of a.muscles) { named.add(k); if (!own.has(k)) problems.push(`actions.json: ${e.id} names ${k}, which is not one of its muscles`); }
    }
    for (const k of own) if (list.length && !named.has(k)) problems.push(`actions.json: ${e.id} says nothing about ${k}`);
  }
  for (const [q, [first, wanted]] of Object.entries(ACTION_FIRST)) {
    const got = search(q), says = new RegExp(`^${wanted}$`, 'i');
    if (!first.split('|').includes(got[0]?.id)) problems.push(`search "${q}": first is ${got[0]?.id}, not ${first}`);
    if (!got.some((h) => h.why.some((w) => w.kind === 'action'))) problems.push(`search "${q}": no exercise found by its joint action`);
    for (const h of got) for (const w of h.why) {
      if (w.kind !== 'action') continue;
      if (!says.test(w.matched) || !(m.ACTIONS[h.id] ?? []).some((a) => (a.move ?? []).some((v) => `${a.joint} ${v}`.toLowerCase() === w.matched))) problems.push(`search "${q}": ${h.id} is said to do "${w.matched}"`);
    }
  }
  return problems;
}

export async function run() {
  const m = await bundle(`export { searchMovements, missingMovement, splitVersus } from './movement/search';
    export { compareMovements } from './movement/compare';
    export { analyseMovement, CAVEATS } from './movement/analyse';
    export { jointActions, ACTIONS } from './movement/actions';`);
  const json = (p) => JSON.parse(read(p));
  const aliases = json('src/movement/aliases.json'), stations = json('src/movement/stations.json'), exercises = json('src/info/exercises.json');
  const content = json('src/content.json'), lines3d = json('src/lines3d.json'), training = json('src/info/lines-training.json'), parts = json('dist/muscles.json').meta;
  const ids = new Set(exercises.map((e) => e.id)), nameOf = (k) => content.MUS[k]?.[0] ?? k, problems = [];

  for (const [alias, list] of Object.entries(aliases.aliases)) {
    if (!list.length || new Set(list).size !== list.length) problems.push(`aliases.json: "${alias}" is empty or names something twice`);
    for (const id of list) if (!ids.has(id)) problems.push(`aliases.json: "${alias}" points to "${id}", which is not an exercise`);
    if (aliases.missing[alias]) problems.push(`aliases.json: "${alias}" is both an alias and missing`);
  }
  for (const [move, x] of Object.entries(aliases.missing)) {
    for (const id of x.closest) if (!ids.has(id)) problems.push(`aliases.json: missing "${move}" suggests "${id}", which is not an exercise`);
    if (m.searchMovements(move, exercises, aliases, nameOf).length) problems.push(`search: "${move}" is listed as missing but returns exercises`);
    if (m.missingMovement(move, aliases)?.name !== move) problems.push(`search: missingMovement does not find "${move}"`);
  }

  const search = (q) => m.searchMovements(q, exercises, aliases, nameOf);
  for (const [q, want] of Object.entries(FIRST)) {
    const got = search(q); if (got[0]?.id !== want) problems.push(`search "${q}": first is ${got[0]?.id}, not ${want}`);
    else if (!got[0].why.length) problems.push(`search "${q}": no reason given`);
  }
  for (const e of exercises) if (search(e.name)[0]?.id !== e.id) problems.push(`search "${e.name}": first is ${search(e.name)[0]?.id}, not ${e.id}`);
  for (const q of ['', ' ', 'x', 'qzxv', 'burpee', 'snatch']) if (search(q).length) problems.push(`search "${q}": should find nothing, found ${search(q)[0].id}`);

  problems.push(...checkActions(m, exercises, search));

  // the station table is content.json's stations, and it only puts on a station what the line already holds
  for (const line of content.LINES) {
    const table = stations[line.id] ?? [], held = new Set([...line.muscles, ...lines3d[line.id].hl.map((i) => parts[i].k)]);
    if (line.id === 'SBL') held.add('suboccipitals'); // named by the station "Occiput & suboccipitals", not in the line's muscle list
    if (table.map((s) => s[0]).join('|') !== line.st.map((s) => s[0]).join('|')) problems.push(`stations.json ${line.id}: the station names differ from content.json`);
    for (const [station, keys] of table) for (const k of keys) if (!held.has(k)) problems.push(`stations.json ${line.id} "${station}": ${k} is not on this line`);
  }
  need(!problems.length, problems.slice(0, 20).join('\n'));

  const data = { lines: content.LINES, lines3d, parts, nameOf, training };
  const isMuscle = new Set(parts.filter((p) => p.d === 0).map((p) => p.k));
  let shown = 0, links = 0;
  for (const e of exercises) {
    const a = m.analyseMovement(e, data), bad = (t) => problems.push(`analyse ${e.id}: ${t}`);
    const same = (x, y) => [...x].sort().join() === [...y].sort().join();
    if (!same(a.main.map((w) => w.key), e.primary) || !same(a.assist.map((w) => w.key), e.secondary)) bad('the muscles differ from exercises.json');
    if (a.lines.filter((l) => l.listed).map((l) => l.id).join() !== e.lines.join()) bad('the listed lines differ from exercises.json');
    if (a.stretch !== (e.pattern === 'Mobility') || a.caveats.includes(m.CAVEATS.stretch) !== a.stretch) bad('stretch wording is wrong');
    if (a.lines.length && !(a.caveats.includes(m.CAVEATS.model) && a.caveats.includes(m.CAVEATS.force))) bad('the model or force caveat is missing');
    const role = (k) => (e.primary.includes(k) ? 'main' : e.secondary.includes(k) ? 'assist' : null), seen = new Set(a.notOnLines.map((w) => w.key));
    for (const w of a.notOnLines) for (const name of w.on) { const line = content.LINES.find((x) => x.name === name); if (!line || a.lines.some((l) => l.name === name) || !(lines3d[line.id].hl.some((i) => parts[i].k === w.key) || stations[line.id].some((s) => s[1].includes(w.key)))) bad(`${w.key} is said to lie on ${name}`); }
    for (const l of a.lines) {
      shown++;
      const line = content.LINES.find((x) => x.id === l.id), hl = new Set(lines3d[l.id].hl.map((i) => parts[i].k));
      if (l.evidence !== line.ev || l.evidenceText !== line.evText || !l.evidenceLabel || l.trainingEvidence !== training[l.id]?.evidence) bad(`${l.id}: evidence differs from the data`);
      if (!l.listed && [...e.primary, ...e.secondary].filter((k) => hl.has(k) || stations[l.id].some((s) => s[1].includes(k))).length < 2) bad(`${l.id}: added with fewer than two muscles`);
      l.stations.forEach((s, i) => {
        const want = s.keys.filter(role);
        if (s.name !== line.st[i][0] || s.keys.join() !== stations[l.id][i][1].join()) bad(`${l.id} station ${i}: wrong name or keys`);
        if (!same(s.worked.map((w) => w.key), want) || s.status !== (want.some((k) => role(k) === 'main') ? 'main' : want.length ? 'assist' : 'passes')) bad(`${l.id} station ${i}: wrong marking`);
        s.worked.forEach((w) => seen.add(w.key));
      });
      for (const c of l.connections) {
        links++;
        const between = l.stations.slice(c.from + 1, c.to);
        if (!(c.from < c.to) || !l.stations[c.from]?.worked.length || !l.stations[c.to]?.worked.length) bad(`${l.id}: a connection ends on an unworked station`);
        else if (between.some((s) => s.worked.length || s.keys.some((k) => isMuscle.has(k))) || c.via.join('|') !== between.map((s) => s.name).join('|')) bad(`${l.id} ${c.from}-${c.to}: not neighbours`);
      }
      for (const w of l.offStation) { if (!hl.has(w.key) || l.stations.some((s) => s.keys.includes(w.key))) bad(`${l.id}: ${w.key} is wrongly off station`); seen.add(w.key); }
    }
    for (const k of [...e.primary, ...e.secondary]) if (!seen.has(k)) bad(`${k} appears nowhere`);
  }

  // two exercises: every muscle of either is in exactly one of the three groups, and swapping them mirrors the result
  for (const [q, want] of [['bench press vs push up', ['bench press', 'push up']], ['squat VS. deadlift', ['squat', 'deadlift']], ['squat versus', ['squat', '']], ['inverted row', null], ['vs', null]]) {
    if (JSON.stringify(m.splitVersus(q)) !== JSON.stringify(want)) problems.push(`splitVersus "${q}": ${JSON.stringify(m.splitVersus(q))}`);
  }
  const sorted = (x) => [...x].sort().join();
  for (const a of exercises) for (const b of exercises) {
    const c = m.compareMovements(a, b, a.lines, b.lines), d = m.compareMovements(b, a, b.lines, a.lines), bad = (t) => problems.push(`compare ${a.id} / ${b.id}: ${t}`);
    const onlyA = [...c.aOnly.main, ...c.aOnly.assist], onlyB = [...c.bOnly.main, ...c.bOnly.assist], both = c.both.map((x) => x.key);
    if (sorted([...onlyA, ...both]) !== sorted([...a.primary, ...a.secondary]) || sorted([...onlyB, ...both]) !== sorted([...b.primary, ...b.secondary])) bad('the muscle groups do not add up');
    if (sorted(onlyA) !== sorted([...d.bOnly.main, ...d.bOnly.assist]) || sorted(c.jointsSame) !== sorted(d.jointsSame) || sorted(c.lines.both) !== sorted(d.lines.both)) bad('swapping them changes the answer');
    if (a === b && (onlyA.length || onlyB.length || c.jointsDiffer.length || c.lines.aOnly.length || c.lines.bOnly.length)) bad('differs from itself');
  }
  const pair = (x, y) => m.compareMovements(exercises.find((e) => e.id === x), exercises.find((e) => e.id === y), [], []);
  if (!pair('back-squat', 'deadlift').jointsSame.includes('Knee') || !pair('back-squat', 'leg-extension').jointsDiffer.some((j) => j.joint === 'Hip' && j.a.length && !j.b.length)) problems.push('compare: joint actions of squat, deadlift and leg extension');

  const press = pair('bench-press', 'overhead-press'); // the front of the deltoid is in both, its side only in the overhead press
  if (!press.parts.includes('deltoid.front') || press.partsOf.b.includes('deltoid.front') || !press.partsOf.b.includes('deltoid.side') || press.partsOf.a.length) problems.push(`compare: parts of bench and overhead press ${JSON.stringify([press.parts, press.partsOf])}`);

  // one known case, so that an analysis that marks nothing cannot pass
  const rdl = m.analyseMovement(exercises.find((e) => e.id === 'romanian-deadlift'), data).lines[0];
  if (rdl?.id !== 'SBL' || rdl.stations[3].status !== 'main' || rdl.stations[7].status !== 'assist' || !rdl.connections.some((c) => c.from === 3 && c.to === 7 && c.via.length === 3))
    problems.push('analyse romanian-deadlift: the hamstrings should connect to the erectors on the Superficial Back Line');
  report(problems);
  return `${Object.keys(aliases.aliases).length} aliases, ${Object.keys(aliases.missing).length} missing movements, ${exercises.length} exercises, ${shown} line views, ${links} connections, joint actions for all of them`;
}
