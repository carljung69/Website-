// Regression snapshot of a built roadmap page with saved progress: seeds localStorage (ticked
// steps, activity, a start date, checkpoint answers), reloads, and records what every view shows,
// then opens a topic and a checkpoint. Compare two snapshots to prove a refactor changed nothing.
//
//   node tools/snapshot.mjs <page.html> > before.json
//   node tools/snapshot.mjs <page.html> > after.json && diff before.json after.json
//
// The clock is fixed (2027-03-10, a Wednesday), so snapshots taken on different days agree.
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const file = resolve(process.argv[2] ?? '');
const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NOW = new Date(2027, 2, 10, 18, 30).getTime();

/** Waits until the page has repainted: two animation frames after a short pause. */
const settle = (page) =>
  page.evaluate(
    () => new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(r)), 100)),
  );

const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
const out = { errors: [] };
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 900 });
  page.on('pageerror', (e) => out.errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && out.errors.push(m.text()));
  await page.evaluateOnNewDocument((now) => {
    const Real = Date;
    // eslint-disable-next-line no-global-assign
    Date = class extends Real {
      constructor(...a) {
        super(...(a.length ? a : [now]));
      }
      static now() {
        return now;
      }
    };
  }, NOW);
  await page.goto(`file://${file}`, { waitUntil: 'load' });

  // seed progress from the page's own data
  await page.evaluate(() => {
    const data = JSON.parse(document.getElementById('lv-data').textContent);
    const key = data.key;
    localStorage.clear();
    data.topics.forEach((t, i) => {
      const steps = t.steps ?? t.s;
      const n = i < 4 ? steps.length : i === 4 ? 1 : 0;
      if (n) localStorage.setItem(`${key}:steps:${t.id}`, JSON.stringify(steps.map((_, j) => j < n)));
    });
    const activity = {};
    for (let d = 1; d <= 40; d++) {
      const day = new Date(2027, 2, 10 - d);
      if (d % 3) activity[day.toISOString().slice(0, 10)] = (d % 5) + 0.5;
    }
    localStorage.setItem(`${key}:activity`, JSON.stringify(activity));
    localStorage.setItem(`${key}:start`, '2027-01-04');
    const quiz = data.quizzes[0];
    if (quiz) localStorage.setItem(`${key}:dod:${quiz.id}`, JSON.stringify(['got', 'shaky']));
  });
  await page.reload({ waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 400));

  const text = (sel) =>
    page.evaluate(
      (s) =>
        [...document.querySelectorAll(s)].map((e) => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean),
      sel,
    );
  const views = await page.$$eval('.lv-views [data-rm-tab]', (ts) => ts.map((t) => t.dataset.rmTab));
  out.views = {};
  for (const v of views) {
    await page.click(`.lv-views [data-rm-tab="${v}"]`);
    await settle(page);
    out.views[v] = await text(`[data-rm-panel="${v}"] .rm-section, [data-rm-panel="${v}"] .rm-header`);
  }
  out.hash = await page.evaluate(() => location.hash);
  out.lanes = await page.$$eval('.rm-lanes__row', (rows) =>
    rows.map((r) => `${r.dataset.topic}:${r.dataset.status}${r.hasAttribute('data-current') ? '*' : ''}`),
  );
  out.checkpointButtons = await text('.lv-cp');

  // open the first topic from Today, tick a step, and read the drawer
  await page.click('.lv-views [data-rm-tab="today"]');
  const opened = await page.evaluate(() => {
    const b = document.querySelector('.rm-today [data-rm-open-topic]');
    b?.click();
    return b?.getAttribute('data-rm-open-topic') ?? null;
  });
  await settle(page);
  out.drawer = {
    opened,
    open: await page.evaluate(() => !!document.querySelector('dialog.rm-drawer:not(.lv-quizzes)')?.open),
    text: await text('dialog.rm-drawer:not(.lv-quizzes) [data-rm-topic]:not([hidden])'),
  };
  await page.evaluate(() => {
    const box = [
      ...document.querySelectorAll(
        'dialog.rm-drawer:not(.lv-quizzes) [data-rm-topic]:not([hidden]) input[type=checkbox]',
      ),
    ].find((b) => !b.checked);
    box?.click();
  });
  await settle(page);
  out.afterTick = {
    header: await text('[data-rm-panel="today"] .rm-header__stats'),
    stepsDone: await text('dialog.rm-drawer:not(.lv-quizzes) [data-rm-topic]:not([hidden]) .rm-steps__count'),
  };
  await page.keyboard.press('Escape');

  // open the first phase checkpoint from the map
  await page.click('.lv-views [data-rm-tab="map"]');
  await page.evaluate(() => document.querySelector('.lv-cp')?.click());
  await settle(page);
  out.quiz = {
    open: await page.evaluate(() => !!document.querySelector('dialog.lv-quizzes')?.open),
    text: await text('dialog.lv-quizzes [data-lv-quiz]:not([hidden]) .rm-quiz'),
  };
} finally {
  await browser.close();
}
console.log(JSON.stringify(out, null, 2));
