import type { Page } from '@playwright/test';

export async function openCustomTextEditor(page: Page) {
  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog[open]');
  await editor.locator('#custom-tab').click();
  return editor;
}
