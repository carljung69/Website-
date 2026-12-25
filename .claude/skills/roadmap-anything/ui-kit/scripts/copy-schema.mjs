// Before `npm pack` / `npm publish`: copy the skill's schemas into the package (schema/), so
// projects check their roadmaps against the same rules. The copies are not kept in git.
import { copyFileSync, mkdirSync } from 'node:fs';
mkdirSync('schema', { recursive: true });
for (const n of ['roadmap', 'brief'])
  copyFileSync(`../references/${n}.schema.json`, `schema/${n}.schema.json`);
console.log('copied roadmap and brief schemas to schema/');
