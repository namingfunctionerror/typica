import { expect, test, type Locator, type Page } from '@playwright/test';

async function expectWithinViewport(locator: Locator, page: Page): Promise<void> {
  const box = await locator.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  expect(await locator.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
});

test('selects with arrows and Enter, cancels with Escape and preserves normal Tab order', async ({
  page,
}) => {
  const language = page.locator('#text-language');
  const panel = page.locator('#text-language-options');
  await expect(language).toHaveAttribute('role', 'combobox');
  await expect(language).toHaveAttribute('value', 'ru');
  await language.focus();
  await language.press('ArrowDown');
  await expect(panel).toBeVisible();
  await expect(language).toBeFocused();
  await expect(language).toHaveAttribute('aria-activedescendant', 'text-language-option-0');
  await language.press('ArrowDown');
  await expect(language).toHaveAttribute('aria-activedescendant', 'text-language-option-1');
  await expect(language).toHaveAttribute('value', 'ru');
  await language.press('ArrowUp');
  await expect(language).toHaveAttribute('aria-activedescendant', 'text-language-option-0');
  await language.press('ArrowDown');
  await language.press('Enter');
  await expect(language).toHaveAttribute('value', 'en');
  await expect(language).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).not.toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toBeFocused();

  await language.focus();
  await language.press('Space');
  await language.press('Home');
  await expect(language).toHaveAttribute('aria-activedescendant', 'text-language-option-0');
  await language.press('Escape');
  await expect(panel).not.toBeVisible();
  await expect(language).toHaveAttribute('value', 'en');
  await expect(language).toBeFocused();

  await language.press('Enter');
  await expect(panel).toBeVisible();
  await language.press('Tab');
  await expect(panel).not.toBeVisible();
  await expect(page.locator('#practice-text')).toBeFocused();
});

test('scrolls all 50 catalog options and keeps the selected option visible on reopening', async ({
  page,
}) => {
  const catalog = page.locator('#practice-text');
  const panel = page.locator('#practice-text-options');
  const options = panel.getByRole('option');
  await catalog.click();
  await expect(options).toHaveCount(50);
  expect(await panel.evaluate((element) => element.scrollHeight > element.clientHeight)).toBe(true);
  await catalog.press('End');
  await expect(catalog).toHaveAttribute('aria-activedescendant', 'practice-text-option-49');
  await expect(options.last()).toBeInViewport();
  expect(await panel.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  const lastTitle = await options.last().innerText();
  await options.last().click();
  await expect(panel).not.toBeVisible();
  await expect(catalog).toHaveAttribute('value', 'ru-050');
  await expect(catalog).toHaveText(lastTitle);

  await catalog.click();
  await expect(options.last()).toHaveAttribute('aria-selected', 'true');
  await expect(options.last()).toBeInViewport();
  await catalog.press('Home');
  await expect(options.first()).toBeInViewport();
  await catalog.press('Enter');
  await expect(catalog).toHaveAttribute('value', 'ru-001');
});

test('dismisses outside without committing the highlighted option and closes on reselect', async ({
  page,
}) => {
  const catalog = page.locator('#practice-text');
  const panel = page.locator('#practice-text-options');
  await catalog.click();
  await catalog.press('ArrowDown');
  await expect(catalog).toHaveAttribute('aria-activedescendant', 'practice-text-option-1');
  await page.locator('.brand').click();
  await expect(panel).not.toBeVisible();
  await expect(catalog).toHaveAttribute('value', 'ru-001');
  await catalog.click();
  await panel.getByRole('option').first().click();
  await expect(panel).not.toBeVisible();
  await expect(catalog).toHaveAttribute('value', 'ru-001');
  await expect(catalog).toBeFocused();
});

test('fits long titles and rounded menus at 390px while keeping arrows aligned', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('#text-language').click();
  await page.locator('#text-language-options').getByRole('option', { name: 'English' }).click();
  const catalog = page.locator('#practice-text');
  const panel = page.locator('#practice-text-options');
  await catalog.click();
  await panel.getByRole('option', { name: 'A Truth Universally Acknowledged' }).click();
  await expect(catalog).toHaveText('A Truth Universally Acknowledged');
  const title = catalog.locator('.value');
  await expect(title).toHaveCSS('text-overflow', 'ellipsis');
  expect(await title.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  for (const id of ['text-language', 'practice-text']) {
    const control = page.locator(`#${id}`);
    const triggerBox = (await control.boundingBox())!;
    const arrowBox = (await control.locator('.chevron').boundingBox())!;
    expect(
      Math.abs(triggerBox.y + triggerBox.height / 2 - arrowBox.y - arrowBox.height / 2),
    ).toBeLessThan(1);
    expect(triggerBox.x + triggerBox.width - arrowBox.x - arrowBox.width).toBeGreaterThanOrEqual(
      10,
    );
    expect(triggerBox.x + triggerBox.width - arrowBox.x - arrowBox.width).toBeLessThanOrEqual(12);
  }

  await catalog.click();
  await expectWithinViewport(panel, page);
  await expect(panel).toHaveCSS('border-radius', '11px');
  await expect(catalog).toHaveCSS('border-radius', '6px');
  await expect(
    panel.getByRole('option', { name: 'A Truth Universally Acknowledged' }),
  ).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath('select-390x844.png') });
});
