import { expect, test } from '@playwright/test';
import { openCustomTextEditor } from './helpers/editor';
import { chooseInterfaceLanguage, chooseLanguage } from './helpers/language';

test('changes and persists the text and interface languages independently', async ({ page }) => {
  await page.goto('/en/practice/');
  const language = page.locator('.language-button');
  await expect(language).toHaveAccessibleName('Choose practice language');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Typing practice — Typica');
  await expect(page.locator('.language-badge')).toHaveText('en');
  const englishDescription = await page.locator('meta[name="description"]').getAttribute('content');

  await chooseLanguage(page, 'ru');
  await expect(language).toHaveAccessibleName('Choose practice language');
  await expect(page.getByRole('button', { name: 'Text', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page).toHaveTitle('Typing practice — Typica');
  await expect(page.locator('.language-badge')).toHaveText('ru');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    'content',
    englishDescription!,
  );
  expect(await page.evaluate(() => localStorage.getItem('typica.language'))).toBe('en');
  expect(await page.evaluate(() => localStorage.getItem('typica.textLanguage'))).toBe('ru');

  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page.locator('.catalog-list input[name=practice-text]:checked')).toBeVisible();
  await expect(page.locator('.catalog-list input[name=practice-text]:checked')).toHaveValue(/^ru-/);
  await page.locator('app-custom-text-dialog #custom-tab').click();
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill('кот');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.keyboard.insertText('к');
  await chooseInterfaceLanguage(page, 'ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page).toHaveTitle('Практика печати — Typica');
  await expect(page.locator('.exercise')).toHaveText('кот');
  await expect(page.locator('.capture')).toHaveValue('к');
  await expect(page.locator('app-reset-confirm-dialog dialog')).not.toBeVisible();
  await expect(page.locator('meta[name="description"]')).not.toHaveAttribute(
    'content',
    englishDescription!,
  );
  await expect(language).toHaveAccessibleName('Выбрать язык упражнений');

  await chooseLanguage(page, 'en');
  await page.getByRole('button', { name: 'Сбросить и продолжить', exact: true }).click();
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.language-badge')).toHaveText('en');
});

test('starts a fresh localized catalog exercise when language changes from a custom session', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  const englishText = await page.locator('.exercise').innerText();
  await openCustomTextEditor(page);
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill('cat');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.keyboard.insertText('cz');
  await expect(page.getByTestId('errors')).toHaveText('1');

  await chooseLanguage(page, 'ru');
  const confirmation = page.getByRole('dialog', { name: 'Reset this session?', exact: true });
  await expect(confirmation).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await confirmation.getByRole('button', { name: 'Reset and continue', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Typing input', exact: true })).toHaveValue('');
  await expect(page.locator('.exercise')).not.toHaveText('cat');
  await expect(page.locator('.exercise')).not.toHaveText(englishText);
  await expect(page.getByTestId('progress')).toHaveText(/^0 \/ /);
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await expect(page.locator('.pause')).toBeDisabled();
  await chooseLanguage(page, 'en');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.exercise')).not.toHaveText('cat');
  await expect(page.getByRole('textbox', { name: 'Typing input', exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page.locator('.catalog-list input[name=practice-text]:checked')).toBeVisible();
  await expect(page.locator('.catalog-list input[name=practice-text]:checked')).toHaveValue(/^en-/);
  await page.locator('app-custom-text-dialog #custom-tab').click();
  await expect(page.getByRole('textbox', { name: 'Your practice text', exact: true })).toHaveValue(
    '',
  );
});

test('falls back to English for an unsupported saved language', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('typica.language', 'unsupported'));
  await page.goto('/en/practice/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: 'Text', exact: true })).toBeVisible();
});

test('persists only application preferences across reload, never the session or editor draft', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await chooseLanguage(page, 'ru');
  await chooseInterfaceLanguage(page, 'ru');
  await expect(page.getByRole('button', { name: 'Текст', exact: true })).toBeVisible();
  await openCustomTextEditor(page);
  await page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true }).fill('кот');
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  await page.keyboard.insertText('ка');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.getByRole('button', { name: 'Текст', exact: true })).toBeVisible();
  await openCustomTextEditor(page);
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
  await expect(page.getByRole('button', { name: 'Текст', exact: true })).toBeVisible();
  await openCustomTextEditor(page);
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
  await page.goto('/en/practice/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await chooseLanguage(page, 'ru');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await chooseInterfaceLanguage(page, 'ru');
  await expect(page.getByRole('button', { name: 'Текст', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page).toHaveTitle('Практика печати — Typica');
});
