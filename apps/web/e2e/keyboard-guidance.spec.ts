import { expect, test, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

const drawer = (page: Page) => page.locator('app-keyboard-drawer');
const key = (page: Page, code: string) => drawer(page).locator(`[data-code="${code}"]`);
const guided = (page: Page) => drawer(page).locator('.guided');
const field = (page: Page) => page.locator('.capture');

async function useText(page: Page, text: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog');
  await editor.locator('textarea').fill(text);
  await editor.locator('.apply').click();
  await expect(editor).not.toBeVisible();
  await drawer(page).locator('.keyboard-handle button').click();
  await expect(field(page)).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'keyboard', { configurable: true, value: undefined });
  });
  await page.goto('/en/practice/');
});

test('guides the next character, restores its tint after release and stops when finished', async ({
  page,
}) => {
  await useText(page, 'aabc');
  await expect(key(page, 'KeyA')).toHaveClass(/guided/);
  const resting = await key(page, 'KeyA')
    .locator('.keycap')
    .evaluate((element) => getComputedStyle(element).fill);
  expect(resting).not.toBe('rgba(0, 0, 0, 0)');

  await page.keyboard.down('a');
  await expect(field(page)).toHaveValue('a');
  await expect(key(page, 'KeyA')).toHaveClass(/guided/);
  await expect(key(page, 'KeyA').locator('.keycap')).toHaveCSS('fill', 'rgb(83, 170, 128)');
  await page.keyboard.up('a');
  await expect(key(page, 'KeyA').locator('.keycap')).toHaveCSS('fill', resting);

  await page.keyboard.press('a');
  await expect(key(page, 'KeyA')).not.toHaveClass(/guided/);
  await expect(key(page, 'KeyB')).toHaveClass(/guided/);
  await page.keyboard.press('b');
  await expect(key(page, 'KeyC')).toHaveClass(/guided/);
  await page.keyboard.press('c');
  await expect(guided(page)).toHaveCount(0);
});

test('strengthens finger colors and synchronizes the guidance toggle across both settings panels', async ({
  page,
}) => {
  await useText(page, 'fg');
  await drawer(page).locator('.settings-handle button').click();
  await page.locator('#keyboard-options-colors').check();
  const fill = (code: string) =>
    key(page, code)
      .locator('.keycap')
      .evaluate((element) => getComputedStyle(element).fill);
  expect(await fill('KeyF')).not.toBe(await fill('KeyG'));

  await page.locator('#keyboard-options-guidance').uncheck();
  await expect(guided(page)).toHaveCount(0);
  expect(await fill('KeyF')).toBe(await fill('KeyG'));
  await page.locator('#keyboard-options-guidance').check();
  await expect(key(page, 'KeyF')).toHaveClass(/guided/);
  await page.keyboard.press('Escape');

  await page.locator('.settings-button').click();
  const settings = page.locator('app-settings-panel dialog');
  await expect(settings.locator('#keyboard-guidance')).toBeChecked();
  await settings.locator('#keyboard-guidance').uncheck();
  await settings.locator('.done').click();
  await expect(guided(page)).toHaveCount(0);
  await page.reload();
  await drawer(page).locator('.keyboard-handle button').click();
  await expect(guided(page)).toHaveCount(0);
  await drawer(page).locator('.settings-handle button').click();
  await expect(page.locator('#keyboard-options-guidance')).not.toBeChecked();
});

test('uses the selected text language for guidance without following physical keyboard input', async ({
  page,
}) => {
  await chooseLanguage(page, 'ru');
  await useText(page, 'фы');
  await expect(key(page, 'KeyA')).toContainText('Ф');
  await expect(key(page, 'KeyA')).toHaveClass(/guided/);

  await field(page).dispatchEvent('keydown', { key: 'q', code: 'KeyQ', bubbles: true });
  await field(page).dispatchEvent('keyup', { key: 'q', code: 'KeyQ', bubbles: true });
  await expect(key(page, 'KeyA')).toContainText('Ф');
  await expect(key(page, 'KeyA')).toHaveClass(/guided/);
  await expect(page.locator('.exercise')).toHaveText('фы');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await chooseLanguage(page, 'en');
  await expect(key(page, 'KeyA')).toContainText('A');
});

for (const caret of ['underline', 'block'] as const) {
  test(`keeps the ${caret} caret red on an error and guides Backspace before retrying`, async ({
    page,
  }) => {
    await useText(page, 'ab');
    if (caret === 'block') {
      await page.locator('.settings-button').click();
      const settings = page.locator('app-settings-panel dialog');
      await settings.locator('input[name="caret-style"][value="block"]').check();
      await settings.locator('.done').click();
    }
    await field(page).focus();
    await page.keyboard.type('ax');
    await expect(field(page)).toHaveValue('ax');
    const cursor = page.locator('.exercise .current');
    await expect(cursor).toHaveText('b');
    await expect(cursor).toHaveClass(/incorrect.*correction|correction.*incorrect/);
    expect(
      await page
        .locator('.typing-caret')
        .evaluate((element) => getComputedStyle(element).getPropertyValue('--caret-ink').trim()),
    ).toBe('#e2486c');
    await expect(key(page, 'Backspace')).toHaveClass(/guided/);
    await expect(guided(page)).toHaveCount(1);

    await page.keyboard.press('b');
    await expect(field(page)).toHaveValue('ax');
    await expect(cursor).toHaveText('b');
    await page.keyboard.press('Backspace');
    await expect(field(page)).toHaveValue('a');
    await expect(cursor).toHaveText('b');
    await expect(cursor).not.toHaveClass(/incorrect|correction/);
    await expect(key(page, 'Backspace')).not.toHaveClass(/guided/);
    await expect(key(page, 'KeyB')).toHaveClass(/guided/);
    await page.keyboard.press('b');
    await expect(guided(page)).toHaveCount(0);
    await expect(page.locator('app-results-dialog dialog')).toBeVisible();
  });
}

test('keeps advancing and guiding the next character when stop on error is disabled', async ({
  page,
}) => {
  await useText(page, 'abcd');
  await page.locator('.settings-button').click();
  const settings = page.locator('app-settings-panel dialog');
  await settings.locator('#stop-on-error').uncheck();
  await settings.locator('.done').click();
  await field(page).focus();
  await page.keyboard.type('ax');
  await expect(page.locator('.exercise .current')).toHaveText('c');
  await expect(page.locator('.exercise .current')).not.toHaveClass(/correction/);
  await expect(key(page, 'KeyC')).toHaveClass(/guided/);
  await expect(key(page, 'Backspace')).not.toHaveClass(/guided/);
  await page.keyboard.press('Backspace');
  await expect(field(page)).toHaveValue('a');
  await expect(page.locator('.exercise .current')).toHaveText('b');
});
