import { expect, test, type Page } from '@playwright/test';
import { openCustomTextEditor } from './helpers/editor';
import { chooseInterfaceLanguage, chooseLanguage } from './helpers/language';

test.use({ reducedMotion: 'reduce' });

async function useText(page: Page, text: string): Promise<void> {
  const editor = await openCustomTextEditor(page);
  await editor.locator('textarea').fill(text);
  await editor.locator('.apply').click();
}

test('theme control toggles both themes without changing an active exercise, errors or timer', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await useText(page, 'abcdef');
  await page.clock.install();
  await page.keyboard.insertText('ax');
  await page.clock.runFor(1100);
  await page.getByRole('button', { name: 'Switch to dark theme', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark');
  await expect(page.locator('.exercise')).toHaveText('abcdef');
  await expect(page.locator('.capture')).toHaveValue('ax');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.locator('.card')).not.toHaveClass(/paused/);
  await page.clock.runFor(1100);
  await expect(page.getByTestId('time')).toHaveText('00:02');
  expect(await page.evaluate(() => localStorage.getItem('typica.theme'))).toBe('dark');
  await page.getByRole('button', { name: 'Switch to light theme', exact: true }).press('Enter');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(254, 252, 250)');
  await expect(page.locator('.rail')).toHaveCSS('background-color', 'rgb(255, 255, 255)');
  await expect(page.locator('.capture')).toHaveValue('ax');
  await expect(page.getByTestId('errors')).toHaveText('1');
});

test('theme survives reload, language changes and resetting practice preferences', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await page.locator('.appearance-button').click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await chooseLanguage(page, 'ru');
  await chooseInterfaceLanguage(page, 'ru');
  await expect(
    page.getByRole('button', { name: 'Включить светлую тему', exact: true }),
  ).toBeVisible();
  await page.locator('.settings-button').click();
  const settings = page.locator('app-settings-panel dialog[open]');
  await settings.getByRole('tab', { name: 'Набор', exact: true }).click();
  await settings.getByRole('button', { name: 'Сбросить все настройки', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('app-settings-panel .done').click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.getByRole('button', { name: 'Включить светлую тему', exact: true }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('theme switching works when storage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage is unavailable', 'SecurityError');
      },
    });
  });
  await page.goto('/en/practice/');
  await page.locator('.appearance-button').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('.appearance-button').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

for (const viewport of [
  { width: 1440, height: 1024 },
  { width: 390, height: 844 },
]) {
  test(`dark surfaces and accents stay readable at ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto('/en/practice/');
    if (viewport.width === 390)
      await page.getByRole('button', { name: 'Got it', exact: true }).click();
    await page.locator('.appearance-button').click();
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(32, 28, 25)');
    await expect(page.locator('.rail')).toHaveCSS('background-color', 'rgb(39, 33, 29)');
    await expect(page.locator('.card')).toHaveCSS('background-color', 'rgb(43, 37, 33)');
    await expect(page.locator('.exercise')).toHaveCSS('color', 'rgb(180, 166, 151)');
    await expect(page.locator('.appearance-button .theme-icon')).toHaveClass(/show-sun/);
    await expect(page.locator('.appearance-button .theme-sun')).toHaveCSS('opacity', '1');
    await expect(page.locator('.appearance-button .theme-moon')).toHaveCSS('opacity', '0');
    await expect(page.locator('.appearance-button')).toHaveCSS('color', 'rgb(233, 222, 208)');
    await page.locator('.keyboard-handle button').click();
    await expect(page.locator('.main-keyboard')).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath('dark-main.png'), animations: 'disabled' });
    await page.locator('.keyboard-handle button').click();
    await page.locator('.language-button').click();
    const languages = page.getByRole('listbox', { name: 'Choose practice language', exact: true });
    await expect(languages).toHaveCSS('background-color', 'rgb(32, 28, 25)');
    const selectedLanguage = languages.getByRole('option', { name: 'English', exact: true });
    await expect(selectedLanguage).toHaveAttribute('aria-selected', 'true');
    await expect(selectedLanguage).toHaveCSS('color', 'rgb(184, 203, 168)');
    await expect(languages.getByRole('option', { name: 'Deutsch', exact: true })).toHaveCSS(
      'color',
      'rgb(233, 222, 208)',
    );
    await page.keyboard.press('Escape');
    await page.locator('.settings-button').click();
    const settings = page.locator('app-settings-panel dialog');
    await expect(settings).toHaveCSS('background-color', 'rgb(32, 28, 25)');
    await settings.getByRole('tab', { name: 'Appearance', exact: true }).click();
    await settings.getByRole('radio', { name: 'Block', exact: true }).check();
    await expect(settings.locator('app-caret-preview .block')).toHaveCSS(
      'background-color',
      'rgb(93, 79, 66)',
    );
    await expect(settings.locator('.done')).toHaveCSS('background-color', 'rgb(169, 196, 150)');
    await expect(settings.locator('.done')).toHaveCSS('color', 'rgb(31, 42, 29)');
    await page.screenshot({
      path: testInfo.outputPath('dark-settings.png'),
      animations: 'disabled',
    });
    await settings.locator('.done').click();
    const editor = await openCustomTextEditor(page);
    await expect(editor.locator('textarea')).toHaveCSS('background-color', 'rgb(43, 37, 33)');
    await expect(editor.locator('textarea')).toHaveCSS('color', 'rgb(233, 222, 208)');
    await editor.locator('textarea').fill('cat');
    await page.screenshot({ path: testInfo.outputPath('dark-editor.png'), animations: 'disabled' });
    await editor.locator('.apply').click();
    await page.keyboard.insertText('cx');
    await expect(page.locator('.correct')).toHaveCSS('color', 'rgb(169, 196, 150)');
    await expect(page.locator('.incorrect')).toHaveCSS('color', 'rgb(233, 153, 134)');
    await page.keyboard.press('Backspace');
    await page.keyboard.insertText('at');
    const results = page.locator('app-results-dialog dialog');
    await expect(results).toBeVisible();
    // Results use their rarity palette, with a dedicated dark-theme foreground.
    const rarity = await results.getAttribute('data-rarity');
    const rarityColor = await results.evaluate(
      (el, tier) =>
        getComputedStyle(el)
          .getPropertyValue('--rarity-' + tier)
          .trim(),
      rarity,
    );
    expect(rarityColor).toBeTruthy();
    const foreground = await page
      .getByTestId('result-speed')
      .evaluate((el) => getComputedStyle(el).color);
    expect(foreground).not.toBe('rgb(0, 0, 0)');
    await expect(results.locator('.result-hero')).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath('dark-results.png'),
      animations: 'disabled',
    });
  });
}
