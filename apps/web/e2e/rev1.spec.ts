import { expect, test, type Locator, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

const typingField = (page: Page) => page.getByRole('textbox', { name: 'Поле набора', exact: true });
const results = (page: Page) => page.locator('app-results-dialog dialog');
const settings = (page: Page) => page.locator('app-settings-panel dialog');

async function useText(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  await expect(typingField(page)).toBeFocused();
}

async function selectPassage(page: Page, id: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  await page.locator('#practice-text').click();
  const options = page.locator('#practice-text-options [role="option"]');
  await options.nth(Number(id.split('-')[1]) - 1).click();
  await page.locator('app-custom-text-dialog .apply').click();
}

async function selectedPassage(
  page: Page,
  expected: string | RegExp = /^[a-z]{2}-\d{3}$/,
): Promise<string> {
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-text')).toBeVisible();
  await expect(page.locator('#practice-text')).toHaveAttribute('value', expected);
  const id = await page.locator('#practice-text').getAttribute('value');
  await page.keyboard.press('Escape');
  return id!;
}

async function openSettings(page: Page): Promise<void> {
  await page.locator('.settings-button').click();
  await expect(settings(page)).toBeVisible();
}

async function closeSettings(page: Page): Promise<void> {
  await settings(page).locator('.done').click();
  await expect(settings(page)).not.toBeVisible();
}

async function expectWithinViewport(dialog: Locator, page: Page): Promise<void> {
  const box = await dialog.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('typica.language')) localStorage.setItem('typica.language', 'ru');
  });
  await page.goto('/ru/practice/');
});

test('freezes a result, reopens it, repeats the exercise and moves to another text', async ({
  page,
}) => {
  await useText(page, 'кот');
  await page.keyboard.insertText('к');
  await expect(page.getByTestId('time')).toHaveText('00:01');
  await page.keyboard.insertText('а');
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText('от');
  await expect(results(page)).toBeVisible();
  await expect(page.getByTestId('result-errors')).toHaveText('1');
  const finalTime = await page.getByTestId('result-time').innerText();
  // The result reveal animates the visible number; wait for its announced final value.
  await expect(page.getByTestId('result-speed')).toHaveText(
    (await page.getByTestId('result-speed').getAttribute('aria-label'))!,
  );
  const finalSpeed = await page.getByTestId('result-speed').innerText();
  expect(Number(finalSpeed)).toBeGreaterThan(0);
  expect(await results(page).evaluate((dialog) => dialog.contains(document.activeElement))).toBe(
    true,
  );

  await page.keyboard.press('Escape');
  await expect(results(page)).not.toBeVisible();
  await expect(typingField(page)).toBeFocused();
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText('лишнее');
  // Wait across timer ticks to catch a completed clock continuing in the background.
  await page.waitForTimeout(1100);
  await expect(typingField(page)).toHaveValue('кот');
  await page.getByRole('button', { name: 'Готово. Посмотреть результат', exact: true }).click();
  await expect(results(page)).toBeVisible();
  await expect(page.getByTestId('result-time')).toHaveText(finalTime);
  await expect(page.getByTestId('result-speed')).toHaveText(finalSpeed);
  await expect(page.getByTestId('result-errors')).toHaveText('1');

  await page.getByRole('button', { name: 'Повторить текст', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Сбросить тренировку?', exact: true });
  await expect(confirmation).not.toBeVisible();
  await expect(results(page)).not.toBeVisible();
  await expect(typingField(page)).toBeFocused();
  await expect(typingField(page)).toHaveValue('');
  await expect(page.locator('.exercise')).toHaveText('кот');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.getByTestId('progress')).toHaveText('0 / 3');
  await page.keyboard.insertText('кот');
  await expect(results(page)).toBeVisible();
  await page.getByRole('button', { name: 'Следующий текст', exact: true }).click();
  await expect(confirmation).not.toBeVisible();
  await expect(results(page)).not.toBeVisible();
  await expect(page.locator('.exercise')).not.toHaveText('кот');
  expect(await selectedPassage(page)).toMatch(/^ru-\d{3}$/);
  await expect(typingField(page)).toBeFocused();
  await expect(typingField(page)).toHaveValue('');
  await expect(page.getByTestId('progress')).toHaveText(/^0 \/ /);
});

test('uses five characters per WPM and counts completed words without resetting an active session', async ({
  page,
}) => {
  await useText(page, 'кот и дом!');
  await page.keyboard.insertText('кот');
  await openSettings(page);
  await settings(page).locator('input[name="speed-unit"][value="wpm"]').check();
  await settings(page).locator('input[name="progress-unit"][value="words"]').check();
  await closeSettings(page);
  await expect(typingField(page)).toHaveValue('кот');
  await expect(page.getByTestId('progress')).toHaveText('1 / 3');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1');
  await expect(page.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '3');
  await typingField(page).focus();
  await page.keyboard.insertText(' и дом!');
  await expect(results(page)).toBeVisible();
  await expect(page.getByTestId('result-speed')).toHaveText(
    (await page.getByTestId('result-speed').getAttribute('aria-label'))!,
  );
  const wpm = Number(await page.getByTestId('result-speed').innerText());
  expect(wpm).toBeGreaterThan(0);
  await expect(results(page)).toContainText('слов/мин');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('progress')).toHaveText('3 / 3');
  await openSettings(page);
  await settings(page).locator('input[name="speed-unit"][value="cpm"]').check();
  await closeSettings(page);
  const cpm = Number(await page.getByTestId('speed').innerText());
  expect(cpm).toBeGreaterThan(wpm);
  // Both displayed units round independently; compare the same frozen result.
  expect(wpm).toBeGreaterThanOrEqual(Math.floor(cpm / 5));
  expect(wpm).toBeLessThanOrEqual(Math.ceil(cpm / 5));
});

test('persists font, units and hidden metrics while keeping complete results available', async ({
  page,
}) => {
  await useText(page, 'кот');
  await openSettings(page);
  await settings(page).locator('#practice-font-size').fill('27');
  await settings(page).locator('input[name="speed-unit"][value="wpm"]').check();
  await settings(page).locator('input[name="progress-unit"][value="words"]').check();
  for (const id of ['show-time', 'show-speed', 'show-errors', 'show-progress']) {
    await settings(page).locator(`#${id}`).uncheck();
  }
  await closeSettings(page);
  await expect(page.locator('.exercise')).toHaveCSS('font-size', '27px');
  for (const id of ['time', 'speed', 'errors', 'progress']) {
    await expect(page.getByTestId(id)).not.toBeVisible();
  }
  await typingField(page).focus();
  await page.keyboard.insertText('к');
  await page.waitForTimeout(100);
  await page.keyboard.insertText('а');
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText('от');
  await expect(results(page)).toBeVisible();
  await expect(page.getByTestId('result-time')).toBeVisible();
  await expect(page.getByTestId('result-speed')).toBeVisible();
  await expect(page.getByTestId('result-errors')).toHaveText('1');

  await page.reload();
  await expect(results(page)).not.toBeVisible();
  await expect(typingField(page)).toHaveValue('');
  await expect(page.locator('.exercise')).toHaveCSS('font-size', '27px');
  for (const id of ['time', 'speed', 'errors', 'progress']) {
    await expect(page.getByTestId(id)).not.toBeVisible();
  }
  await openSettings(page);
  await expect(settings(page).locator('#practice-font-size')).toHaveValue('27');
  for (const id of ['show-time', 'show-speed', 'show-errors', 'show-progress']) {
    await expect(settings(page).locator(`#${id}`)).not.toBeChecked();
    await settings(page).locator(`#${id}`).check();
  }
  await expect(settings(page).locator('input[name="speed-unit"][value="wpm"]')).toBeChecked();
  await expect(settings(page).locator('input[name="progress-unit"][value="words"]')).toBeChecked();
  await closeSettings(page);
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await expect(page.getByTestId('speed')).toHaveText('0');
  await expect(page.getByTestId('errors')).toHaveText('0');
});

test('offers all texts in the chosen text language and avoids a repeated random passage', async ({
  page,
}) => {
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-text-options [role="option"]')).toHaveCount(50);
  await page.keyboard.press('Escape');
  await selectPassage(page, 'ru-050');
  await expect(page.locator('.source')).toHaveAttribute('href', /^https:\/\/ru\.wikisource\.org\//);
  const russianText = await page.locator('.exercise').innerText();
  await page.keyboard.insertText(russianText[0]);
  await chooseLanguage(page, 'en');
  const confirmation = page.getByRole('dialog', { name: 'Сбросить тренировку?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Сбросить и продолжить', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('#text-language')).toHaveCount(0);
  await expect(page.locator('.exercise')).not.toHaveText(russianText);
  await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toHaveValue('');
  expect(await selectedPassage(page)).toMatch(/^en-\d{3}$/);
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-text-options [role="option"]')).toHaveCount(50);
  await page.keyboard.press('Escape');
  await expect(page.locator('.yo-button')).not.toBeVisible();
  await selectPassage(page, 'en-050');
  await expect(page.locator('.source')).toHaveAttribute('href', /^https:\/\/www\.gutenberg\.org\//);
  for (let index = 0; index < 4; index += 1) {
    const previousText = await page.locator('.exercise').innerText();
    await page.getByRole('button', { name: 'Случайный текст', exact: true }).click();
    await expect(page.locator('.exercise')).not.toHaveText(previousText);
    expect(await selectedPassage(page)).toMatch(/^en-\d{3}$/);
  }
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  expect(await selectedPassage(page)).toMatch(/^en-\d{3}$/);
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-text-options [role="option"]')).toHaveCount(50);
});

test('accepts е for ё without changing the exercise, but rejects ё for е', async ({ page }) => {
  await useText(page, 'Ёжик, ещё е\u0308лка и Е\u0308лка.');
  await expect(page.locator('.yo-button')).toHaveCount(0);
  await expect(page.locator('.exercise')).toHaveText('Ёжик, ещё е\u0308лка и Е\u0308лка.');
  await page.keyboard.insertText('Ежик, еще елка и Елка.');
  await expect(results(page)).toBeVisible();
  await expect(page.getByTestId('result-errors')).toHaveText('0');
  await page.keyboard.press('Escape');
  await useText(page, 'елка');
  await page.keyboard.insertText('ё');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(typingField(page)).toHaveValue('');
  // Start with a valid character, then verify the same asymmetric rule inside a session.
  await useText(page, 'аелка');
  await page.keyboard.insertText('аё');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.keyboard.insertText('лка');
  await expect(typingField(page)).toHaveValue('аё');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText('елка');
  await expect(results(page)).toBeVisible();
});

test('fits maximum-font settings and results into a narrow viewport', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openSettings(page);
  await settings(page).locator('#practice-font-size').fill('32');
  await expectWithinViewport(settings(page), page);
  await page.screenshot({ path: testInfo.outputPath('settings-390x844.png') });
  await closeSettings(page);
  await expect(page.locator('.exercise')).toHaveCSS('font-size', '32px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('practice-32px-390x844.png'), fullPage: true });
  await useText(page, 'Съешь ещё этих мягких французских булок, да выпей чаю.');
  await page.keyboard.insertText('С');
  await page.waitForTimeout(100);
  await page.keyboard.insertText('ъешь ещё этих мягких французских булок, да выпей чаю.');
  await expect(results(page)).toBeVisible();
  await expectWithinViewport(results(page), page);
  await expect(
    results(page).getByRole('button', { name: 'Повторить текст', exact: true }),
  ).toBeInViewport();
  await expect(
    results(page).getByRole('button', { name: 'Следующий текст', exact: true }),
  ).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('results-390x844.png') });
});
