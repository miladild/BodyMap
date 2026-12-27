// The page as it is published: src/index.html with the files of src/styles/ written into its one <style> block.
// That block holds nothing but lines of the form  @import "styles/name.css";  and their order is the cascade.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const LF = text => text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

/** The names of the style files in the order in which src/index.html lists them. */
export function styleFiles(root) {
  const block = LF(readFileSync(join(root, 'src/index.html'), 'utf8')).match(/<style>\n([\s\S]*?)<\/style>/);
  if (!block) throw new Error('src/index.html: expected one <style> block without attributes');
  const names = block[1].split('\n').map(l => l.trim()).filter(Boolean).map(l => {
    const m = /^@import "styles\/([\w-]+\.css)";$/.exec(l);
    if (!m) throw new Error(`src/index.html: the <style> block may only hold @import "styles/name.css"; lines, found: ${l}`);
    return m[1];
  });
  const there = readdirSync(join(root, 'src/styles')).filter(f => f.endsWith('.css'));
  const twice = names.find((n, i) => names.indexOf(n) !== i), lost = names.find(n => !there.includes(n)), unused = there.find(f => !names.includes(f));
  if (twice) throw new Error(`src/index.html: styles/${twice} is imported twice`);
  if (lost) throw new Error(`src/index.html: styles/${lost} does not exist`);
  if (unused) throw new Error(`src/styles/${unused} is not imported in src/index.html`);
  return names;
}

/** All styles as one text, each file under a comment with its name. */
export function styles(root) {
  return styleFiles(root).map(name => {
    const css = LF(readFileSync(join(root, 'src/styles', name), 'utf8'));
    if (/<\/?style/i.test(css)) throw new Error(`src/styles/${name}: a style tag would end the block of the page`);
    if (/@import/i.test(css)) throw new Error(`src/styles/${name}: @import is not allowed here, list the file in src/index.html`);
    return `/* ==== src/styles/${name} ==== */\n${css.trim()}\n`;
  }).join('\n');
}

/** src/index.html with its styles in place. */
export function page(root) {
  if (!existsSync(join(root, 'src/styles'))) return LF(readFileSync(join(root, 'src/index.html'), 'utf8'));
  const css = styles(root);
  return LF(readFileSync(join(root, 'src/index.html'), 'utf8')).replace(/<style>\n[\s\S]*?<\/style>/, () => `<style>\n${css}</style>`);
}
