// The contract between the phone shell (shell.ts), its cards (cards/*.ts) and the controller (index.ts). Phone view only.
export type Tab = 'mus' | 'fas' | 'nerve';
/** A link to a thing: every name in a card goes somewhere. */
export interface Link { label: string; latin?: string; note?: string; go(): void }
export interface MuscleView { kind: 'muscle'; name: string; latin: string; what: string; connects: Link[]; nearby: Link[]; star?: HTMLElement; more?: Node[] } // connects: lines ("Stop 4 of 11" in note) and the nerve
export interface GridView { kind: 'grid'; lines: { id: string; label: string; go(): void }[] }
export interface LineView { kind: 'line'; name: string; fromTo: string; stops: number; at: number; prev(): void; next(): void; follow(): void } // at: 1-based number of this line of 11
export interface Stop { plain: string; latin: string; note?: string; muscles: Link[]; station: number; current: boolean; go(): void } // station: the app's station index, 0-based
export interface StopsView { kind: 'stops'; name: string; does: string; evidence: { confirmed: number | null; tested: number | null; text: string }; stops: Stop[]; tight?: string; cue?: string; close(): void }
export interface NerveView { kind: 'nerve'; name: string; fromTo: string; chips: Link[]; more?: Node[] }
export interface SearchRow { name: string; latin?: string; kind: string; go(): void }
export interface SearchView { kind: 'search'; query: string; rows: SearchRow[]; regions: Link[]; recent: SearchRow[] } // regions, recent: shown before anything is typed
export interface LayersView {
  kind: 'layers'; adds: { label: string; checked: boolean; set(on: boolean): void }[];
  depth: { value: number; set(v: number): void } | null; // 0..4; null outside Muscles
  sex: 'm' | 'f'; setSex(s: 'm' | 'f'): void; about(): void; more: Link[]; // more: Movements, My session, Learn, Help
}
export interface PageView { kind: 'page'; title: string; body: HTMLElement } // an existing panel of the app, moved into the card
export type CardView = { kind: 'rest' } | MuscleView | GridView | LineView | StopsView | NerveView | SearchView | LayersView | PageView;

export interface ShellHooks {
  tab(t: Tab | 'search'): void;
  hold(t: Tab): void;                 // held for half a second: adds that layer
  back(): void;
  face(side: 'front' | 'back'): void;
  layers(): void;
  query(q: string): void;             // typed into the search field
  closeSearch(): void;
  swipe(dir: 'left' | 'right' | 'up' | 'down'): void; // on the card
  resized(): void;                    // the handle changed the card's height
}
export interface Shell {
  show(view: CardView): void;
  dock(tab: Tab, added: Tab[]): void; // added: tabs with a small dot under their name
  back(label: string | null): void;
  facing(side: 'front' | 'back' | null): void;
  layersOn(custom: boolean): void;    // the round button turns black
  height(): number;                   // px of the screen covered from the bottom, when the card has come to rest
  destroy(): void;
}

// The sheet contract main.ts calls (the old sheet.ts had it; on a phone the controller in controller.ts implements it, elsewhere it does nothing).
export type At = 'low' | 'half' | 'full';
export type Page = 'menu' | 'place' | 'key';
export interface SheetState { at: At; page: Page }
export interface Sheet {
  on(): boolean;                                            // the phone's card is in use
  state(): SheetState; restore(s: SheetState): void;
  open(page: Page): void;                                   // 'key' opens the layers card; the rest is the places' business
  reveal(): void;                                           // the facts of a part have opened: the card shows them
  show(): void;
  uncover(): void;
  beside(): boolean;                                        // a tap on the ground: the figure goes back to rest
  quiet(f: () => void): void;                               // runs f
  take(e: PointerEvent, x: number, y: number): boolean;     // a finger on the figure never belongs to the card: false
  step(): boolean;                                          // one step back (Escape, the browser's back). False: nothing to step back from
  away(): void;                                             // back to rest, nothing chosen in the card
  sync(): void;                                             // the page or what is chosen has changed
  arrange(): void;
  rest(): void;                                             // the camera goes back to the rest view (phone only; no-op elsewhere)
}
