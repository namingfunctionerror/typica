import { expect, test, type Page } from '@playwright/test';

declare global {
  interface Window {
    catalogFadeDurations: number[];
  }
}

async function applyCustom(page: Page, text: string) {
  await page.locator('.text-settings-button').click();
  await page.locator('#custom-tab').click();
  await page.locator('#custom-text').fill(text);
  await page.locator('app-custom-text-dialog .apply').click();
  await expect(page.locator('app-custom-text-dialog dialog')).not.toBeVisible();
  await expect(page.locator('.capture')).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('typica.textLanguage', 'en');
    localStorage.setItem('typica.cookie-notice.v1', '1');
  });
});

for (const width of [1127, 390]) {
  test(`restores practice, result and history while keeping the approved editor at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 680 });
    await page.goto('/ru/practice/');
    await expect(page.locator('app-navigation .language-button')).toHaveCount(0);
    await expect(page.locator('.text-actions .language-button')).toBeVisible();
    await expect(page.locator('#practice-language')).toHaveCount(1);
    await expect(page.locator('.typing-help')).toHaveCount(0);
    await expect(page.locator('.text-settings-button')).toHaveText('Текст');
    await expect(page.locator('.text-actions > .text-button').first()).toHaveText(
      'Случайный текст',
    );
    await expect(page.locator('.interface-label')).toHaveCount(0);
    await applyCustom(page, 'abcdef');
    await page.keyboard.insertText('ab');
    // Replacing a text follows the original editor flow, per the annotations.
    await applyCustom(page, 'xyz');
    await expect(page.locator('app-reset-confirm-dialog dialog')).not.toBeVisible();
    await expect(page.locator('.exercise')).toHaveText('xyz');
    await expect(page.locator('.capture')).toHaveValue('');
    await page.keyboard.insertText('xyz');
    await expect(page.locator('app-results-dialog dialog')).toBeVisible();
    await expect(page.locator('.headline-metrics .result-score')).toBeVisible();
    await expect(page.getByTestId('result-accuracy')).toHaveCount(0);
    await expect(page.locator('.result-methodology')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.locator('app-typing-page .history-button').click();
    await expect(page).toHaveURL(/\/ru\/history\/$/);
    await expect(page.locator('.mode-filter')).toHaveCount(0);
    await expect(page.locator('.period-summary')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath('restored-history.png') });
  });
}

test('keeps original home actions and removes only the visible interface-language label', async ({
  page,
}) => {
  await page.goto('/ru/');
  await expect(page.locator('.practice-action .home-action-label')).toHaveText('Practice');
  await expect(page.locator('.test-action .home-action-label')).toHaveText('Typing Test');
  await expect(page.locator('.home-action-label small')).toHaveCount(0);
  await expect(page.locator('.interface-label')).toHaveCount(0);
  await expect(page.locator('.interface-languages summary')).toHaveAccessibleName(
    'Язык интерфейса: Русский',
  );
});

test('search fades returning items and keeps the input focused', async ({ page }) => {
  await page.addInitScript(() => {
    window.catalogFadeDurations = [];
    document.addEventListener('animationstart', (event) => {
      if (event.animationName.endsWith('catalog-item-in') && event.target instanceof HTMLElement)
        window.catalogFadeDurations.push(
          parseFloat(getComputedStyle(event.target).animationDuration) * 1000,
        );
    });
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/ru/practice/');
  await page.locator('.text-settings-button').click();
  await expect(page.locator('.text-card')).toHaveCount(50);
  const search = page.locator('#practice-search');
  await search.fill('alice');
  await expect(page.locator('.text-card[aria-hidden="true"]')).toHaveCount(0);
  const filteredCount = await page.locator('.text-card').count();
  expect(filteredCount).toBeGreaterThan(0);
  expect(filteredCount).toBeLessThan(50);
  await expect(search).toBeFocused();
  await page.evaluate(() => (window.catalogFadeDurations = []));
  await search.fill('');
  await expect(page.locator('.text-card')).toHaveCount(50);
  await expect.poll(() => page.evaluate(() => window.catalogFadeDurations)).toContain(160);
  await expect(search).toBeFocused();
});

test('reduced motion skips catalog fades', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/ru/practice/');
  await page.locator('.text-settings-button').click();
  await page.locator('#practice-search').fill('alice');
  await page.locator('#practice-search').fill('');
  await expect(page.locator('.text-card')).toHaveCount(50);
  const count = await page
    .locator('.text-card')
    .evaluateAll((elements) =>
      elements.reduce((sum, element) => sum + element.getAnimations().length, 0),
    );
  expect(count).toBe(0);
});
