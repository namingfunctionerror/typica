import { expect, test, type Page } from '@playwright/test';

test.use({ hasTouch: true, reducedMotion: 'reduce' });

const results = (page: Page) => page.locator('app-results-dialog dialog');

async function useText(page: Page, text: string) {
  await page.locator('.text-settings-button').click();
  await page.locator('#custom-text').fill(text);
  await page.locator('app-custom-text-dialog .apply').click();
}

async function freezeClock(page: Page) {
  await page.clock.install({ time: new Date('2026-10-09T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-10-09T12:00:01Z'));
}

test('shows the CPM-based score, uniform error totals and cadence; preserves them when displaying WPM', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await useText(page, 'abcdef');
  await page.locator('.settings-button').click();
  await page.locator('#stop-on-error').uncheck();
  await page.locator('app-settings-panel .done').click();
  await freezeClock(page);
  await page.keyboard.insertText('a');
  await page.clock.runFor(250);
  await page.keyboard.insertText('XY');
  await page.clock.runFor(250);
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText('bc');
  await page.clock.runFor(500);
  await page.keyboard.insertText('def');
  await page.clock.runFor(16);
  await expect(results(page)).toBeVisible();
  // Six correct positions in one second, with two accepted mistakes out of six characters.
  await expect(page.getByTestId('result-speed')).toHaveText('360');
  await expect(page.getByTestId('result-score')).toHaveText('202');
  await expect(results(page)).toHaveAttribute('data-rarity', 'common');
  await expect(page.getByTestId('result-errors')).toHaveText('2');
  await expect(page.getByTestId('result-secondary-errors')).toHaveText('/ 33.3%');
  await expect(page.getByTestId('result-characters')).toHaveText('6');
  await expect(page.getByTestId('result-interval')).toHaveText('333');
  await expect(page.getByTestId('result-short-sample')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.settings-button').click();
  await page.locator('input[name="speed-unit"][value="wpm"]').check();
  await page.clock.runFor(16);
  await page.locator('app-settings-panel .done').click();
  await page.getByRole('button', { name: 'Complete. View results', exact: true }).click();
  await expect(page.getByTestId('result-speed')).toHaveText('72');
  await expect(page.getByTestId('result-score')).toHaveText('202');
  await expect(results(page)).toHaveAttribute('data-rarity', 'common');
  await page.clock.runFor(10_000);
  await expect(page.getByTestId('result-score')).toHaveText('202');
  await expect(page.getByTestId('result-interval')).toHaveText('333');
});

test('excludes pause transitions from the average input interval', async ({ page }) => {
  await page.goto('/en/practice/');
  await useText(page, 'abcd');
  await freezeClock(page);
  await page.keyboard.insertText('a');
  await page.clock.runFor(200);
  await page.keyboard.insertText('b');
  await page.locator('.pause').click();
  await page.clock.runFor(30_000);
  await page.keyboard.insertText('c');
  await page.clock.runFor(400);
  await page.keyboard.insertText('d');
  await page.clock.runFor(16);
  await expect(results(page)).toBeVisible();
  await expect(page.getByTestId('result-interval')).toHaveText('300');
});

for (const scenario of [
  { width: 1440, height: 1024, language: 'en', theme: 'light' },
  { width: 390, height: 844, language: 'ru', theme: 'dark' },
] as const) {
  test(`custom result stays neutral and fits ${scenario.width}px in ${scenario.language} ${scenario.theme}`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: scenario.width, height: scenario.height });
    await page.addInitScript(({ language, theme }) => {
      localStorage.setItem('typica.language', language);
      localStorage.setItem('typica.theme', theme);
    }, scenario);
    await page.goto(`/${scenario.language}/practice/`);
    const text = 'The quiet garden opens into a field of flowers. '.repeat(14).slice(0, 600);
    await useText(page, text);
    await freezeClock(page);
    // Real input events with a deterministic active duration over a minute.
    for (let index = 0; index < text.length; index += 5) {
      if (index) await page.clock.runFor(650);
      await page.keyboard.insertText(text.slice(index, index + 5));
    }
    await page.clock.runFor(16);
    await expect(results(page)).toBeVisible();
    await expect(results(page)).toHaveAttribute('data-rarity', 'common');
    await expect(page.getByTestId('result-characters')).toHaveText('600');
    await expect(results(page).locator('.score-goal')).toHaveCount(0);
    await expect(page.getByTestId('result-difficulty')).toContainText('/ 100');
    await expect(page.getByTestId('result-short-sample')).toHaveCount(0);
    await expect(page.getByTestId('result-interval')).toHaveText('650');
    const dialog = results(page);
    const box = await dialog.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(scenario.width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(scenario.height);
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await expect(dialog).not.toContainText(/results\.|assessment\./);
    await page.screenshot({ path: testInfo.outputPath('result.png'), animations: 'disabled' });
    for (const label of scenario.language === 'ru'
      ? ['Балл', 'Ошибки', 'Интервал ввода']
      : ['Score', 'Errors', 'Key interval']) {
      await dialog.getByRole('button', { name: label, exact: true }).tap();
      await page.clock.runFor(16);
      const explanation = page.getByRole('dialog', { name: label, exact: true });
      await expect(explanation).toBeVisible();
      await expect(explanation.locator('.metric-explanation').first()).not.toBeEmpty();
      await page.keyboard.press('Escape');
      await page.clock.runFor(16);
      await expect(explanation).not.toBeVisible();
      await expect(dialog).toBeVisible();
    }
  });
}
