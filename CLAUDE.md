# CLAUDE.md

Interactive 3D fascial-chain anatomy atlas (three.js r187, TypeScript, no UI framework), hosted three ways from the same `src/`: static site, .NET MAUI desktop app, Blazor web app. See README.md for an overview.

## Commands
- `npm install` once, then `npm run build` → type check, `dist/app.js` + `dist/index.html`, and the generated assets of `app/BodyMap.Shared`.
- `npm run typecheck`, `npm run verify` (all checks, a few seconds, no browser), `npm run watch` while editing.
- `dotnet build BodyMap.slnx` builds both .NET apps and re-bundles `src/` when it changed. It skips the type check. `global.json` pins the .NET 10 SDK; the desktop app needs the `maui-windows` workload.
- The page must be served over HTTP (it fetches its mesh packs): `npm run serve`, port 8765.

## Where things live
- Edit `src/`. Generated, never edit by hand: `dist/app.js`, `dist/index.html`, `app/BodyMap.Shared/{Generated,wwwroot/atlas}`, `src/nav/region-data.ts` (`src/nav/make-regions.mjs`), `dist/*.json` (`pipeline/pack.py`), `src/lines3d.json` (`pipeline/out.py`).
- `src/index.html` is the only source of markup and CSS. The build extracts both for the .NET apps, so keep one plain `<style>` block and the single `app.js` script tag. In `app/`, `Atlas.razor` renders that markup once and never again, because `main.ts` owns the DOM after start.
- `src/main.ts` is the large app module (lines, picking, panel UI, muscle card, wiring of the modules below). `viewer.ts` = renderer, camera, frame loop; `materials.ts` = all custom shaders (via `onBeforeCompile`); `mesh/` = pack loading in workers; `mesh/detail/` = the geometry that is drawn (fibre course, tendon weight, evened edges of flat muscles, open directions for soft shadows, fine triangles), made from the packs in workers; `render/` = frame pacing, draw lists, resolution, `part-state.ts` (what the shaders read about every part: highlight, ghost, peel motion) and `muscle-labels.ts` (names on the figure); `muscle/` = muscle card, `list.ts` (Muscles tab) and `rows.ts` (sides, name search); `dom.ts` = the `h()` element helper all panels use; `nav/` = camera movement and body map; `train/` = Train tab and muscle guide. `nav/` and `train/` talk to the app only through `src/app-api.ts`.
- Texts: `src/content.json` (lines), `src/info/*.json` (muscles, exercises, line training, sources), shapes in `src/info/schema.ts`.

## Conventions and constraints
- The static page is hosted in a strict sandbox. Keep it working there: no CDN or remote fetches at runtime (three.js is bundled), only Google Fonts allowed; no `alert`/`confirm`/`prompt`, no downloads, no iframes; `localStorage` only inside try/catch. The .NET apps must work offline, with local fonts.
- Rendering is on demand: call `V.request()` after state changes. Never start another `requestAnimationFrame` loop: two loops at once multiplied until the GPU was overloaded. A frame hook returns `true` while the camera or figure moves, `'ambient'` for decoration (30 fps), otherwise nothing.
- The conditions that hide a part exist twice, in the vertex shaders of `materials.ts` and in `render/ranges.ts`. Change both; `npm run verify` compares them.
- `mergePack` output must stay as it is: lines, layers and attachments refer to its vertices, and `npm run verify` compares it. Change the look in `mesh/detail/` or `materials.ts`.
- A part has a coarse and a fine triangle list over the same vertices; `render/part-mesh.ts` picks one by size on screen. A per-part value that reaches the fragment shader as a varying must be rounded (`floor(vPid + 0.5)`) before it is hashed, or it turns into noise.
- The figure has no skin: it opens as muscles and fascia. Don't bring a skin layer back.
- Realism must not invent anatomy: no structure that the model lacks. What is computed is listed in README, "How the figure is drawn"; keep it true.
- Picking uses a GPU colour-ID pass (`idMaterial`), not per-triangle raycasts; keep new meshes registered with a part id.
- Respect `reduceMotion` from `viewer.ts` for any new animation. It follows `prefers-reduced-motion` until the user presses "Smooth motion", so it can change at run time: read it when needed, don't copy it.
- Body is metres, Y-up, +Z facing front, feet at y=0.
- Keep the evidence wording honest (see README "Content and evidence"). Studies are sources, textbooks (`book: true`) are only further reading. In `Mobility` exercises, `primary` means stretched, not trained.
- Keep the BodyParts3D CC BY-SA attribution in the credits.

## Checking work
Run `npm run typecheck` and `npm run verify`. After changes that touch `app/`, also run `dotnet build BodyMap.slnx`.

Checking on screen is allowed, but long GPU-heavy runs have put this PC to sleep: one window at a time, short runs, watch the load with `nvidia-smi`, stop when it stays high, and close what you opened. Say plainly what was not checked on screen.

## Git and publishing
- `main` is the default branch: GitHub shows it and counts activity only from it. Work left on another branch looks as if it was never pushed.
- When work is finished and pushed to a branch, also fast-forward `main` to it and push `main`. If a fast-forward is not possible, ask before merging.
- Say which branch was pushed.
