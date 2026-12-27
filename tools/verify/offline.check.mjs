// The generated assets of BodyMap.Shared load nothing from another host. Links that a reader clicks are fine.
import { has, page, read, report, walk } from './lib.mjs';

export const name = 'offline';
const ATLAS = 'app/BodyMap.Shared/wwwroot/atlas', HTML = 'app/BodyMap.Shared/Generated/atlas.html';
const REMOTE = '(?:https?:|wss?:)?//[a-z0-9]';
const NOT_LOADED = [/^http:\/\/www\.w3\.org\//,      // XML namespaces
  /^http:\/\/x\/$/];                                  // base for parsing a relative URL in src/mesh/decode.ts

const line = (text, at) => text.slice(0, at).split('\n').length;
const show = (s) => s.replace(/\s+/g, ' ').slice(0, 100);

function css(file, text, allow = () => false) {
  const bad = [];
  for (const m of text.matchAll(new RegExp(`(?:url\\(\\s*["']?|@import\\s+["'])(${REMOTE}[^"')\\s]*)`, 'gi'))) if (!allow(m[1])) bad.push(`${file}:${line(text, m.index)} loads ${show(m[1])}`);
  return bad;
}
// every attribute that makes the browser fetch; href only counts on <link>, <use> and <image>
function html(file, text, allow = () => false) {
  const bad = [];
  for (const tag of text.matchAll(/<([a-z][\w-]*)\b((?:[^<>"']|"[^"]*"|'[^']*')*)>/gi)) for (const a of tag[2].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
    const attr = a[1].toLowerCase(), value = (a[2] ?? a[3] ?? a[4]).trim(), t = tag[1].toLowerCase();
    const loads = ['src', 'srcset', 'poster', 'data', 'action', 'formaction', 'background', 'ping'].includes(attr) || (/^(xlink:)?href$/.test(attr) && ['link', 'use', 'image', 'base', 'script'].includes(t));
    if (loads && new RegExp(`(^|[\\s,])${REMOTE}`, 'i').test(value) && !allow(value)) bad.push(`${file}:${line(text, tag.index)} <${t} ${attr}> loads ${show(value)}`);
  }
  return bad.concat(css(file, text, allow));
}
function js(file, text, links) {
  const bad = [];
  // a string that starts with a remote address; an address in the middle of a sentence is only text
  for (const m of text.matchAll(new RegExp(`(["'\`])(${REMOTE}(?:\\\\.|(?!\\1)[^\\\\\\n])*)\\1`, 'gi'))) {
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    if (NOT_LOADED.some((r) => r.test(m[2])) || links.has(m[2]) || /<a\b[^<>]*\shref=\\?$/i.test(before) || /\s/.test(m[2])) continue;
    bad.push(`${file}: the string ${show(m[0])} is a remote address (after "${show(before.slice(-30))}")`);
  }
  // markup and CSS inside strings
  for (const m of text.matchAll(new RegExp(`(?:\\b(?:src|srcset|poster|action)\\s*=\\s*\\\\?["']?|url\\(\\s*\\\\?["']?|@import\\s+\\\\?["']|importScripts\\(\\s*["'\`]|<(?:link|image|use)\\b[^<>]*href=\\\\?["']?)(${REMOTE}[^"'\`)\\s<>]*)`, 'gi'))) bad.push(`${file}: ${show(m[0])} loads from another host`);
  return bad;
}

export async function run() {
  const files = [`${ATLAS}/app.js`, `${ATLAS}/app.css`, `${ATLAS}/fonts.css`, HTML], there = files.filter((f) => has(f)), problems = [];
  // addresses in the reference lists are shown as links
  const list = (f, of = (x) => x) => (has(f) ? Object.values(of(JSON.parse(read(f)))).map((s) => s.url) : []);
  const links = new Set([...list('src/info/sources.json'), ...['upper', 'lower'].flatMap((h) => list(`src/nerve/nerves-${h}.json`, (x) => x.sources))]);
  for (const f of there) problems.push(...(f.endsWith('.js') ? js(f, read(f), links) : f.endsWith('.css') ? css(f, read(f)) : html(f, read(f))));
  for (const f of walk(ATLAS, (p) => p.endsWith('.css') && !files.includes(p))) problems.push(...css(f, read(f)));
  // fonts.css only names files that are there
  if (has(ATLAS, 'fonts.css')) for (const m of read(ATLAS, 'fonts.css').matchAll(/url\(\s*["']?([^"')]+)/g)) if (!/^(data:|https?:|\/\/)/.test(m[1]) && !has(ATLAS, m[1])) problems.push(`${ATLAS}/fonts.css: ${m[1]} does not exist`);
  // the static page may use Google Fonts and nothing else
  const google = (u) => /^https:\/\/fonts\.(googleapis|gstatic)\.com(\/|$)/.test(u);
  problems.push(...html('src/index.html with src/styles', page(), google));
  report(problems);
  return there.length ? `${there.length} generated files, nothing remote` + (there.length < files.length ? `; not built yet: ${files.filter((f) => !there.includes(f)).join(', ')}` : '') : { skip: 'the shared assets are not built yet (npm run build)' };
}
