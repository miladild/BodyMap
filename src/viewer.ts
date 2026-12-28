import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createPacer, moreOf, type Keep } from './render/pacing';
import { createQuality, restRatio } from './render/quality';
import { disposeStudio, studio } from './render/studio';
import { setLens, trackParts, updateParts } from './render/part-mesh';
import type { Viewer } from './types';

// The "Smooth motion" button wins over the setting of the system. Windows also reports `reduce` when its animation effects are off, which many people do for speed.
const MOTION = 'bodymap.motion';
function calm() { try { const s = localStorage.getItem(MOTION); if (s) return s === '0'; } catch { /* storage may be blocked */ } return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
export let reduceMotion = calm();
export function setSmoothMotion(on: boolean) { reduceMotion = !on; try { localStorage.setItem(MOTION, on ? '1' : '0'); } catch { /* storage may be blocked */ } }
const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

export function createViewer(canvas: HTMLCanvasElement): Viewer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  function makeEnvironment() { // drawn on the GPU, so it is lost with the context
    const pmrem = new THREE.PMREMGenerator(renderer), room = studio();
    scene.environment = pmrem.fromScene(room, 0.02).texture; pmrem.dispose(); disposeStudio(room);
  }
  scene.environmentIntensity = 0.55;
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 40);
  // light rig
  const key = new THREE.DirectionalLight(0xfff0e0, 2.5); key.position.set(-2.2, 3.4, 3.2);
  const fill = new THREE.DirectionalLight(0xc9d8ff, 0.45); fill.position.set(3.2, 1.2, 2.0);
  const rim = new THREE.DirectionalLight(0xd6e4ff, 2.2); rim.position.set(1.6, 2.6, -4.0);
  const rim2 = new THREE.DirectionalLight(0xffdcc4, 1.3); rim2.position.set(-3.0, 1.6, -2.5);
  const hemi = new THREE.HemisphereLight(0x9aa8c4, 0x2a1c14, 0.25);
  // lights follow camera azimuth so the figure is always well lit
  const rig = new THREE.Group(); rig.add(key, fill, rim, rim2, key.target, fill.target, rim.target, rim2.target); scene.add(rig, hemi);
  [key, fill, rim, rim2].forEach(l => l.target.position.set(0, 0.95, 0));
  // floor: pool of light + rings + shadow of the soles and the body
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uShadowW: { value: 0.32 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uShadowW;
      float foot(vec2 p){ vec2 a = vec2(0.076, 0.012), d = vec2(0.030, 0.175); p.x = abs(p.x); return length(p - a - d*clamp(dot(p - a, d)/dot(d, d), 0.0, 1.0)); } // metres to the middle line of the nearer sole
      void main(){ float r = length(vUv*2.2); vec2 m = vec2(vUv.x, -vUv.y)*2.2;
        float pool = exp(-r*r*2.6); // light on the ground around the figure
        float ring = 0.0; for (int i=1;i<5;i++){ float rr = float(i)*0.24; ring += smoothstep(0.006,0.0,abs(r-rr)) * (0.16 - float(i)*0.028); }
        ring *= smoothstep(1.05,0.6,r);
        float tick = step(0.985, abs(cos(atan(vUv.y,vUv.x)*36.0))) * smoothstep(0.010,0.0,abs(r-0.96)) * 0.30;
        float d = foot(m); vec2 s = m/vec2(uShadowW*1.25, uShadowW*0.95) - vec2(0.0, 0.25);
        float sh = 1.0 - (1.0 - 0.80*exp(-pow(d/0.042, 2.0)))*(1.0 - 0.45*exp(-d*d/0.012))*(1.0 - 0.42*exp(-dot(s,s)*1.5)); // under the soles, around them, and of the whole body
        vec3 ground = vec3(0.150,0.168,0.205); float g = pool*0.62, line = ring + tick, a = g + line*(1.0 - g);
        gl_FragColor = vec4((ground*g + vec3(0.84,0.75,0.60)*line)*(1.0 - sh), max(a, sh)); }`,
  }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.001; floor.renderOrder = -1; scene.add(floor);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.085; controls.rotateSpeed = 0.75; controls.zoomSpeed = 0.9; controls.panSpeed = 0.8;
  controls.minDistance = 0.45; controls.maxDistance = 7.5; controls.minPolarAngle = 0.12; controls.maxPolarAngle = Math.PI * 0.62;
  controls.screenSpacePanning = true; controls.autoRotateSpeed = 0.6;
  controls.keys = { LEFT: 'ArrowLeft', UP: 'ArrowUp', RIGHT: 'ArrowRight', BOTTOM: 'ArrowDown' };

  const V = { renderer, scene, camera, controls, rig, floor, frameHooks: [], needs: true, paused: false, lost: false, slow: false, animating: 0, onBefore: null } as unknown as Viewer; // the methods are attached below
  trackParts(scene);
  // ---- frame loop: runs only while something changes, see render/pacing.ts for the rate ----
  const pacer = createPacer(), quality = createQuality();
  let raf = 0, lastT = performance.now(), keep: Keep = false, onScreen = true, width = 1, height = 1, resized = true, rest = 1, ratio = 1;
  const asleep = () => V.paused || V.lost || document.hidden || !onScreen;
  const schedule = () => { if (!raf && !asleep()) raf = requestAnimationFrame(loop); }; // never two at once: the second one would never stop and they add up
  V.request = () => { V.needs = true; schedule(); };
  function loop(t: number) {
    raf = 0; if (asleep()) return;
    if (!pacer.tick(t, !V.needs && keep !== true)) { schedule(); return; }
    const dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
    keep = false;
    for (const h of V.frameHooks) keep = moreOf(keep, h(dt, t));
    if (controls.update(dt) || controls.autoRotate) keep = true;
    const r = rest * quality.frame(t, keep === true); V.slow = quality.slow(t);
    if (V.needs || keep || r !== ratio) {
      if (resized || r !== ratio) applySize(r);
      rig.quaternion.copy(camera.quaternion); rig.rotation.set(0, Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z), 0);
      scene.environmentRotation.y = rig.rotation.y;
      V.onBefore && V.onBefore();
      renderer.render(scene, camera); V.needs = false;
      V.onAfter && V.onAfter();
    }
    if (keep || V.needs || ratio !== rest) schedule(); // ratio !== rest: one sharp frame is still due
  }
  function wake() { if (!asleep()) V.request(); }
  document.addEventListener('visibilitychange', wake);
  if ('IntersectionObserver' in window) new IntersectionObserver(es => { onScreen = es[es.length - 1].isIntersecting; wake(); }).observe(canvas);
  controls.addEventListener('change', () => V.request());
  // The canvas is cleared when its size is set, so that waits for the next frame; until then CSS stretches the old picture.
  function applySize(r: number) { renderer.setDrawingBufferSize(width, height, ratio = r); setLens(free().h * r, camera.fov); resized = false; }
  // ---- the part of the canvas that nothing covers. The camera looks at its middle, as if the canvas ended there; what lies under the cover is drawn as well, so a sheet can move over it without a new drawing buffer ----
  let cover = { right: 0, bottom: 0 }, ends = cover, shift: { from: typeof cover; t0: number; ms: number } | null = null; // cover: now; ends: when it has come to rest
  const LEAST = 120; // px that stay whatever covers the canvas
  const within = (c: typeof cover) => ({ w: Math.max(Math.min(LEAST, width), width - c.right), h: Math.max(Math.min(LEAST, height), height - c.bottom) }), free = () => within(cover);
  function aimLens() {
    const { w, h } = free(); if (w === width && h === height) { if (camera.view) camera.clearViewOffset(); camera.aspect = w / h; camera.updateProjectionMatrix(); } else camera.setViewOffset(w, h, 0, 0, width, height); // sets the aspect as well
    setLens(h * ratio, camera.fov);
  }
  V.free = free; V.aspect = () => { const { w, h } = within(ends); return w / h; };
  V.leave = (right, bottom, ms = 0) => {
    if (right === ends.right && bottom === ends.bottom && (ms || !shift)) return; ends = { right, bottom };
    if (ms && !reduceMotion && !asleep()) shift = { from: cover, t0: performance.now(), ms }; else { shift = null; cover = ends; aimLens(); } V.request();
  };
  V.frameHooks.push(() => {
    if (!shift) return false; const { from, t0, ms } = shift, k = Math.min(1, (performance.now() - t0) / ms), e = 1 - (1 - k) ** 3;
    cover = k < 1 ? { right: from.right + (ends.right - from.right) * e, bottom: from.bottom + (ends.bottom - from.bottom) * e } : ends; if (k === 1) shift = null; aimLens(); return true;
  });
  V.resize = () => {
    const r = canvas.parentElement!.getBoundingClientRect();
    const w = Math.max(1, r.width | 0), h = Math.max(1, r.height | 0), full = restRatio(window.devicePixelRatio, touch, w, h);
    if (w === width && h === height && full === rest) return;
    width = w; height = h; rest = full; resized = true; aimLens(); V.request();
  };
  new ResizeObserver(V.resize).observe(canvas.parentElement!);
  V.resize(); applySize(rest);

  // ---- lost GL context (driver reset, sleep): three uploads everything again after the restore, except what was drawn on the GPU ----
  canvas.addEventListener('webglcontextlost', () => { V.lost = true; cancelAnimationFrame(raf); raf = 0; V.onLost && V.onLost(); });
  canvas.addEventListener('webglcontextrestored', () => { V.lost = false; makeEnvironment(); if (V.onRestored) V.onRestored(); else V.request(); });

  V.prepare = makeEnvironment;

  // ---- GPU picking (1x1 target) ----
  const pickRT = new THREE.WebGLRenderTarget(1, 1); const pickBuf = new Uint8Array(4); const pickScene = new THREE.Scene();
  V.pickScene = pickScene;
  V.pick = (cx, cy) => {
    if (V.lost) return -1;
    const r = canvas.getBoundingClientRect(); const pr = renderer.getPixelRatio();
    const { w, h } = free(), sx = r.width / width, sy = r.height / height;
    camera.setViewOffset(w * sx * pr, h * sy * pr, (cx - r.left) * pr, (cy - r.top) * pr, 1, 1);
    camera.updateMatrixWorld();
    if (!updateParts(pickScene, camera, 0.001)) { aimLens(); return -1; } // only parts whose bounds the pointer ray meets
    renderer.setRenderTarget(pickRT); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(pickScene, camera);
    renderer.readRenderTargetPixels(pickRT, 0, 0, 1, 1, pickBuf);
    renderer.setRenderTarget(null); aimLens();
    const id = pickBuf[0] + pickBuf[1] * 256; return id ? id - 1 : -1;
  };
  // Shaders depend on the kind of target, so the ID scenes are compiled with one bound. compileAsync starts the work before it returns.
  V.compile = (...idScenes) => {
    const jobs = [renderer.compileAsync(scene, camera)];
    renderer.setRenderTarget(pickRT); try { for (const s of [pickScene, ...idScenes]) jobs.push(renderer.compileAsync(s, camera)); } finally { renderer.setRenderTarget(null); }
    return Promise.all(jobs);
  };
  // three uploads a buffer when it is first drawn, which would put 85 MB into the first frame. This draws one triangle of each into the pick target, a few buffers at a time. (None at all would do, but Android writes a warning for every empty draw.)
  V.upload = async () => {
    const big = new Map<THREE.BufferAttribute, THREE.BufferAttribute | null>(), add = (a: unknown, of: THREE.BufferAttribute | null) => { if (a instanceof THREE.BufferAttribute && a.array.byteLength > 1 << 18) big.set(a, of); }; // for an index buffer: the positions it counts, which go first
    scene.traverse(o => { if (o instanceof THREE.Mesh) { const g = o.geometry as THREE.BufferGeometry; Object.values(g.attributes).forEach(a => add(a, null)); add(g.index, g.attributes.position as THREE.BufferAttribute); } });
    const like = pickScene.children[0] as THREE.Mesh | undefined; if (!like) return;
    const g = new THREE.BufferGeometry(), m = new THREE.Mesh(g, like.material), s = new THREE.Scene(); // never dispose g: that would delete the uploaded buffers
    g.boundingSphere = new THREE.Sphere(); g.setDrawRange(0, 3); m.frustumCulled = false; s.add(m);
    let since = performance.now(), sent = 0;
    for (const [a, of] of big) {
      if (sent && (sent + a.array.byteLength > 6e6 || performance.now() - since > 12)) { await new Promise(r => setTimeout(r)); since = performance.now(); sent = 0; } // a pause after every buffer would add up
      sent += a.array.byteLength; if (V.lost) return;
      g.setAttribute('position', of ?? a); g.setIndex(of ? a : null);
      renderer.setRenderTarget(pickRT); try { renderer.render(s, camera); } finally { renderer.setRenderTarget(null); }
    }
  };

  // ---- camera flights ----
  let flight: { t0: number; ms: number; a: THREE.Vector3; b: THREE.Vector3; pa: THREE.Vector3; pb: THREE.Vector3 } | null = null;
  V.flights = 0; // counted, because a jump (reduced motion) is over before anybody sees it flying
  V.flyTo = (target, pos, ms = 1100) => {
    if (reduceMotion) ms = 0; V.flights++;
    flight = { t0: performance.now(), ms, a: controls.target.clone(), b: target.clone(), pa: camera.position.clone().sub(controls.target), pb: pos.clone().sub(target) };
    V.request();
  };
  V.cancelFlight = () => { flight = null; };
  V.flying = () => !!flight;
  const sa = new THREE.Spherical(), sb = new THREE.Spherical();
  V.frameHooks.push(() => {
    if (!flight) return false;
    const k = flight.ms ? Math.min(1, (performance.now() - flight.t0) / flight.ms) : 1;
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    sa.setFromVector3(flight.pa); sb.setFromVector3(flight.pb);
    let dth = sb.theta - sa.theta; if (dth > Math.PI) dth -= 2 * Math.PI; if (dth < -Math.PI) dth += 2 * Math.PI;
    const s = new THREE.Spherical(sa.radius + (sb.radius - sa.radius) * e, sa.phi + (sb.phi - sa.phi) * e, sa.theta + dth * e);
    controls.target.lerpVectors(flight.a, flight.b, e);
    camera.position.setFromSpherical(s).add(controls.target);
    camera.lookAt(controls.target);
    if (k >= 1) flight = null;
    return true;
  });
  return V;
}
