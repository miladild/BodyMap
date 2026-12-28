// Colour contrast of src/styles (WCAG AA): 4.5:1 for text, 3:1 for the focus ring and the borders of form fields.
import { read, report, need, styles } from './lib.mjs';

export const name = 'contrast';
const PANEL = 'var(--ground)', HOVER = 'var(--lift)'; // the page, and a row that is pointed at
const VEILED = '#1e212a', TIP = 'var(--bright)'; // the veil over the lightest tissue (#d8d0c4 at 10 %); the tooltip
const LIGHT = ['var(--bright)', 'var(--main)', 'var(--assist)', 'var(--both)', 'var(--other)']; // fills that carry --ground text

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
  const css = styles().replace(/\/\*[\s\S]*?\*\//g, '');
  const vars = Object.fromEntries([...css.slice(0, css.indexOf('@media')).matchAll(/(--[\w-]+):([^;}\n]+)/g)].map((m) => [m[1], m[2].trim()]));
  const colour = (v) => rgba(v.replace(/var\((--[\w-]+)\)/g, (all, k) => vars[k] ?? all));
  const problems = []; let pairs = 0;
  // blocks that set --ground to a light colour: [selector, colour]
  const lightScopes = [...css.matchAll(/([^{}]+)\{([^{}]*--ground:\s*(#[\da-f]{6})\b[^{}]*)\}/gi)].filter(m => lum(rgba(m[3])) > 0.5)
    .map(m => ({ sels: m[1].split(',').map(x => x.trim()), ground: m[3], vars: Object.fromEntries([...m[2].matchAll(/(--[\w-]+):\s*(#[\da-f]{6})\b/gi)].map(v => [v[1], v[2]])) }));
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
    if (fg === 'var(--ground)') continue; // checked against the light fills below
    // the phone view (.ph, src/styles/phone*.css) is light: its text stands on the card or the ground behind the card
    if (/^\.ph\b/.test(s)) { for (const bg of own && !/^(none|transparent)$/i.test(own) ? [own] : ['var(--ph-card)', 'var(--ph-ground)']) check(s, fg, bg, 4.5, alpha); continue; }
    // a block that sets its own light --ground (the about sheet on the phone) is checked on that ground
    const local = lightScopes.find(L => s.split(',').some(p => L.sels.some(sel => p.trim().startsWith(sel))));
    if (local) {
      const lf = fg.replace(/var\((--[\w-]+)\)/g, (all, k) => local.vars[k] ?? all);
      const lo = own?.replace(/var\((--[\w-]+)\)/g, (all, k) => local.vars[k] ?? all);
      for (const bg of lo && !/^(none|transparent)$/i.test(lo) ? [lo] : [local.ground]) check(s, lf, bg, 4.5, alpha); continue;
    }
    const solid = own && /^(#[\da-f]+|var\(--(ground|bright|lift)\))$/i.test(own) ? own : null;
    if (solid) check(s, fg, solid, 4.5, alpha);
    else if (/^\.tip\b/.test(s)) check(s, fg, TIP, 4.5, alpha);
    else for (const bg of [HOVER, VEILED]) check(s, fg, bg, 4.5, alpha);
  }
  for (const fill of LIGHT) check('ground text on a filled control', 'var(--ground)', fill);

  // the colours of the fascial lines are text (abbreviations, caption) and fills behind --ground numbers
  for (const l of JSON.parse(read('src/content.json')).LINES) { check(`line ${l.id} as text`, l.color, HOVER); check(`ground on line ${l.id}`, 'var(--ground)', l.color); }

  // not text: focus ring, and the border that shows where a field is
  for (const bg of [PANEL, HOVER, VEILED]) check('focus ring', 'var(--bright)', bg, 3);
  need(vars['--line'], 'contrast: --line (the border of form fields) is missing from :root');
  for (const bg of [PANEL, VEILED]) check('field border', 'var(--line)', bg, 3);
  // nor the marks of the key: what the colours of the figure mean
  for (const t of ['--chosen', '--touches', '--bone', '--faded']) { need(vars[t], `contrast: ${t} is missing from :root`); for (const bg of [PANEL, VEILED]) check('mark in the key', `var(${t})`, bg, 3); }

  report([...new Set(problems)]);
  return `${pairs} colour pairs meet WCAG AA`;
}
