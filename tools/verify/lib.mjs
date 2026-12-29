/* Helpers for the checks in this folder. */
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { page as assemble, styles as allStyles } from '../page.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const home = resolve(here, '..', '..');                                     // the repo these checks belong to (git, node_modules)
const modules = join(home, 'node_modules');
export const root = process.env.BODYMAP_ROOT ? resolve(process.env.BODYMAP_ROOT) : home; // the files being checked
export const src = (...p) => join(root, 'src', ...p);
export const read = (...p) => readFileSync(join(root, ...p), 'utf8');
export const has = (...p) => existsSync(join(root, ...p));
/** The page as it is published, with src/styles/ in its style block; and those styles alone. */
export const page = () => assemble(root);
export const styles = () => allStyles(root);

/** Throw this (or use `need`) for a finding: only its message is shown, without a stack. */
export class CheckError extends Error { constructor(m) { super(m); this.name = 'CheckError'; } }
export const need = (ok, message) => { if (!ok) throw new CheckError(message); };
/** Throw one error listing every problem (the first 20). */
export const report = (problems) => {
  if (problems.length) throw new CheckError(problems.slice(0, 20).join('\n') + (problems.length > 20 ? `\n... and ${problems.length - 20} more` : ''));
};

/** The same triangles with the same winding, in any order and starting at any corner. */
export function sameTriangles(a, b) {
  if (a.length !== b.length) return false;
  const keys = (idx) => { const n = 2 ** 17, o = new Float64Array(idx.length / 3); // up to 131071 vertices
    for (let i = 0, k = 0; i < idx.length; i += 3) { const x = idx[i], y = idx[i + 1], z = idx[i + 2]; o[k++] = Math.min((x * n + y) * n + z, (y * n + z) * n + x, (z * n + x) * n + y); } return o.sort(); }; // the smallest rotation, also when a corner repeats
  const p = keys(a), q = keys(b); return p.every((v, i) => v === q[i]);
}

/** All files below a folder of the repo, as paths relative to the repo, optionally filtered. */
export function walk(rel, test = () => true) {
  const out = [];
  const go = (r) => { for (const f of readdirSync(join(root, r))) { const p = r + '/' + f; if (statSync(join(root, p)).isDirectory()) go(p); else if (test(p)) out.push(p); } };
  if (has(rel)) go(rel);
  return out;
}

/** Bundle TypeScript in memory and import it in node. `code` is the entry module, resolved as if it were in src/.
    `stub` maps an import path to replacement source, for example { './viewer': 'export const reduceMotion = false' }.
    In a stub, `three-real` is the real three.js. `iife: true` returns the bundled text instead of importing it. */
export async function bundle(code, { stub = {}, iife = false } = {}) {
  const stubs = { name: 'stub', setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (typeof stub[a.path] === 'string' ? { path: a.path, namespace: 'stub' } : undefined));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stub[a.path], loader: 'js', resolveDir: src() }));
  } };
  const r = await build({
    stdin: { contents: code, resolveDir: src(), loader: 'ts', sourcefile: 'verify-entry.ts' },
    bundle: true, write: false, format: iife ? 'iife' : 'esm', platform: 'neutral', mainFields: ['module', 'main'], conditions: ['import'], target: 'es2022',
    nodePaths: [modules], alias: { 'three-real': join(modules, 'three', 'build', 'three.module.js') }, loader: { '.json': 'json', '.webp': 'dataurl' }, logLevel: 'silent', plugins: [stubs],
  });
  if (iife) return r.outputFiles[0].text;
  return import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));
}
