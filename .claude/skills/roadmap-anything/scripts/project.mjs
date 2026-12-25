// Bundle the UI kit so generated sites can build without a registry release.
// Used by `roadmap.mjs project`; the folders are checked and planned before this runs.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';

export const HOSTING = ['github-pages', 'netlify', 'vercel', 'none'];

/** A folder name as a URL segment: lowercase letters, digits and '-'. */
export const slugOf = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '');

const readJSON = (f) => JSON.parse(readFileSync(f, 'utf8'));
const writeJSON = (f, d) => writeFileSync(f, JSON.stringify(d, null, 2) + '\n');

/**
 * Create or update the project at `dir`. `folders` are roadmap folders (roadmap.json, maybe
 * brief.json), added or replaced under roadmaps/<slug>/; roadmaps already there stay. `kit` is the
 * dependency spec for roadmap-ui-kit: default "local" packs this
 * kit into vendor/. Files the person added (src/pages/, their own notes) are never touched.
 */
export function createProject({ dir, folders = [], hosting = 'github-pages', kit, kitDir }) {
  const kitPkg = readJSON(join(kitDir, 'package.json'));
  mkdirSync(dir, { recursive: true });
  const spec = kitDependency(dir, kitDir, kit ?? 'local');

  const pkgFile = join(dir, 'package.json');
  const pkg = existsSync(pkgFile)
    ? readJSON(pkgFile)
    : { name: slugOf(basename(dir)) || 'roadmaps', private: true, type: 'module' };
  pkg.scripts = {
    dev: 'astro dev',
    check: 'roadmap-kit check',
    build: 'astro build',
    preview: 'astro preview',
    ...pkg.scripts,
  };
  pkg.dependencies = { ...pkg.dependencies, astro: kitPkg.peerDependencies.astro, 'roadmap-ui-kit': spec };
  writeJSON(pkgFile, pkg);

  const write = (rel, text, { replace = false } = {}) => {
    const p = join(dir, rel);
    if (!replace && existsSync(p)) return;
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, text);
  };
  write('astro.config.mjs', ASTRO_CONFIG);
  write('.gitignore', 'node_modules/\ndist/\n.astro/\n.DS_Store\n');
  write('src/pages/.gitkeep', '');
  const hostFile = HOST_FILES[hosting];
  if (hostFile) write(...hostFile);

  for (const folder of folders) {
    const dest = join(dir, 'roadmaps', slugOf(basename(folder)));
    mkdirSync(dest, { recursive: true });
    for (const name of ['roadmap', 'brief']) {
      const src = join(folder, `${name}.json`);
      if (!existsSync(src)) {
        // Drop only a previously exported optional brief. Leave other files in the folder alone.
        if (name === 'brief') rmSync(join(dest, 'brief.json'), { force: true });
        continue;
      }
      const { $schema: _old, ...data } = readJSON(src);
      writeJSON(join(dest, `${name}.json`), {
        $schema: `../../node_modules/roadmap-ui-kit/schema/${name}.schema.json`,
        ...data,
      });
    }
  }
  const roadmaps = readdirSync(join(dir, 'roadmaps'), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
  write('README.md', readme(basename(dir), roadmaps, hosting, spec), { replace: true });
  return { roadmaps, spec, version: kitPkg.version };
}

/** Resolve "local" to a packed copy in vendor/, and drop packed copies no longer used. */
function kitDependency(dir, kitDir, spec) {
  const vendor = join(dir, 'vendor');
  let keep = null;
  if (spec === 'local') {
    mkdirSync(vendor, { recursive: true });
    const r = spawnSync('npm', ['pack', '--silent', '--pack-destination', vendor], {
      cwd: kitDir,
      encoding: 'utf8',
    });
    if (r.status !== 0) throw new Error(`npm pack of the ui-kit failed\n${r.stderr}`);
    keep = r.stdout.trim().split('\n').pop();
    spec = `file:vendor/${keep}`;
  }
  if (existsSync(vendor)) {
    for (const f of readdirSync(vendor))
      if (/^roadmap-ui-kit-.*\.tgz$/.test(f) && f !== keep) rmSync(join(vendor, f));
    if (!readdirSync(vendor).length) rmSync(vendor, { recursive: true });
  }
  return spec;
}

const ASTRO_CONFIG = `import { defineConfig } from 'astro/config';
import roadmapKit from 'roadmap-ui-kit';

// roadmapKit() turns every roadmaps/<name>/roadmap.json into a page, after checking it.
// BASE_PATH is set by the GitHub Pages workflow (the site lives at /<repository>/ there).
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  integrations: [roadmapKit()],
});
`;

const HOST_FILES = {
  'github-pages': [
    '.github/workflows/deploy.yml',
    `# Builds the site and publishes it to GitHub Pages on every push to main.
# In the repository settings, set Pages > Source to "GitHub Actions".
name: Deploy to GitHub Pages
on:
  push:
    branches: [main]
  workflow_dispatch:
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: withastro/action@v6
        env:
          BASE_PATH: /\${{ github.event.repository.name }}/
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: \${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v5
`,
  ],
  netlify: ['netlify.toml', '[build]\n  command = "npm run build"\n  publish = "dist"\n'],
  vercel: [
    'vercel.json',
    JSON.stringify({ buildCommand: 'npm run build', outputDirectory: 'dist', framework: 'astro' }, null, 2) +
      '\n',
  ],
};

const HOSTING_HOWTO = {
  'github-pages':
    'Push to `main` on GitHub. In the repository settings, set Pages > Source to "GitHub Actions". `.github/workflows/deploy.yml` builds and publishes the site.',
  netlify: 'Connect the repository in Netlify. `netlify.toml` has the build settings.',
  vercel: 'Import the repository in Vercel. `vercel.json` has the build settings.',
  none: 'Run `npm run build` and serve `dist/` with any static host.',
};

function readme(name, roadmaps, hosting, spec) {
  const vendored = spec.startsWith('file:');
  const one = roadmaps.length === 1;
  return `# ${name}

${one ? 'A learning roadmap' : `${roadmaps.length} learning roadmaps`}, built with [roadmap-ui-kit](${vendored ? spec.replace('file:', './') : 'https://www.npmjs.com/package/roadmap-ui-kit'}).
This file is rewritten when the roadmap skill updates the project; keep your own notes in another file.

## Run it

\`\`\`
npm install
npm run dev        # http://localhost:4321
npm run build      # checks every roadmap, then builds the site into dist/
\`\`\`

## Roadmaps

${roadmaps.map((r) => `- \`roadmaps/${r}/\`: \`roadmap.json\` (the plan) and optional \`brief.json\``).join('\n')}

${one ? 'The roadmap is the start page.' : 'The start page lists them; each one is at `/<folder>/`.'}
Change a roadmap through the roadmap skill ("add a topic", "I only have 4 hours now").
If you edit the JSON by hand, run \`npm run check\`.

Progress is saved in your browser, per roadmap.

## Update the design and get new widgets

${
  vendored
    ? 'Keep `vendor/` with the project. To refresh the bundled kit, ask the roadmap skill to regenerate the project and run `npm install`.'
    : `Run \`npm update roadmap-ui-kit\` for the newest version within \`${spec}\`, or \`npm install roadmap-ui-kit@latest\` for a new minor (0.x) or major version.`
}

Every widget is yours to use in your own pages in \`src/pages/\`:

\`\`\`astro
---
import Base from 'roadmap-ui-kit/layouts/Base.astro';
import WeekRhythm from 'roadmap-ui-kit/widgets/WeekRhythm.astro';
---
<Base title="My week" description="My study week"><WeekRhythm week={{ mon: [{ lane: 'main', hours: 1, label: 'Grammar' }] }} /></Base>
\`\`\`

The widget catalogue, with props, is \`node_modules/roadmap-ui-kit/src/registry.ts\`.

## Hosting

${HOSTING_HOWTO[hosting]}
`;
}
