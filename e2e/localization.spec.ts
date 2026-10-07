import { expect, test } from '@playwright/test';

test('switches interface language and restores the preference after reload', async ({ page }) => {
  await page.goto('/');
  const language = page.getByRole('combobox', { name: 'Язык интерфейса', exact: true });
  await expect(language).toHaveValue('ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page).toHaveTitle('Typica — тренировка печати');
  const russianDescription = await page.locator('meta[name="description"]').getAttribute('content');
  expect(russianDescription).toBeTruthy();

  await language.selectOption('en');
  await expect(page.getByRole('combobox', { name: 'Interface language', exact: true })).toHaveValue(
    'en',
  );
  await expect(page.getByRole('button', { name: 'Custom text', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Typing input', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Restart', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Typica — typing practice');
  await expect(page.locator('meta[name="description"]')).not.toHaveAttribute(
    'content',
    russianDescription!,
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
  expect(await page.evaluate(() => localStorage.getItem('typica.language'))).toBe('en');

  await page.reload();
  await expect(page.locator('#ui-language')).toHaveValue('en');
  await expect(page.getByRole('button', { name: 'Custom text', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Typica — typing practice');
  await page.getByRole('button', { name: 'Custom text', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Your text', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Practice text', exact: true }).fill('My text');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await expect(page.locator('.exercise')).toHaveText('My text');
  await expect(page.getByRole('textbox', { name: 'Typing input', exact: true })).toBeFocused();
});

test('preserves a running custom exercise and its errors when the language changes', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Свой текст', exact: true }).click();
  await page.getByRole('textbox', { name: 'Текст упражнения', exact: true }).fill('кот');
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  await page.keyboard.insertText('а');
  await expect(page.getByTestId('errors')).toHaveText('1');

  await page.locator('#ui-language').selectOption('en');
  const field = page.getByRole('textbox', { name: 'Typing input', exact: true });
  await expect(field).toHaveValue('а');
  await expect(page.locator('.exercise')).toHaveText('кот');
  await expect(page.getByTestId('progress')).toHaveText('1 / 3');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.getByRole('button', { name: 'Default mode', exact: true })).toBeVisible();

  await field.press('Backspace');
  await page.keyboard.insertText('кот');
  await expect(page.getByText(/^Complete\./)).toBeVisible();
  await expect(page.getByTestId('progress')).toHaveText('3 / 3');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.locator('#ui-language').selectOption('ru');
  await expect(page.getByText(/^Готово\./)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toHaveValue('кот');
  await expect(page.getByTestId('errors')).toHaveText('1');
});

test('falls back to Russian for an unsupported saved language', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('typica.language', 'unsupported'));
  await page.goto('/');
  await expect(page.locator('#ui-language')).toHaveValue('ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.getByRole('button', { name: 'Свой текст', exact: true })).toBeVisible();
});

test('still switches language when localStorage is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Storage is unavailable', 'SecurityError');
      },
    });
  });
  await page.goto('/');
  await expect(page.locator('#ui-language')).toHaveValue('ru');
  await page.locator('#ui-language').selectOption('en');
  await expect(page.getByRole('button', { name: 'Custom text', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Typica — typing practice');
});
