import { expect, test } from '@playwright/test';

const locales = [
  ['en', 'en'],
  ['ru', 'ru'],
  ['es', 'es'],
  ['pt-br', 'pt-BR'],
  ['pt-pt', 'pt-PT'],
  ['it', 'it'],
  ['de', 'de'],
  ['fr', 'fr'],
];

test('home has two large native links and localized direct URLs override saved preferences', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('typica.language', 'ru'));
  for (const [prefix, lang] of locales) {
    await page.goto(`/${prefix}/`);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.locator('.home-actions a')).toHaveCount(2);
    await expect(page.getByRole('link', { name: 'Practice', exact: true })).toHaveAttribute(
      'href',
      `/${prefix}/practice/`,
    );
    await expect(page.getByRole('link', { name: 'Typing Test', exact: true })).toHaveAttribute(
      'href',
      `/${prefix}/test/`,
    );
    await expect(page.locator('.home-content h1')).toBeVisible();
    await expect(page.locator('.interface-languages a').last()).toHaveText('Русский');
  }
});

test('interface navigation preserves a practice session and supports back, forward and reload', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  const input = page.locator('app-typing-text textarea');
  await expect(input).toBeVisible();
  const exercise = await page.locator('app-typing-text .exercise').textContent();
  const textLanguage = await page.evaluate(() => localStorage.getItem('typica.textLanguage'));
  const first = await page.locator('app-typing-text .letter').first().textContent();
  await input.pressSequentially(first ?? 'a');
  await expect(page.locator('app-typing-text .letter.correct')).toHaveCount(1);
  const progress = await page.locator('app-typing-text .letter.correct').count();
  await page.locator('.interface-languages summary').click();
  await page
    .locator('.interface-languages')
    .getByRole('link', { name: 'Deutsch', exact: true })
    .click();
  await expect(page).toHaveURL(/\/de\/practice\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('app-typing-text .letter.correct')).toHaveCount(progress);
  expect(await page.locator('app-typing-text .exercise').textContent()).toBe(exercise);
  expect(await page.evaluate(() => localStorage.getItem('typica.textLanguage'))).toBe(textLanguage);
  await page.goBack();
  await expect(page).toHaveURL(/\/en\/practice\/$/);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('app-typing-text .letter.correct')).toHaveCount(progress);
  await page.goForward();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(input).toBeVisible();
});

test('language links retain the current screen and logo returns home', async ({ page }) => {
  for (const screen of ['test', 'history', 'account']) {
    await page.goto(`/pt-br/${screen}/`);
    await page.locator('.interface-languages summary').click();
    await page
      .locator('.interface-languages')
      .getByRole('link', { name: 'Português (Portugal)', exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`/pt-pt/${screen}/$`));
    await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT');
    await expect(page.locator('app-brand a')).toHaveAttribute('href', '/pt-pt/');
    await page.locator('app-brand a').click();
    await expect(page).toHaveURL(/\/pt-pt\/$/);
    await expect(page.locator('.home-actions')).toBeVisible();
  }
});

test('modified link clicks open a new tab and unknown routes show a not-found screen', async ({
  page,
  context,
}) => {
  await page.goto('/fr/');
  const newPage = context.waitForEvent('page');
  await page
    .getByRole('link', { name: 'Practice', exact: true })
    .click({ modifiers: ['ControlOrMeta'] });
  const tab = await newPage;
  await tab.waitForLoadState();
  await expect(tab).toHaveURL(/\/fr\/practice\/$/);
  await tab.close();
  await expect(page).toHaveURL(/\/fr\/$/);
  await page.goto('/fr/does-not-exist/');
  await expect(page.getByRole('heading', { name: 'Page introuvable' })).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow');
});
