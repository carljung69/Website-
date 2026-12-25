#!/usr/bin/env node
// roadmap-kit check [dir]   check every <dir>/<name>/roadmap.json (and brief.json) against the schemas.
// Default dir: roadmaps. Exit 1 on any problem. `npm run build` in a project runs it first.
import { resolve } from 'node:path';
import { loadRoadmaps } from '../integration/index.mjs';

const [cmd = 'check', dir = 'roadmaps'] = process.argv.slice(2);
if (cmd !== 'check') {
  console.error('usage: roadmap-kit check [dir]');
  process.exit(2);
}
const { roadmaps, errors, warnings } = loadRoadmaps(resolve(dir));
warnings.forEach((w) => console.warn(`warning: ${w}`));
errors.forEach((e) => console.error(`error: ${e}`));
const n = Object.keys(roadmaps).length;
console.log(
  errors.length
    ? `${errors.length} problem(s); fix them before you build.`
    : `${n} roadmap${n === 1 ? '' : 's'} ok`,
);
process.exit(errors.length ? 1 : 0);
