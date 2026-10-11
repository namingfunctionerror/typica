import { expect, test, type Page } from '@playwright/test';

const panel = (page: Page) => page.locator('app-settings-panel > dialog[open]');
const demo = (page: Page, kind: string) =>
  panel(page).locator(`app-metric-demo[data-kind="${kind}"]`);

async function open(page: Page) {
  await page.goto('/en/practice/');
  await page.locator('.settings-button:visible').click();
  await expect(panel(page)).toBeVisible();
}

test('keeps demo metrics and persisted selectors in sync using standard WPM, lexical progress and current error grouping', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 646, height: 680 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await expect(panel(page).locator('app-metric-demo')).toHaveCount(3);
  const speed = demo(page, 'speed');
  const progress = demo(page, 'progress');
  const errors = demo(page, 'errors');
  const cpm = Number(await speed.getByTestId('demo-speed').innerText());
  await expect(speed.getByRole('button')).toHaveAccessibleName(`Speed unit: ${cpm} chars/min`);
  await speed.getByRole('button').click();
  await expect(panel(page).locator('[name="speed-unit"][value="wpm"]')).toBeChecked();
  await expect(speed.getByTestId('demo-speed')).toHaveText(String(Math.round(cpm / 5)));
  await expect(speed.getByRole('button')).toHaveAccessibleName(
    `Speed unit: ${Math.round(cpm / 5)} words/min`,
  );
  await expect(speed.locator('.demo-text')).toHaveText('type with care');
  await expect(progress.getByTestId('demo-progress')).toHaveText('12 / 14');
  await expect(progress.getByRole('button')).toHaveAccessibleName(
    'Count progress in: 12 / 14 chars',
  );
  await panel(page).locator('[name="progress-unit"][value="words"]').check();
  await expect(progress.getByTestId('demo-progress')).toHaveText('2 / 3');
  await expect(progress.getByRole('button')).toHaveAccessibleName('Count progress in: 2 / 3 words');
  await progress.getByRole('button').click();
  await expect(panel(page).locator('[name="progress-unit"][value="characters"]')).toBeChecked();
  await expect(progress.getByTestId('demo-progress')).toHaveText('12 / 14');

  await panel(page).locator('#stop-on-error').uncheck();
  await expect(errors.locator('.incorrect')).toHaveCount(2);
  await expect(errors.getByTestId('demo-errors')).toHaveText('1');
  await expect(errors.getByRole('button')).toHaveAccessibleName('Error display: 1');
  await errors.getByRole('button').click();
  await expect(panel(page).locator('[name="error-display"][value="percentage"]')).toBeChecked();
  await expect(errors.getByTestId('demo-errors')).toHaveText('7.1%');
  await expect(errors.getByRole('button')).toHaveAccessibleName('Error display: 7.1%');
  await panel(page).locator('#merge-errors').uncheck();
  await expect(errors.getByTestId('demo-errors')).toHaveText('14.3%');
  await expect(errors.getByRole('button')).toHaveAccessibleName('Error display: 14.3%');
  const staticCorrect = panel(page).locator('app-error-demo .static-sequence .correct');
  await expect(staticCorrect).toHaveText(['ty', 'typica.']);
  expect(
    await staticCorrect.evaluateAll((elements) =>
      elements.map((element) => getComputedStyle(element).color),
    ),
  ).toEqual([
    await speed
      .locator('.correct')
      .first()
      .evaluate((element) => getComputedStyle(element).color),
    await speed
      .locator('.correct')
      .first()
      .evaluate((element) => getComputedStyle(element).color),
  ]);
  await errors.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('metric-demos-646.png') });
  for (const item of [speed, errors, progress]) {
    expect(await item.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
    await expect(item.locator('.caret')).toHaveCount(0);
  }
  await panel(page).locator('.done').click();
  await expect(page.locator('app-metric-demo')).toHaveCount(0);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('typica.settings')!));
  expect(saved).toMatchObject({
    speedUnit: 'wpm',
    errorDisplay: 'percentage',
    progressUnit: 'characters',
    mergeErrors: false,
  });
});

test('animates three sample words with counters and destroys the shared playback views when settings close', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await open(page);
  const speed = demo(page, 'speed');
  const errors = demo(page, 'errors');
  await expect.poll(() => speed.locator('.correct').count()).toBeGreaterThan(0);
  const first = await speed.getByTestId('demo-speed').innerText();
  await expect.poll(() => speed.getByTestId('demo-speed').innerText()).not.toBe(first);
  await expect(errors.locator('.incorrect')).toHaveCount(1);
  await expect(errors.getByTestId('demo-errors')).toHaveText('1');
  await expect(errors.locator('kbd')).toHaveText('Backspace');
  await expect(errors.getByTestId('demo-errors')).toHaveText('1');
  await panel(page).locator('.done').click();
  await expect(page.locator('app-metric-demo, app-error-demo')).toHaveCount(0);
});
