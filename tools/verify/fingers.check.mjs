// What fingers and pens on the figure mean (src/nav/fingers.ts), and the same through src/nav and the real camera on the fake page: a shaky tap is a tap,
// two fingers keep the point between them, lifting one of them moves nothing, a cancelled touch leaves nothing behind, and the hand that holds a pen is ignored.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bundle, report, root, styles } from './lib.mjs';

export const name = 'fingers';
const T = (pointerId, clientX, clientY, more) => ({ pointerId, pointerType: 'touch', clientX, clientY, button: 0, buttons: 1, ...more }), P = (x, y, more) => T(99, x, y, { pointerType: 'pen', ...more });

export async function run() {
  const { createFingers, SLOP } = await bundle(`export * from './nav/fingers';`), bad = []; let steps = 0;
  const same = (what, got, want) => { steps++; if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
  const make = () => {
    const log = [], s = { t: 1000, log, zoom: 1, x: 0, y: 0 }, say = (...a) => { log.push(a.join(' ')); };
    s.f = createFingers({ touched() {}, begin: (d) => say('begin', d), drag: (d, dx, dy) => { s.x += dx; s.y += dy; }, spread: () => say('spread'), pinch: (k, x, y, dx, dy) => { s.zoom *= k; s.x += dx; s.y += dy; }, tap: (e, second) => say(second ? 'double' : 'tap'), gone: () => say('gone') }, () => s.t);
    s.said = () => log.splice(0).join(', '); return s;
  };
  let s = make(), f = s.f;

  // taps
  f.down(T(1, 100, 100)); f.move(T(1, 100 + SLOP.touch, 100)); f.up(T(1, 100 + SLOP.touch, 100)); same('a finger that slips', s.said(), 'tap, gone');
  s.t += 1000; f.down(P(100, 100)); f.move(P(100, 100 + SLOP.pen)); f.up(P(100, 100 + SLOP.pen, { buttons: 0 })); same('a pen that shakes', s.said(), 'tap, gone');
  s.t += 1000; f.down(T(1, 100, 100)); f.up(T(1, 160, 100)); same('a quick flick is no tap', s.said(), 'begin turn, gone');
  s.t += 1000; f.down(T(1, 100, 100)); f.up(T(1, 100, 100)); s.t += 250; f.down(T(2, 110, 108)); s.t += 700; f.up(T(2, 110, 108)); same('a double tap whose second one is held', s.said(), 'tap, gone, double, gone');
  s.t += 100; f.down(T(1, 110, 108)); f.up(T(1, 110, 108)); same('a third tap starts anew', s.said(), 'tap, gone');
  s.t += 1000; f.down(T(1, 100, 100)); f.up(T(1, 100, 100)); s.t += 200; f.down(T(1, 200, 100)); f.up(T(1, 200, 100)); same('two taps at two places', s.said(), 'tap, gone, tap, gone');
  s.t += 1000; f.down(T(1, 100, 100)); f.up(T(1, 100, 100)); s.t += 200; f.down(T(1, 100, 100)); f.move(T(1, 100, 130)); f.up(T(1, 100, 160)); same('the second tap held and dragged', s.said(), 'tap, gone, begin zoom, gone');
  s.t += 1000; f.down(P(100, 100, { button: 2, buttons: 2 })); f.up(P(100, 100, { button: 2, buttons: 0 })); f.down(P(100, 100, { button: 2, buttons: 2 })); f.move(P(140, 100, { buttons: 2 })); f.up(P(140, 100, { buttons: 0 })); same('the side button of a pen', s.said(), 'gone, begin move, gone');
  s.t += 1000; f.down(P(100, 100, { button: 5, buttons: 32 })); f.move(P(140, 100, { buttons: 32 })); f.up(P(140, 100, { buttons: 0 })); same('the eraser end', s.said(), 'begin turn, gone');
  f.down(P(100, 100)); f.move(P(120, 100)); f.move(P(300, 100, { buttons: 0 })); same('a pen whose lifting got lost', [s.said(), f.count], ['begin turn, gone', 0]);

  // a swipe that belongs to something else (the sheet of a phone)
  { const said = []; let mine = true; const g = createFingers({ touched() {}, yields: (e, x, y) => mine && (said.push(`gives ${x} ${y}`), true), begin: (d) => said.push('begin ' + d), drag() { said.push('drag'); }, spread: () => said.push('spread'), pinch() {}, tap: () => said.push('tap'), gone: () => said.push('gone') }, () => 1);
    g.down(T(1, 100, 700)); g.move(T(1, 100, 670)); g.move(T(1, 100, 500)); g.up(T(1, 100, 500)); same('a swipe that is given away is no tap and turns nothing', [said.splice(0), g.count], [['gives 100 700', 'gone'], 0]);
    g.down(T(1, 100, 700)); g.down(T(2, 200, 700)); g.move(T(1, 100, 600)); same('two fingers are never given away', said.splice(0), ['spread']); g.cancel(T(1, 0, 0)); g.cancel(T(2, 0, 0)); said.length = 0;
    mine = false; g.down(T(1, 100, 700)); g.move(T(1, 100, 670)); g.up(T(1, 100, 670)); same('one that is not wanted turns the figure', said[0], 'begin turn'); }

  // two fingers
  s = make(); f = s.f; f.down(T(1, 100, 100)); f.down(T(2, 200, 100)); for (let i = 1; i <= 20; i++) { const w = i % 2 ? 2 : -2; f.move(T(1, 100 - w, 100 + i)); f.move(T(2, 200 + w, 100 + i)); } same('two fingers side by side, a little unsteady', [s.zoom, s.x, s.y], [1, 0, 20]);
  for (let i = 1; i <= 100; i++) f.move(T(2, 200 + i, 120)); if (!(s.zoom > 0.45 && s.zoom < 0.6)) bad.push(`fingers twice as far apart change the distance by ${s.zoom.toFixed(2)}`); s.said(); const x = s.x, zoom = s.zoom;
  f.up(T(2, 300, 120)); f.move(T(1, 105, 125)); same('one finger lifted, the other slips', [s.said(), s.x, s.zoom === zoom], ['', x, true]); f.move(T(1, 140, 125)); f.up(T(1, 140, 125)); same('then it turns, and is no tap', s.said(), 'begin turn, gone');
  s = make(); f = s.f; f.down(T(1, 100, 100)); f.down(T(2, 200, 100)); f.up(T(1, 100, 100)); f.up(T(2, 200, 100)); same('a tap with two fingers', s.said(), 'spread, gone');
  s = make(); f = s.f; f.down(T(1, 100, 100)); f.down(T(2, 200, 100)); f.down(T(3, 150, 200)); f.up(T(3, 150, 200)); for (let i = 1; i <= 50; i++) f.move(T(2, 200 + i * 2, 100)); if (!(s.zoom < 0.65)) bad.push(`after a third finger two of them change the distance by ${s.zoom.toFixed(2)}`);
  f.cancel(T(1, 0, 0)); f.cancel(T(2, 0, 0)); same('cancelled', [f.count, s.said().endsWith('gone')], [0, true]); f.down(T(4, 100, 100)); f.move(T(4, 140, 100)); same('the next finger turns', s.said(), 'begin turn');
  s = make(); f = s.f; f.down(T(1, 100, 100)); f.down(T(2, 101, 100)); f.move(T(2, 100, 100)); f.move(T(2, 160, 100)); if (!Number.isFinite(s.zoom) || s.zoom < 0.2) bad.push(`two fingers from one point change the distance by ${s.zoom}`);

  // the hand that holds the pen
  s = make(); f = s.f; f.down(P(100, 100)); f.move(P(130, 100)); same('a palm under a pen', f.down(T(1, 200, 200)), false); f.move(T(1, 260, 200)); f.move(P(150, 100)); f.up(P(150, 100, { buttons: 0 })); f.up(T(1, 260, 200)); same('the pen goes on', [s.said(), s.x, s.y], ['begin turn, gone', 20, 0]);
  s.t += 100; same('a palm right after the pen', f.down(T(2, 200, 200)), false); s.t += 1000; same('a finger later', f.down(T(3, 200, 200)), true); f.down(P(100, 100)); f.move(T(3, 280, 200)); f.up(P(100, 100, { buttons: 0 })); same('palm first, then a tap of the pen', [s.said(), f.count], ['tap, gone', 0]);

  // the page: gestures on the figure stay there, text can still be enlarged
  const css = styles(), html = ['src/index.html', 'app/BodyMap.Maui/wwwroot/index.html', 'app/BodyMap.Web/Components/App.razor'];
  if (!/\.viewport\{[^}]*touch-action:none/.test(css)) bad.push('CSS: the browser takes gestures on what lies over the figure');
  if (!/\.zoom button\{width:4[4-9]px;height:4[4-9]px/.test(css)) bad.push('CSS: the zoom buttons are smaller than 44 px');
  for (const m of css.matchAll(/^(?!.*@media \(hover:hover\)).*:hover.*$/gm)) bad.push(`CSS: a finger leaves this look behind, put it into @media (hover:hover): ${m[0].slice(0, 80)}`);
  for (const p of html) { const v = readFileSync(join(root, p), 'utf8').match(/<meta name="viewport" content="([^"]*)"/)?.[1]; if (!v || /user-scalable|maximum-scale/.test(v)) bad.push(`${p}: the page must be allowed to be enlarged (${v})`); }
  report(bad); return `${steps} gestures of fingers and pens; the hand that holds the pen is ignored`;
}
