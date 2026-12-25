// What the Learn tab remembers between visits: the best round of the quiz and the place in each tour.
// Storage can be missing, full or forbidden (the sandbox); the tab then forgets when the page closes.
const KEY = 'bodymap-learn';
export interface Progress { best: number; at: Record<string, number>; toured: string[] } // at: station index of an unfinished tour

export const noProgress = (): Progress => ({ best: 0, at: {}, toured: [] });
export function loadProgress(): Progress {
  const out = noProgress();
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Progress> | null;
    if (Number.isInteger(s?.best) && s!.best! > 0) out.best = s!.best!;
    for (const [id, i] of Object.entries(s?.at ?? {})) if (Number.isInteger(i) && i > 0) out.at[id] = i;
    if (Array.isArray(s?.toured)) out.toured = s.toured.filter(x => typeof x === 'string');
  } catch { /* not readable: start afresh */ }
  return out;
}
export function saveProgress(p: Progress): void { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* not kept */ } }
/** Whether anything will be kept at all. */
export function remembers(): boolean { try { localStorage.setItem(KEY + '-test', '1'); localStorage.removeItem(KEY + '-test'); return true; } catch { return false; } }
export function clearProgress(): void { try { localStorage.removeItem(KEY); } catch { /* nothing was kept */ } }
