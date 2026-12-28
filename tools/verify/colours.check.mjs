// The fascial lines can be told apart: from each other, and from the colours of nerves and of worked muscles. Distances are in OKLab, where 0.02 is about the
// least difference that is seen side by side. Two lines that look alike to a colour-blind reader (Machado et al. 2009) must differ in their dashes or marks.
import { read, report, need, styles } from './lib.mjs';

export const name = 'colours';
const APART = 0.08, ALIKE = 0.07;
const SEEN = {
  deuteranopia: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protanopia: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
};
const linear = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const as = (c, m) => m ? m.map((r) => Math.min(1, Math.max(0, r[0] * c[0] + r[1] * c[1] + r[2] * c[2]))) : c;
const lab = ([r, g, b]) => {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const apart = (a, b, m) => { const x = lab(as(linear(a), m)), y = lab(as(linear(b), m)); return Math.hypot(...x.map((v, i) => v - y[i])); };

export async function run() {
  const css = styles(), token = (t) => { const m = new RegExp(`${t}:(#[\\da-f]{6})\\b`, 'i').exec(css); need(m, `colours: ${t} is missing from tokens.css`); return m[1]; };
  const lines = JSON.parse(read('src/content.json')).LINES, others = ['--nerve', '--main', '--assist', '--nmus'].map((t) => [t, token(t)]), problems = []; let least = 9, pairs = 0;
  const check = (what, d) => { pairs++; least = Math.min(least, d); if (d < APART) problems.push(`${what} look alike: ${d.toFixed(3)} apart, needs ${APART}`); };
  lines.forEach((a, i) => {
    for (const [t, c] of others) check(`line ${a.id} and ${t}`, apart(a.color, c));
    for (const b of lines.slice(0, i)) {
      check(`lines ${b.id} and ${a.id}`, apart(a.color, b.color));
      for (const [kind, m] of Object.entries(SEEN)) if (apart(a.color, b.color, m) < ALIKE && a.dash === b.dash && a.node === b.node) problems.push(`lines ${b.id} and ${a.id} look alike with ${kind}, and have the same dashes and marks`);
    }
  });
  const marks = ['--chosen', '--touches', '--bone', '--faded'].map((t) => [t, token(t)]); // the marks of the key stand side by side
  marks.forEach(([t, c], i) => marks.slice(0, i).forEach(([u, d]) => { check(`${u} and ${t} of the key`, apart(c, d)); for (const [kind, m] of Object.entries(SEEN)) if (apart(c, d, m) < ALIKE) problems.push(`${u} and ${t} of the key look alike with ${kind}`); }));
  report(problems);
  return `${pairs} pairs of colours at least ${least.toFixed(2)} apart; lines that look alike to the colour-blind differ in dashes or marks`;
}
