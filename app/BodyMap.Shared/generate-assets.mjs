// Called by Atlas.targets: runs tools/build.mjs for the .NET outputs, one process at a time, then writes the stamp.
import { spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const { ATLAS_STAMP: stamp, ATLAS_HASH: hash, ATLAS_INPUTS, ATLAS_OUTPUTS } = process.env;
const inputs = ATLAS_INPUTS.split('|'), outputs = ATLAS_OUTPUTS.split('|');
const lock = stamp + '.lock', WAIT_MS = 180_000;
/** The "file : error CODE: text" form is what MSBuild turns into a build error. */
const fail = text => { console.error(`BodyMap.Shared : error ATLAS003: ${text}`); process.exitCode = 1; };

function tryLock(){
  try {
    const fd = openSync(lock, 'wx');
    writeSync(fd, String(process.pid));
    closeSync(fd);
    return true;
  } catch (e){
    if (!['EEXIST', 'EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;    // Windows reports a file being deleted as EPERM
    return false;
  }
}
/** True when the process that took the lock no longer runs (a cancelled build). */
function abandoned(){
  try {
    const pid = Number(readFileSync(lock, 'utf8'));
    if (!pid) return Date.now() - statSync(lock).mtimeMs > 10_000;    // created, but its owner died before writing the id
    try { process.kill(pid, 0); return false; } catch (e){ return e.code === 'ESRCH'; }
  } catch { return false; }    // just released
}
function upToDate(){
  if (!existsSync(stamp) || readFileSync(stamp, 'utf8').trim() !== hash || !outputs.every(f => existsSync(f))) return false;
  const built = statSync(stamp).mtimeMs;
  return inputs.every(f => statSync(f).mtimeMs <= built);
}

mkdirSync(dirname(stamp), { recursive: true });
const began = Date.now();
let waited = false, locked = tryLock();
while (!locked && Date.now() - began < WAIT_MS){
  waited = true;
  if (abandoned()) rmSync(lock, { force: true });
  else await sleep(150);
  locked = tryLock();
}

if (!locked) fail(`another build has held ${lock} for ${WAIT_MS / 1000} s. Delete that file if no build is running.`);
else try {
  if (waited && upToDate()) console.log('the atlas was just built by another process');
  else {
    const started = new Date();
    const run = spawnSync(process.execPath, ['tools/build.mjs', '--shared-only', '--skip-typecheck'], { encoding: 'utf8', stdio: ['ignore', 'inherit', 'pipe'] });
    if (run.error) throw run.error;
    process.stderr.write(run.stderr);
    if (run.status === 0){
      writeFileSync(stamp, hash);
      utimesSync(stamp, started, started);    // an input saved during the build is newer than this, so the next build picks it up
    } else {
      // esbuild prints "X [ERROR] text", an empty line, then "    file:line:column:"
      const reasons = [...run.stderr.matchAll(/^.*?(?:\[ERROR\]|✘) *(.+)(?:\r?\n\r?\n +(\S+:\d+:\d+):)?/gm)].map(m => (m[2] ? m[2] + ': ' : '') + m[1].trim());
      fail(`tools/build.mjs failed: ${reasons.join('; ') || `exit code ${run.status}`}`);
    }
  }
} catch (e){ fail(e.message); }
finally { rmSync(lock, { force: true }); }
