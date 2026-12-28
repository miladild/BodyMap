// Build: type check + bundle src/, then write the static site (dist/) and the generated inputs of app/BodyMap.Shared.
//   node tools/build.mjs [--shared-only] [--skip-typecheck] [--no-minify] [--watch]
// dist/*.json come from pipeline/pack.py and are only read here.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, watch as watchDir, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import * as esbuild from 'esbuild';
import { packBin } from './pack-bin.mjs';
import { page as assemble } from './page.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...p) => join(ROOT, ...p);
const DIST = at('dist'), ATLAS = at('app/BodyMap.Shared/wwwroot/atlas'), GENERATED = at('app/BodyMap.Shared/Generated');
const PACKS = ['muscles', 'bones', 'underlay'];   // underlay: the phone's body under the figure, loaded only on phones (src/phone/underlay.ts)
rmSync(join(ATLAS, 'skin.bin'), { force: true }); // left by builds from when the figure had a skin; everything in this folder is published

const { values: opt } = parseArgs({ options: {
  'shared-only': { type: 'boolean', default: false },     // leave dist/ alone (MSBuild)
  'skip-typecheck': { type: 'boolean', default: false },
  'no-minify': { type: 'boolean', default: false },
  watch: { type: 'boolean', default: false },             // unminified, with source maps
} });
const minify = !opt['no-minify'] && !opt.watch;

// ---------- output ----------
const written = [];
/** Windows refuses to replace a file while another process has it open; that passes within moments. */
const busy = e => ['EPERM', 'EACCES', 'EBUSY'].includes(e.code), TRIES = 40, PAUSE_MS = 50;
/** Writes only when the bytes differ, so MSBuild's incremental checks see an untouched file.
    Goes through a temp file and a rename, so builds running at the same time never see half a file. */
async function put(dest, data){
  const buf = Buffer.from(data), tmp = `${dest}.${process.pid}.tmp`;
  if (existsSync(dest) && readFileSync(dest).equals(buf)) return;
  mkdirSync(dirname(dest), { recursive: true });
  try {
    writeFileSync(tmp, buf);
    await retry(() => renameSync(tmp, dest));
  } catch (e){ rmSync(tmp, { force: true }); throw e; }
  written.push(dest);
}
async function retry(f){
  for (let i = 1; ; i++) try { return await f(); } catch (e){ if (!busy(e) || i === TRIES) throw e; await sleep(PAUSE_MS); }
}

// ---------- page shell ----------
/** The single match of `re` in `text`; anything else means src/index.html changed shape and the build must not guess. */
function only(text, re, what){
  const m = [...text.matchAll(re)];
  if (m.length !== 1) throw new Error(`src/index.html: expected exactly one ${what}, found ${m.length}`);
  return m[0];
}
function splitShell(page){
  only(page, /<style\b/gi, '<style> block');
  only(page, /<body\b/gi, '<body> tag');
  const css = only(page, /<style>\n?([\s\S]*?)<\/style>/gi, '<style> block without attributes')[1];
  const body = only(page, /<body>\n?([\s\S]*)<\/body>\s*<\/html>\s*$/gi, '<body> without attributes that ends the page')[1];
  only(body, /<script\b/gi, '<script> tag in <body>');
  const script = only(body, /<script src="app\.js"><\/script>\n?/g, '<script src="app.js"></script> in <body>')[0];
  const stage = only(body, /<[a-z]+\b[^<>]*\sid="stage"[^<>]*>/g, 'element with id="stage"')[0];
  const bare = stage.replace(/\sdata-underlay="[^"]*"/, '');   // src/index.html names underlay.json for the static page; the atlas gets its token instead
  if (/\sdata-(muscles|bones|underlay)=/.test(bare)) throw new Error('src/index.html: #stage already has data-muscles/-bones; the build adds them');
  if (/url\(|@import/i.test(css)) console.warn('! src/styles: the CSS uses url() or @import; relative paths resolve differently in atlas/app.css');
  const assets = PACKS.map(k => ` data-${k}="{{asset:${k}.bin}}"`).join('');
  return { css, html: body.replace(script, () => '').replace(stage, () => bare.slice(0, -1) + assets + '>') };
}

// ---------- bundle ----------
const common = { bundle: true, format: 'iife', target: 'es2020', minify, legalComments: 'none', write: false, absWorkingDir: ROOT, logLevel: 'silent' };

/** `import src from './x.worker.ts?worker'` gives the bundled worker as a string, to be started from a Blob URL. */
const workerPlugin = {
  name: 'worker-source',
  setup(build){
    build.onResolve({ filter: /\?worker$/ }, async a => {
      const r = await build.resolve(a.path.slice(0, -'?worker'.length), { resolveDir: a.resolveDir, importer: a.importer, kind: a.kind });
      return r.errors.length ? { errors: r.errors } : { path: relative(ROOT, r.path).replaceAll('\\', '/'), namespace: 'worker-source' };
    });
    build.onLoad({ filter: /.*/, namespace: 'worker-source' }, async a => {
      try {
        const r = await esbuild.build({ ...common, entryPoints: [a.path], metafile: true });
        return { contents: r.outputFiles[0].text, loader: 'text', warnings: r.warnings, watchFiles: Object.keys(r.metafile.inputs).map(f => at(f)) };
      } catch (e){
        if (!e.errors) throw e;
        return { errors: e.errors, warnings: e.warnings, watchFiles: [at(a.path), ...e.errors.flatMap(x => x.location ? [at(x.location.file)] : [])] };
      }
    });
  },
};
const bundleOptions = { ...common, entryPoints: ['src/main.ts'], outfile: 'dist/app.js', sourcemap: opt.watch, plugins: [workerPlugin], loader: { '.webp': 'dataurl' } }; // phone line thumbnails, src/phone/content/thumbs

async function report(result){
  for (const kind of ['error', 'warning']){
    const messages = result[kind + 's'] ?? [];
    if (messages.length) console.error((await esbuild.formatMessages(messages, { kind, color: process.stderr.isTTY })).join('\n'));
  }
}

// ---------- type check ----------
const tsc = (...args) => spawn(process.execPath, [at('node_modules/typescript/bin/tsc'), '--noEmit', '-p', ROOT, ...args], { cwd: ROOT, stdio: 'inherit' });
const typecheck = () => new Promise((ok, fail) => {
  tsc().on('error', fail).on('exit', code => code === 0 ? ok() : fail(new Error('type check failed')));
});

// ---------- write everything ----------
async function writeBundle(files){
  const dirs = opt['shared-only'] ? [ATLAS] : [DIST, ATLAS];
  for (const dir of dirs){
    for (const f of files) await put(join(dir, f.path.endsWith('.map') ? 'app.js.map' : 'app.js'), f.contents);
    if (!opt.watch) rmSync(join(dir, 'app.js.map'), { force: true });    // left over from --watch
  }
}
async function writeShell(){
  const page = assemble(ROOT), { css, html } = splitShell(page);   // src/index.html with src/styles/ in its style block
  if (!opt['shared-only']) await put(join(DIST, 'index.html'), page);
  await put(join(ATLAS, 'app.css'), css);
  await put(join(GENERATED, 'atlas.html'), html);
}
async function writeFonts(){
  const from = at('assets/fonts');
  await put(join(ATLAS, 'fonts.css'), readFileSync(join(from, 'fonts.css')));
  const files = readdirSync(join(from, 'files')).filter(f => f.endsWith('.woff2'));
  for (const f of files) await put(join(ATLAS, 'files', f), readFileSync(join(from, 'files', f)));
  for (const f of readdirSync(join(ATLAS, 'files'))) if (f.endsWith('.woff2') && !files.includes(f)) rmSync(join(ATLAS, 'files', f), { force: true });   // of an earlier typeface: everything in this folder is published
}
async function writePacks(){
  mkdirSync(ATLAS, { recursive: true });
  await Promise.all(PACKS.map(k => retry(() => packBin(join(DIST, k + '.json'), join(ATLAS, k + '.bin')))));
}
function summary(){
  console.log(written.length ? 'updated ' + written.map(f => relative(ROOT, f).replaceAll('\\', '/')).join(', ') : 'nothing changed');
  written.length = 0;
}

async function buildOnce(){
  const t0 = performance.now();
  // both run to the end so that one run shows every problem; nothing is written unless both pass
  const [bundle, types] = await Promise.allSettled([esbuild.build(bundleOptions), opt['skip-typecheck'] ? null : typecheck()]);
  if (bundle.status === 'rejected' && !bundle.reason.errors) throw bundle.reason;
  await report(bundle.value ?? bundle.reason);
  const failed = [bundle.status === 'rejected' && 'bundling failed', types.status === 'rejected' && types.reason.message].filter(Boolean);
  if (failed.length) throw new Error(failed.join(', '));
  await writeShell();
  await writeBundle(bundle.value.outputFiles);
  await writeFonts();
  await writePacks();
  summary();
  console.log(`built in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}

async function watch(){
  const guarded = async f => { try { await f(); summary(); } catch (e){ console.error('✘ ' + e.message); } };
  await guarded(writeShell);
  await writeFonts();
  await writePacks();
  const onEnd = { name: 'write', setup(b){ b.onEnd(async r => { await report(r); if (!r.errors.length) await guarded(() => writeBundle(r.outputFiles)); }); } };
  const ctx = await esbuild.context({ ...bundleOptions, plugins: [workerPlugin, onEnd] });
  await ctx.watch();
  let timer;   // watch the folder, not the file: many editors save by replacing the file
  const shellSoon = () => { clearTimeout(timer); timer = setTimeout(() => guarded(writeShell), 100); };
  watchDir(at('src'), (_, name) => { if (name === 'index.html') shellSoon(); });
  watchDir(at('src/styles'), (_, name) => { if (name?.endsWith('.css')) shellSoon(); });
  if (!opt['skip-typecheck']) tsc('--watch', '--preserveWatchOutput');
  console.log('watching src/ (Ctrl+C to stop)');
}

try { await (opt.watch ? watch() : buildOnce()); }
catch (e){ console.error('✘ ' + (e.stack && !/failed|src\/(index\.html|styles)/.test(e.message) ? e.stack : e.message)); process.exitCode = 1; }
