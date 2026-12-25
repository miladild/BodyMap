// tools/build.mjs bundles the named file as a minified IIFE and hands it over as a string
declare module '*?worker' { const source: string; export default source; }
