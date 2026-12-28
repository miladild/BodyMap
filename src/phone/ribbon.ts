// The screen-space ribbon of the phone view: a fascial line (blue, dotted behind the body) or a nerve (tapered), drawn as a constant-width band
// over the figure. Ported from look/live/stage3d.src.js (RIBBON_VS, RIBBON_FS and the ribbon code around them). The path is resampled every 2 mm
// and smoothed over about 22 mm, so it does not wobble from vertex to vertex. Neither pass writes depth: thin white arcs would show across it.
import * as THREE from 'three';

export interface RibbonOpts {
  color: number | string;   // hex, as 0x2348ff or '#2348ff'; used as display values, no colour management
  widthPx: number;          // full width on screen, CSS px (about 9 at rest)
  dotsBehind?: boolean;     // dots where the ribbon runs behind the body (default true)
  pull?: number;            // metres toward the viewer, so the ribbon sits over the surface (default 0.045, lines 45 mm)
  taper?: boolean;          // nerve style: tapered ends and drawn on top (no depth test)
}
export interface Ribbon {
  object: THREE.Group;
  setMorph(m: number): void;                        // 0 male, 1 female; the same value for every part of this ribbon
  setSize(widthCssPx: number, heightCssPx: number, pixelRatio: number): void;
  dispose(): void;
}

const STEP = 0.002;       // metres between the resampled points
const SMOOTH = 0.022;     // metres: width of the smoothing window along the path
const TAPER_RUN = 0.02;   // metres over which a nerve narrows to its ends
const CORNERS = [[0, -1], [0, 1], [1, 1], [1, -1]];

const RIBBON_VS = /* glsl */`
  attribute vec3 aP0;
  attribute vec3 aP1;
  attribute vec3 aP0F;
  attribute vec3 aP1F;
  attribute vec2 aArc;
  attribute vec2 aCorner;
  attribute vec2 aWd;
  uniform vec2 uRes;
  uniform float uHalf;
  uniform float uPull;
  uniform float uForm;
  varying vec2 vA;
  varying vec2 vB;
  varying vec2 vPix;
  varying vec2 vArc;
  varying float vK;
  varying float vH;
  void main() {
    vec3 q0 = mix(aP0, aP0F, uForm);
    vec3 q1 = mix(aP1, aP1F, uForm);
    vec4 v0 = modelViewMatrix * vec4(q0, 1.0);
    vec4 v1 = modelViewMatrix * vec4(q1, 1.0);
    v0.z += uPull;
    v1.z += uPull;
    vec4 c0 = projectionMatrix * v0;
    vec4 c1 = projectionMatrix * v1;
    vec2 p0 = (c0.xy / c0.w * 0.5 + 0.5) * uRes;
    vec2 p1 = (c1.xy / c1.w * 0.5 + 0.5) * uRes;
    vec2 d = p1 - p0;
    float len = length(d);
    vec2 dir = len > 1e-4 ? d / len : vec2(1.0, 0.0);
    vec2 nrm = vec2(-dir.y, dir.x);
    float hA = uHalf * aWd.x;
    float hB = uHalf * aWd.y;
    float h = mix(hA, hB, aCorner.x);
    vec2 along = mix(p0 - dir * (hA + 1.5), p1 + dir * (hB + 1.5), aCorner.x);
    vPix = along + nrm * aCorner.y * (h + 1.5);
    vA = p0;
    vB = p1;
    vArc = aArc;
    // device px per metre on this segment (the camera is perspective, so it differs from segment to segment)
    float segM = length(q1 - q0);
    vK = segM > 1e-6 ? len / segM : 0.0;
    vH = h;
    float z = mix(c0.z / c0.w, c1.z / c1.w, aCorner.x);
    gl_Position = vec4(vPix / uRes * 2.0 - 1.0, z, 1.0);
  }`;

// dots: 0 solid, 1 dots (radius 0.55 of the half width, spaced 1.9 diameters, as the stage's blue dots)
const RIBBON_FS = /* glsl */`
  uniform float uAlpha;
  uniform vec3 uColor;
  uniform float uDots;
  varying vec2 vA;
  varying vec2 vB;
  varying vec2 vPix;
  varying vec2 vArc;
  varying float vK;
  varying float vH;
  void main() {
    vec2 ab = vB - vA;
    float l2 = dot(ab, ab);
    float t = l2 > 1e-6 ? clamp(dot(vPix - vA, ab) / l2, 0.0, 1.0) : 0.0;
    float d = length(vPix - (vA + ab * t));
    float sPx = (vArc.x + (vArc.y - vArc.x) * t) * vK;
    float cov;
    if (uDots > 0.5) {
      float r = 0.55 * vH;
      float per = 1.9 * 2.0 * r;
      float du = abs(mod(sPx + 0.5 * per, per) - 0.5 * per);
      cov = clamp(r + 0.5 - length(vec2(du, d)), 0.0, 1.0);
    } else {
      cov = clamp(vH + 0.5 - d, 0.0, 1.0);
    }
    if (cov <= 0.0) discard;
    gl_FragColor = vec4(uColor, uAlpha * cov);
  }`;

// Display values of a colour, without colour management (the app's global ColorManagement may be on).
function displayRGB(c: number | string): [number, number, number] {
  const hex = typeof c === 'number' ? c : parseInt(c.replace('#', ''), 16);
  return [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
}

const smoothstep = (a: number, b: number, x: number) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

function pathLength(pts: THREE.Vector3[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) total += pts[i].distanceTo(pts[i - 1]);
  return total;
}

// n points spaced evenly by arc length along the polyline. Each form uses its own length, so point i is the same fraction of the path in both.
function resample(pts: THREE.Vector3[], n: number): THREE.Vector3[] {
  const total = pathLength(pts);
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
  const out: THREE.Vector3[] = [];
  let seg = 0;
  for (let k = 0; k < n; k++) {
    const s = total * k / (n - 1);
    while (seg < pts.length - 2 && cum[seg + 1] < s) seg++;
    const span = cum[seg + 1] - cum[seg];
    const u = span > 1e-9 ? Math.max(0, Math.min(1, (s - cum[seg]) / span)) : 0;
    out.push(pts[seg].clone().lerp(pts[seg + 1], u));
  }
  return out;
}

// Average each point over a window of SMOOTH metres along the path. The two ends stay where they are.
function smooth(out: THREE.Vector3[]): THREE.Vector3[] {
  const n = out.length, half = Math.max(1, Math.round(SMOOTH / 2 / STEP));
  return out.map((v, i) => {
    if (i === 0 || i === n - 1) return v.clone();
    const lo = Math.max(0, i - half), hi = Math.min(n - 1, i + half);
    const m = new THREE.Vector3();
    for (let j = lo; j <= hi; j++) m.add(out[j]);
    return m.divideScalar(hi - lo + 1);
  });
}

function ribbonGeometry(P: THREE.Vector3[], PF: THREE.Vector3[], S: number[], WD: number[]): THREE.BufferGeometry {
  const K = P.length - 1;
  const P0 = new Float32Array(K * 12), P1 = new Float32Array(K * 12), P0F = new Float32Array(K * 12), P1F = new Float32Array(K * 12);
  const Arc = new Float32Array(K * 8), Corner = new Float32Array(K * 8), Wd = new Float32Array(K * 8), index = new Uint32Array(K * 6);
  for (let i = 0; i < K; i++) {
    for (let c = 0; c < 4; c++) {
      const v = i * 4 + c;
      P0.set(P[i].toArray(), v * 3); P1.set(P[i + 1].toArray(), v * 3);
      P0F.set(PF[i].toArray(), v * 3); P1F.set(PF[i + 1].toArray(), v * 3);
      Arc.set([S[i], S[i + 1]], v * 2);
      Corner.set(CORNERS[c], v * 2);
      Wd.set([WD[i], WD[i + 1]], v * 2);
    }
    const v0 = i * 4;
    index.set([v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3], i * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('aP0', new THREE.BufferAttribute(P0, 3));
  g.setAttribute('aP1', new THREE.BufferAttribute(P1, 3));
  g.setAttribute('aP0F', new THREE.BufferAttribute(P0F, 3));
  g.setAttribute('aP1F', new THREE.BufferAttribute(P1F, 3));
  g.setAttribute('aArc', new THREE.BufferAttribute(Arc, 2));
  g.setAttribute('aCorner', new THREE.BufferAttribute(Corner, 2));
  g.setAttribute('aWd', new THREE.BufferAttribute(Wd, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** A line or nerve as a ribbon. pointsMale and pointsFemale: the same anchors in both forms, in metres, body space (Y up, +Z front). */
export function createRibbon(pointsMale: THREE.Vector3[], pointsFemale: THREE.Vector3[], opts: RibbonOpts): Ribbon {
  const n = Math.max(2, Math.round(pathLength(pointsMale) / STEP) + 1);
  const P = smooth(resample(pointsMale, n));
  const PFs = smooth(resample(pointsFemale.length >= 2 ? pointsFemale : pointsMale, n));
  const arc = [0];
  for (let i = 1; i < n; i++) arc.push(arc[i - 1] + P[i].distanceTo(P[i - 1]));
  const L = arc[arc.length - 1];
  // taper: a nerve narrows to 30 % at its ends. Lines keep full width.
  const WD = arc.map((s) => opts.taper ? 0.3 + 0.7 * smoothstep(0, Math.min(TAPER_RUN, L * 0.5), Math.min(s, L - s)) : 1);
  const [r, g, b] = displayRGB(opts.color);
  const uForm = { value: 0 };
  const uRes = { value: new THREE.Vector2(1, 1) };
  const uHalf = { value: opts.widthPx / 2 };     // device px; setSize scales it by the pixel ratio
  const pull = opts.pull ?? 0.045;
  const dotsBehind = opts.dotsBehind ?? true;
  const geo = ribbonGeometry(P, PFs, arc, WD);
  const materials: THREE.ShaderMaterial[] = [];
  const mat = (dots: boolean) => {
    const m = new THREE.ShaderMaterial({
      uniforms: {
        uRes, uHalf, uForm,
        uPull: { value: pull },
        uColor: { value: new THREE.Vector3(r, g, b) },
        uAlpha: { value: dots ? 0.5 : 1 },
        uDots: { value: dots ? 1 : 0 },
      },
      vertexShader: RIBBON_VS,
      fragmentShader: RIBBON_FS,
      transparent: true,
      depthWrite: false,
      // lines: the solid part is hidden behind the body; the dots show only behind it (GreaterDepth). Nerves are drawn on top.
      depthTest: !opts.taper,
      depthFunc: dots ? THREE.GreaterDepth : THREE.LessEqualDepth,
      side: THREE.DoubleSide,
    });
    materials.push(m);
    return m;
  };
  const object = new THREE.Group();
  const solid = new THREE.Mesh(geo, mat(false));
  solid.frustumCulled = false;
  solid.renderOrder = opts.taper ? 7 : 6;
  object.add(solid);
  if (dotsBehind && !opts.taper) {
    const dots = new THREE.Mesh(geo, mat(true));
    dots.frustumCulled = false;
    dots.renderOrder = 5;
    object.add(dots);
  }
  return {
    object,
    setMorph(m) { uForm.value = m; },
    setSize(widthCssPx, heightCssPx, pixelRatio) {
      uRes.value.set(widthCssPx * pixelRatio, heightCssPx * pixelRatio);
      uHalf.value = opts.widthPx / 2 * pixelRatio;   // the ribbon's own width, not the viewport's
    },
    dispose() {
      object.removeFromParent();
      geo.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

const BEAD_VS = /* glsl */`
  attribute vec3 aPosF;
  uniform float uForm;
  uniform float uPull;
  uniform float uSize;
  void main() {
    vec4 mv = modelViewMatrix * vec4(mix(position, aPosF, uForm), 1.0);
    mv.z += uPull;
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uSize;
  }`;

const BEAD_FS = /* glsl */`
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    float a = 1.0 - smoothstep(0.85, 1.0, d);
    if (a <= 0.0) discard;
    gl_FragColor = vec4(1.0, 1.0, 1.0, a);
  }`;

/** White stop beads: one per point (male and female). Radius in CSS px, default 4. */
export function beads(points: THREE.Vector3[], pointsFemale?: THREE.Vector3[], radiusPx = 4): Ribbon {
  const fem = pointsFemale && pointsFemale.length === points.length ? pointsFemale : points;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(points.flatMap((p) => p.toArray()), 3));
  geo.setAttribute('aPosF', new THREE.Float32BufferAttribute(fem.flatMap((p) => p.toArray()), 3));
  const uForm = { value: 0 }, uPull = { value: 0.045 }, uSize = { value: 2 * radiusPx };
  const mat = new THREE.ShaderMaterial({
    uniforms: { uForm, uPull, uSize },
    vertexShader: BEAD_VS,
    fragmentShader: BEAD_FS,
    transparent: true,
    depthWrite: false,
    depthTest: true,
  });
  const object = new THREE.Group();
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 8;
  object.add(pts);
  return {
    object,
    setMorph(m) { uForm.value = m; },
    setSize(_widthCssPx, _heightCssPx, pixelRatio) { uSize.value = 2 * radiusPx * pixelRatio; },
    dispose() { object.removeFromParent(); geo.dispose(); mat.dispose(); },
  };
}
