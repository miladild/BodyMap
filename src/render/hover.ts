// Limits hover picks: at most one per `ms`, always ending with the newest position, none while `busy`. Pure apart from the timer.
export interface HoverOptions<E> {
  pick: (e: E) => void; busy: () => boolean; ms?: number;
  now?: () => number; later?: (f: () => void, ms: number) => unknown;   // replaced by the checks
}
export function createHover<E>({ pick, busy, ms = 33, now = () => performance.now(), later = (f, d) => setTimeout(f, d) }: HoverOptions<E>) {
  let last = -Infinity, next: E | null = null, waiting = false;
  function run() {
    waiting = false; if (next === null) return;
    if (busy()) { wait(100); return; }
    const e = next; next = null; last = now(); pick(e);
  }
  function wait(d: number) { waiting = true; later(run, d); }
  return {
    move(e: E) { next = e; if (!waiting) wait(Math.max(0, ms - (now() - last))); },
    stop() { next = null; },
  };
}
