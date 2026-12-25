/* Checks the code without a browser, a DOM or a GPU:  node tools/verify.mjs [--only <text>]   (npm run verify)

   Every tools/verify/*.check.mjs is one check. To add one, drop in a file that exports
     export const name = 'short name';
     export async function run() { ... }      // throw on failure; may return a short string to show after "ok",
                                             // or { skip: 'reason' } when it cannot run here (shown, not a failure)
   Each check runs in its own process (all at the same time), so it may stub globals freely. It must stay cheap
   (seconds), must not write inside the repo, and must never start a browser, a server or anything using the GPU.
   `--only <text>` runs the checks whose file name or `name` contains the text. Exit code 1 when any check fails.

   Helpers in tools/verify:
     lib.mjs        `root` (repo folder), `bundle(...)` to import the TypeScript sources in node, `report(problems)`
     fake-page.mjs  canvas, clock and WebGL context for src/viewer.ts; nothing is drawn
     fake-app.mjs   starts the whole app on that page
     fake-tree.mjs  gives it an element tree made from src/index.html, to click through the panels
   BODYMAP_ROOT=<folder> points the checks at another copy of the repo (used to prove that a check can fail). */
import { readdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const self = fileURLToPath(import.meta.url), dir = join(dirname(self), 'verify');
const TIMEOUT = 50000;

if (process.argv[2] === '--run') {
  // child: one check. The result goes over IPC so that whatever the check prints cannot be mistaken for it.
  const clock = performance.now.bind(performance), t = clock(), check = await import(pathToFileURL(process.argv[3]).href); // a check may replace performance.now
  const send = (m) => new Promise((r) => process.send({ name: check.name, ms: clock() - t, ...m }, r));
  try { await send({ ok: true, note: await check.run() }); process.exit(0); }
  catch (e) { await send({ ok: false, note: e?.stack && e.name !== 'CheckError' ? e.stack : e?.message ?? String(e) }); process.exit(1); }
}

const at = process.argv.indexOf('--only'), only = at > 0 ? (process.argv[at + 1] ?? '').toLowerCase() : '';
let files = readdirSync(dir).filter((f) => f.endsWith('.check.mjs')).sort();
if (only) {
  const keep = [];
  for (const f of files) if (f.toLowerCase().includes(only) || (await import(pathToFileURL(join(dir, f)).href)).name?.toLowerCase().includes(only)) keep.push(f);
  files = keep;
}
if (!files.length) { console.error(only ? `no check matches "${only}"` : 'no checks found'); process.exit(1); }

const tidy = (note) => String(note ?? '').replace(/data:text\/javascript;base64,[\w+/=]+/g, 'bundled code').trim();
const runOne = (file) => new Promise((resolve) => {
  const child = spawn(process.execPath, ['--max-old-space-size=3072', self, '--run', join(dir, file)], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true });
  let out = '', result = null;
  const timer = setTimeout(() => { result = { ok: false, note: `still running after ${TIMEOUT / 1000} s` }; child.kill(); }, TIMEOUT);
  child.stdout.on('data', (d) => { out += d; }); child.stderr.on('data', (d) => { out += d; });
  child.on('message', (m) => { result ??= m; });
  child.on('close', (code) => { clearTimeout(timer); resolve({ file, ...(result ?? { ok: false, note: `stopped with code ${code}\n${out.trim()}` }) }); });
});

const t0 = performance.now(), queue = [...files], failed = [], skipped = [];
const worker = async () => {
  for (let f; (f = queue.shift());) {
    const r = await runOne(f), label = (r.name ?? r.file.replace('.check.mjs', '')).padEnd(12);
    const skip = r.ok && r.note?.skip; if (!r.ok) failed.push(r); else if (skip) skipped.push(r);
    console.log(`${skip ? 'skip' : r.ok ? 'ok  ' : 'FAIL'} ${label} ${r.ms ? (r.ms / 1000).toFixed(1).padStart(5) + ' s' : '       '}  ${tidy(skip || r.note).replace(/\n(?=.)/g, '\n       ')}`);
  }
};
await Promise.all(Array.from({ length: Math.min(files.length, 6, Math.max(2, availableParallelism() - 2)) }, worker));
console.log(`${files.length - failed.length - skipped.length} of ${files.length} checks passed${skipped.length ? `, ${skipped.length} skipped` : ''} in ${((performance.now() - t0) / 1000).toFixed(1)} s`);
process.exit(failed.length ? 1 : 0);
