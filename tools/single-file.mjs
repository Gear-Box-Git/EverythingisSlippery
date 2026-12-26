/** Packs dist/ into one web page, dist/slippery.html, that can be opened or shared by itself. */
import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../dist/${path}`, import.meta.url), 'utf8');
let html = read('index.html');
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/, (_, f) => {
  const css = read(f).replace(/url\(["']?(?:\.\/|\.\.\/assets\/)?([^)"':]+\.woff2)["']?\)/g, (_m, font) => {
    const data = readFileSync(new URL(`../dist/assets/${font}`, import.meta.url)).toString('base64');
    return `url(data:font/woff2;base64,${data})`;
  });
  return `<style>${css}</style>`;
});
// A module in the head would start before the page exists once it is inline, so it goes last.
let script = '';
html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>/, (_, f) => {
  script = `<script type="module">${read(f).replace(/<\/script/g, '<\\/script')}</script>`;
  return '';
});
html = html.replace('</body>', () => `${script}\n</body>`);
writeFileSync(new URL('../dist/slippery.html', import.meta.url), html);
