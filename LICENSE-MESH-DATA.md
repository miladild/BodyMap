# Mesh data licence

The MIT licence in `LICENSE` covers the application code only. It does not cover the anatomical mesh data.

The mesh data, and anything derived from it (`dist/muscles.json`, `dist/bones.json`, converted copies of those packs, the routes in `src/lines3d.json`, the nerve courses in `src/nerve/courses-upper.json` and `src/nerve/courses-lower.json`, and the body map outlines in `src/nav/region-data.ts`), comes from:

> BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution-Share Alike 2.1 Japan

- Licence: https://creativecommons.org/licenses/by-sa/2.1/jp/deed.en
- Source: https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- STL mirror used: https://github.com/Kevin-Mattheus-Moerman/BodyParts3D

Changes made: parts were selected, decimated, smoothed, quantized and reshaped for the female form, and some fascia sheets were added. The nerve courses are not part of BodyParts3D: they were made for this atlas and placed by measuring on its meshes. Derived mesh files are shared under the same licence, and this attribution must be kept.
