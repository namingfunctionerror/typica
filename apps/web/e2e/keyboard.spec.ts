import { expect, test, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

const drawer = (page: Page) => page.locator('app-keyboard-drawer');
const handle = (page: Page) => drawer(page).locator('.keyboard-handle button');
const keyboard = (page: Page) => drawer(page).locator('app-keyboard.main-keyboard');
const key = (page: Page, code: string) => drawer(page).locator(`[data-code="${code}"]`);
const field = (page: Page) => page.locator('.capture');
const settings = (page: Page) => page.locator('app-settings-panel dialog');

async function openSettings(page: Page): Promise<void> {
  await page.locator('.settings-button').click();
  await expect(settings(page)).toBeVisible();
}

async function closeSettings(page: Page): Promise<void> {
  await settings(page).locator('.done').click();
  await expect(settings(page)).not.toBeVisible();
}

async function useText(page: Page, text: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog');
  await editor.locator('textarea').fill(text);
  await editor.locator('.apply').click();
  await expect(editor).not.toBeVisible();
  await expect(field(page)).toBeFocused();
}

async function dragHandle(page: Page, distance: number, cancel = false): Promise<void> {
  const bounds = (await handle(page).boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + distance, { steps: 12 });
  if (cancel) {
    await handle(page).dispatchEvent('pointercancel', {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
    });
  }
  await page.mouse.up();
  // Let the compatibility click and its following render finish before asserting.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  // Keep the undetected-layout fallback independent of the machine running Chrome.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'keyboard', { configurable: true, value: undefined });
  });
  await page.goto('/en/practice/');
});

test('opens by click, moves the exercise upwards, and preserves typing focus', async ({ page }) => {
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(handle(page)).toHaveAccessibleName('Show keyboard');
  await field(page).focus();
  const originalTop = (await page.locator('.workspace').boundingBox())!.y;

  await handle(page).click();
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(handle(page)).toHaveAccessibleName('Hide keyboard');
  await expect(keyboard(page)).toBeInViewport();
  await expect(field(page)).toBeFocused();
  await expect
    .poll(async () => (await page.locator('.workspace').boundingBox())!.y)
    .toBeLessThan(originalTop - 20);

  await handle(page).click();
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(field(page)).toBeFocused();
  await expect
    .poll(async () => Math.abs((await page.locator('.workspace').boundingBox())!.y - originalTop))
    .toBeLessThan(2);

  await handle(page).focus();
  await page.keyboard.press('Enter');
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(handle(page)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'false');
});

test('drags both ways without a second toggle and restores state after pointer cancellation', async ({
  page,
}) => {
  await field(page).focus();
  await dragHandle(page, -220);
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(field(page)).toBeFocused();
  await dragHandle(page, 200, true);
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'true');
  await dragHandle(page, 220);
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(field(page)).toBeFocused();
  await dragHandle(page, -200, true);
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'false');
  await handle(page).click();
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'true');
});

test('updates language, finger colors and numpad live, and persists all keyboard preferences', async ({
  page,
}) => {
  await handle(page).click();
  await expect(key(page, 'KeyQ')).toContainText('Q');
  await expect(drawer(page).locator('.numpad-clip')).toHaveAttribute('aria-hidden', 'true');
  const plainFill = await key(page, 'KeyA')
    .locator('rect')
    .first()
    .evaluate((element) => getComputedStyle(element).fill);

  await openSettings(page);
  await expect(
    settings(page).getByRole('switch', { name: 'Show Keyboard', exact: true }),
  ).toBeChecked();
  await settings(page).getByRole('radio', { name: 'Finger positions', exact: true }).check();
  await settings(page).getByRole('switch', { name: 'Show numpad', exact: true }).check();
  await expect(key(page, 'Numpad0')).toHaveCount(1);
  await expect(key(page, 'KeyA').locator('rect').first()).not.toHaveCSS('fill', plainFill);
  await closeSettings(page);
  await chooseLanguage(page, 'ru');
  await expect(key(page, 'KeyQ')).toContainText('Й');
  await expect(handle(page)).toHaveAccessibleName('Hide keyboard');

  await page.reload();
  await handle(page).click();
  await expect(key(page, 'KeyQ')).toContainText('Й');
  await expect(key(page, 'Numpad0')).toHaveCount(1);
  await expect(key(page, 'KeyA').locator('rect').first()).not.toHaveCSS('fill', plainFill);
  await openSettings(page);
  await settings(page).locator('#show-keyboard').uncheck();
  await expect(drawer(page)).toHaveCount(0);
  await expect(settings(page).locator('#keyboard-color-mode')).toHaveCount(0);
  await expect(settings(page).locator('#keyboard-numpad')).toHaveCount(0);
  await closeSettings(page);
  await page.reload();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.locator('.keyboard-handle')).toHaveCount(0);
  await openSettings(page);
  await expect(settings(page).locator('#show-keyboard')).not.toBeChecked();
  await settings(page).locator('#show-keyboard').check();
  await expect(
    settings(page).getByRole('radio', { name: 'Finger positions', exact: true }),
  ).toBeChecked();
  await expect(settings(page).locator('#keyboard-numpad')).toBeChecked();
  await closeSettings(page);
  await expect(handle(page)).toHaveAttribute('aria-expanded', 'false');
});

test('highlights held practice keys, clears on keyup and blur, and ignores dialogs', async ({
  page,
}) => {
  await useText(page, 'abcdefghijklmnopqrstuvwxyz');
  await handle(page).click();
  await page.keyboard.down('a');
  await expect(key(page, 'KeyA')).toHaveClass(/pressed/);
  await expect(field(page)).toHaveValue('a');
  await page.keyboard.up('a');
  await expect(key(page, 'KeyA')).not.toHaveClass(/pressed/);

  await page.keyboard.down('b');
  await expect(key(page, 'KeyB')).toHaveClass(/pressed/);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await expect(keyboard(page).locator('.pressed')).toHaveCount(0);
  await page.keyboard.up('b');
  await expect(field(page)).toHaveValue('ab');

  await field(page).focus();
  await page.keyboard.down('c');
  await expect(key(page, 'KeyC')).toHaveClass(/pressed/);
  await openSettings(page);
  await expect(keyboard(page).locator('.pressed')).toHaveCount(0);
  await page.keyboard.up('c');
  await page.keyboard.down('d');
  await expect(key(page, 'KeyD')).not.toHaveClass(/pressed/);
  await page.keyboard.up('d');
  await expect(field(page)).toHaveValue('abc');
  await closeSettings(page);

  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog');
  await editor.locator('textarea').fill('');
  await page.keyboard.down('x');
  await expect(editor.locator('textarea')).toHaveValue('x');
  await expect(key(page, 'KeyX')).not.toHaveClass(/pressed/);
  await page.keyboard.up('x');
  await expect(field(page)).toHaveValue('abc');
});

test('keeps the exercise scrollable above the keyboard on short screens', async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 500 });
  await handle(page).click();
  const main = page.locator('main');
  const practiceBounds = (await main.boundingBox())!;
  const contentBounds = (await drawer(page).locator('.keyboard-content').boundingBox())!;
  expect(practiceBounds.y + practiceBounds.height).toBeLessThanOrEqual(contentBounds.y + 1);
  expect(await main.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await main.evaluate((element) => (element.scrollTop = element.scrollHeight));
  const footnoteBounds = (await page.locator('.footnote').boundingBox())!;
  expect(footnoteBounds.y + footnoteBounds.height).toBeLessThan(contentBounds.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(850);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(500);
});

test('grabs the rendered position when an opening animation is interrupted', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await handle(page).click();
  await drawer(page)
    .locator('.keyboard-sheet')
    .evaluate((sheet) => {
      const transition = sheet.getAnimations()[0];
      transition.pause();
      transition.currentTime = 60;
    });
  const before = (await handle(page).boundingBox())!;
  const x = before.x + before.width / 2;
  const y = before.y + before.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await expect
    .poll(async () => Math.abs((await handle(page).boundingBox())!.y - before.y))
    .toBeLessThan(2);
  await page.mouse.move(x, y - 10);
  await expect
    .poll(async () => Math.abs((await handle(page).boundingBox())!.y - (before.y - 10)))
    .toBeLessThan(2);
  await page.mouse.up();
});
