// Every id, class and data attribute the TypeScript looks up is in src/index.html or is created by the code.
import { transform } from 'esbuild';
import { read, report, walk } from './lib.mjs';

export const name = 'selectors';
const STANDARD = ['type', 'href', 'tabindex', 'contenteditable', 'hidden', 'disabled']; // attributes that a selector may name although nothing has them now
const kebab = (s) => 'data-' + s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());
const words = (s) => s.split(/\s+/).filter((w) => /^[\w-]+$/.test(w));

/** What markup (a page, or a template string in the code) creates. `${...}` in a value means "any". */
function markup(text, have) {
  for (const m of text.matchAll(/\s([a-z][\w:-]*)=(?:\\?"((?:\$\{(?:[^{}]|\{[^{}]*\})*\}|[^"\\])*)\\?"|'([^'<>]*)'|([\w-]+))/gi)) {
    const attr = m[1].toLowerCase(), raw = m[2] ?? m[3] ?? m[4], fixed = raw.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, ' ');
    if (attr === 'id') { if (raw.includes('${')) have.idParts.push(raw.split('${')[0]); else have.ids.add(raw); }
    if (attr === 'class') { words(fixed).forEach((c) => have.classes.add(c)); for (const e of raw.matchAll(/\$\{((?:[^{}]|\{[^{}]*\})*)\}/g)) for (const s of e[1].matchAll(/["'`]([^"'`]*)["'`]/g)) words(s[1]).forEach((c) => have.classes.add(c)); }
    (have.attrs[attr] ??= new Set()).add(raw.includes('${') ? '*' : raw);
  }
  for (const m of text.matchAll(/<[a-z][\w-]*\b[^<>]*?>/gi)) for (const a of m[0].matchAll(/\s(data-[\w-]+|hidden|disabled|checked|open)(?=[\s>/])/g)) (have.attrs[a[1]] ??= new Set()).add('');
}

export async function run() {
  const page = read('src/index.html').replace(/<style[\s\S]*?<\/style>/g, '').replace(/<!--[\s\S]*?-->/g, ''), problems = [];
  const have = { ids: new Set(), idParts: [], classes: new Set(), attrs: {}, tags: new Set() };
  markup(page, have);

  // the page itself: ids are unique and references between elements resolve
  const ids = [...page.matchAll(/\sid="([^"]*)"/g)].map((m) => m[1]);
  ids.filter((x, i) => ids.indexOf(x) !== i).forEach((x) => problems.push(`src/index.html: id "${x}" is used twice`));

  const sources = await Promise.all(walk('src', (f) => f.endsWith('.ts') && !f.endsWith('.d.ts')).map(async (f) => ({ f, js: (await transform(read(f), { loader: 'ts', charset: 'utf8' })).code })));
  for (const { js } of sources) {
    markup(js, have);
    for (const m of js.matchAll(/\.id\s*=\s*(["'`])([\w-]+)\1/g)) have.ids.add(m[2]);
    for (const m of js.matchAll(/["']?\bid["']?\s*:\s*(["'`])([\w-]+)\1/g)) have.ids.add(m[2]);
    for (const m of js.matchAll(/["']?\b(?:class|className|cls)["']?\s*[:=]\s*([^;\n]*)/g)) for (const s of m[1].matchAll(/(["'`])((?:(?!\1).)*)\1/g)) words(s[2]).forEach((c) => have.classes.add(c));
    for (const m of js.matchAll(/classList\.(?:add|toggle|replace)\(([^)]*)\)/g)) for (const s of m[1].matchAll(/(["'`])([\w-]+)\1/g)) have.classes.add(s[2]);
    for (const m of js.matchAll(/(?:setAttribute|toggleAttribute)\(\s*(["'`])([\w:-]+)\1\s*(?:,\s*(["'`])([^"'`$]*)\3\s*\))?/g)) { (have.attrs[m[2].toLowerCase()] ??= new Set()).add(m[4] ?? '*'); if (m[2] === 'id' && m[4]) have.ids.add(m[4]); if (m[2] === 'class' && m[4]) words(m[4]).forEach((c) => have.classes.add(c)); }
    for (const m of js.matchAll(/["'](data-[\w-]+|aria-[\w-]+|role)["']\s*:\s*(?:(["'`])([^"'`$]*)\2)?/g)) (have.attrs[m[1]] ??= new Set()).add(m[3] ?? '*');
    for (const m of js.matchAll(/\.dataset\.(\w+)\s*=(?!=)\s*(?:(["'`])([^"'`$]*)\2\s*[;,)])?/g)) (have.attrs[kebab(m[1])] ??= new Set()).add(m[3] ?? '*');
    for (const m of js.matchAll(/\bdataset\s*:\s*\{([^}]*)\}/g)) for (const k of m[1].matchAll(/(\w+)\s*(?=[:,}]|$)/g)) (have.attrs[kebab(k[1])] ??= new Set()).add('*');
    // helpers such as el('div', 'nav-row'): a plain list of class names passed as an argument
    for (const m of js.matchAll(/\b(?!querySelector|querySelectorAll|closest|matches|getElementById|\$)\w+\(\s*(["'`])[a-z][\w-]*\1\s*,\s*(["'`])([\w -]+)\2/g)) words(m[3]).forEach((c) => have.classes.add(c));
  }
  for (const attr of ['for', 'aria-controls', 'aria-labelledby', 'aria-describedby'])
    for (const v of have.attrs[attr] ?? []) if (!v.includes('*')) words(v).forEach((x) => { if (!have.ids.has(x)) problems.push(`${attr}="${x}" points at an id that does not exist`); });

  let lookups = 0; const dynamic = [];
  const known = (id) => have.ids.has(id) || have.idParts.some((p) => p && id.startsWith(p));
  for (const { f, js } of sources) {
    const seen = new Set();
    const check = (selector, shown) => {
      lookups++; if (seen.has(selector)) return; seen.add(selector);
      const plain = selector.replace(/\[([\w-]+)(?:([~|^$*]?)=\s*(?:"([^"]*)"|'([^']*)'|([^\]\s]*))(?:\s+[is])?)?\]/g, (_, attr, op, a, b, c) => {
        const values = have.attrs[attr.toLowerCase()], value = a ?? b ?? c;
        if (!values && !STANDARD.includes(attr)) problems.push(`${f}: ${shown} looks for the attribute ${attr}, which nothing has`);
        else if (values && value !== undefined && !op && !/\$\{/.test(value) && !values.has('*') && !values.has(value)) problems.push(`${f}: ${shown} looks for ${attr}="${value}"; there is only ${[...values].slice(0, 8).join(', ')}`);
        return '';
      }).replace(/\$\{[^}]*\}/g, '\0');
      for (const m of plain.matchAll(/#([\w-]+)(\0?)/g)) if (m[2] ? !([...have.ids, ...have.idParts].some((i) => i.startsWith(m[1]))) : !known(m[1])) problems.push(`${f}: ${shown} looks for the id "${m[1]}", which does not exist`);
      for (const m of plain.matchAll(/\.([a-z_][\w-]*)(\0?)/gi)) if (!m[2] && !have.classes.has(m[1])) problems.push(`${f}: ${shown} looks for the class "${m[1]}", which nothing has`);
    };
    // short names for a lookup: const get = (s) => document.querySelector(s)
    const short = [...js.matchAll(/\b(?:const|let)\s+(\w+)\s*=\s*\(?(\w+)\)?\s*=>\s*[\w.]+\.querySelector(?:All)?\(\2\)/g)].map((m) => `|\\b${m[1]}`).join('');
    for (const m of js.matchAll(new RegExp(`(\\$\\$?|\\bquerySelector(?:All)?|\\bclosest|\\bmatches|\\bgetElementById|\\bgetElementsByClassName${short})` + /\(\s*(["'`])((?:\\.|(?!\2)[^\\])*)\2\s*(\+)?/.source, 'g'))) {
      const prefix = m[1] === 'getElementById' ? '#' : m[1] === 'getElementsByClassName' ? '.' : '', s = prefix + m[3].replace(/\\(.)/g, '$1');
      if (!m[4]) check(s, m[1] + `('${m[3]}')`);
      else if (/^#[\w-]*$/.test(s)) { // $('#' + x): fine when some id can match
        dynamic.push(s); if (s.length > 1 && ![...have.ids].some((i) => i.startsWith(s.slice(1)))) problems.push(`${f}: no id starts with "${s.slice(1)}"`);
      }
    }
    for (const m of js.matchAll(/\bdataset\.(\w+)\b(?!\s*=[^=])/g)) { const a = kebab(m[1]); lookups++; if (!have.attrs[a] && !seen.has(a)) { seen.add(a); problems.push(`${f}: reads dataset.${m[1]}, but nothing has ${a}`); } }
  }
  report([...new Set(problems)]);
  return `${lookups} lookups in ${sources.length} files resolve` + (dynamic.length ? `; ${dynamic.length} built at run time not checked` : '');
}
