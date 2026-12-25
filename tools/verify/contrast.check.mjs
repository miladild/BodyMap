// Colour contrast of src/index.html (WCAG AA): 4.5:1 for text, 3:1 for the focus ring and the borders of form fields.
import { read, report, need } from './lib.mjs';

export const name = 'contrast';
const PANEL = '#0f1520', HOVER = '#1b2130';   // the panel, and its lightest usual row (hover: bone at 5 % over it)
const STAGE = '#1f2a40', TIP = '#f3ead9';     // the lightest spot of the stage gradient; the tooltip
const LIGHT = ['var(--bone)', 'var(--gold)', '#ff6a55', '#f0dfc0', '#ffd23f', '#4db0ff']; // fills that carry --ink text

function rgba(c) {
  let m = /^#([\da-f]{3}|[\da-f]{6})$/i.exec(c);
  if (m) { const h = m[1].length === 3 ? [...m[1]].map((x) => x + x).join('') : m[1]; return [...[0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)), 1]; }
  m = /^rgba?\(([^)]*)\)$/.exec(c); need(m, `contrast: cannot read the colour "${c}"`);
  const v = m[1].split(',').map(Number); return [v[0], v[1], v[2], v[3] ?? 1];
}
const over = (top, under, a = top[3]) => [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
const lum = (c) => c.slice(0, 3).map((v) => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
export const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

export async function run() {
  const css = /<style>([\s\S]*?)<\/style>/.exec(read('src/index.html'))[1].replace(/\/\*[\s\S]*?\*\//g, '');
  const vars = Object.fromEntries([...css.matchAll(/(--[\w-]+):([^;}\n]+)/g)].map((m) => [m[1], m[2].trim()]));
  const colour = (v) => rgba(v.replace(/var\((--[\w-]+)\)/g, (all, k) => vars[k] ?? all));
  const problems = []; let pairs = 0;
  const check = (what, fg, bg, min = 4.5, alpha = 1) => {
    pairs++; const back = over(colour(bg), colour(PANEL)), front = colour(fg), r = ratio(over(front, back, front[3] * alpha), back);
    if (r < min) problems.push(`${what}: ${fg}${alpha < 1 ? ` at opacity ${alpha}` : ''} on ${bg} is ${r.toFixed(2)}:1, needs ${min}:1`);
  };

  // every text colour of the style block, on its own solid background or else on the lightest dark surfaces
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const get = (p) => new RegExp(`(?:^|;)\\s*${p}\\s*:\\s*([^;]+)`).exec(body)?.[1].trim();
    const fg = get('color'), own = get('background'), s = sel.trim().replace(/\s+/g, ' ');
    if (!fg || /^(inherit|currentColor|transparent|canvas|canvastext|highlighttext|buttontext|linktext|var\(--lc\))$/i.test(fg) || /disabled/.test(s)) continue;
    const alpha = +(get('opacity') ?? 1) || 1; // 0 = hidden until shown
    if (fg === 'var(--ink)') continue; // checked against the light fills below
    const solid = own && /^(#[\da-f]+|var\(--(ink|bone|gold)\))$/i.test(own) ? own : null;
    if (solid) check(s, fg, solid, 4.5, alpha);
    else if (/^\.tip\b/.test(s)) check(s, fg, TIP, 4.5, alpha);
    else for (const bg of [HOVER, STAGE]) check(s, fg, bg, 4.5, alpha);
  }
  for (const fill of LIGHT) check('ink text on a filled control', 'var(--ink)', fill);

  // the colours of the fascial lines are text (abbreviations, caption) and fills behind --ink numbers
  for (const l of JSON.parse(read('src/content.json')).LINES) { check(`line ${l.id} as text`, l.color, HOVER); check(`ink on line ${l.id}`, 'var(--ink)', l.color); }

  // not text: focus ring, and the border that shows where a field is
  for (const bg of [PANEL, STAGE, 'var(--ink)']) check('focus ring', 'var(--gold)', bg, 3);
  need(vars['--edge'], 'contrast: --edge (the border of form fields) is missing from :root');
  for (const bg of [PANEL, 'var(--ink)']) check('field border', 'var(--edge)', bg, 3);

  report([...new Set(problems)]);
  return `${pairs} colour pairs meet WCAG AA`;
}
