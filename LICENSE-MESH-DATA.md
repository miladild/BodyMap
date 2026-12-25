# Mesh data licence

The MIT licence in `LICENSE` covers the application code only. It does not cover the anatomical mesh data.

The mesh data, and anything derived from it (`dist/muscles.json`, `dist/bones.json`, `dist/skin.json`, converted copies of those packs, the routes in `src/lines3d.json`, and the body map outlines in `src/nav/region-data.ts`), comes from:

> BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution-Share Alike 2.1 Japan

- Licence: https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en
- Source: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- STL mirror used: https://github.com/Kevin-Mattheus-Moerman/BodyParts3D

Changes made: parts were selected, decimated, smoothed, quantized and reshaped for the female form, some fascia sheets were added, and the skin was closed and laid over the muscles. Derived mesh files are shared under the same licence, and this attribution must be kept.
