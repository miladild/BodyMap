import type { Vec3 } from '../types';
import { distance, forward, type Pose } from './pivot';

// Views the user has been to, like the history of a browser. Small movements around a view update it instead of adding a new one.
export function similar(a: Pose, b: Pose): boolean {
  const f = forward(a), g = forward(b), da = distance(a), db = distance(b), gap = Math.hypot(...a.target.map((v, i) => v - b.target[i]) as Vec3);
  return f[0] * g[0] + f[1] * g[1] + f[2] * g[2] > 0.93 && Math.abs(Math.log(da / db)) < 0.3 && gap < 0.12 * Math.min(da, db); // about 21 degrees, a third closer or farther, a quarter of the picture
}
export class ViewHistory {
  private list: Pose[] = []; private at = -1;
  constructor(private max = 40) {}
  // The camera came to rest at `p`. `own`: the user moved it; otherwise (playing a line, for example) it replaces the current view.
  note(p: Pose, own = true) {
    if (this.at >= 0 && (!own || similar(p, this.list[this.at]))) { this.list[this.at] = p; return; }
    this.list.splice(this.at + 1); this.list.push(p); if (this.list.length > this.max) this.list.shift(); this.at = this.list.length - 1;
  }
  get canBack() { return this.at > 0; }
  get canForward() { return this.at < this.list.length - 1; }
  back(): Pose | null { return this.canBack ? this.list[--this.at] : null; }
  forward(): Pose | null { return this.canForward ? this.list[++this.at] : null; }
}
