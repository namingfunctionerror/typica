import { expect, test, type Page } from '@playwright/test';

const drawer = (page: Page) => page.locator('app-keyboard-drawer');
const keyboardHandle = (page: Page) => drawer(page).locator('app-pull-tab.keyboard-handle button');
const settingsHandle = (page: Page) => drawer(page).locator('app-pull-tab.settings-handle button');
const numpadHandle = (page: Page) => drawer(page).locator('app-pull-tab.numpad-handle button');
const options = (page: Page) => drawer(page).locator('app-keyboard-options');
const mainSettings = (page: Page) => page.locator('app-settings-panel dialog');
const key = (page: Page, code: string) => drawer(page).locator(`[data-code="${code}"]`);

async function savedNumpad(page: Page): Promise<boolean> {
  return page.evaluate(() => JSON.parse(localStorage.getItem('typica.settings')!).keyboardNumpad);
}

async function expectNumpadClosed(page: Page): Promise<void> {
  const clip = drawer(page).locator('.numpad-clip');
  await expect(clip).toHaveAttribute('aria-hidden', 'true');
  await expect.poll(async () => (await clip.boundingBox())!.width).toBeLessThan(1);
}

async function openKeyboard(page: Page): Promise<void> {
  await keyboardHandle(page).click();
  await expect(keyboardHandle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(numpadHandle(page)).toBeVisible();
}

async function dragNumpad(page: Page, distance: number, cancel = false): Promise<void> {
  const bounds = (await numpadHandle(page).boundingBox())!;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + distance, y, { steps: 12 });
  if (cancel) {
    await numpadHandle(page).dispatchEvent('pointercancel', {
      pointerId: 1,
      pointerType: 'mouse',
      isPrimary: true,
    });
  }
  await page.mouse.up();
  // Include the compatibility click so it cannot silently reverse the drag result.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
}

test('prefers settings to the left and falls back right when the viewport narrows', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2400, height: 1024 });
  await openKeyboard(page);
  await settingsHandle(page).click();
  const panel = drawer(page).locator('app-popover > [popover]');
  await expect(panel).toHaveAttribute('data-placement', 'left');
  await expect
    .poll(async () => {
      const anchor = (await settingsHandle(page).boundingBox())!;
      const bounds = (await panel.boundingBox())!;
      return Math.abs(anchor.x - bounds.x - bounds.width - 10);
    })
    .toBeLessThan(2);

  await page.setViewportSize({ width: 646, height: 680 });
  await expect(panel).toHaveAttribute('data-placement', 'right');
  await expect
    .poll(async () => {
      const anchor = (await settingsHandle(page).boundingBox())!;
      const bounds = (await panel.boundingBox())!;
      return Math.abs(bounds.x - anchor.x - anchor.width - 10);
    })
    .toBeLessThan(2);
  await expect(options(page).locator('#keyboard-options-layout')).toBeInViewport();
});

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/en/practice/');
  await page.getByRole('button', { name: 'Got it', exact: true }).click();
});

test('opens and closes the numpad by click and horizontal drag, persisting the result', async ({
  page,
}) => {
  await openKeyboard(page);
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'false');
  await expectNumpadClosed(page);

  await numpadHandle(page).click();
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(key(page, 'Numpad0')).toBeInViewport();
  await expect.poll(() => savedNumpad(page)).toBe(true);

  await page.reload();
  await openKeyboard(page);
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(key(page, 'Numpad0')).toBeInViewport();
  await numpadHandle(page).click();
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'false');
  await expectNumpadClosed(page);

  await dragNumpad(page, 140);
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(key(page, 'Numpad0')).toBeInViewport();
  await expect.poll(() => savedNumpad(page)).toBe(true);
  await dragNumpad(page, -140);
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'false');
  await expectNumpadClosed(page);
  await expect.poll(() => savedNumpad(page)).toBe(false);
});

test('rolls back cancelled numpad drags without changing the saved preference', async ({
  page,
}) => {
  await openKeyboard(page);
  await dragNumpad(page, 140, true);
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'false');
  await expectNumpadClosed(page);
  await expect.poll(() => savedNumpad(page)).toBe(false);

  await numpadHandle(page).click();
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'true');
  await dragNumpad(page, -140, true);
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(key(page, 'Numpad0')).toBeInViewport();
  await expect.poll(() => savedNumpad(page)).toBe(true);
});

test('keeps local options, the main settings panel and restored preferences in sync', async ({
  page,
}) => {
  await openKeyboard(page);
  await settingsHandle(page).click();
  await expect(options(page)).toBeVisible();
  await expect(options(page).locator('#keyboard-options-function-row')).not.toBeChecked();
  await expect(key(page, 'Escape')).toHaveCount(0);
  await options(page).locator('#keyboard-options-function-row').check();
  await options(page).locator('#keyboard-options-colors').check();
  await options(page).locator('#keyboard-options-numpad').check();
  await options(page).locator('#keyboard-options-function-row').uncheck();
  await expect(key(page, 'Escape')).toHaveCount(0);
  await expect(key(page, 'Numpad0')).toHaveCount(1);
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'true');
  // The open panel follows the gear as both keyboard width and height change.
  await expect
    .poll(async () => {
      const anchor = (await settingsHandle(page).boundingBox())!;
      const panel = (await drawer(page).locator('app-popover > [popover]').boundingBox())!;
      const centeredTop = anchor.y + (anchor.height - panel.height) / 2;
      const expectedTop = Math.max(
        8,
        Math.min(page.viewportSize()!.height - panel.height - 8, centeredTop),
      );
      return Math.max(
        Math.abs(panel.x - anchor.x - anchor.width - 10),
        Math.abs(panel.y - expectedTop),
      );
    })
    .toBeLessThan(2);

  await page.locator('.settings-button').click();
  await expect(mainSettings(page)).toBeVisible();
  await mainSettings(page).getByRole('tab', { name: 'Keyboard', exact: true }).click();
  await expect(mainSettings(page).locator('#keyboard-colors')).toBeChecked();
  await expect(mainSettings(page).locator('#keyboard-numpad')).toBeChecked();
  await expect(mainSettings(page).locator('#keyboard-function-row')).not.toBeChecked();

  await page.reload();
  await openKeyboard(page);
  await expect(key(page, 'Escape')).toHaveCount(0);
  await expect(key(page, 'Numpad0')).toBeInViewport();
  await settingsHandle(page).click();
  await expect(options(page).locator('#keyboard-options-colors')).toBeChecked();
  await expect(options(page).locator('#keyboard-options-numpad')).toBeChecked();
  await expect(options(page).locator('#keyboard-options-function-row')).not.toBeChecked();

  await page.locator('.settings-button').click();
  await mainSettings(page).getByRole('tab', { name: 'Keyboard', exact: true }).click();
  await mainSettings(page).locator('#keyboard-colors').uncheck();
  await mainSettings(page).locator('#keyboard-numpad').uncheck();
  await mainSettings(page).locator('#keyboard-function-row').check();
  await mainSettings(page).locator('.done').click();
  await expect(mainSettings(page)).not.toBeVisible();

  await settingsHandle(page).click();
  await expect(options(page).locator('#keyboard-options-colors')).not.toBeChecked();
  await expect(options(page).locator('#keyboard-options-numpad')).not.toBeChecked();
  await expect(options(page).locator('#keyboard-options-function-row')).toBeChecked();
  await expect(key(page, 'Escape')).toHaveCount(1);
  await expectNumpadClosed(page);
  await expect(numpadHandle(page)).toHaveAttribute('aria-expanded', 'false');
});

test('selects manual language and layout from the keyboard menu and shares them with full settings', async ({
  page,
}, testInfo) => {
  await openKeyboard(page);
  await settingsHandle(page).click();
  await options(page).locator('#keyboard-options-language').click();
  await options(page).getByRole('option', { name: 'English', exact: true }).click();
  await options(page).locator('#keyboard-options-layout').click();
  await options(page).getByRole('option', { name: 'Dvorak', exact: true }).click();
  await expect(options(page).getByTestId('keyboard-layout-summary')).toContainText('EN · Dvorak');
  await options(page).locator('#keyboard-options-layout').click();
  await page.keyboard.press('Escape');
  await expect(options(page)).toBeVisible();
  await expect(options(page).locator('#keyboard-options-layout')).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(drawer(page).locator('.main-keyboard [data-code="KeyD"]')).toHaveText('E');
  await expect(drawer(page).locator('.main-keyboard [data-code="KeyQ"] text')).toHaveText([
    '"',
    "'",
  ]);
  await page.screenshot({ path: testInfo.outputPath('keyboard-dvorak-menu.png') });
  await page.keyboard.press('Escape');
  await page.locator('.settings-button').click();
  await mainSettings(page).getByRole('tab', { name: 'Keyboard', exact: true }).click();
  await expect(mainSettings(page).locator('#settings-keyboard-language')).toHaveText('English');
  await expect(mainSettings(page).locator('#settings-keyboard-layout')).toHaveText('Dvorak');
  await mainSettings(page).locator('#settings-keyboard-layout').click();
  await mainSettings(page).getByRole('option', { name: 'Colemak', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('keyboard-colemak-settings.png') });
  await mainSettings(page).locator('.done').click();
  await expect(drawer(page).locator('.main-keyboard [data-code="KeyK"]')).toHaveText('E');
  await page.reload();
  await openKeyboard(page);
  await settingsHandle(page).click();
  await expect(options(page).getByTestId('keyboard-layout-summary')).toContainText('EN · Colemak');
});

test('shows native AZERTY and QWERTZ independently of text language in the compact menu', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 646, height: 680 });
  await openKeyboard(page);
  await settingsHandle(page).click();
  await options(page).locator('#keyboard-options-language').click();
  await options(page).getByRole('option', { name: 'Français', exact: true }).click();
  await expect(options(page).getByTestId('keyboard-layout-summary')).toContainText('FR · AZERTY');
  await expect(drawer(page).locator('.main-keyboard [data-code="KeyQ"]')).toContainText('A');
  await expect
    .poll(() =>
      options(page).evaluate((element) => {
        const content = element.closest('.content')!;
        return {
          scrollLeft: content.scrollLeft,
          overflow: content.scrollWidth - content.clientWidth,
        };
      }),
    )
    .toEqual({ scrollLeft: 0, overflow: 0 });
  await page.screenshot({ path: testInfo.outputPath('keyboard-azerty-narrow-menu.png') });
  await options(page).locator('#keyboard-options-language').click();
  await options(page).getByRole('option', { name: 'Deutsch', exact: true }).click();
  await expect(options(page).getByTestId('keyboard-layout-summary')).toContainText('DE · QWERTZ');
  await expect(drawer(page).locator('.main-keyboard [data-code="KeyY"]')).toContainText('Z');
  await expect(options(page).locator('#keyboard-options-layout')).toBeInViewport();
  expect(await page.evaluate(() => localStorage.getItem('typica.textLanguage'))).toBe('en');
  await options(page).locator('#keyboard-options-language').click();
  await options(page).getByRole('option', { name: 'Follow text language', exact: true }).click();
  await expect(options(page).getByTestId('keyboard-layout-summary')).toContainText('EN · QWERTY');
});
