import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';

// src/pages/roadmap/ and lab/graph import 'rm:roadmap': the file in RM_ROADMAP,
// or the Japanese example for `npm run dev`.
const roadmap =
  process.env.RM_ROADMAP ?? fileURLToPath(new URL('../examples/japanese-n4/roadmap.json', import.meta.url));

export default defineConfig({
  site: 'https://roadmap-ui-kit.example',
  build: { inlineStylesheets: 'auto' },
  vite: { resolve: { alias: { 'rm:roadmap': roadmap } } },
});
