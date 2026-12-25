// Measure a built roadmap page in headless Chrome: size, DOM, and how long loading and the first
// repaint take. Usage: node tools/perf.mjs <page.html> [--runs 5]
// Needs Google Chrome installed (CHROME_PATH overrides where it is).
import { readFileSync, statSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const file = resolve(process.argv[2] ?? '');
const arg = (name, d) =>
  process.argv.includes(name) ? Number(process.argv[process.argv.indexOf(name) + 1]) : d;
const runs = arg('--runs', 5);
const cpu = arg('--cpu', 1);
const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const html = readFileSync(file);
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
const samples = [];
try {
  for (let i = 0; i < runs; i++) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 900 });
    if (cpu > 1) await page.emulateCPUThrottling(cpu);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    await page.goto(`file://${file}`, { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 300));
    const m = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const paint = performance.getEntriesByName('first-contentful-paint')[0];
      return {
        nodes: document.getElementsByTagName('*').length,
        domContentLoaded: nav.domContentLoadedEventEnd,
        load: nav.loadEventEnd,
        fcp: paint?.startTime ?? 0,
      };
    });
    const metrics = await page.metrics();
    // a repaint after a tick, as the page does on every save
    const repaint = await page.evaluate(async () => {
      const t = performance.now();
      document.dispatchEvent(new CustomEvent('rm:store', { detail: { key: 'x' } }));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return performance.now() - t;
    });
    samples.push({
      ...m,
      script: metrics.ScriptDuration * 1000,
      layout: metrics.LayoutDuration * 1000,
      heap: metrics.JSHeapUsedSize / 1048576,
      repaint,
      errors,
    });
    await page.close();
  }
} finally {
  await browser.close();
}
const med = (k) => samples.map((s) => s[k]).sort((a, b) => a - b)[Math.floor(samples.length / 2)];
const ms = (k) => `${med(k).toFixed(0)} ms`;
console.log(`${file}`);
console.log(
  `  size ${(statSync(file).size / 1024).toFixed(0)} KB, gzip ${(gzipSync(html).length / 1024).toFixed(0)} KB, ${med('nodes')} elements`,
);
console.log(
  `  DOMContentLoaded ${ms('domContentLoaded')}, load ${ms('load')}, first paint ${ms('fcp')} (median of ${runs}${cpu > 1 ? `, CPU ${cpu}x slower` : ''})`,
);
console.log(
  `  script ${ms('script')}, layout ${ms('layout')}, repaint after a save ${ms('repaint')}, JS heap ${med('heap').toFixed(1)} MB`,
);
const errs = [...new Set(samples.flatMap((s) => s.errors))];
if (errs.length) console.log(`  errors:\n    ${errs.join('\n    ')}`);
