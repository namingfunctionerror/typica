import { expect, test, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

async function choose(page: Page, id: string, label: string): Promise<void> {
  await page.locator('#' + id).click();
  await page
    .locator('#' + id + '-options')
    .getByRole('option', { name: label, exact: true })
    .click();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'ru');
    Math.random = () => 0;
  });
  await page.goto('/ru/practice/');
});

test('filters classics by theme and applies only the chosen passage', async ({ page }) => {
  const exercise = page.locator('.exercise');
  const original = await exercise.textContent();
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-category')).toHaveText('Классика');
  await page.locator('#practice-category').click();
  await expect(page.locator('#practice-category-options').getByRole('option')).toHaveText([
    'Все категории',
    'Классика',
  ]);
  await page.locator('#practice-category').press('Escape');
  await choose(page, 'practice-tag', 'Природа');
  await page.locator('#practice-text').click();
  const choices = page.locator('#practice-text-options').getByRole('option');
  expect(await choices.count()).toBeGreaterThan(1);
  expect(await choices.count()).toBeLessThan(50);
  const selectedTitle = await choices.last().innerText();
  await choices.last().click();
  await expect(page.locator('#practice-text')).toHaveText(selectedTitle);
  const selectedId = await page.locator('#practice-text').getAttribute('value');
  await expect(exercise).toHaveText(original!);
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  await expect(exercise).toHaveAttribute('lang', 'ru');
  await expect(exercise).not.toHaveText(original!);
  await expect(page.locator('.footnote .tag-badge, .footnote .category-badge')).toHaveCount(0);
  await expect(page.locator('.source')).toHaveAttribute('href', /^https:\/\//);
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-category')).toHaveText('Классика');
  await expect(page.locator('#practice-tag')).toHaveText('Все теги');
  await expect(page.locator('#practice-text')).toHaveAttribute('value', selectedId!);
});

test('cancel restores the active passage and clears draft filters', async ({ page }) => {
  const original = await page.locator('.exercise').textContent();
  await page.locator('.text-settings-button').click();
  const selectedId = await page.locator('#practice-text').getAttribute('value');
  await choose(page, 'practice-category', 'Все категории');
  await choose(page, 'practice-tag', 'Путешествия');
  await expect(page.locator('#practice-text')).not.toHaveAttribute('value', selectedId!);
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page.locator('.exercise')).toHaveText(original!);
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-category')).toHaveText('Классика');
  await expect(page.locator('#practice-tag')).toHaveText('Все теги');
  await expect(page.locator('#practice-text')).toHaveAttribute('value', selectedId!);
  await page.locator('#practice-text').click();
  await expect(page.locator('#practice-text-options').getByRole('option')).toHaveCount(50);
});

test('the library follows text language while category labels keep the interface language', async ({
  page,
}) => {
  await page.locator('.text-settings-button').click();
  await choose(page, 'practice-category', 'Все категории');
  await page.locator('#practice-text').click();
  const choices = page.locator('#practice-text-options').getByRole('option');
  await expect(choices).toHaveCount(50);
  expect(
    await choices.evaluateAll((options) =>
      options.every((option) => option.getAttribute('lang') === 'ru'),
    ),
  ).toBe(true);
  await page.locator('#practice-text').press('Escape');
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await chooseLanguage(page, 'en');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'en');
  await page.locator('.text-settings-button').click();
  await choose(page, 'practice-category', 'Все категории');
  await page.locator('#practice-text').click();
  await expect(choices).toHaveCount(50);
  expect(
    await choices.evaluateAll((options) =>
      options.every((option) => option.getAttribute('lang') === 'en'),
    ),
  ).toBe(true);
});

test('category and tag menus stay usable on a narrow viewport and with keyboard navigation', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.text-settings-button').click();
  const category = page.locator('#practice-category');
  await category.focus();
  await category.press('Home');
  await category.press('Enter');
  await expect(category).toHaveText('Все категории');
  await page.locator('#practice-tag').click();
  const tagMenu = page.locator('#practice-tag-options');
  await expect(tagMenu).toBeVisible();
  const box = await tagMenu.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  expect(box!.y + box!.height).toBeLessThanOrEqual(844);
  await page.locator('#practice-tag').press('End');
  await page.locator('#practice-tag').press('Enter');
  await expect(tagMenu).not.toBeVisible();
  await expect(page.locator('#practice-tag')).not.toHaveText('Все теги');
  await expect(page.locator('#practice-text')).not.toHaveText('');
  await expect(page.getByRole('dialog', { name: 'Текст', exact: true })).toBeVisible();
  expect(
    await page
      .locator('dialog[open]')
      .evaluate((element) => element.scrollWidth - element.clientWidth),
  ).toBe(0);
});
