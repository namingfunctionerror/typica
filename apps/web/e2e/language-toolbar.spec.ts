import { expect, test } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'en');
    localStorage.setItem('typica.textLanguage', 'en');
    localStorage.setItem('typica.cookie-notice.v1', '1');
  });
});

for (const width of [1146, 390]) {
  test(`keeps a compact text language before ty and a readable full popup at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 680 });
    await page.goto('/en/practice/');
    const control = page.locator('.text-actions .language-button');
    await expect(page.locator('.rail .language-button')).toHaveCount(0);
    await expect(control).toHaveAttribute('role', 'combobox');
    await expect(control).toHaveAttribute('aria-description', 'English');
    await expect(control.locator('.language-badge')).toHaveText('en');
    await expect(control.locator('.value')).toHaveCount(0);
    expect(
      await page
        .locator('app-text-language-select')
        .evaluate((element) => element.nextElementSibling?.localName),
    ).toBe('app-caret-toggle');
    const box = await control.boundingBox();
    expect(box!.width).toBe(40);
    expect(box!.height).toBe(32);
    await control.press('ArrowDown');
    const menu = page.locator('#practice-language-options');
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('option')).toHaveCount(8);
    await expect(
      menu.getByRole('option', { name: 'Português (Brasil)', exact: true }).locator('img'),
    ).toHaveAttribute('src', 'icons/flags/br.svg');
    await expect(
      menu.getByRole('option', { name: 'Português (Portugal)', exact: true }).locator('img'),
    ).toHaveAttribute('src', 'icons/flags/pt.svg');
    const popup = await menu.boundingBox();
    expect(popup!.width).toBe(240);
    expect(popup!.x).toBeGreaterThanOrEqual(0);
    expect(popup!.x + popup!.width).toBeLessThanOrEqual(width);
    expect(popup!.y + popup!.height).toBeLessThanOrEqual(width === 390 ? 844 : 680);
    await control.press('End');
    await control.press('Escape');
    await expect(control).toBeFocused();
    await expect(control).toHaveAttribute('value', 'en');
    await expect(page.locator('.random-text-button app-dice-roll')).toBeVisible();
    await expect(page.locator('.random-text-button app-dice-roll')).toHaveAttribute(
      'data-face',
      '5',
    );
    await expect(page.locator('.random-text-button [data-side="front"] circle')).toHaveCount(5);
  });
}

test('pauses practice when opened and preserves the session and flag on canceled language change', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await page.locator('.text-settings-button').click();
  await page.locator('#custom-tab').click();
  await page.locator('#custom-text').fill('abcdef');
  await page.locator('.apply').click();
  await page.keyboard.insertText('a');
  const original = await page.locator('.exercise').textContent();
  await page.locator('.language-button').click();
  const paused = await page.getByTestId('time').textContent();
  await page.waitForTimeout(1100);
  await expect(page.getByTestId('time')).toHaveText(paused!);
  await page.getByRole('option', { name: 'Русский', exact: true }).click();
  const confirmation = page.locator('app-reset-confirm-dialog dialog[open]');
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.capture')).toHaveValue('a');
  await expect(page.locator('.exercise')).toHaveText(original!);
  await expect(page.locator('.language-flag')).toHaveAttribute('src', 'icons/flags/gb.svg');
  await expect(page.locator('.language-button')).toHaveAttribute('value', 'en');
  await chooseLanguage(page, 'ru');
  await confirmation.getByRole('button', { name: 'Reset and continue', exact: true }).click();
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.capture')).toHaveValue('');
  await expect(page.locator('.language-flag')).toHaveAttribute('src', 'icons/flags/ru.svg');
});

test('preserves text language access beside ty in the timed test and locks it while running', async ({
  page,
}) => {
  await page.goto('/en/test/');
  const field = page.locator('app-timed-typing-text .capture');
  await expect(field).toBeEditable();
  const control = page.locator('#timed-language');
  await expect(control).toBeEnabled();
  await chooseLanguage(page, 'fr');
  await expect(control).toHaveAttribute('value', 'fr');
  await expect(control).toHaveAttribute('aria-description', 'Français');
  await expect(field).toBeEditable();
  await field.focus();
  const first = await page.locator('app-timed-typing-text .letter').first().textContent();
  await page.keyboard.insertText(first!);
  await expect(control).toBeDisabled();
  await expect(page.locator('.rail .language-button')).toHaveCount(0);
});

test('captures the final Russian toolbar and open language popup', async ({ page }) => {
  await page.setViewportSize({ width: 1146, height: 680 });
  await page.goto('/ru/practice/');
  await expect(page.locator('.exercise')).toBeVisible();
  await page.locator('.language-button').click();
  await expect(page.locator('#practice-language-options')).toBeVisible();
  await page.mouse.move(1050, 550);
  await page.screenshot({ path: '.local/preview-language-toolbar-ru.png' });
});
