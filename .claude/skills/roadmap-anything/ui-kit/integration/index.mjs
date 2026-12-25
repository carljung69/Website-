// The roadmap-ui-kit Astro integration.
//
//   // astro.config.mjs
//   import roadmapKit from 'roadmap-ui-kit';
//   export default defineConfig({ integrations: [roadmapKit()] });
//
// It finds every <dir>/<name>/roadmap.json (dir: 'roadmaps' by default), checks each one (and the
// brief.json next to it) against the schemas, and adds the pages: one roadmap at '/', or several at
// '/<name>/' with an index at '/'. A roadmap that fails the check stops `astro build`, and shows
// the errors in `astro dev`. Your own pages in src/pages/ win over the generated ones.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkRoadmap, missingMonths } from './check.mjs';

const VIRTUAL = 'virtual:roadmap-kit/roadmaps';
const RESOLVED = '\0' + VIRTUAL;

/** Read and check all roadmaps in a folder. Returns { roadmaps: {name: json}, errors: string[], files: string[] }. */
export function loadRoadmaps(dir) {
  const out = { roadmaps: {}, errors: [], warnings: [], files: [] };
  if (!existsSync(dir)) {
    out.errors.push(`no folder ${dir}: add ${dir}/<name>/roadmap.json`);
    return out;
  }
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && existsSync(join(dir, e.name, 'roadmap.json')))
    .map((e) => e.name)
    .sort();
  if (!names.length) out.errors.push(`no roadmaps in ${dir}: add ${dir}/<name>/roadmap.json`);
  for (const name of names) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) {
      out.errors.push(`${name}: folder names are used in URLs; use lowercase letters, digits and '-'`);
      continue;
    }
    const file = join(dir, name, 'roadmap.json'),
      bfile = join(dir, name, 'brief.json');
    out.files.push(file);
    let rm, brief;
    try {
      rm = JSON.parse(readFileSync(file, 'utf8'));
      if (existsSync(bfile)) {
        out.files.push(bfile);
        brief = JSON.parse(readFileSync(bfile, 'utf8'));
      }
    } catch (e) {
      out.errors.push(`${name}: ${e.message}`);
      continue;
    }
    const errs = checkRoadmap(rm, brief);
    if (errs.length) {
      out.errors.push(...errs.map((e) => `${name}: ${e}`));
      continue;
    }
    const noMonths = missingMonths(rm);
    if (noMonths.length)
      out.warnings.push(
        `${name}: phases ${noMonths.join(', ')} have no months, so the timeline leaves them out. Ask the roadmap skill to replan, or add "months": [start, end].`,
      );
    out.roadmaps[name] = rm;
  }
  return out;
}

const report = (errors) =>
  `roadmap-ui-kit: ${errors.length} problem(s) in your roadmaps:\n  ${errors.join('\n  ')}`;

export default function roadmapKit(options = {}) {
  const dirOption = options.dir ?? 'roadmaps';
  return {
    name: 'roadmap-ui-kit',
    hooks: {
      'astro:config:setup': ({ config, injectRoute, updateConfig, logger, command }) => {
        const dir = resolve(fileURLToPath(config.root), dirOption);
        const first = loadRoadmaps(dir);
        first.warnings.forEach((w) => logger.warn(w));
        if (first.errors.length && command === 'build') throw new Error(report(first.errors));
        if (first.errors.length) logger.error(report(first.errors));
        injectRoute({
          pattern: '/[...slug]',
          entrypoint: new URL('../routes/page.astro', import.meta.url),
          prerender: true,
        });
        updateConfig({
          vite: {
            ssr: { noExternal: ['roadmap-ui-kit'] },
            plugins: [
              {
                name: 'roadmap-ui-kit:roadmaps',
                resolveId: (id) => (id === VIRTUAL ? RESOLVED : undefined),
                load(id) {
                  if (id !== RESOLVED) return;
                  const { roadmaps, errors, files } = command === 'build' ? first : loadRoadmaps(dir);
                  files.forEach((f) => this.addWatchFile(f));
                  if (errors.length) throw new Error(report(errors));
                  return `export default ${JSON.stringify(roadmaps)};`;
                },
                handleHotUpdate({ file, server }) {
                  if (!file.startsWith(dir)) return;
                  const mod = server.moduleGraph.getModuleById(RESOLVED);
                  if (mod) server.moduleGraph.invalidateModule(mod);
                  server.ws.send({ type: 'full-reload' });
                },
              },
            ],
          },
        });
      },
    },
  };
}
