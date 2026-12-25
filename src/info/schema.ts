// Shapes of the training and anatomy reference data in this folder. Muscle keys are the `k` of the mesh parts.
import type { LineId } from '../types';

export type MuscleKey = string;
export type Pattern = 'Squat' | 'Hinge' | 'Lunge' | 'Push' | 'Pull' | 'Core' | 'Carry' | 'Isolation' | 'Mobility';
export type Equipment = 'Bodyweight' | 'Dumbbell' | 'Barbell' | 'Kettlebell' | 'Cable' | 'Machine' | 'Band' | 'Bench' | 'Pull-up bar' | 'Ball';

/** Parts of a muscle with meshes of their own; the table is in parts.ts. */
export type MusclePart = 'deltoid.front' | 'deltoid.side' | 'deltoid.rear' | 'trapezius.upper' | 'trapezius.middle' | 'trapezius.lower' | 'pecMajor.upper' | 'pecMajor.middle' | 'pecMajor.lower';
export interface MuscleInfo {
  origin: string;        // where it starts
  insertion: string;     // where it attaches
  nerve: string;         // nerve and main roots; '' for fascia and tendons
  actions: string[];     // 1-4 short phrases
  daily: string;         // one plain sentence: when you use it in daily life or sport
  feel: string;          // how to find or feel it working
  train: string;         // one or two sentences: how to load it well (joint position, range), '' if it is not trained directly
  stretch: string;       // one safe stretch or mobility idea, '' if none is sensible
  fascia: string;        // its fascial neighbours: what it blends with or pulls on, anatomy only, no healing claims
  sources: string[];     // ids in sources.json
}
export interface Exercise {
  id: string; name: string; pattern: Pattern; equipment: Equipment[]; level: 1 | 2 | 3;
  primary: MuscleKey[];    // does most of the work
  secondary: MuscleKey[];  // clearly assists or stabilises
  parts?: MusclePart[];    // the parts of a listed muscle that work; left out: all of it
  partsStudied?: MusclePart[]; // those of `parts` that a study in `sources` measured; left out, like any other part: general anatomy knowledge
  lines: LineId[];         // myofascial lines of the model that the movement runs along ([] if none fits)
  how: string[];           // 3-4 short steps
  feel: string;            // where it should be felt
  avoid: string;           // the most common mistake
  sources?: string[];      // ids in sources.json of studies that support the main muscles listed; left out where none was found
}
export interface LineTraining {
  idea: string;            // how this chain works in movement, in plain words
  load: string[];          // exercise ids, integrated strength work along the line
  lengthen: string[];      // exercise ids, mobility work along the line
  evidence: string;        // honest statement of what research does and does not show
  sources: string[];
}
// book: a textbook to read on; the text was not checked against it page by page, so never present it as the source of a claim
/** tested: what was done in the study, for an exercise that cites it although the title does not tell how far it applies. */
export interface Source { title: string; ref: string; url: string; book?: true; tested?: string }
