// What main.ts offers to the feature modules in src/nav and src/train.
import type { LineId, Part, Row, Viewer } from './types';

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
  stopPlay(): void;
  announce(text: string): void;                      // screen reader message
}
