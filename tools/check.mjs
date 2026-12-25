// Measures and screenshots the atlas on the installed Edge (or a running WebView2), so builds can be compared.
//   node tools/check.mjs --dir dist --name baseline        serve a folder and check it
//   node tools/check.mjs --url http://localhost:5080 --name web
//   node tools/check.mjs --cdp http://localhost:9222 --name maui
//   add --part perf or --part shots to run one part, --compare baseline to diff screenshots against an earlier run
// The perf part opens a visible window, because headless Edge copies every frame back and reports a false frame rate.
// Run the perf part alone: anything else using the GPU at the same time skews it.
import { chromium } from 'playwright-core';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';
import pixelmatch from 'pixelmatch';

const args = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i].replace(/^--/, '');
  args[a] = process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[++i] : true;
}
const name = args.name || 'run', out = path.join('shots', name);
fs.mkdirSync(out, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2' };
let server = null, url = args.url;
if (args.dir) {
  server = http.createServer((q, s) => {
    const f = path.join(args.dir, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
    if (!path.resolve(f).startsWith(path.resolve(args.dir)) || !fs.existsSync(f)) { s.writeHead(404).end(); return; }
    s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'content-length': fs.statSync(f).size });
    fs.createReadStream(f).pipe(s);
  }).listen(0);
  await new Promise(r => server.once('listening', r));
  url = `http://localhost:${server.address().port}/`;
}

// prefers-reduced-motion stops the flowing dashes, so screenshots are repeatable.
const click = s => `document.querySelector(${JSON.stringify(s)}).click()`;
const SHOTS = {
  open: [],
  female: [click('[data-sex=f]')],
  back: [click('[data-cam=back]')],
  sbl: [click('.lrow[data-id=SBL] .pick')],
  dfl: [click('.lrow[data-id=DFL] .pick')],
  all: [click('#all')],
  peel1: [click('#clear'), click('[data-peel="1"]')],
  peel2back: [click('#clear'), click('[data-cam=back]'), click('[data-peel="2"]')],
  bones: [click('#clear'), click('[data-peel="4"]')],
  labels: [click('#clear'), click('#mlabels'), click('[data-peel="2"]')],
  isolate: [click('#clear'), click('#t-mus'), `window.__app.isolateRow('sartorius')`],
  search: [click('#clear'), click('#t-mus'), `(()=>{const i=document.querySelector('#mfind');i.value='serratus';i.dispatchEvent(new Event('input',{bubbles:true}))})()`],
  close: [click('#clear'), 'window.__fly(0.06,1.22,0.10, 0.45,0.10,0.75)'],
};
// Back to the opening state between shots, so one page load serves them all.
const RESET = `(()=>{const q=s=>document.querySelector(s),{S}=window.__app;const x=q('#card.on .x');if(x)x.click();
  if(S.labels)q('#mlabels').click();S.hidden.clear();S.solo.clear();const f=q('#mfind');if(f.value){f.value='';f.dispatchEvent(new Event('input',{bubbles:true}));}
  q('#t-lines').click();if(S.sex!=='m')q('[data-sex=m]').click();q('[data-peel="0"]').click();q('.lrow[data-id=SPL] .pick').click();q('[data-cam=q]').click();
  document.activeElement&&document.activeElement.blur();document.querySelectorAll('.panel,.mlist').forEach(e=>e.scrollTop=0);})()`;
const errors = [];
const watch = p => {
  p.on('pageerror', e => errors.push('pageerror: ' + e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
};
const ready = p => p.waitForFunction('window.READY===true||window.FAIL', null, { timeout: 120000 });
const observe = () => {
  window.__long = [];
  try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__long.push([Math.round(e.startTime), Math.round(e.duration)]))).observe({ type: 'longtask', buffered: true }); } catch { /* unsupported */ }
};
async function open(ctx, target) {
  const p = await ctx.newPage(); watch(p); await p.addInitScript(observe); await p.goto(target); await ready(p); return p;
}

async function perf(p) {
  // settle: the first draws compile shaders, so wait until nothing has blocked for more than 100 ms for a while
  const settle = await p.evaluate(async () => {
    const t0 = performance.now(); let last = 0;
    for (;;) {
      await new Promise(r => setTimeout(r, 250));
      const big = window.__long.filter(e => e[1] > 100); last = big.length ? Math.max(...big.map(e => e[0] + e[1])) : 0;
      if (performance.now() - Math.max(last, t0) > 1500 || performance.now() - t0 > 20000) return Math.round(last);
    }
  });
  const r = await p.evaluate(async () => {
    const { V } = window.__app; const raf = () => new Promise(r => requestAnimationFrame(r)); const now = () => performance.now();
    const med = a => a.slice().sort((x, y) => x - y)[a.length >> 1], p95 = a => a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
    const gl = V.renderer.getContext(); const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const long = window.__long.map(e => e[1]).sort((a, b) => b - a);
    const res = { gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '?', loadMs: window.__loadMs, longestBlockMs: long[0] || 0, totalBlockedMs: long.reduce((a, b) => a + b, 0) };
    const draw = V.renderer.render.bind(V.renderer); const px = new Uint8Array(4);
    const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const orbit = async key => {
      V.controls.autoRotate = true; V.request(); for (let i = 0; i < 5; i++) await raf();
      const gaps = []; let last = await raf(); const t0 = last;
      while (last - t0 < 3000) { const t = await raf(); gaps.push(t - last); last = t; }
      V.controls.autoRotate = false; await raf(); await raf();
      const cpu = [], full = []; let tris = 0, calls = 0;
      for (let i = 0; i < 20; i++) {
        await raf(); draw(V.scene, V.camera); tris = V.renderer.info.render.triangles; calls = V.renderer.info.render.calls; wait();
        const a = now(); draw(V.scene, V.camera); V.onAfter && V.onAfter(); cpu.push(now() - a); wait(); full.push(now() - a);
      }
      res[key] = { fps: +(1000 * gaps.length / gaps.reduce((a, b) => a + b, 0)).toFixed(1), p95GapMs: +p95(gaps).toFixed(1), cpuMs: +med(cpu).toFixed(2), drawToDoneMs: +med(full).toFixed(2), triangles: tris, calls };
    };
    await orbit('lineSelected');
    document.querySelector('#clear').click(); await new Promise(r => setTimeout(r, 1200));
    await orbit('nothingSelected');
    const b = document.querySelector('#gl').getBoundingClientRect(); const block = [], lat = [];
    for (let i = 0; i < 30; i++) {
      await raf(); const a = now(); const v = V.pick(b.left + b.width * (0.44 + 0.004 * i), b.top + b.height * 0.4); block.push(now() - a);
      await v; lat.push(now() - a);
    }
    res.hoverPick = { blockMs: +med(block).toFixed(2), latencyMs: +med(lat).toFixed(2) };
    return res;
  });
  return { smoothAfterMs: settle, ...r };
}

const flags = ['--ignore-gpu-blocklist', '--enable-gpu', '--force_high_performance_gpu', '--disable-backgrounding-occluded-windows', '--disable-features=CalculateNativeWinOcclusion', '--window-size=1460,1000'];
const result = { name, when: new Date().toISOString() };
const browser = args.cdp ? await chromium.connectOverCDP(args.cdp) : await chromium.launch({ channel: 'msedge', headless: args.part !== 'perf', args: flags });
try {
  const viewport = { width: 1440, height: 900 };
  let cdpPage = null;
  if (args.cdp) { cdpPage = browser.contexts()[0].pages()[0]; watch(cdpPage); await cdpPage.setViewportSize(viewport); }
  const load = async () => {
    if (!cdpPage) return null;
    await cdpPage.addInitScript(observe); await cdpPage.reload(); await ready(cdpPage); return cdpPage;
  };
  if (args.part !== 'shots') {
    // first load has cold shader caches, second one is warm
    for (const k of ['cold', 'warm']) {
      const ctx = cdpPage ? null : await browser.newContext({ viewport });
      const p = await load() || await open(ctx, url);
      result[k] = await perf(p); if (ctx) await ctx.close();
    }
  }
  if (args.part !== 'perf') {
    const ctx = cdpPage ? null : await browser.newContext({ viewport, reducedMotion: 'reduce' });
    if (cdpPage) await cdpPage.emulateMedia({ reducedMotion: 'reduce' });
    const p = await load() || await open(ctx, url);
    await p.evaluate(() => document.fonts.ready.then(() => {}));
    result.diff = {};
    for (const [k, acts] of Object.entries(SHOTS)) {
      for (const a of [RESET, ...acts]) { await p.evaluate(a); await p.waitForTimeout(100); }
      await p.waitForTimeout(900);   // name labels appear 220-260 ms after the camera stops
      const f = path.join(out, k + '.png'); await p.screenshot({ path: f });
      if (args.compare) {
        const A = PNG.sync.read(fs.readFileSync(path.join('shots', args.compare, k + '.png'))), B = PNG.sync.read(fs.readFileSync(f));
        if (A.width !== B.width || A.height !== B.height) { result.diff[k] = `size ${A.width}x${A.height} vs ${B.width}x${B.height}`; continue; }
        const d = new PNG({ width: A.width, height: A.height }); const n = pixelmatch(A.data, B.data, d.data, A.width, A.height, { threshold: 0.1 });
        result.diff[k] = +(n / (A.width * A.height) * 100).toFixed(3);
        if (n) fs.writeFileSync(path.join(out, k + '.diff.png'), PNG.sync.write(d));
      }
    }
    if (cdpPage) await cdpPage.emulateMedia({ reducedMotion: null });
  }
} finally { await browser.close(); server && server.close(); }
result.errors = [...new Set(errors)];
fs.writeFileSync(path.join(out, `result${args.part ? '-' + args.part : ''}.json`), JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
