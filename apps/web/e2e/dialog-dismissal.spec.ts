import { expect, test, type Page } from '@playwright/test';

const editor = (page: Page) => page.locator('app-custom-text-dialog dialog');
const settings = (page: Page) => page.locator('app-settings-panel dialog');
const results = (page: Page) => page.locator('app-results-dialog dialog');
const confirmation = (page: Page) => page.locator('app-reset-confirm-dialog dialog');
const field = (page: Page) => page.locator('.capture');

test.beforeEach(async ({ page }) => {
  await page.goto('/en/practice/');
});

test('selects the catalog from the section and closes text settings without applying drafts', async ({
  page,
}) => {
  const original = await page.locator('.exercise').innerText();
  await page.locator('.text-settings-button').click();
  await editor(page).locator('textarea').fill('Keep my draft.');
  const catalog = editor(page).locator('.catalog-section');
  await expect(catalog).not.toHaveClass(/selected/);
  await catalog.locator('.catalog-tags').click();
  await expect(catalog).toHaveClass(/selected/);
  await expect(editor(page).locator('textarea')).toHaveValue('Keep my draft.');
  await expect(page.locator('.exercise')).toHaveText(original);
  await editor(page).locator('.close').click();
  await expect(editor(page)).not.toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(page.locator('.exercise')).toHaveText(original);
  await page.locator('.text-settings-button').click();
  await expect(editor(page).locator('textarea')).toHaveValue('');
});

test('dismisses ordinary dialogs on the backdrop, preserving unapplied text and results', async ({
  page,
}) => {
  const original = await page.locator('.exercise').innerText();
  await page.locator('.settings-button').click();
  await expect(settings(page)).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(settings(page)).not.toBeVisible();
  await expect(field(page)).toBeFocused();

  await page.locator('.text-settings-button').click();
  await editor(page).locator('textarea').fill('Draft discarded.');
  await page.mouse.click(5, 5);
  await expect(editor(page)).not.toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(page.locator('.exercise')).toHaveText(original);

  await page.locator('.text-settings-button').click();
  await editor(page).locator('textarea').fill('ab');
  await editor(page).locator('.apply').click();
  await expect(field(page)).toBeFocused();
  await page.keyboard.insertText('ab');
  await expect(results(page)).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(results(page)).not.toBeVisible();
  await expect(page.locator('.complete')).toBeVisible();
  await expect(field(page)).toHaveValue('ab');
  await page.locator('.complete').click();
  await expect(results(page)).toBeVisible();
  await expect(page.getByTestId('result-errors')).toHaveText('0');
});

test('keeps dialogs open for interior padding and text selection dragged onto the backdrop', async ({
  page,
}) => {
  await page.locator('.text-settings-button').click();
  await expect(editor(page)).toBeVisible();
  const box = (await editor(page).boundingBox())!;
  await page.mouse.click(box.x + 10, box.y + 10);
  await expect(editor(page)).toBeVisible();
  const draft = editor(page).locator('textarea');
  await draft.fill('Selecting text must not dismiss the dialog.');
  const draftBox = (await draft.boundingBox())!;
  await page.mouse.move(draftBox.x + 24, draftBox.y + 24);
  await page.mouse.down();
  await page.mouse.move(5, 5, { steps: 8 });
  await page.mouse.up();
  await expect(editor(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor(page)).not.toBeVisible();
  await expect(field(page)).toBeFocused();
});

test('keeps the reset warning open on backdrop clicks and preserves the session on Escape', async ({
  page,
}) => {
  await page.locator('.text-settings-button').click();
  await editor(page).locator('textarea').fill('abcdef');
  await editor(page).locator('.apply').click();
  await expect(field(page)).toBeFocused();
  await page.keyboard.insertText('ab');
  await page.locator('.restart').click();
  await expect(confirmation(page)).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(confirmation(page)).toBeVisible();
  await expect(field(page)).toHaveValue('ab');
  await page.keyboard.press('Escape');
  await expect(confirmation(page)).not.toBeVisible();
  await expect(field(page)).toHaveValue('ab');
  await expect(field(page)).toBeFocused();
});
