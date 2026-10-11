import { expect, test, type Locator, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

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
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'ru');
    Math.random = () => 0; // Stable initial selection for keyboard navigation scenarios.
  });
  await page.goto('/ru/practice/');
});

test('selects with arrows and Enter, cancels with Escape and preserves normal Tab order', async ({
  page,
}) => {
  const originalText = await page.locator('.exercise').innerText();
  await page.locator('.text-settings-button').click();
  const catalog = page.locator('#practice-text');
  const panel = page.locator('#practice-text-options');
  await expect(catalog).toHaveAttribute('role', 'combobox');
  await expect(catalog).toHaveAttribute('value', 'ru-001');
  await catalog.focus();
  await catalog.press('ArrowDown');
  await expect(panel).toBeVisible();
  await expect(catalog).toBeFocused();
  await expect(catalog).toHaveAttribute('aria-activedescendant', 'practice-text-option-0');
  await catalog.press('ArrowDown');
  await expect(catalog).toHaveAttribute('aria-activedescendant', 'practice-text-option-1');
  await expect(catalog).toHaveAttribute('value', 'ru-001');
  await catalog.press('ArrowUp');
  await expect(catalog).toHaveAttribute('aria-activedescendant', 'practice-text-option-0');
  await catalog.press('ArrowDown');
  await catalog.press('Enter');
  await expect(catalog).toHaveAttribute('value', 'ru-002');
  await expect(catalog).toHaveAttribute('aria-expanded', 'false');
  await expect(panel).not.toBeVisible();
  await expect(catalog).toBeFocused();
  await expect(page.locator('.exercise')).toHaveText(originalText);

  await catalog.press('Space');
  await catalog.press('Home');
  await expect(catalog).toHaveAttribute('aria-activedescendant', 'practice-text-option-0');
  await catalog.press('Escape');
  await expect(panel).not.toBeVisible();
  await expect(catalog).toHaveAttribute('value', 'ru-002');
  await expect(catalog).toBeFocused();
  await expect(page.getByRole('dialog', { name: 'Текст' })).toBeVisible();

  await catalog.press('Enter');
  await expect(panel).toBeVisible();
  await catalog.press('Tab');
  await expect(panel).not.toBeVisible();
  await expect(page.locator('.catalog-source')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(
    page.getByRole('button', { name: 'Вставить свой текст', exact: true }),
  ).toBeFocused();
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  await expect(page.locator('.exercise')).not.toHaveText(originalText);
  await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toBeFocused();
});

test('scrolls all 50 catalog options and keeps the selected option visible on reopening', async ({
  page,
}) => {
  const catalog = page.locator('#practice-text');
  const panel = page.locator('#practice-text-options');
  const options = panel.getByRole('option');
  await page.locator('.text-settings-button').click();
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
  await page.locator('.text-settings-button').click();
  await catalog.click();
  await catalog.press('ArrowDown');
  await expect(catalog).toHaveAttribute('aria-activedescendant', 'practice-text-option-1');
  await page.locator('#editor-title').click();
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
  await chooseLanguage(page, 'en');
  await page.locator('.text-settings-button').click();
  const catalog = page.locator('#practice-text');
  const panel = page.locator('#practice-text-options');
  await catalog.click();
  await panel.getByRole('option', { name: 'A Truth Universally Acknowledged' }).click();
  await expect(catalog).toContainText('A Truth Universally Acknowledged');
  const title = catalog.locator('.value');
  await expect(title).toHaveCSS('text-overflow', 'ellipsis');
  // The dialog gives the title more room at 390px; verify ellipsis at the narrower edge too.
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await title.evaluate((element) => element.scrollWidth > element.clientWidth)).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  for (const id of ['practice-text']) {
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
