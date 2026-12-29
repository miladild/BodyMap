import type { Data3DTexture, DataTexture, Group, IUniform, Mesh, PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Texture, Vector2, Vector3, WebGLRenderer } from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Keep } from './render/pacing';

export type Vec3 = [number, number, number];
export type Bounds = [number, number, number, number, number, number]; // min xyz, max xyz

/* ---------------- mesh packs (pipeline/pack.py) ---------------- */
export type Side = 'L' | 'R' | 'C';        // C = midline
export type SideChoice = 'L' | 'R' | 'B';  // B = both sides
export interface PartMeta {
  n: string; k: string; s: Side;           // name, group key, side
  l: 'sup' | 'deep' | 'bone';
  d: 0 | 1 | 2;                            // 0 muscle, 1 tendon/fascia, 2 bone
  nv: number; nf: number; i32: boolean;    // vertex count, triangle count, 32-bit indices
  b: Bounds; bf: Bounds; ax: Vec3;         // male bounds, female bounds, principal axis
}
export type PartState = 'solid' | 'ghost' | 'hidden' | 'rghost' | 'rhidden' | 'off'; // off: its layer is switched off
// Part of a merged pack plus what is attached at runtime. Fields are only valid after the step that sets them.
export interface Part extends PartMeta {
  // loadBody (src/mesh); the arrays are views into the merged ones: read only
  pm: Float32Array; pf: Float32Array;      // positions male / female
  t: Uint8Array; ao: Uint8Array;           // position along the part's axis, ambient occlusion
  gid: number; vo: number; io: number;     // global part id, first vertex, first index
  nm: Float32Array; nfm: Float32Array;     // normals male / female
  c: Vec3; cf: Vec3; r: number;            // centroid male / female, half of the largest extent
  // build / initDissect (region and rowRef: muscles only, a bone's row is its name)
  grp: 'm' | 'b'; depth: number; region: string; row: string; rowRef: Row;
  // applyAll
  _st?: PartState;
}
// One entry of the Muscles tab: left/right (and multi-head) parts merged by name
export interface Row { id: string; name: string; region: string; depth: number; parts: Part[]; key: string; size: number; side: SideChoice }

/* ---------------- content.json ---------------- */
export type LineId = 'SBL' | 'SFL' | 'LL' | 'SPL' | 'DFL' | 'SFAL' | 'DFAL' | 'SBAL' | 'DBAL' | 'BFL' | 'FFL';
export type Evidence = 'strong' | 'partial' | 'moderate' | 'none' | 'na';
export type NodeShape = 'circle' | 'square' | 'diamond' | 'hex';
export interface Line {
  id: LineId; name: string; color: string; dash: string; node: NodeShape; views: ('f' | 'b')[];
  ev: Evidence; evText: string; sum: string; does: string; tight: string; cue: string;
  muscles: string[]; st: [name: string, role: string][];
  deep?: boolean; weave?: ['f' | 'b', [number, number][]][]; // weave: 2D route of the legacy site
}
export interface Content { MUS: Record<string, [name: string, action: string]>; LINES: Line[] }

/* ---------------- lines3d.json (pipeline/out.py) ---------------- */
export type AnchorRef = [pack: number, part: number, vertex: number]; // pack: 1 muscles, 2 bones (0 was the skin, which is gone)
export interface Line3D {
  copies: { primary: boolean; pts: AnchorRef[]; st: number[] }[]; // st: index into pts per station (primary copy only)
  hl: number[];                                                   // highlighted muscle parts
}

/* ---------------- viewer & materials ---------------- */
export type FrameHook = (dt: number, t: number) => Keep | void; // true = keep rendering, 'ambient' = keep rendering at a lower rate
export interface Viewer {
  renderer: WebGLRenderer; scene: Scene; camera: PerspectiveCamera; controls: OrbitControls; rig: Group;
  floor: Mesh<PlaneGeometry, ShaderMaterial>; pickScene: Scene;
  frameHooks: FrameHook[]; needs: boolean; paused: boolean; lost: boolean; animating: number; // paused: no frames at all; call request() after clearing it. lost: no GL context
  onBefore: (() => void) | null; onAfter?: (() => void) | null;
  onLost?: (() => void) | null; onRestored?: (() => void) | null;                // onRestored replaces the request() after a restored context
  slow: boolean;                           // the GPU does not keep up, see render/quality.ts
  request(): void; resize(): void;
  leave(right: number, bottom: number, ms?: number): void; // px of the canvas that something covers from now on: the camera looks at the middle of the rest
  free(): { w: number; h: number }; aspect(): number;      // the size of that rest now, and its shape once it has come to rest
  prepare(): void;                         // the environment light: needed before compile(), compiles shaders of its own
  upload(): Promise<void>;                 // sends the big buffers to the GPU one at a time; after compile()
  compile(...idScenes: Scene[]): Promise<unknown>; // all shaders of the scene, the pick scene and other scenes drawn to a target
  pick(cx: number, cy: number): number;    // gid under a client position, -1 = nothing
  flyTo(target: Vector3, pos: Vector3, ms?: number): void; cancelFlight(): void; flying(): boolean; flights: number;
}
export interface SharedUniforms {
  uState: IUniform<DataTexture>; uTint: IUniform<DataTexture>;
  uTime: IUniform<number>; uGhostA: IUniform<number>; uHL: IUniform<number>;
  uFocus: IUniform<number>; // 1 while a muscle is explored: highlighted parts are coloured as a whole
  uCalm: IUniform<Vector2>; // 0 to 1: how far muscles (x) and bones (y) step back behind the lines or nerves drawn over them
  uMorph: IUniform<number>; // 0 male .. 1 female
  uTissue: IUniform<Data3DTexture>; // cords and cells, see render/tissue-texture.ts
  uContact: IUniform<Texture | null>; uContactAt: IUniform<Vector3>; // shade in narrow places, see render/contact.ts: the picture, its scale and whether it is there
}
