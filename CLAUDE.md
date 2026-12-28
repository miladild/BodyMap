# CLAUDE.md

Interactive 3D fascial-chain anatomy atlas (three.js r187, TypeScript, no UI framework), hosted three ways from the same `src/`: static site, .NET MAUI desktop app, Blazor web app. See README.md for an overview.

## Commands
- `npm install` once, then `npm run build` → type check, `dist/app.js` + `dist/index.html`, and the generated assets of `app/BodyMap.Shared`.
- `npm run typecheck`, `npm run verify` (all checks, a few seconds, no browser), `npm run watch` while editing.
- `dotnet build BodyMap.slnx` builds both .NET apps and re-bundles `src/` when it changed. It skips the type check. `global.json` pins the .NET 10 SDK; the desktop app needs the `maui-windows` workload.
- The page must be served over HTTP (it fetches its mesh packs): `npm run serve`, port 8765.

## Where things live
- Edit `src/`. Generated, never edit by hand: `dist/app.js`, `dist/index.html`, `app/BodyMap.Shared/{Generated,wwwroot/atlas}`, `src/nav/region-data.ts` (`src/nav/make-regions.mjs`), `dist/*.json` (`pipeline/pack.py`), `src/lines3d.json` (`pipeline/out.py`).
- `src/index.html` is the only source of markup, `src/styles/*.css` the only source of CSS. The `<style>` block of `index.html` holds nothing but `@import` lines that name those files in cascade order; `tools/page.mjs` puts them in, so every built page has one plain `<style>` block. The build extracts markup and CSS for the .NET apps: keep that block and the single `app.js` script tag. New colours go into `styles/tokens.css`, and `npm run verify` checks their contrast. In `app/`, `Atlas.razor` renders that markup once and never again, because `main.ts` owns the DOM after start.
- `src/main.ts` holds the state (`state.ts`) and what the figure does with it (lines, picking, camera moves, peel, nerves) and wires the modules below. `ui/` = the page around the figure, each file made with hooks to `main.ts`: `names.ts` (leader-line names), `facts.ts` (the selected part), `places.ts` and `lines.ts` (pages in the facts column), `view-controls.ts` and `caption.ts`, `layout.ts` (wide, middle, phone; its widths also stand in `styles/layout.css`), `help.ts`, `about.ts`, `welcome.ts`. `viewer.ts` = renderer, camera, frame loop; `materials.ts` = all custom shaders (via `onBeforeCompile`); `mesh/` = pack loading in workers; `mesh/detail/` = the geometry that is drawn (fibre course, tendon weight, evened edges of flat muscles, open directions for soft shadows, fine triangles), made from the packs in workers; `render/` = frame pacing, draw lists, resolution, `part-state.ts` (what the shaders read about every part: highlight, ghost, peel motion) and `muscle-labels.ts` (names on the figure); `muscle/` = muscle card, `list.ts` (Muscles tab) and `rows.ts` (sides, name search); `dom.ts` = the `h()` element helper all panels use; `nav/` = camera movement and body map; `train/` = Train tab and muscle guide. `nav/` and `train/` talk to the app only through `src/app-api.ts`.
- Texts: `src/content.json` (lines), `src/info/*.json` (muscles, exercises, line training, sources), shapes in `src/info/schema.ts`.

## Navigating the code
Use the graphify knowledge graph to find your way through the code base before reading or searching files at length. Pass this on to subagents.
- `graphify query "<question>"` for how something works, `graphify explain "<name>"` for one thing and its neighbours, `graphify path "<A>" "<B>"` for how two connect. `graphify-out/GRAPH_REPORT.md` gives the overview.
- The graph says where to look; confirm in the source before changing anything. It does not replace a plain text search for an exact string.
- After changing code, run `graphify update .` (code only, no model calls).
- `graphify-out/` is local and not committed. If `graphify-out/graph.json` is missing, build it with `/graphify`.

## Subagent models
Only visual agents (UI, graphics, design, on-screen review) run on Opus. Every other subagent (refactoring, code analysis, data, graph work, non-visual review) runs on Sonnet: pass the model when starting it.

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
