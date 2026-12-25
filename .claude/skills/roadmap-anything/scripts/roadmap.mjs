#!/usr/bin/env node
// Python owns validation and scheduling. Node handles the two delivery formats.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createProject, HOSTING, slugOf } from './project.mjs';

const SKILL = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const KIT = join(SKILL, 'ui-kit');
const USAGE = `usage:
  roadmap.mjs check   <folder> [--keep-months] [--quiet] [--accept-progress-change] [--full] [--rekey] [--batch | --out <file.json>]
  roadmap.mjs page    <folder> [--out <file.html>] [--full] [--rekey]
  roadmap.mjs project <project dir> [<folder> ...] [--hosting ${HOSTING.join('|')}] [--kit <spec>|local] [--full] [--rekey]
  roadmap.mjs adjust <folder> [--hours N] [--deadline DATE] [--break FROM TO] [--theme PRESET] [--optional ID] [--dry-run] [--progress FILE] [--as-of DATE]
  roadmap.mjs replan <folder> --progress FILE [--as-of DATE]
  roadmap.mjs inspect <folder> [--fields NAME ... | --search TEXT | --dependencies ID | --summary]
  roadmap.mjs inspect <folder> [--phase ID | --topic ID | --week | --resources | --registry] [--lines]
  roadmap.mjs verify  <folder> [--confirm HASH ... | --refresh]
  roadmap.mjs migrate <folder> [--dry-run]
  roadmap.mjs import  <legacy folder> <new folder>
  roadmap.mjs compile <folder> [--batch] [--quiet] [--keep-months]`;

function fail(message) {
  console.error(message);
  process.exit(1);
}

function run(cmd, args, cwd) {
  const result = spawnSync(cmd, args, { cwd, stdio: 'inherit' });
  if (result.error) fail(`error: ${result.error.message}`);
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const python = (...args) => run('python3', [join(SKILL, 'scripts/compile_roadmap.py'), ...args]);

const sourceDir = (arg) => (statSync(arg).isDirectory() ? resolve(arg) : dirname(resolve(arg)));

// Stage only delivery data. The source stays untouched even when a later build step fails.
let staging;
let reportFlags = [];
function checkedFolder(arg) {
  const dir = sourceDir(arg);
  if (!staging) {
    staging = mkdtempSync(join(tmpdir(), 'roadmap-'));
    process.once('exit', () => rmSync(staging, { recursive: true, force: true }));
  }
  const staged = join(staging, basename(dir));
  python('check', dir, '--compact', ...reportFlags, '--out', join(staged, 'roadmap.json'));
  const brief = join(dir, 'brief.json');
  if (existsSync(brief)) copyFileSync(brief, join(staged, 'brief.json'));
  return staged;
}

async function page(folder, out) {
  const dir = checkedFolder(folder);
  const destination = resolve(out ?? join(sourceDir(folder), 'roadmap.html'));
  if (!/\.html?$/i.test(destination)) fail('error: choose an HTML output file');
  if (!existsSync(join(KIT, 'node_modules'))) {
    console.log('installing the ui-kit (once)…');
    run('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error'], KIT);
  }
  const { buildPage } = await import('../ui-kit/scripts/build-page.mjs');
  await buildPage(join(dir, 'roadmap.json'), destination);
}

function project([target, ...inputs], { hosting = 'github-pages', kit }) {
  if (!target) fail(USAGE);
  if (!HOSTING.includes(hosting)) fail(`error: --hosting must be one of ${HOSTING.join(', ')}`);
  const dir = resolve(target);
  if (!inputs.length && !existsSync(join(dir, 'roadmaps'))) fail('error: give at least one roadmap folder');
  const slugs = new Set();
  for (const input of inputs) {
    const slug = slugOf(basename(sourceDir(input)));
    if (!slug) fail(`error: cannot make a URL name from ${input}`);
    if (slugs.has(slug)) fail(`error: multiple roadmaps would overwrite roadmaps/${slug}`);
    slugs.add(slug);
  }
  const folders = inputs.map(checkedFolder);
  const r = createProject({ dir, folders, hosting, kit, kitDir: KIT });
  console.log(
    `${relative(process.cwd(), dir) || '.'}: ${r.roadmaps.length} roadmap${r.roadmaps.length === 1 ? '' : 's'} (${r.roadmaps.join(', ')}), roadmap-ui-kit ${r.version} (${r.spec}), hosting ${hosting}`,
  );
  console.log('next: npm install && npm run build, then npm run dev');
}

const [cmd, ...args] = process.argv.slice(2);
if (['adjust', 'replan', 'check', 'import', 'compile', 'inspect', 'verify', 'migrate'].includes(cmd)) {
  python(cmd, ...args);
} else if (cmd === 'page' || cmd === 'project') {
  const string = { type: 'string' };
  const flag = { type: 'boolean' };
  try {
    const { positionals, values } = parseArgs({
      args,
      allowPositionals: true,
      options: {
        full: flag,
        rekey: flag,
        ...(cmd === 'page' ? { out: string } : { hosting: string, kit: string }),
      },
    });
    reportFlags = ['full', 'rekey'].filter((name) => values[name]).map((name) => `--${name}`);
    if (cmd === 'project') project(positionals, values);
    else if (positionals.length === 1) await page(positionals[0], values.out);
    else fail(USAGE);
  } catch (error) {
    fail(`error: ${error.message}`);
  }
} else fail(USAGE);
