// End-to-end tests: a real browser clicks through the app the way a judge would.
//
//   npm run test:e2e                              tests the built-in dev server
//   BASE_URL=http://localhost:8082 npm run ...    tests a running Serverpod server
//   BASE_URL=https://<project>.serverpod.space    tests the live site
//
//   BROWSER_CHANNEL=chrome npm run test:e2e       uses your installed Chrome
//
// (On Windows PowerShell: $env:BASE_URL="http://localhost:8082"; npm run test:e2e)

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { startDevServer } from '../../scripts/dev-server.js';

const OUTPUT = fileURLToPath(new URL('./output/', import.meta.url));
const DEVICES = {
  desktop: { viewport: { width: 1280, height: 800 } },
  mobile: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
const REAL = 'memorydecay.study.v1';

const read = (page, key = REAL) => page.evaluate((k) => localStorage.getItem(k), key);
const go = async (page, hash) => {
  await page.evaluate((h) => { location.hash = h; }, hash);
  await page.waitForFunction((h) => document.querySelector(`nav a[href="#/${h}"]`)?.hasAttribute('aria-current'), hash.split('/')[1]);
};

/** Answer the question on screen, correctly or not, by looking up the card. */
async function answer(page, correctly, key = REAL) {
  const question = await page.locator('.quiz-question').innerText();
  const card = JSON.parse(await read(page, key)).flashcards.find((c) => c.question === question);
  const text = card.options[correctly ? card.correctIndex : (card.correctIndex + 1) % card.options.length];
  await page.locator('.choice', { has: page.getByText(text, { exact: true }) }).click();
  await page.getByRole('button', { name: 'Check answer' }).click();
  await page.locator('.feedback').waitFor();
  return card;
}
const quizOne = async (page, name) => {
  await go(page, '#/dashboard');
  await page.getByRole('button', { name: `Quiz me on ${name}` }).click();
  await page.locator('.quiz-question').waitFor();
};

const tests = {
  async 'dashboard ranks sample concepts weakest first and explains why'(page) {
    const percents = (await page.locator('.entry-percent').allInnerTexts()).map(parseFloat);
    assert.equal(percents.length, 12);
    assert.deepEqual(percents, [...percents].sort((a, b) => a - b));
    assert.match(await page.locator('h1').innerText(), /6 of 12 concepts need a review/);
    assert.match(await page.locator('.entry-why').first().innerText(), /6 days ago, with a half-life of 2 days/);
    // The ruler is drawn a moment after the page, once its width is known.
    await page.locator('.ruler-dot').first().waitFor();
    assert.equal(await page.locator('.ruler-dot').count(), 12);
  },

  async 'correct and missed answers update memory, show feedback and survive a refresh'(page) {
    await quizOne(page, 'P-values');
    const card = await answer(page, true);
    let feedback = await page.locator('.feedback').innerText();
    assert.match(feedback, /Correct/);
    assert.ok(feedback.includes(card.explanation));
    assert.match(feedback, /4 days → 8 days/);
    assert.match(feedback, /84%/);
    await page.getByRole('button', { name: 'See summary' }).click();
    assert.match(await page.locator('h1').innerText(), /1 of 1 correct/);

    await quizOne(page, 'Mutable default arguments');
    const missed = await answer(page, false);
    feedback = await page.locator('.feedback').innerText();
    assert.match(feedback, /Not quite/);
    assert.ok(feedback.includes(missed.options[missed.correctIndex]));
    assert.match(feedback, /4 days → 2 days/);
    assert.match(feedback, /50%/);

    const before = await read(page);
    await page.reload();
    assert.equal(await read(page), before);
    assert.equal(JSON.parse(before).attempts.length, 2);
    await go(page, '#/analytics/p-values');
    assert.match(await page.locator('main').innerText(), /1 of 1 correct for this concept/);
    assert.match(await page.locator('main').innerText(), /1 of 2 answers correct overall \(50%\)/);
  },

  async 'a full adaptive quiz asks the weakest concepts in order'(page) {
    await page.getByRole('button', { name: 'Quiz the weakest 5' }).click();
    const asked = [];
    for (let i = 0; i < 5; i++) {
      asked.push(await page.locator('.quiz-concept').innerText());
      await answer(page, i % 2 === 0);
      await page.getByRole('button', { name: i < 4 ? 'Next question' : 'See summary' }).click();
    }
    assert.deepEqual(asked, ['Decorators', 'P-values', 'Mutable default arguments', 'Generators and yield', 'Bias–variance trade-off']);
    assert.match(await page.locator('h1').innerText(), /3 of 5 correct/);
    assert.equal(await page.locator('tbody tr').count(), 5);
  },

  async 'the quiz works with the keyboard alone'(page) {
    await quizOne(page, 'Decorators');
    await page.locator('.choice input').first().focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await page.locator('.feedback').waitFor();
    assert.ok(await page.locator('.feedback').evaluate((el) => el === document.activeElement));
  },

  async 'library: add, edit and delete a subject, concept and flashcard'(page) {
    await go(page, '#/library');
    const dialog = page.locator('dialog');
    await page.getByRole('button', { name: 'New subject' }).click();
    await dialog.getByRole('button', { name: 'Add subject' }).click();
    assert.match(await dialog.innerText(), /can't be empty/);
    await dialog.getByLabel('Subject name').fill('Statistics');
    await dialog.getByRole('button', { name: 'Add subject' }).click();

    await page.getByRole('button', { name: 'Add concept to Statistics' }).click();
    await dialog.getByLabel('Concept name').fill('<img src=x onerror=alert(1)>');
    await dialog.getByLabel('Days since you last studied it').fill('4');
    await dialog.getByRole('button', { name: 'Add concept' }).click();
    const row = page.locator('.concept', { hasText: '<img src=x' });
    assert.match(await row.innerText(), /50%/); // h = 4 days, t = 4 days
    assert.equal(await page.locator('main img').count(), 0, 'typed HTML is shown as text');

    await row.locator('summary').first().click();
    await page.getByRole('button', { name: /^Edit concept <img/ }).click();
    await dialog.getByLabel('Concept name').fill('Bayes theorem');
    await dialog.getByRole('button', { name: 'Save concept' }).click();

    await page.getByRole('button', { name: 'Add flashcard to Bayes theorem' }).click();
    await dialog.getByLabel('Question').fill('What does Bayes theorem update?');
    await dialog.getByLabel('Choice 1', { exact: true }).fill('A prior belief');
    await dialog.getByRole('button', { name: 'Add flashcard' }).click();
    assert.match(await dialog.innerText(), /at least two answer choices/);
    await dialog.getByLabel('Choice 2', { exact: true }).fill('The sample size');
    await dialog.getByLabel('Why is that the answer?').fill('It turns a prior into a posterior.');
    await dialog.getByRole('button', { name: 'Add flashcard' }).click();

    await page.getByRole('button', { name: 'Edit flashcard: What does Bayes' }).click();
    await dialog.getByLabel('Question').fill('What does Bayes\u2019 rule update?');
    await dialog.getByRole('button', { name: 'Save flashcard' }).click();
    await page.reload();
    await quizOne(page, 'Bayes theorem');
    await answer(page, true);
    assert.match(await page.locator('.feedback').innerText(), /4 days → 8 days/);

    await go(page, '#/library');
    const bayes = page.locator('.concept', { hasText: 'Bayes theorem' });
    if (!(await bayes.evaluate((el) => el.open))) await bayes.locator('summary').first().click();
    await page.getByRole('button', { name: /^Delete flashcard: What does Bayes/ }).click();
    await dialog.getByRole('button', { name: 'Delete flashcard' }).click();
    await page.getByRole('button', { name: 'Delete concept Bayes theorem' }).click();
    assert.match(await dialog.innerText(), /1 past answer/);
    await dialog.getByRole('button', { name: 'Delete concept' }).click();
    await page.getByRole('button', { name: 'Rename Statistics' }).click();
    await dialog.getByLabel('Subject name').fill('Stats');
    await dialog.getByRole('button', { name: 'Save name' }).click();
    await page.getByRole('button', { name: 'Delete subject Stats' }).click();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(JSON.parse(await read(page)).subjects.length, 3);
    await page.getByRole('button', { name: 'Delete subject Stats' }).click();
    await dialog.getByRole('button', { name: 'Delete subject' }).click();
    assert.equal(JSON.parse(await read(page)).subjects.length, 2);
  },

  async 'the starting half-life is configurable and validated'(page) {
    await go(page, '#/library');
    const input = page.locator('#initial-half-life');
    await input.fill('0');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    assert.match(await page.locator('.settings').innerText(), /between 0.5 and 365/);
    await input.fill('6');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    assert.match(await page.locator('.settings').innerText(), /start at 6 days/);
    assert.equal(JSON.parse(await read(page)).settings.initialHalfLifeDays, 6);
  },

  async 'deleting all data gives a usable empty app'(page) {
    await go(page, '#/library');
    await page.getByRole('button', { name: 'Delete all data' }).click();
    await page.getByRole('button', { name: 'Delete everything' }).click();
    for (const hash of ['#/analytics', '#/quiz', '#/dashboard']) await go(page, hash);
    await page.getByRole('button', { name: 'Load sample concepts' }).click();
    assert.equal(await page.locator('.entry').count(), 12);
  },

  async 'demo mode: 84% versus 50%, time travel, reset, and real data untouched'(page) {
    await quizOne(page, 'P-values');
    await answer(page, true);
    const real = await read(page);

    await page.getByRole('button', { name: 'Try demo mode' }).click();
    await page.locator('.demo-bar').waitFor();
    assert.match(await page.locator('.outcome.series-a').innerText(), /84%[\s\S]*8 days/);
    assert.match(await page.locator('.outcome.series-b').innerText(), /50%[\s\S]*2 days/);
    const rank = async (cls) => Number((await page.locator(`.outcome.${cls}`).innerText()).match(/priority (\d+)/i)[1]);
    assert.ok(await rank('series-b') < await rank('series-a'), 'a missed concept ranks higher');

    // Now do it for real inside the demo: miss P-values, get Generators right.
    await quizOne(page, 'P-values');
    await answer(page, false, 'memorydecay.demo.v1');
    await quizOne(page, 'Generators and yield');
    await answer(page, true, 'memorydecay.demo.v1');
    await go(page, '#/dashboard');
    await page.getByRole('button', { name: 'Advance 2 days' }).click();
    assert.match(await page.locator('.demo-bar').innerText(), /Simulated date: .*2 days ahead/);
    const row = (name) => page.locator('.entry', { hasText: name }).first();
    assert.match(await row('P-values').innerText(), /50%/);
    assert.match(await row('Generators and yield').innerText(), /84%/);
    const position = async (name) => Number(await row(name).locator('.entry-rank').innerText());
    assert.ok(await position('P-values') < await position('Generators and yield'));

    await page.getByRole('button', { name: 'Advance 1 day' }).click();
    await page.getByRole('button', { name: 'Advance 7 days' }).click();
    assert.match(await page.locator('.demo-bar').innerText(), /10 days ahead/);
    await page.reload();
    assert.match(await page.locator('.demo-bar').innerText(), /10 days ahead/);
    assert.equal(await read(page), real, 'real data is unchanged while in demo mode');

    await page.getByRole('button', { name: 'Reset demo' }).click();
    await page.locator('dialog').getByRole('button', { name: 'Reset demo' }).click();
    assert.match(await page.locator('.demo-bar').innerText(), /today/);
    assert.match(await page.locator('h1').innerText(), /6 of 12/);
    await page.getByRole('button', { name: 'Exit demo' }).click();
    assert.equal(await page.locator('.demo-bar').count(), 0);
    assert.equal(await read(page), real, 'real data is unchanged after the demo');
    assert.match(await page.locator('h1').innerText(), /5 of 12/);
  },

  async 'guided tour: both outcomes, start to finish, real data untouched'(page) {
    const real = await read(page);
    const tour = page.locator('.tour');
    const inView = (selector) => page.waitForFunction((s) => {
      const box = document.querySelector(`${s}.tour-target`)?.getBoundingClientRect();
      return box && box.top >= 0 && box.top < innerHeight / 2;
    }, selector);
    const next = (name) => tour.getByRole('button', { name }).click();
    for (const correct of [false, true]) {
      await page.getByRole('button', { name: 'Take the tour' }).click();
      assert.match(await tour.innerText(), /Step 1 of 6[\s\S]*6 of 12/);
      await inView('.overview');
      await next('Next');
      assert.match(await tour.innerText(), /84% two days later[\s\S]*50%/);
      await next('Ask me the question');
      await page.locator('.answers.tour-target').waitFor();
      if (!correct) { // wandering off must not strand the learner
        await go(page, '#/library');
        await next('Back to the question');
      }
      await answer(page, correct, 'memorydecay.demo.v1');
      assert.match(await tour.innerText(), correct ? /doubled: 4 days to 8 days/ : /halved: 4 days to 2 days/);
      await next('Skip ahead 2 days');
      await inView('.entry');
      assert.match(await tour.innerText(), correct ? /84%, still above/ : /50% and back in today/);
      await next('Show me the curve');
      await inView('.curve');
      assert.match(await tour.innerText(), correct ? /more slowly/ : /faster/);
      await next('Finish');
      assert.equal(await tour.count(), 0);
      assert.equal(await page.locator('.tour-target').count(), 0);
      await go(page, '#/dashboard');
    }
    await page.getByRole('button', { name: 'Take the tour' }).click();
    await page.getByRole('button', { name: 'Exit demo' }).click();
    assert.equal(await tour.count(), 0, 'leaving the demo ends the tour');
    assert.equal(await read(page), real);
  },

  async 'analytics: curve, hover values, forecast and prediction'(page) {
    await go(page, '#/analytics/gradient-descent');
    assert.match(await page.locator('.curve').innerText(), /Predicted to fall below 70% on/);
    const plot = page.locator('.plot');
    await plot.scrollIntoViewIfNeeded();
    const box = await plot.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    assert.match(await page.locator('.tip').innerText(), /%\s+estimated recall/);
    await plot.focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(await page.locator('.tip').isVisible());
    await page.getByRole('button', { name: '30 days' }).click();
    await page.getByText('Show the forecast as a table').click();
    assert.equal(await page.locator('.data-table tbody tr').count(), 8);
    await page.getByLabel('Concept').selectOption({ label: 'P-values' });
    await page.getByRole('heading', { name: 'P-values' }).waitFor();
    assert.match(await page.locator('.curve').innerText(), /Fell below 70% on/);
  },

  async 'corrupted saved data is recovered with a clear message'(page) {
    await page.evaluate((k) => localStorage.setItem(k, '{broken'), REAL);
    await page.reload();
    assert.match(await page.locator('.notice').innerText(), /could not be read/);
    assert.equal(await page.locator('.entry').count(), 12);
    assert.equal(await read(page, `${REAL}.backup`), '{broken');
    await page.getByRole('button', { name: 'Dismiss' }).click();
    assert.equal(await page.locator('.notice').count(), 0);
  },

  async 'no page scrolls sideways, from 320 px to 1440 px wide'(page) {
    await quizOne(page, 'Decorators');
    await answer(page, false);
    await page.getByRole('button', { name: 'See summary' }).click();
    const check = async (where) => {
      const wide = await page.evaluate(() => [...document.querySelectorAll('body *')]
        .filter((el) => !el.closest('.table-wrap, svg, .sr-only, .skip') && el.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
        .map((el) => el.className || el.tagName));
      assert.deepEqual(wide, [], `${where} overflows`);
    };
    for (const demo of [false, true]) {
      if (demo) { await go(page, '#/dashboard'); await page.getByRole('button', { name: 'Try demo mode' }).click(); }
      for (const width of [320, 390, 768, 1024, 1440]) {
        await page.setViewportSize({ width, height: 800 });
        for (const hash of ['#/dashboard', '#/library/p-values', '#/quiz', '#/analytics/decorators']) {
          await go(page, hash);
          await check(`${hash} at ${width}px${demo ? ' in demo mode' : ''}`);
        }
      }
    }
  },
};

const server = process.env.BASE_URL ? null : await startDevServer(5199);
const base = (process.env.BASE_URL ?? 'http://localhost:5199').replace(/\/$/, '');
await mkdir(OUTPUT, { recursive: true });
// BROWSER_CHANNEL=chrome or msedge uses a browser that is already installed.
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
let failed = 0;
const jobs = Object.entries(DEVICES).flatMap(([device, options]) =>
  Object.entries(tests).map(([name, run]) => ({ device, options, name, run })));

async function runJob({ device, options, name, run }) {
  const context = await browser.newContext(options); // a fresh visitor every time
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.setDefaultNavigationTimeout(40_000); // a sleeping cloud server needs time to wake
  const problems = [];
  page.on('pageerror', (e) => problems.push(`page error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  try {
    await page.goto(`${base}/`);
    await page.locator('h1').waitFor();
    await run(page);
    assert.deepEqual(problems, []);
    console.log(`PASS  ${device.padEnd(8)} ${name}`);
  } catch (error) {
    failed++;
    await page.screenshot({ path: `${OUTPUT}${device}-${name.replace(/\W+/g, '-').slice(0, 50)}.png` }).catch(() => {});
    console.log(`FAIL  ${device.padEnd(8)} ${name}\n      ${String(error.message).split('\n').slice(0, 12).join('\n      ')}`);
  }
  await context.close();
}
const queue = [...jobs];
await Promise.all(Array.from({ length: 3 }, async () => { while (queue.length) await runJob(queue.shift()); }));

await browser.close();
server?.close();
console.log(`\n${jobs.length - failed} of ${jobs.length} end-to-end checks passed against ${base}`);
process.exit(failed ? 1 : 0);
