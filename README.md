# Fascia body map

An interactive 3D anatomy atlas of the body's fascial chains, after Thomas Myers' *Anatomy Trains* model. It runs as a Windows desktop app (.NET MAUI), a Blazor web app and a plain static site. All three show the same three.js page from `src/`.

- **Fascia connection map:** the figure opens with all 11 myofascial lines drawn over the muscles, each in its own colour, dashes and marks, with a mark at every station. The lines that can be seen from where you look are named beside the figure; point at a name and the others step back. **Lines** at the right of the figure hides it, and brings it back from any muscle, nerve or movement.
- **Fascial lines:** select one line and see it run through its muscles, with stations, how well studies support it and a play-through.
- **Muscles:** browse, isolate or centre any of 207 muscles. **How to train it** (**About it** where nothing trains it) opens a guide with attachments, nerve, actions, training, stretching and fascial neighbours.
- **Nerves:** 54 nerves, plexuses and parts of the cord, drawn through the muscles and fascia they belong to. From a nerve you see its muscles, its way to the spinal cord and the fascial lines of those muscles; from a muscle, a line or a movement you see its nerves, lit together on the figure, each only as far as it leads to those muscles. **Show the whole network** under Nerves shows all of them from head to foot; choose a muscle there, and its way to the spinal cord lights up. The courses are schematic: the model has no nerves.
- **One search for everything:** the box at the top (`/`) finds movements, muscles, nerves (also by root level, such as “C6”), fascial lines, fascia and the stations of the lines, and bones. Results are grouped by kind, best match first; choosing one opens it and shows it on the figure.
- **Movements:** 113 exercises and stretches in one place. Pick one from the list, which folds by kind of movement, or search for “chest press” or “straighten arm”: its page says how to do it and which muscles work, and lights them up on the figure. Sections under that open to show which joints move, where its muscles sit on a fascial line, which of them touch and share a bone, their nerves and the related studies. Step along the line on the figure, or open any muscle to see the layers around it. Every line lists what loads it, what lengthens it and what research shows.
- **My session:** put movements together and see which muscles and lines the atlas lists for them, which movement patterns are missing and what would add the most. It counts lists; it does not measure volume or effort. A session opened from a link shows its set on the figure at once. Tap a line to draw it over the set on the figure. The set stays in the browser, unless you share it with **Copy link**.
- **Learn:** tour a line station by station, with the muscles there, exercises for them and how sure the evidence is, or take a short quiz on the figure.
- **Layers:** lines, nerves, fascia, bones and muscles, each switched on and off with one word at the right of the figure; a phone has [its own layers card](#phones-and-tablets).
- **Dissection:** peel the muscles off in four layers (L1 superficial → L4 deepest → bones), and morph between male and female forms.

![Opening view of the first version](docs/screenshots/opening-v2.png)

*Screenshot of the first version. The page looks different now: the figure fills it, and the facts stand beside it.*

## Getting around

| | Mouse | Touch and pen | Keys |
|---|---|---|---|
| Rotate | drag | one finger or the pen | arrow keys |
| Move | right-drag or Shift + drag | two fingers, or the pen with its side button held | Shift + arrows |
| Zoom | scroll, to the pointer; `+` and `−` at the figure | pinch, to the point between the fingers; `+` and `−` at the figure; tap twice, hold and drag | `+` `-` |
| Go to a part | double-click it | double-tap it | body map |
| Whole body | double-click beside it | double-tap beside it | `0` or Home |
| Previous view | “Previous” in the key | “Previous” in the key | Backspace |
| What you looked at before | Back and Forward at the top, side buttons | Back and Forward at the top; on a phone the pill above the card, or Back of the phone | Alt + `←` `→` |
| Front, behind, left, right, three-quarter | words under the feet | words under the feet; on a phone “Front” and “Back” | `1` to `5` |
| Show or hide a layer | its name at the right of the figure | its name, after “Layers”; on a phone the round button above the card | |
| Peel layers | “Deeper” at the right of the figure | “Layers”, then “Deeper”; on a phone “Depth” in the layers card | `[` `]` |

The figure turns around whatever is in the middle of the view. The small body map flies to a region, and `?` opens this list in the app; on a phone Help is in the layers card. **Colours now** at the top of the key says what the colours of the figure mean at the moment; on a tablet the same words stand on the figure while a part is selected. **Smooth** (“Motion” in the key, under “More settings”) decides whether the view glides or jumps to a place. It starts off when the system asks for less motion, which Windows also does when its animation effects are off.

**Back and Forward** go through the muscles, nerves, movements, lines, tour stations and the session you opened. Back returns to the list you came from, as far down as it was. **☆ Favourite** on a muscle or movement keeps it in the browser; an empty search box lists favourites and recent views. **Links:** the address names what is shown, for example `#muscle=soleus&side=L`, `#movement=bench-press`, `#line=SBL`, `#nerve=radial` or `#session`, so a bookmark or a reload opens it again. `#session` alone opens the reader’s own set; **Copy link** in My session makes a link that carries your movements (`#session=back-squat,deadlift`). Opening one never overwrites a saved set: the reader chooses to add, replace or ignore.

## Quick start

You need Node.js for every version, and the .NET 10 SDK for the two .NET apps. Run `npm install` once first.

| Version | Command | Notes |
|---|---|---|
| Static site | `npm run dev` | builds `dist/` and serves http://localhost:8765 |
| Web app | `dotnet run --project app/BodyMap.Web` | http://localhost:5080 |
| Desktop app | `dotnet run --project app/BodyMap.Maui -f net10.0-windows10.0.19041.0` | needs `dotnet workload install maui-windows` |
| Android and iOS app | see [Phones and tablets](#phones-and-tablets) | runs in an Android 14 emulator; not yet tried on a phone |

The .NET builds bundle `src/` themselves, so there is no separate npm step after `npm install`. Serve the static site over HTTP: opened with `file://`, it cannot load the model.

To publish:

```bash
dotnet publish app/BodyMap.Web -c Release -o out/web
dotnet publish app/BodyMap.Maui -c Release -f net10.0-windows10.0.19041.0 -r win-x64 -o out/desktop
```

The desktop folder needs no .NET installation on the target PC, but it does need the WebView2 Runtime, which is part of Windows 11. It works offline. The folder is about 210 MB; keep it together, the `.exe` does not run alone.

- **Desktop app:** one window per user; starting it again brings the open window to the front. It remembers its size and position, and stops drawing while it is minimised or covered. If something fails, it says so in the window and in a log that stays on the PC: `%LocalAppData%\BodyMap\bodymap.log`.
- **Web app:** `/health` answers a load balancer. Behind a proxy that ends HTTPS, switch on `ForwardedHeaders` in `appsettings.json`.

### Phones and tablets

On a phone the atlas has its own face: a plaster-white body on a light ground with nothing lit at rest, and one card at the bottom. The card holds **Muscles**, **Fascia**, **Nerves** and search. Tap a muscle to light it in blue and read what it connects to; Fascia shows the 11 lines and the stops of each; Nerves turns the body to glass and lights one nerve; search lights every match while you type. The round button above the card opens the layers: add the other two layers in black, peel by depth, choose male or female, and reach Movements, My session, Learn, Help and About. One finger turns the body all the way round, “Front | Back” turns it the short way, and the pill beside it (or Back of the phone) goes one step back. On a phone on its side the card stands at the right. Tablet and desktop keep the full page. The code is `src/phone/`, the look `src/styles/phone*.css`.

The phone view has no separate Bones and Fascia switches, body map, Previous view, zoom buttons or motion switch (it follows the phone’s reduced-motion setting), and leaves out the lower-back fascia sheet, which hid the muscles under it.

The page follows the text size of an Android phone up to 200 %: on a tablet the search and the places take a second row, buttons grow with their words, and the row of views scrolls. `src/ui/layout.ts` measures the size, because Android enlarges the text without changing any width that CSS could ask for.

The desktop project also has Android and iOS targets. They are off by default, so that the desktop app builds without their workloads; `-p:BodyMapMobile=android` or `=ios` switches to one of them. A signed Android package has been built on Windows; it has been tried in an Android 14 emulator (loading, tapping, search, back, turning the figure, landscape), not yet on a phone. The iOS target has only been type-checked.

**Android**, on Windows. The first build downloads the AndroidX packages from NuGet. It also needs the Android SDK (platform 36) and a JDK 21, which Visual Studio installs with its MAUI option.

```bash
dotnet workload install maui-android      # once, in a terminal run as administrator

# build, install and start on a phone with USB debugging, or on a running emulator
dotnet build app/BodyMap.Maui -f net10.0-android -p:BodyMapMobile=android -t:Run

# a package to hand out, and installing it (adb is in platform-tools of the Android SDK)
dotnet publish app/BodyMap.Maui -c Release -f net10.0-android -p:BodyMapMobile=android -o out/android
adb install -r out/android/io.github.miladild.bodymap-Signed.apk
```

If the build does not find the SDK or the JDK, add `-p:AndroidSdkDirectory="C:\Program Files (x86)\Android\android-sdk" -p:JavaSdkDirectory="C:\Program Files\Android\openjdk\jdk-21.0.8"`. The package is signed with a debug key; the Play Store needs your own (`-p:AndroidKeyStore=true`, `AndroidSigningKeyStore`, `AndroidSigningKeyAlias`, `AndroidSigningKeyPass`, `AndroidSigningStorePass`).

**iOS** can only be linked, signed and started with a Mac that has Xcode; run this there, after `npm install`:

```bash
sudo dotnet workload install maui-ios
dotnet build app/BodyMap.Maui -f net10.0-ios -p:BodyMapMobile=ios -t:Run      # simulator
dotnet build app/BodyMap.Maui -f net10.0-ios -p:BodyMapMobile=ios -t:Run -r ios-arm64 -p:CodesignKey="Apple Development: …"      # iPhone or iPad
```

They need Android 7 with Android System WebView 111 or later, or iOS 16.2. The page stays clear of the system bars, stops drawing while the app is in the background, and opens web links in the browser. Android's back button closes a dialog or goes back through what you looked at; with nothing left, it sends the app to the background.

In Visual Studio, set the environment variable `BodyMapMobile=true` before starting it to get the desktop, Android and iOS targets together; this needs all three workloads. After switching between targets, the next build has to restore again, so don't use `--no-restore`.

| Script | What it does |
|---|---|
| `npm run build` | Type-checks, then writes `dist/` and the assets of the .NET apps |
| `npm run watch` | Rebuilds on every save, unminified, with source maps |
| `npm run typecheck` | Type check only |
| `npm run verify` | Checks data, shaders, drawing, navigation and app state in Node, without a browser or a GPU |
| `npm run serve` | Serves `dist/` on port 8765, no caching |

## Layout

```
src/                 the app (TypeScript, edit here)
  index.html         page shell, markup of all places, credits: the single source for all three versions
  styles/            the CSS, one file per area of the page; index.html lists the files and the build puts them into its one style block
  state.ts           the shape of what the app holds
  ui/                the page around the figure: names with leader lines, facts, places, key and views, loading, layouts, help
  main.ts            holds the state and what the figure does with it (lines, peel, nerves), and wires the parts together
  figure/            where the camera is put, the pointer on the figure, what is named beside it
  dom.ts             small element, button, lookup and source-link helpers shared by the panels
  viewer.ts          renderer, camera, on-demand frame loop
  materials.ts       shaders: muscle, tendon, fascia and bone, soft light on tissue, ghost, fascial lines
  mesh/              loads and decodes the mesh packs in Web Workers
  mesh/detail/       makes what is drawn from them: fibre course, tendons, evened edges, soft shadows, rounder outlines
  render/            studio light, tissue pattern, frame pacing, what each pass draws, resolution on slow GPUs, hover, part states, muscle names
  phone/             the phone view: the card, one mode each for muscles, fascia, nerves and search, its camera and its look
  nav/               camera movement, fingers and pens, body map, view history, keys
  train/             list of movements, muscle guide, highlight on the figure
  muscle/            muscle card: layers over and under, attachments, neighbours, best view; muscle rows and the list of the Muscles tab
  nerve/             Nerves tab, the nerves shown in other panels, which nerve supplies which muscle with sources, and the drawn courses (`courses-*.json`, generated)
  search/            the search box at the top: finds every kind of thing by name and opens it
  movement/          page of a movement: how to do it, which muscles work, which of them touch, and what they do along the lines; comparing two, search suggestions
  session/           My session: what a set of movements covers
  history/           Back and Forward, favourites, recent views, links
  learn/             Learn tab: tour of a line, quiz
  info/              muscle, exercise and training texts with their sources
  content.json       the 11 fascial lines: stations, text, evidence
  lines3d.json       3D routes and station anchors for each line (generated)
app/
  BodyMap.Shared/    Razor class library: the page as one component, assets generated at build time
  BodyMap.Maui/      desktop app (Windows; Mac Catalyst when built on a Mac), opt-in Android and iOS targets
  BodyMap.Web/       Blazor web app, static server rendering only
assets/fonts/        fonts for the .NET apps, with their licences
tools/               build, mesh packing, checks
dist/                built static site (index.html, app.js, muscles/bones.json)
pipeline/            Python asset pipeline that produced dist/*.json and src/lines3d.json; Node scripts for the nerve courses
legacy-2d/           the first, 2D SVG version (single file)
```

## How the figure is drawn

The shapes of the muscles and bones are those of BodyParts3D, apart from the phone view’s underlay and four simple bodies made for this atlas (lower-back fascia, plantar fascia, sacrotuberous ligament, patellar tendon). What makes them look like tissue is computed, not scanned or photographed:

- **Fibre course** (`src/mesh/detail/fibres.ts`): estimated per muscle from its shape and from the bones it is attached to. The trunk wall, the scalp and its muscles and the ring muscles follow fixed directions instead. It gives the general direction, not pennation or single fascicles; the strands themselves are a pattern in three sizes, laid along that direction by the shader.
- **Tendons**: a muscle turns pale where it narrows to a cord, near its attachments, along the flat edge that is fixed to a bone, and where it runs into a tendon or sheet of the model. The model does not say where flesh ends, so the long muscles of the forearm and leg are given a height below which they are only tendon (`CORD` in `src/mesh/detail/index.ts`); the fan of palmaris longus in the palm is therefore drawn as the sheet it is. These places are estimates from general anatomy knowledge, and so are the frayed edges of the lower-back and plantar fascia.
- **Fascia** has its own look: pearly white, cooler than bone and tendon. The lower-back fascia shows two layers of fibres that cross, with the muscle faintly visible through it. The pattern is made up; that the layers cross is general anatomy knowledge.
- **Edges of three sheets** (`src/mesh/detail/drape.ts`): the lower-back fascia is a made-up sheet that hung up to 2 cm above the muscles at its edge, and in places the pelvis came through it. The scalp sheet of the scan is torn along the forehead, the sides and the back of the head and split in the middle. The plantar fascia was a flat strip wider than the foot. They are drawn laid onto the muscles next to them, closed in the middle, and fitted between the heel and the ball of the foot.
- **Edges of flat muscles** (`src/mesh/detail/rims.ts`): the thinned-out triangles leave them jagged, so they are evened out along themselves, by at most 5 mm. The thin tendons of the hand and foot, torn and kinked for the same reason, are smoothed by at most 0.9 mm (`THIN` in `src/mesh/detail/index.ts`). Everything else keeps the shape of the model.
- **Nerves** (`src/nerve/`) are the one structure the model lacks and the atlas adds. Their courses are **schematic**: the scripts in `pipeline/` place them by landmarks on the bones and muscles, such as the groove behind the inner elbow or the notch of the shoulder blade, and keep them out of the bones. They are drawn much thicker than real nerves and in a stronger yellow, are the same on both sides, and leave out variants and most small branches. A trunk is drawn thicker than a branch to a muscle, and on a small figure all of them get finer. The violet dot at the end of a branch marks where it enters its muscle; it is a mark, not a structure. What is lit on the way to the spinal cord, in gold dashes, follows the drawn courses: in a plexus that is every root that runs into the part the nerve leaves, which can be more or fewer roots than the levels listed for the muscle. Where a bone or a solid muscle covers a nerve, a faint trace shows through. To keep nerves inside the body, the scripts measure against a cover laid over the muscles and bones (`pipeline/nerve-cover.mjs`); it is only a yardstick and is neither stored nor drawn.
- **Fascial lines** (`src/render/line-map.ts`, `src/lines3d.json`) are routes of the Anatomy Trains model laid over the muscle surfaces and simplified; they are not structures of the scan. They are drawn thicker than any real band, never thinner than about two pixels, with a dark edge and slightly in front of the muscles, so that they stay visible; where a muscle covers one it turns faint. Each has its own colour, and dashes and marks that tell it apart without the colour (`npm run verify` compares them): no gaps for the superficial lines, short dashes for the deep ones, long dashes for the Spiral Line, dash and dot for the two Functional Lines, thinner lines in the arms. The marks are the stations. While the map or the whole nerve network is shown, muscles and bones are drawn darker and duller than they are otherwise.
- **Bones**: the fine grain, the small openings and the darker tone in hollows are a pattern, not the surface of the scanned bone.
- **Colours and wetness** are painted by the shaders.
- **Soft shadows**: every vertex stores which directions around it are open, so no shadow map is drawn. A deep muscle is shaded as it looks once the layers over it are peeled off. The scalp is lit as fully open, so that tears left in its sheets do not look like black holes.
- **Shade in narrow places** (`src/render/contact.ts`): before each frame the solid parts are drawn once more at half the resolution, and from their depth comes the fine shade where two muscles meet or a jaw covers the neck. The same depth tells which points are covered by something nearer, and their costly shading is skipped. Phones, small computers and a GPU that cannot keep up leave it out.
- **Layers that come and go** dissolve pixel by pixel for a fifth of a second. That is an effect on the screen and says nothing about the tissue.
- **Rounder outlines**: extra triangles on curved edges, used only for parts that are close to the camera. Phones and small computers leave them out.

- **On a phone** (`src/phone/`) the body is shaded as white plaster instead. Behind the muscles lies one extra shell (`dist/underlay.json`) that closes the gaps between them; it shows no structure of its own.

The packs, and everything measured on them (lines, layers, attachments), do not change: `mesh/detail` only makes a copy to draw.

## Performance

| | First version | Now |
|---|---|---|
| Frames started per display refresh while the camera moves | doubled every refresh | at most 1 |
| Frame rate | uncapped | about 60 while moving, 30 for the flowing lines, 0 at rest |
| Triangles per frame, whole figure with a line | 2.44M | 1.50M, and the solid parts once more for the shade in narrow places |
| Triangles per frame, zoomed to the knee with a line | 2.43M | less than 0.90M |
| Triangles per hover check, average | 749k | 16k |
| Main thread blocked while decoding the model (Node) | about 530 ms | 1–3 ms |
| Mesh download, web app with brotli | 7.7 MB as first converted, with a skin | 3.6 MB |

These numbers come from running the code in Node. On a laptop with an RTX 4090 (1486 × 914 window at 125 %), turning the figure ran at a steady 60 frames a second, with the GPU at 17 to 32 W and at most 37 % busy at a low clock speed. The page was ready after about 1.0 s, and after about 1.6 s the first time after the browser was started. Browser extensions that run on every page can add up to half a second.

## Mesh data format

`dist/{muscles,bones}.json` are gzip-compressed, base64-wrapped packs of quantized geometry: positions uint16 quantized to each part's bounding box, uint16/uint32 indices, and per-part metadata (name, side, group, layer, kind, principal axis). About 749k triangles in total.

The .NET apps serve the same data as `.bin` packs, written by `tools/pack-bin.mjs` during the build. They store each vertex as a small difference from its neighbours and order the triangles for the GPU's vertex cache. `src/mesh/unpack.ts` describes the format.

## Rebuilding the meshes (only needed to change the anatomy)

You don't need this to work on the app. To change decimation, the female warp or line routes:

1. `pip install trimesh fast-simplification numpy scipy`.
2. Clone the STL mirror into `pipeline/raw/bp3d/`:
   `git clone --depth 1 https://github.com/Kevin-Mattheus-Moerman/BodyParts3D pipeline/raw/bp3d/BodyParts3D`
   and put the FMA id → name list at `pipeline/raw/stl_names.txt` (a copy is in `pipeline/` if present).
3. From `pipeline/`, the rough order was: `classify.py` (pick parts) → `step_a.py` (load, weld, decimate, cache) → `step_b.py` → `build.py` (axes, groups) → `build2.py` (procedural fascia sheets, female warp; it reads the scanned skin, cleaned by `skinvis.py` and `skinclean.py`, to shape the female form, but no skin is written) → `out.py` (line routes → `src/lines3d.json`, and `dist/*.json` through `pack.py`).
4. Run `node src/nav/make-regions.mjs` to redraw the body map outlines.
5. Run `node pipeline/nerves_upper.mjs` and `node pipeline/nerves_lower.mjs` to place the nerves on the new shapes, then `npm run verify`.

These scripts were written during an iterative build, not as a polished tool: expect to read them before re-running them. `shots.py` and `inter.py` are Playwright screenshot/interaction checks against the local server.

## Known limitations

- Tried on screen only on one Windows 11 PC, with a mouse, in Edge and in the desktop app. Touch, pen and trackpad gestures were checked with simulated input in Edge, not with a real finger, pen or trackpad. Screen readers, other browsers and slower graphics cards have not been tried.
- The Android app has been tried in an emulator only, and the iOS app has not been built; see [Phones and tablets](#phones-and-tablets).
- The female form is the male dataset smoothly reshaped, not separate female anatomy.
- Line routes are approximate surface paths over the muscles, not dissection-exact.
- Nerve courses are schematic, not traced from a body.
- The figure has no skin, eyes, ears or lips, so the eye sockets are empty. Platysma is not in the model either.
- .NET MAUI has no Linux desktop version; use the web app there.

## Content and evidence

The myofascial lines follow the Anatomy Trains model. This is a model, not settled anatomy: Wilke et al. (2016) found strong dissection evidence for the Superficial Back, Back Functional and Front Functional lines, partial evidence for the Spiral and Lateral lines, none for the Superficial Front Line, and did not assess the rest. Educational only, not medical advice.

- Anatomy Trains: https://www.anatomytrains.com/
- Wilke J, Krause F, Vogt L, Banzer W. What is evidence-based about myofascial chains: a systematic review. *Arch Phys Med Rehabil* 2016;97(3):454–461. https://pubmed.ncbi.nlm.nih.gov/26281953/

The muscle and training texts cite 169 studies and reviews and 24 StatPearls chapters, all listed in `src/info/sources.json`; the Train tab lists those cited by the muscle, line and exercise texts. 104 of the 118 muscle texts cite at least one study, and 26 cite a StatPearls chapter; for attachments and nerves not covered by a cited source, the texts follow general anatomy knowledge. 90 of the 113 exercises name studies of their own, chosen from their abstracts: they bear on the main muscles listed or on the movement, not on every muscle, step or line, and several are indirect: a slightly different form of the movement, a maximal or still hold, patients rather than healthy people, a computer model or cadavers, trunk muscles only, or range of motion for stretches. The app shows the title of each study beside the exercise and, where the title does not tell, what was tested. Where an exercise names the working part of a muscle, the app says which parts a cited study measured (16 of the 28 such exercises have at least one); the other parts are general anatomy knowledge. The other 23 exercises follow general training knowledge, as do the secondary muscles; which lines an exercise runs along is this atlas’s own judgement. Where each muscle of the model starts and ends (`src/muscle/attachments.json`) is general anatomy knowledge too, checked for its distance to the bones of the model. Which muscle lies over, under or against which is measured on the model, with a short hand-made list of corrections in `src/muscle/anatomy.ts`. The four textbooks were not consulted, so they appear as further reading, not as sources.

Which nerve supplies which muscle (`src/nerve/nerves-*.json`) comes with its own list of about 210 PubMed records, shown with each nerve. Most were read as abstracts only, and for the upper half of the body the StatPearls chapters could not be opened in full, so a cited chapter does not always state the exact detail; those root levels follow common charts. Root levels differ between charts and between people; where sources disagree, the text says that it varies. Deep back muscles have a nerve at every level; the levels shown follow the attachments and are approximate. Some fascia and tendons are listed as “feeling only”; for a few parts, such as the iliotibial tract and the linea alba, no source that was read names a nerve, and the atlas lists none. That a movement or a line lists a nerve says which muscles it supplies, not how active it is.

## Licences

- **App code** (`src/`, `app/`, `tools/`, `pipeline/`): [MIT](LICENSE). The mesh data is not MIT; see [LICENSE-MESH-DATA.md](LICENSE-MESH-DATA.md).
- **Mesh data** (`dist/*.json`, `src/lines3d.json`, `src/nav/region-data.ts`, `src/nerve/courses-*.json`, the `.bin` packs, and anything else derived from it): BodyParts3D, © Database Center for Life Science, licensed [CC BY-SA 2.1 JP](https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en). Derived model files are shared under the same licence, and the attribution must be kept.
  Source: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html, via the STL mirror https://github.com/Kevin-Mattheus-Moerman/BodyParts3D
- **three.js**: MIT.
- **Fonts** (`assets/fonts/`): SIL Open Font License 1.1, see the `OFL-*.txt` files there.
