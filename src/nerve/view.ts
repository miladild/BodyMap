// What is drawn of the nerves, as the panel asks the figure for it.

/** What is drawn of the nerves. ids: these bright, null = all alike; the layer (render.ts) lights their way to the spinal cord by itself. over: over what is on the figure now; otherwise on their own, with the muscles lit and the rest faded. to: only the branches to these muscles, with what leads there; without it the whole nerves. */
export interface NerveView { key: string; title: string; ids: readonly string[] | null; muscles: readonly string[]; over: boolean; to?: readonly string[]; layer?: true } // layer: the whole network as one of the layers of the figure, over everything and until it is switched off; not a page that Back leads to
export const ALL_NERVES: NerveView = { key: 'all', title: 'Whole nerve network', ids: null, muscles: [], over: true };
