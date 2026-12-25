import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import type { Viewer } from './types';

export const reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const touch = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

export function createViewer(canvas: HTMLCanvasElement): Viewer {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, touch ? 1.5 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = env; scene.environmentIntensity = 0.42; pmrem.dispose();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.05, 40);
  // light rig
  const key = new THREE.DirectionalLight(0xffe6cf, 2.2); key.position.set(-2.2, 3.4, 3.2);
  const fill = new THREE.DirectionalLight(0x9db6ff, 0.55); fill.position.set(3.2, 1.2, 2.0);
  const rim = new THREE.DirectionalLight(0xbcd2ff, 2.6); rim.position.set(1.6, 2.6, -4.0);
  const rim2 = new THREE.DirectionalLight(0xffc9a8, 1.4); rim2.position.set(-3.0, 1.6, -2.5);
  const hemi = new THREE.HemisphereLight(0x8aa0c8, 0x1a1410, 0.35);
  // lights follow camera azimuth so the figure is always well lit
  const rig = new THREE.Group(); rig.add(key, fill, rim, rim2, key.target, fill.target, rim.target, rim2.target); scene.add(rig, hemi);
  [key, fill, rim, rim2].forEach(l => l.target.position.set(0, 0.95, 0));
  // floor: radial vignette disc + rings + contact shadow
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 4.4), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uShadowW: { value: 0.32 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv*2.0-1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec2 vUv; uniform float uShadowW;
      void main(){ float r = length(vUv*2.2);
        float disc = smoothstep(1.0, 0.15, r) * 0.20;
        float ring = 0.0; for (int i=1;i<5;i++){ float rr = float(i)*0.24; ring += smoothstep(0.010,0.0,abs(r-rr)) * (0.22 - float(i)*0.035); }
        ring *= smoothstep(1.05,0.6,r);
        float tick = step(0.985, abs(cos(atan(vUv.y,vUv.x)*36.0))) * smoothstep(0.012,0.0,abs(r-0.96)) * 0.35;
        vec2 s = vUv*2.2/vec2(uShadowW*1.15, uShadowW*0.62); float sh = exp(-dot(s,s)*1.6)*0.85;
        vec3 col = vec3(0.84,0.75,0.60);
        float a = disc*0.25 + ring + tick;
        gl_FragColor = vec4(mix(col*a, vec3(0.0), sh), max(a, sh)); }`,
  }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.001; floor.renderOrder = -1; scene.add(floor);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.085; controls.rotateSpeed = 0.75; controls.zoomSpeed = 0.9; controls.panSpeed = 0.8;
  controls.minDistance = 0.45; controls.maxDistance = 7.5; controls.minPolarAngle = 0.12; controls.maxPolarAngle = Math.PI * 0.62;
  controls.screenSpacePanning = true; controls.autoRotateSpeed = 0.6;
  controls.keys = { LEFT: 'ArrowLeft', UP: 'ArrowUp', RIGHT: 'ArrowRight', BOTTOM: 'ArrowDown' };

  const V = { renderer, scene, camera, controls, rig, floor, frameHooks: [], needs: true, paused: false, animating: 0, onBefore: null } as unknown as Viewer; // the methods are attached below
  let raf = 0, lastT = performance.now();
  V.request = () => { V.needs = true; if (!raf && !V.paused) raf = requestAnimationFrame(loop); };
  function loop(t: number) {
    raf = 0; if (V.paused) return; const dt = Math.min(0.1, (t - lastT) / 1000); lastT = t;
    let keep = false;
    for (const h of V.frameHooks) if (h(dt, t)) keep = true;
    if (controls.update(dt)) keep = true;
    if (controls.autoRotate) keep = true;
    if (V.needs || keep) {
      rig.quaternion.copy(camera.quaternion); rig.rotation.set(0, Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z), 0);
      V.onBefore && V.onBefore();
      renderer.render(scene, camera); V.needs = false;
      V.onAfter && V.onAfter();
    }
    // a camera change above may already have scheduled the next frame; a second one would never stop and they add up
    if ((keep || V.needs) && !raf) raf = requestAnimationFrame(loop);
  }
  controls.addEventListener('change', () => V.request());
  V.resize = () => {
    const r = canvas.parentElement!.getBoundingClientRect();
    const w = Math.max(1, r.width | 0), h = Math.max(1, r.height | 0);
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); V.request();
  };
  new ResizeObserver(V.resize).observe(canvas.parentElement!);
  V.resize();

  // ---- GPU picking (1x1 target) ----
  const pickRT = new THREE.WebGLRenderTarget(1, 1); const pickBuf = new Uint8Array(4); const pickScene = new THREE.Scene();
  V.pickScene = pickScene;
  V.pick = (cx, cy) => {
    const r = canvas.getBoundingClientRect(); const pr = renderer.getPixelRatio();
    const w = r.width * pr, h = r.height * pr;
    camera.setViewOffset(w, h, (cx - r.left) * pr, (cy - r.top) * pr, 1, 1);
    renderer.setRenderTarget(pickRT); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(pickScene, camera);
    (renderer as unknown as { readRenderPixels?: unknown }).readRenderPixels ? null : null;
    renderer.readRenderTargetPixels(pickRT, 0, 0, 1, 1, pickBuf);
    renderer.setRenderTarget(null); camera.clearViewOffset();
    const id = pickBuf[0] + pickBuf[1] * 256; return id ? id - 1 : -1;
  };

  // ---- camera flights ----
  let flight: { t0: number; ms: number; a: THREE.Vector3; b: THREE.Vector3; pa: THREE.Vector3; pb: THREE.Vector3 } | null = null;
  V.flyTo = (target, pos, ms = 1100) => {
    if (reduceMotion) ms = 0;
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
