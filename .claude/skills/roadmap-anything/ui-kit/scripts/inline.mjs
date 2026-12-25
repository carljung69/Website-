// Turn one built page into a single self-contained HTML file: stylesheets, module scripts and
// fonts inlined. Only the latin subset of the faces the page's theme uses is kept (the rest is
// dropped from the CSS; other scripts fall back to system fonts), so the file stays small. Usage: node scripts/inline.mjs dist/roadmap/index.html out.html
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'rolldown';

export async function inlinePage(dist, src, out) {
  const file = (href) => join(dist, href.replace(/^\//, ''));

  let html = readFileSync(src, 'utf8');
  // The faces each preset reads (tokens.css); a data-rm-font override swaps the sans and display.
  const root = html.match(/<html[^>]*>/)?.[0] ?? '';
  const attr = (n) => root.match(new RegExp(`data-rm-${n}="([^"]*)"`))?.[1];
  const preset = attr('theme') ?? 'board';
  const faces = {
    precision: ['geist', 'geist-mono'],
    board: ['inter', 'jetbrains-mono'],
    community: ['inter', 'fraunces', 'jetbrains-mono'],
    playful: ['nunito', 'bricolage-grotesque', 'jetbrains-mono'],
  }[preset] ?? ['inter', 'jetbrains-mono'];
  const font = attr('font');
  const used = new Set(
    font
      ? [
          { inter: 'inter', nunito: 'nunito', mono: 'jetbrains-mono' }[font],
          faces.find((f) => /mono/.test(f)),
        ]
      : faces,
  );
  const faceOf = (file) => file.match(/([a-z-]+?)-latin-wght/)?.[1].replace(/^.*\//, '');
  const fonts = (css) =>
    css.replace(/\/\*[^*]*\*\/\s*@font-face\s*{[^}]*}|@font-face\s*{[^}]*}/g, (block) => {
      const m = block.match(/url\(([^)]+\.woff2)\)/);
      if (!m) return block;
      const name = m[1].replace(/["']/g, '');
      if (!/-latin-wght/.test(name) || !used.has(faceOf(name.split('/').pop()))) return '';
      const data = readFileSync(file(name)).toString('base64');
      return block.replace(/src:[^;]*;/, `src:url(data:font/woff2;base64,${data}) format("woff2");`);
    });

  html = html.replace(
    /<link rel="stylesheet" href="([^"]+)"\s*\/?>/g,
    (_, href) => `<style>${fonts(readFileSync(file(href), 'utf8'))}</style>`,
  );
  html = html.replace(/<style>([\s\S]*?)<\/style>/g, (m, css) =>
    css.includes('@font-face') ? `<style>${fonts(css)}</style>` : m,
  );
  // All module scripts become one bundle at the end of the body. Module scripts run once per URL,
  // after parsing, in document order; the bundle imports them in that order, each URL once.
  // (Astro repeats a component's script tag inside every <template> that renders the component.)
  const modules = [];
  const inlined = new Set();
  html = html.replace(/<script type="module"(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g, (_, href, code) => {
    if (href) {
      if (!modules.includes(file(href))) modules.push(file(href));
    } else if (!inlined.has(code)) {
      inlined.add(code);
      const tmp = join(dist, '_astro', `inline-${modules.length}.mjs`);
      writeFileSync(tmp, code.replace(/(["'])\/_astro\//g, '$1./'));
      modules.push(tmp);
    }
    return '';
  });
  if (modules.length) {
    const entry = join(dist, '_astro', 'page-entry.mjs');
    writeFileSync(entry, modules.map((m) => `import './${relative(dirname(entry), m)}';`).join('\n'));
    const res = await build({
      input: entry,
      write: false,
      logLevel: 'silent',
      output: { format: 'esm', minify: true },
    });
    const js = res.output[0].code.replace(/<\/script/g, '<\\/script');
    html = html.replace('</body>', () => `<script type="module">${js}</script></body>`);
  }
  const left = html.match(/(?:href|src)="\/_astro\/[^"]+"/g);
  if (left) throw new Error(`not inlined: ${left.join(', ')}`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  console.log(`${out}: ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [src, out] = process.argv.slice(2);
  if (!src || !out) {
    console.error('usage: inline.mjs <dist page> <out file>');
    process.exit(1);
  }
  await inlinePage('dist', src, out);
}
