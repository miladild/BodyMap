import upper from '../info/muscles-upper.json';
import trunk from '../info/muscles-trunk.json';
import lower from '../info/muscles-lower.json';
import exercises from '../info/exercises.json';
import lines from '../info/lines-training.json';
import sources from '../info/sources.json';
import type { TrainData } from './index-data';

export const DATA = { muscles: { ...upper, ...trunk, ...lower }, exercises, lines, sources } as unknown as TrainData;
