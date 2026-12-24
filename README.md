# Fascia body map

An interactive 3D anatomy atlas of the body's fascial chains, after Thomas Myers' *Anatomy Trains* model.

- Drag to orbit, scroll to zoom, right-drag to pan, double-click to reset.
- Morph between male and female forms.
- Select any of 11 myofascial lines and watch it glow through its muscles, with stations, evidence badges and a play-through.
- Peel the muscles off in four dissection layers (L1 superficial → L4 deepest → bones).
- Browse, isolate or focus any of 207 muscles.

![Opening view](docs/screenshots/opening-v2.png)

## Quick start

```bash
npm install
npm run dev        # builds dist/ and serves it on http://localhost:8765
```

`dist/` is already built, so you can also serve that folder with any static server (`python -m http.server -d dist 8765`). It must be served over HTTP: the page `fetch()`es its mesh data, so opening the file directly with `file://` won't load the model.

| Script | What it does |
|---|---|
| `npm run build` | Bundles `src/main.js` + three.js into `dist/app.js` (esbuild, minified) and copies `src/index.html` to `dist/` |
| `npm run watch` | Rebuilds `dist/app.js` on every save (with source maps) |
| `npm run serve` | Serves `dist/` on port 8765, no caching |

## Layout

```
src/                 app source (edit here)
  index.html         page shell, CSS, panel markup, credits
  main.js            app: scene, lines, picking, UI, peel layers, muscle browser
  viewer.js          renderer, camera, orbit controls, render-on-demand
  materials.js       shaders: muscle fibres, skin fresnel, ghost, glowing line tubes
  body.js            merges parts into draw batches, male→female morph
  loader.js          fetches + inflates the gzipped base64 mesh packs
  dissect-data.js    muscle → layer (L1–L4) and region tables, "not in model" list
  content.json       the 11 fascial lines: stations, text, evidence
  lines3d.json       3D routes and station anchors for each line (generated)
dist/                built site = what is live (index.html, app.js, muscles/bones/skin.json)
pipeline/            Python asset pipeline that produced dist/*.json and src/lines3d.json
legacy-2d/           the first, 2D SVG version (single file)
docs/screenshots/
```

## Mesh data format

`dist/{muscles,bones,skin}.json` are gzip-compressed, base64-wrapped packs of quantized geometry: positions uint16 quantized to each part's bounding box, uint16/uint32 indices, and per-part metadata (name, side, group, layer, kind, principal axis). `loader.js` inflates them with `DecompressionStream` and rebuilds `BufferGeometry`. About 833k triangles total.

## Rebuilding the meshes (only needed to change the anatomy)

You don't need this to work on the app. To change decimation, the female warp, skin cleanup or line routes:

1. `pip install trimesh fast-simplification numpy scipy` (some skin scripts also use `pymeshlab`/`scikit-image`).
2. Clone the STL mirror into `pipeline/raw/bp3d/`:
   `git clone --depth 1 https://github.com/Kevin-Mattheus-Moerman/BodyParts3D pipeline/raw/bp3d/BodyParts3D`
   and put the FMA id → name list at `pipeline/raw/stl_names.txt` (a copy is in `pipeline/` if present).
3. From `pipeline/`, the rough order was: `classify.py` (pick parts) → `step_a.py` (load, weld, decimate, cache) → `step_b.py` → `build.py` (axes, groups) → `build2.py` (procedural fascia sheets, female warp) → `skinclean.py` / `snap.py` (skin repair) → `out.py` (line routes → `src/lines3d.json`) → `pack.py` (writes `dist/*.json`).

These scripts were written during an iterative build, not as a polished tool: expect to read them before re-running them. `shots.py` and `inter.py` are Playwright screenshot/interaction checks against the local server.

## Known limitations

- The female form is the male dataset smoothly reshaped plus a skin-only bust, not separate female anatomy.
- Line routes are approximate surface paths over the muscles, not dissection-exact.
- Platysma is not in the model.
- Tested with software WebGL (SwiftShader) and Playwright only. Not yet profiled on a real GPU or phone; with a line selected the scene is drawn in several passes (~2.4M triangles submitted per frame).

## Content and evidence

The myofascial lines follow the Anatomy Trains model. This is a model, not settled anatomy: Wilke et al. (2016) found strong dissection evidence for the Superficial Back, Back Functional and Front Functional lines, partial evidence for the Spiral and Lateral lines, none for the Superficial Front Line, and did not assess the rest. Educational only, not medical advice.

- Anatomy Trains: https://www.anatomytrains.com/
- Wilke J, Krause F, Vogt L, Banzer W. What is evidence-based about myofascial chains: a systematic review. *Arch Phys Med Rehabil* 2016;97(3):454–461. https://pubmed.ncbi.nlm.nih.gov/26281953/

## Licences

- **Mesh data** (`dist/*.json`, `src/lines3d.json`, and anything else derived from it): BodyParts3D, © Database Center for Life Science, licensed [CC BY-SA 2.1 JP](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en). Derived model files are shared under the same licence, and the attribution must be kept.
  Source: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html, via the STL mirror https://github.com/Kevin-Mattheus-Moerman/BodyParts3D
- **three.js**: MIT.
- **App code** (`src/`, `pipeline/`): [MIT](LICENSE). The mesh data is not MIT; see [LICENSE-MESH-DATA.md](LICENSE-MESH-DATA.md).
