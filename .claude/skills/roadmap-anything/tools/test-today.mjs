// Run against a standalone page built from examples/japanese-n4. Chrome uses a disposable profile.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const chrome = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const browser = await puppeteer.launch({ executablePath: chrome, headless: true });
try {
  for (const width of [1280, 390]) {
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport({ width, height: 850 });
    await page.evaluateOnNewDocument(() => {
      const Real = Date;
      // eslint-disable-next-line no-global-assign
      Date = class extends Real {
        constructor(...args) {
          super(...(args.length ? args : [2027, 0, 9, 12]));
        }
        static now() {
          return new Real(2027, 0, 9, 12).getTime();
        }
      };
    });
    await page.goto(pathToFileURL(process.argv[2]).href);
    await page.evaluate(() => {
      const { key, topics } = JSON.parse(document.querySelector('#lv-data').textContent);
      localStorage.clear();
      for (const t of topics.filter((t) => t.phase === 'S0')) {
        const ticks = t.steps.map((_, i) => t.id !== 'hira' || i === 1);
        localStorage.setItem(key + ':steps:' + t.id, JSON.stringify(ticks));
      }
      localStorage.setItem(key + ':review', JSON.stringify({ 'kata:0': { step: 0, due: '2027-01-09' } }));
    });
    await page.reload();
    const today = '[data-rm-panel="today"] ';
    const visible = (selector) => page.waitForSelector(selector, { visible: true });
    await visible(today + '[data-rm-review-reveal]');
    assert.equal(await page.$eval('.rm-today__count', (el) => el.textContent), 'Step 1/4');
    assert.equal(await page.$eval('#due-check', (el) => el.offsetHeight), 0);
    await page.click('[data-rm-review-reveal]');
    await page.click('[data-rm-review] [data-rate="got"]');
    await visible('[data-rm-review-done]');
    await page.click('[data-rm-start]');
    const boxes = '[data-rm-steps="hira"] input';
    await visible(boxes);
    const steps = await page.$$(boxes);
    await steps[0].click();
    await page.click('[data-lv-log="hira"]');
    await visible('.lv-log[open] textarea');
    assert.equal(await page.$eval('.rm-today__count', (el) => el.textContent), 'Step 3/4');
    const next = await page.$eval('[name=next]', (el) => el.value);
    assert.equal(
      next,
      await page.$eval('[data-rm-steps="hira"] li:nth-child(3) .rm-steps__text', (el) => el.textContent),
    );
    await page.type('.lv-log textarea', 'Kana practice');
    await page.click('[data-rm-start]');
    await steps[2].click();
    await steps[3].click();
    await page.click('[data-lv-log="hira"]');
    await visible(today + ' [data-lv-check-card]');
    assert.equal(await page.$eval('[name=next]', (el) => el.value), '');
    await page.click('.lv-log [type=submit]');
    await visible('[data-rm-wrap-undo]');
    await page.waitForFunction(() =>
      document.querySelector('[data-rm-start]')?.textContent.includes('Keep studying'),
    );
    const log = () =>
      page.evaluate(() => {
        const { key } = JSON.parse(document.querySelector('#lv-data').textContent);
        return JSON.parse(localStorage.getItem(key + ':log'));
      });
    assert.deepEqual(await log(), [
      { topic: 'hira', date: '2027-01-09', hours: 2.5, recall: 'Kana practice', next: '', feel: 'right' },
    ]);
    await page.click('[data-rm-wrap-undo]');
    assert.deepEqual(await log(), []);
    await page.waitForFunction(
      () => !document.querySelector('[data-rm-start]')?.textContent.includes('Keep studying'),
    );
    await page.click('[data-lv-check-card] button');
    await visible('[data-lv-quizzes][open]');
    for (const item of await page.$$('[data-rm-quiz="S0"] [data-i]')) {
      await (await item.$('[data-rm-reveal]')).click();
      await (await item.$('[data-rate="got"]')).click();
    }
    await page.keyboard.press('Escape');
    await page.waitForSelector('#due-check', { hidden: true });
    await page.reload();
    await visible('[data-rm-start]');
    for (const selector of ['#due-check', '#due-reviews']) {
      assert.equal(await page.$eval(selector, (el) => el.offsetHeight), 0);
    }
    assert.equal(await page.evaluate(() => location.hash), '#today');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.deepEqual(errors, []);
    console.log('Today passed at', width);
    await page.close();
  }
} finally {
  await browser.close();
}
