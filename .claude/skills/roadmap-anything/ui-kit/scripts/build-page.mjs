// Standalone pages build just the roadmap route. Keep each build separate from the kit's dist/
// and from concurrent exports. The public CLI passes a plan it has already checked and scheduled.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'astro';
import { inlinePage } from './inline.mjs';

const kit = fileURLToPath(new URL('../', import.meta.url));

export async function buildPage(file, out) {
  const dist = mkdtempSync(join(kit, '.page-'));
  const cwd = process.cwd();
  try {
    // Astro places prerender modules under cwd when the export directory is outside it.
    process.chdir(kit);
    await build({
      configFile: false,
      srcDir: './routes',
      outDir: dist,
      logLevel: 'error',
      vite: { resolve: { alias: { 'rm:roadmap': file } } },
      integrations: [
        {
          name: 'standalone-roadmap',
          hooks: {
            'astro:config:setup': ({ injectRoute }) =>
              injectRoute({ pattern: '/', entrypoint: join(kit, 'src/pages/roadmap/index.astro') }),
          },
        },
      ],
    });
    await inlinePage(dist, join(dist, 'index.html'), out);
  } finally {
    process.chdir(cwd);
    rmSync(dist, { recursive: true, force: true });
  }
}

// npm run build:page also accepts unplanned JSON at an arbitrary path. Preserve the input.
if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, out] = process.argv.slice(2);
  if (!file || !out) {
    console.error('usage: node scripts/build-page.mjs <roadmap.json> <out.html>');
    process.exit(1);
  }
  const tmp = mkdtempSync(join(kit, '.plan-'));
  try {
    const checked = join(tmp, 'roadmap.json');
    const brief = join(dirname(file), 'brief.json');
    const args = [join(kit, '../scripts/build_roadmap.py'), file, '--emit-json', checked, '--quiet'];
    if (existsSync(brief)) args.push('--brief', brief);
    execFileSync('python3', args, { stdio: 'inherit' });
    await buildPage(checked, resolve(out));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
