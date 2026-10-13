import { expect, test, type Page } from '@playwright/test';

const families = ['IBM Plex Mono', 'Golos Text', 'Literata', 'JetBrains Mono'];

async function openSettings(page: Page): Promise<void> {
  await page.locator('.settings-button').click();
  await expect(page.locator('app-settings-panel dialog')).toBeVisible();
}

test('loads all four local fonts for both scripts, preserves input and styles only the exercise', async ({
  page,
}, testInfo) => {
  const fontRequests: string[] = [];
  page.on('request', (request) => {
    if (request.resourceType() === 'font') fontRequests.push(request.url());
  });
  await page.goto('/en/practice/');
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Your practice text', exact: true })
    .fill('Hello, мир и ёж!');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.keyboard.insertText('He');
  const interfaceFont = await page
    .locator('.text-settings-button')
    .evaluate((el) => getComputedStyle(el).fontFamily);
  await openSettings(page);
  for (const family of families) {
    await page.getByRole('combobox', { name: 'Practice font', exact: true }).click();
    await page.getByRole('option', { name: family, exact: true }).click();
    await expect(page.locator('.exercise')).toHaveCSS('font-family', new RegExp(family));
    await expect(page.locator('.font-preview')).toHaveCSS('font-family', new RegExp(family));
    await expect(page.locator('.exercise')).toHaveCSS('font-variant-ligatures', 'none');
    const loaded = await page.evaluate(async (font) => {
      const faces = await document.fonts.load(`16px "${font}"`, 'Hello, мир и ёж!');
      return faces.map((face) => ({
        family: face.family.replaceAll('"', ''),
        status: face.status,
      }));
    }, family);
    expect(loaded).toHaveLength(2);
    expect(loaded.every((face) => face.family === family && face.status === 'loaded')).toBe(true);
    await expect(page.locator('.text-settings-button')).toHaveCSS('font-family', interfaceFont);
    await expect(page.locator('.capture')).toHaveValue('He');
    await expect(page.getByTestId('errors')).toHaveText('0');
  }
  expect(fontRequests).toHaveLength(8);
  expect(fontRequests.every((url) => new URL(url).pathname.startsWith('/fonts/'))).toBe(true);
  expect(fontRequests.every((url) => new URL(url).origin === new URL(page.url()).origin)).toBe(
    true,
  );
  await page.getByRole('combobox', { name: 'Practice font', exact: true }).click();
  await page.screenshot({ path: testInfo.outputPath('font-selection.png') });
  await page.getByRole('combobox', { name: 'Practice font', exact: true }).press('Escape');
  await page.reload();
  await expect(page.locator('.exercise')).toHaveCSS('font-family', /JetBrains Mono/);
  await openSettings(page);
  await expect(
    page.getByRole('combobox', { name: 'Practice font', exact: true }).locator('.value'),
  ).toHaveText('JetBrains Mono');
  await page.getByRole('button', { name: 'Reset to defaults', exact: true }).click();
  await expect(
    page.getByRole('combobox', { name: 'Practice font', exact: true }).locator('.value'),
  ).toHaveText('System default');
  await expect(page.locator('.exercise')).toHaveCSS('font-family', interfaceFont);
});

for (const viewport of [
  { width: 1440, height: 1024 },
  { width: 390, height: 844 },
]) {
  test(`language popover has flags, points to its trigger and fits ${viewport.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto('/en/practice/');
    const trigger = page.getByRole('button', { name: 'Choose practice language', exact: true });
    await trigger.click();
    const panel = page.getByRole('dialog', { name: 'Practice language', exact: true });
    await expect(panel).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const english = page.getByRole('menuitemradio', { name: 'English', exact: true });
    const russian = page.getByRole('menuitemradio', { name: 'Русский', exact: true });
    await expect(english).toHaveAttribute('aria-checked', 'true');
    await expect(english).toBeFocused();
    await expect(english.locator('img')).toHaveAttribute('src', 'icons/flags/gb.svg');
    await expect(russian.locator('img')).toHaveAttribute('src', 'icons/flags/ru.svg');
    for (const item of [english, russian]) {
      await expect
        .poll(() =>
          item.locator('img').evaluate((image) => (image as HTMLImageElement).naturalWidth),
        )
        .toBeGreaterThan(0);
    }
    const anchor = (await trigger.boundingBox())!;
    const bounds = (await panel.boundingBox())!;
    expect(bounds.x).toBeGreaterThan(anchor.x + anchor.width);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width - 7);
    expect(bounds.y).toBeGreaterThanOrEqual(7);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height - 7);
    await expect(panel).toHaveAttribute('data-placement', 'right');
    await expect(panel.locator('.arrow')).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath('language-menu.png') });
    await page.keyboard.press('End');
    await expect(russian).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(panel).not.toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
    await expect(page.locator('.language-badge')).toHaveText('ru');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
  });
}

test('opening, dismissing and selecting the current language pause without resetting or resuming', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill('abcdef');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.keyboard.insertText('ab');
  const trigger = page.locator('.language-button');
  const panel = page.getByRole('dialog', { name: 'Practice language', exact: true });
  await trigger.click();
  await expect(page.locator('.card')).toHaveClass(/paused/);
  const time = await page.getByTestId('time').innerText();
  await page.keyboard.type('c');
  await expect(page.locator('.capture')).toHaveValue('ab');
  await page.keyboard.press('Escape');
  await expect(panel).not.toBeVisible();
  await expect(trigger).toBeFocused();
  await expect(page.locator('.card')).toHaveClass(/paused/);
  await expect(page.getByTestId('time')).toHaveText(time);
  await trigger.click();
  await page.getByRole('menuitemradio', { name: 'English', exact: true }).click();
  await expect(panel).not.toBeVisible();
  await expect(page.locator('app-reset-confirm-dialog dialog')).not.toBeVisible();
  await expect(page.locator('.capture')).toHaveValue('ab');
  await expect(page.locator('.exercise')).toHaveText('abcdef');
  await trigger.click();
  await page.getByRole('textbox', { name: 'Typing input', exact: true }).click();
  await expect(panel).not.toBeVisible();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.card')).toHaveClass(/paused/);
  await trigger.click();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Tab');
  await expect(panel).not.toBeVisible();
  await expect(page.locator('.settings-button')).toBeFocused();
  await expect(page.locator('.capture')).toHaveValue('ab');
});
