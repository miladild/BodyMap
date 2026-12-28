// What the app holds: the one state object (made in main.ts) and the shapes of what can be on the figure.
import type { Vector3 } from 'three';
import type { Chain } from './app-api';
import type { NerveView } from './nerve/panel';
import type { CardData } from './muscle/panel';
import type { LineId, Part } from './types';

export type DepthKey = 's' | 'd'; export type Sex = 'm' | 'f'; export type CamName = 'front' | 'back' | 'left' | 'right' | 'q';
export type Layer = 'lines' | 'nerve' | 'fas' | 'bone' | 'mus'; // the words at the right edge of the figure (src/ui/rail.ts)
export interface Pose { target: Vector3; pos: Vector3 }

export interface AppState {
  peel: number; ghostRemoved: boolean; labels: boolean; hidden: Set<number>; solo: Set<number>; autoPeeled: boolean; sex: Sex; m: number; depth: DepthKey;
  sel: LineId[]; primary: LineId | null; step: number; playing: boolean; layers: Record<Layer, boolean>; // layers: what the reader has switched on; what is drawn may differ, see showMapState() in main.ts
  hover: number; found: Set<number>; hot: Set<number>; // hot: muscles lit while an entry of a list is hovered or focused
  spin: boolean;
  train: TrainState | null; // exercise shown on the figure; it goes before the selected lines, which come back when it ends
  nerve: (NerveView & { peel: number }) | null; // nerves drawn, with the peel level then; on their own they go before the lines
  mus: Explore | null;      // muscle (or bone) being explored; it goes before the exercise and the lines
}
export interface Explore {
  sel: Set<number>; lit: Set<number>; solid: Set<number>; preview: Set<number>; // gids: chosen, connected, its bones, hovered entry
  data: CardData | null; main: Part[];
  fade: boolean;  // the rest is faded; off after peeling by hand: the muscle is shown in its surroundings
  quiet: boolean; // found by typing in the search field: no card
  view: Pose;     // where the camera was before
  dest: Pose | null; // where it was sent since; still there on closing: it goes back
}
export interface TrainState { primary: Set<string>; secondary: Set<string>; parts: ReadonlySet<string>; both?: Set<string>; partsOf?: { a: readonly string[]; b: readonly string[] }; chain?: Chain; note?: (p: Part) => string; peel: number; back: { peel: number; auto: boolean } } // peel: level it chose, back: what to restore
export interface PeelOptions { silent?: boolean }
