import { expect, test } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

for (const width of [646, 1127]) {
  test(`cycles saved metric units and keeps typing focus at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 680 });
    await page.goto('/en/practice/');
    await page.locator('.text-settings-button').click();
    const editor = page.locator('app-custom-text-dialog dialog');
    await editor.locator('textarea').fill('one two three');
    await editor.locator('.apply').click();
    const field = page.locator('.capture');
    await page.keyboard.insertText('on');
    await expect(page.getByTestId('progress')).toHaveText('2 / 13');
    await page
      .getByRole('button', { name: 'Switch progress between characters and completed words' })
      .click();
    await expect(page.getByTestId('progress')).toHaveCount(1);
    await expect(page.getByTestId('progress')).toHaveText('0 / 3');
    await expect(field).toBeFocused();
    await page.keyboard.insertText('e');
    await expect(page.getByTestId('progress')).toHaveText('1 / 3');
    await page.getByRole('button', { name: 'Switch speed units' }).click();
    await expect(page.locator('.speed-unit')).toHaveText('words/min');
    await page.getByRole('button', { name: 'Switch between mistake count and percentage' }).click();
    await expect(page.getByTestId('errors')).toHaveCount(1);
    await expect(page.getByTestId('errors')).toHaveText('0.0%');
    await expect(field).toBeFocused();
    await page.locator('.settings-button').click();
    const settings = page.locator('app-settings-panel > dialog');
    await expect(settings.locator('input[name="speed-unit"][value="wpm"]')).toBeChecked();
    await expect(settings.locator('input[name="progress-unit"][value="words"]')).toBeChecked();
    await expect(settings.locator('input[name="error-display"][value="percentage"]')).toBeChecked();
    await settings.locator('.done').click();
    await expect(page.locator('.release-channel').filter({ visible: true })).toHaveText('alpha');
    await expect(page.locator('.app-version')).toHaveText('v0.1.0');
    expect(await page.locator('body').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await page.screenshot({ path: testInfo.outputPath(`practice-${width}.png`) });
    await page.reload();
    await expect(page.locator('.speed-unit')).toHaveText('words/min');
    await expect(page.locator('.count-label')).toContainText('words');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByRole('button', { name: 'Switch speed units' }).click();
    await expect(page.locator('.speed-unit')).toHaveText('chars/min');
    await expect(page.locator('.speed-unit .metric-enter')).toHaveCount(0);
  });
}

test('uses compact pt badges with distinct flags and retains accessible names', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await chooseLanguage(page, 'pt');
  await expect(page.locator('.language-badge')).toHaveText('pt');
  await expect(page.locator('.language-globe')).toHaveCount(0);
  await expect(page.locator('.language-flag')).toHaveAttribute('src', 'icons/flags/br.svg');
  await expect(page.locator('.language-flag')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.language-button')).toHaveAccessibleDescription('Português (Brasil)');
  const before = await page.locator('.language-button').boundingBox();
  await chooseLanguage(page, 'pt-PT');
  await expect(page.locator('.language-badge')).toHaveText('pt');
  await expect(page.locator('.language-flag')).toHaveAttribute('src', 'icons/flags/pt.svg');
  await expect(page.locator('.language-flag')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.language-button')).toHaveAccessibleDescription(
    'Português (Portugal)',
  );
  expect(await page.locator('.language-button').boundingBox()).toEqual(before);
});

test('shows a not-found screen for the former public gallery and exposes no gallery links', async ({
  page,
}) => {
  await page.goto('/results-preview');
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
  await expect(page.locator('app-results-preview')).toHaveCount(0);
  await page.locator('.settings-button').click();
  await expect(page.locator('a[href*="results-preview"], a[href*="__dev"]')).toHaveCount(0);
});
