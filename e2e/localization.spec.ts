import { expect, test } from '@playwright/test';

test('starts in English, switches interface and text language, and restores the preference', async ({
  page,
}) => {
  await page.goto('/');
  const language = page.locator('.language-button');
  await expect(language).toHaveAccessibleName('Switch to Russian');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Typica — typing practice');
  await expect(page.locator('.language-badge')).toHaveText('en');
  const englishText = await page.locator('.exercise').innerText();
  const englishDescription = await page.locator('meta[name="description"]').getAttribute('content');
  expect(englishDescription).toBeTruthy();

  await language.click();
  await expect(language).toHaveAccessibleName('Переключить на английский');
  await expect(page.getByRole('button', { name: 'Текст', exact: true })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Начать заново', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page).toHaveTitle('Typica — тренировка печати');
  await expect(page.locator('.language-badge')).toHaveText('ru');
  await expect(page.locator('.exercise')).not.toHaveText(englishText);
  await expect(page.locator('meta[name="description"]')).not.toHaveAttribute(
    'content',
    englishDescription!,
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /\S/);
  expect(await page.evaluate(() => localStorage.getItem('typica.language'))).toBe('ru');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page).toHaveTitle('Typica — тренировка печати');
  await language.click();
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Text', exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill('My text');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await expect(page.locator('.exercise')).toHaveText('My text');
  await expect(page.getByRole('textbox', { name: 'Typing input', exact: true })).toBeFocused();
});

test('starts a fresh localized catalog exercise when language changes from a custom session', async ({
  page,
}) => {
  await page.goto('/');
  const englishText = await page.locator('.exercise').innerText();
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill('cat');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.keyboard.insertText('cz');
  await expect(page.getByTestId('errors')).toHaveText('1');

  await page.locator('.language-button').click();
  const confirmation = page.getByRole('dialog', { name: 'Reset this session?', exact: true });
  await expect(confirmation).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await confirmation.getByRole('button', { name: 'Reset and continue', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toHaveValue('');
  await expect(page.locator('.exercise')).not.toHaveText('cat');
  await expect(page.locator('.exercise')).not.toHaveText(englishText);
  await expect(page.getByTestId('progress')).toHaveText(/^0 \/ /);
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await expect(page.locator('.pause')).toBeDisabled();
  await page.locator('.language-button').click();
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.exercise')).not.toHaveText('cat');
  await expect(page.getByRole('textbox', { name: 'Typing input', exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page.locator('#practice-text')).toHaveAttribute('value', /^en-/);
  await expect(page.getByRole('textbox', { name: 'Your practice text', exact: true })).toHaveValue(
    '',
  );
});

test('falls back to English for an unsupported saved language', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('typica.language', 'unsupported'));
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: 'Text', exact: true })).toBeVisible();
});

test('persists only application preferences across reload, never the session or editor draft', async ({
  page,
}) => {
  await page.goto('/');
  await page.locator('.language-button').click();
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true }).fill('кот');
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  await page.keyboard.insertText('ка');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true })
    .fill('unsaved draft');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.exercise')).not.toHaveText('кот');
  await expect(page.getByTestId('progress')).toHaveText(/^0 \/ /);
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await expect(page.getByTestId('speed')).toHaveText('0');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true }),
  ).toHaveValue('');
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
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.locator('.language-button').click();
  await expect(page.getByRole('button', { name: 'Текст', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page).toHaveTitle('Typica — тренировка печати');
});
