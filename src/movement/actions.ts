// Which joint does what, by which muscle, for each exercise. Data in actions.json, textbook joint actions only. Pure, no DOM.
import type { MuscleKey } from '../info/schema';
import data from './actions.json';

export interface JointAction { joint: string; action: string; muscles: MuscleKey[]; holds: boolean }

/** actions.json also carries `move`, the textbook names of the movement ("extension"), which only the search reads. */
export type ActionEntry = JointAction & { move?: string[] };
export const ACTIONS = data as unknown as Record<string, ActionEntry[]>;

/** Joint actions of one exercise, moving joints and held ones. Empty for an unknown id. */
export function jointActions(id: string): JointAction[] {
  return (ACTIONS[id] ?? []).map(({ joint, action, muscles, holds }) => ({ joint, action, muscles: [...muscles], holds }));
}
