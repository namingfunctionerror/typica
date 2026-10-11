import { expect, test, type Page } from '@playwright/test';

const settings = (page: Page) => page.locator('app-settings-panel > dialog[open]');

async function open(page: Page, path = '/') {
  await page.goto(path);
  await page.locator('.settings-button:visible').click();
  await expect(settings(page)).toBeVisible();
}

test('shows flags and font samples in each option and its selected value', async ({ page }) => {
  await open(page);
  await expect(page.locator('#interface-language img')).toHaveAttribute(
    'src',
    'icons/flags/gb.svg',
  );
  await page.locator('#interface-language').click();
  await expect(
    page.getByRole('option', { name: 'Português (Brasil)', exact: true }).locator('img'),
  ).toHaveAttribute('src', 'icons/flags/br.svg');
  await expect(
    page.getByRole('option', { name: 'Português (Portugal)', exact: true }).locator('img'),
  ).toHaveAttribute('src', 'icons/flags/pt.svg');
  await page.getByRole('option', { name: 'Português (Portugal)', exact: true }).click();
  await expect(page.locator('#interface-language img')).toHaveAttribute(
    'src',
    'icons/flags/pt.svg',
  );
  await expect(page.locator('#interface-language .value')).toHaveAttribute('lang', 'pt-PT');
  await page.locator('#practice-font-family').click();
  const literata = page.getByRole('option', { name: 'Literata', exact: true });
  await expect(literata.locator('.font-sample')).toHaveText('Aa');
  await expect(literata.locator('.font-sample')).toHaveCSS('font-family', /Literata/);
  await literata.click();
  await expect(page.locator('#practice-font-family .font-sample')).toHaveCSS(
    'font-family',
    /Literata/,
  );
});

for (const viewport of [
  { width: 646, height: 680 },
  { width: 1127, height: 680 },
]) {
  test(`uses current layout in color previews and expands keyboard with nested focus at ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() =>
      localStorage.setItem(
        'typica.settings',
        JSON.stringify({
          keyboardPlatform: 'windows',
          keyboardLanguage: 'en',
          keyboardLayout: 'dvorak',
        }),
      ),
    );
    await open(page);
    const colors = settings(page).locator('.color-preview svg');
    await expect(colors).toHaveCount(2);
    await expect(colors.first()).toHaveAttribute('data-platform', 'windows');
    await expect(colors.first()).toHaveAttribute('aria-label', /Dvorak/);
    await expect(colors.first().locator('[data-code="KeyQ"]')).toContainText("'");
    await settings(page).getByRole('radio', { name: 'Finger positions', exact: true }).check();
    await settings(page).locator('#settings-keyboard-language').click();
    await page.getByRole('option', { name: 'Français', exact: true }).click();
    await expect(colors.first()).toHaveAttribute('aria-label', /AZERTY/);
    await expect(colors.first().locator('[data-code="KeyQ"]')).toContainText('A');
    await settings(page).locator('.color-options').scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`keyboard-colors-${viewport.width}.png`) });

    const expand = settings(page).getByRole('button', { name: 'Expand: Windows', exact: true });
    await expand.click();
    const preview = page.locator('app-keyboard-preview-dialog dialog');
    await expect(preview).toBeVisible();
    await expect(preview.locator('svg')).toHaveAttribute('aria-label', /AZERTY, Windows/);
    await expect(
      preview.getByRole('button', { name: 'Close keyboard preview', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(
      preview.getByRole('button', { name: 'Close keyboard preview', exact: true }),
    ).toBeFocused();
    const bounds = (await preview.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
    await page.screenshot({ path: testInfo.outputPath(`expanded-keyboard-${viewport.width}.png`) });
    await page.keyboard.press('Tab');
    await expect(
      preview.getByRole('button', { name: 'Close keyboard preview', exact: true }),
    ).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
    await expect(settings(page)).toBeVisible();
    await expect(expand).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(settings(page)).not.toBeVisible();
  });
}

test('demonstrates both error modes, stops on close, and provides a static reduced-motion example', async ({
  page,
}) => {
  await open(page);
  await settings(page).locator('#stop-on-error').uncheck();
  await settings(page).locator('#stop-on-error').check();
  const demo = settings(page).locator('app-error-demo');
  await demo.scrollIntoViewIfNeeded();
  await expect(demo.locator('.incorrect')).toHaveCount(1);
  await expect(demo.locator('kbd')).toHaveText('Backspace');
  await settings(page).locator('#stop-on-error').uncheck();
  await expect(demo.locator('.incorrect')).toHaveCount(3);
  await settings(page).locator('.done').click();
  await expect(demo).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.settings-button:visible').click();
  await expect(demo.locator('.static-sequence')).toHaveText('tyxxx→Backspace→typica.');
  await expect(demo.locator('.demo-text')).toHaveCount(0);
  await settings(page).getByRole('button', { name: 'Expand: Windows', exact: true }).click();
  expect(
    await page
      .locator('app-keyboard-preview-dialog')
      .evaluate((element) => element.getAnimations({ subtree: true }).length),
  ).toBe(0);
  await page.keyboard.press('Escape');
  await expect(settings(page)).toBeVisible();
});

for (const path of ['/', '/test', '/history']) {
  test(`provides all settings and no results-preview link on ${path}`, async ({ page }) => {
    await open(page, path);
    await expect(settings(page).locator('.settings-group')).toHaveCount(4);
    for (const id of [
      'interface-language',
      'practice-font-family',
      'show-keyboard',
      'stop-on-error',
      'recover-pause-time',
      'show-speed',
      'show-errors',
      'show-progress',
    ]) {
      await expect(settings(page).locator(`#${id}`)).toHaveCount(1);
    }
    await expect(settings(page).locator('[name="progress-unit"]')).toHaveCount(2);
    await expect(page.locator('a[href*="results-preview"]')).toHaveCount(0);
  });
}
