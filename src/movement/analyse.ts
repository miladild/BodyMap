// What one exercise has to do with the lines of the model: which stations are worked and which worked ones follow
// one another. Pure, no DOM. It only restates the data; it adds no claim about force or tissue.
import type { Exercise, MuscleKey } from '../info/schema';
import type { Evidence, Line, LineId } from '../types';
import STATIONS from './stations.json';

// per line, in the order of content.json's `st`: [station name, the muscle and tissue keys that name stands for]
const STATION_KEYS = STATIONS as unknown as Record<LineId, [name: string, keys: MuscleKey[]][]>;

export interface AnalyseData {
  lines: readonly Line[];                                       // content.json LINES
  lines3d: Readonly<Record<string, { hl: readonly number[] }>>; // lines3d.json
  parts: readonly { k: MuscleKey; d: number }[];                // muscle pack parts in pack order (MUSP, or dist/muscles.json meta)
  nameOf: (key: MuscleKey) => string;
  training?: Readonly<Partial<Record<LineId, { evidence: string; sources: string[] }>>>; // lines-training.json
}
export type Role = 'main' | 'assist';
export type StationStatus = Role | 'passes';
export interface WorkedMuscle { key: MuscleKey; name: string; role: Role }
export interface Station {
  index: number; name: string; note: string; // note: the station's sentence in content.json
  keys: MuscleKey[];                         // empty for a bony landmark
  worked: WorkedMuscle[]; status: StationStatus;
}
export interface Connection {
  from: number; to: number;                  // station indices, from < to
  fromMuscles: WorkedMuscle[]; toMuscles: WorkedMuscle[];
  via: string[];                             // names of the bone, tendon or fascia stations in between ([] = next to each other)
}
export interface LineAnalysis {
  id: LineId; name: string; color: string;
  listed: boolean;                           // true: the exercise names this line. false: two or more worked muscles lie on it
  evidence: Evidence; evidenceLabel: string; evidenceText: string; // the 2016 dissection review, from content.json
  trainingEvidence?: string; sources?: string[];                  // from lines-training.json, when data.training is given
  stations: Station[]; connections: Connection[];
  offStation: WorkedMuscle[];                // worked muscles highlighted on this line that none of its stations names
}
export interface MovementAnalysis {
  id: string; name: string;
  stretch: boolean;                          // Mobility: the muscles are stretched, not trained
  mainLabel: string; assistLabel: string;    // headings for main / assist
  main: WorkedMuscle[]; assist: WorkedMuscle[];
  lines: LineAnalysis[];                     // the listed lines first, then the others by how many worked muscles they hold
  notOnLines: (WorkedMuscle & { on: string[] })[]; // worked muscles that are on none of those lines; on: the names of the lines they do lie on
  caveats: string[];                         // show these with the result
}

// the same words as the line panel of the app
export const EVIDENCE_LABEL: Readonly<Record<Evidence, string>> = { strong: 'Strong', partial: 'Partial', moderate: 'Moderate', none: 'Not supported', na: 'Not assessed' };
export const CAVEATS = {
  model: 'The lines are the Anatomy Trains model, not settled anatomy. The evidence differs from line to line.',
  force: 'Neighbours on a line follow one another in the model. Even where dissection shows the tissues are continuous, that does not prove force passes between them in this exercise.',
  stretch: 'This is a mobility exercise: the muscles marked are stretched, not trained.',
  none: 'No line of the model is listed for this exercise, and none holds two of its muscles.',
} as const;

export function analyseMovement(exercise: Exercise, data: AnalyseData): MovementAnalysis {
  const stretch = exercise.pattern === 'Mobility';
  const roles = new Map<MuscleKey, Role>();
  exercise.secondary.forEach((k) => roles.set(k, 'assist'));
  exercise.primary.forEach((k) => roles.set(k, 'main'));
  const worked = (key: MuscleKey): WorkedMuscle => ({ key, name: data.nameOf(key), role: roles.get(key)! });
  const muscleKeys = new Set(data.parts.filter((p) => p.d === 0).map((p) => p.k)); // the rest is tendon, fascia or not modelled

  const analyse = (line: Line) => {
    const table = STATION_KEYS[line.id];
    const stations: Station[] = line.st.map(([name, note], index) => {
      const keys = [...(table[index]?.[1] ?? [])];
      const on = keys.filter((k) => roles.has(k)).map(worked);
      return { index, name, note, keys, worked: on, status: on.some((w) => w.role === 'main') ? 'main' : on.length ? 'assist' : 'passes' };
    });
    const connections: Connection[] = [];
    let from: Station | null = null, via: string[] = [];
    for (const s of stations) {
      if (s.worked.length) {
        if (from) connections.push({ from: from.index, to: s.index, fromMuscles: from.worked, toMuscles: s.worked, via });
        from = s; via = [];
      } else if (s.keys.some((k) => muscleKeys.has(k))) { from = null; via = []; } // an unworked muscle breaks the connection
      else via.push(s.name);
    }
    const named = new Set(stations.flatMap((s) => s.keys));
    const highlighted = new Set((data.lines3d[line.id]?.hl ?? []).map((i) => data.parts[i]?.k));
    const offStation = [...roles.keys()].filter((k) => highlighted.has(k) && !named.has(k)).map(worked);
    const held = [...roles.keys()].filter((k) => highlighted.has(k) || named.has(k));
    return { line, stations, connections, offStation, held };
  };

  const all = data.lines.map(analyse);
  const listed = exercise.lines.map((id) => all.find((a) => a.line.id === id)).filter((a) => a !== undefined);
  const others = all.filter((a) => !exercise.lines.includes(a.line.id) && a.held.length >= 2).sort((a, b) => b.held.length - a.held.length);
  const lines: LineAnalysis[] = [...listed, ...others].map(({ line, stations, connections, offStation }) => {
    const training = data.training?.[line.id];
    return {
      id: line.id, name: line.name, color: line.color, listed: exercise.lines.includes(line.id),
      evidence: line.ev, evidenceLabel: EVIDENCE_LABEL[line.ev], evidenceText: line.evText,
      ...(training ? { trainingEvidence: training.evidence, sources: [...training.sources] } : {}),
      stations, connections, offStation,
    };
  });

  const covered = new Set(lines.flatMap((l) => [...l.stations.flatMap((s) => s.worked), ...l.offStation].map((w) => w.key)));
  return {
    id: exercise.id, name: exercise.name, stretch,
    mainLabel: stretch ? 'Mainly stretched' : 'Main muscles', assistLabel: stretch ? 'Also stretched' : 'Assisting muscles',
    main: exercise.primary.map(worked), assist: exercise.secondary.map(worked),
    lines,
    notOnLines: [...roles.keys()].filter((k) => !covered.has(k)).map((k) => ({ ...worked(k), on: all.filter((a) => a.held.includes(k)).map((a) => a.line.name) })),
    caveats: [...(stretch ? [CAVEATS.stretch] : []), ...(lines.length ? [CAVEATS.model, CAVEATS.force] : [CAVEATS.none])],
  };
}
