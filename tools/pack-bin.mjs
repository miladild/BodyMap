// Converts a mesh pack from dist/*.json ({meta, bytes, gz}) to the binary format the .NET hosts serve:
// 'BMPK', uint32 LE length of the padded JSON, the meta JSON padded with spaces to 4 bytes, then the inflated payload.
//   node tools/pack-bin.mjs dist/skin.json out/skin.bin
import fs from 'node:fs/promises';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';

const self = fileURLToPath(import.meta.url);
const mtime = f => fs.stat(f).then(s => s.mtimeMs, () => 0);

// Returns true when it wrote the file, false when destBin was already newer than the source and this script.
export async function packBin(srcJson, destBin) {
  const [src, script, dest] = await Promise.all([fs.stat(srcJson).then(s => s.mtimeMs), mtime(self), mtime(destBin)]);
  if (dest > src && dest > script) return false;
  const { meta, bytes, gz } = JSON.parse(await fs.readFile(srcJson, 'utf8'));
  const payload = gunzipSync(Buffer.from(gz, 'base64'));
  if (payload.length !== bytes) throw new Error(`${srcJson}: payload is ${payload.length} bytes, expected ${bytes}`);
  const json = Buffer.from(JSON.stringify(meta)), pad = Buffer.alloc(-json.length & 3, ' ');
  const head = Buffer.alloc(8); head.write('BMPK', 'latin1'); head.writeUInt32LE(json.length + pad.length, 4);
  await fs.mkdir(path.dirname(destBin), { recursive: true });
  // write next to the target and rename, so a build running at the same time never reads half a file
  const tmp = `${destBin}.${process.pid}.tmp`;
  try { await fs.writeFile(tmp, Buffer.concat([head, json, pad, payload])); await fs.rename(tmp, destBin); }
  catch (e) { await fs.rm(tmp, { force: true }); throw e; }
  return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === self) {
  const [src, dest] = process.argv.slice(2);
  if (!src || !dest) { console.error('usage: node tools/pack-bin.mjs <pack.json> <pack.bin>'); process.exit(1); }
  console.log(await packBin(src, dest) ? `wrote ${dest}` : `${dest} is up to date`);
}
