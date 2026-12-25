// What main.ts offers to the feature modules in src/nav and src/train.
import type { LineId, Part, Row, Viewer } from './types';

/** Lines drawn over the exercise on the figure. marks: what each station of the focus line has to do with the exercise. */
export interface Chain { draw: LineId[]; focus: LineId; marks: ('main' | 'assist' | 'passes')[]; step: number } // step: station walked to, -1 = none

export interface AppApi {
  V: Viewer;
  canvas: HTMLCanvasElement;
  parts(): Part[];                                   // muscles and bones, empty until the model has loaded
  rows(): Map<string, Row>;                          // muscle rows with left and right merged
  nameOf(key: string): string;                       // display name of a muscle key
  pick(clientX: number, clientY: number): Part | undefined;
  morph(): number;                                   // 0 male .. 1 female
  peel(): number;
  primaryLine(): LineId | null;
  focusParts(parts: Part[]): void;                   // shows, frames and pulses them
  openCard(part: Part, from?: HTMLElement): void;    // explores the part (highlight, fade, camera) and shows its card; from: gets the focus back when the card closes, otherwise the figure
  selectLine(id: LineId): void;
  camPreset(name: 'front' | 'back' | 'left' | 'right' | 'q'): void;
  setTrain(t: { primary: Set<string>; secondary: Set<string> } | null): void;   // light up muscle keys on the figure, ghost the rest
  showChain(chain: Chain): void;                     // only while an exercise is on the figure; setTrain drops it
  chain(): Chain | null;                             // what is drawn now
  light(keys: readonly string[] | null): void;       // muscles lit in green while an entry of a list is hovered or focused; null: none
  walkChain(station: number): void;                  // moves to a station of the focus line
  stopPlay(): void;
  announce(text: string): void;                      // screen reader message
}
