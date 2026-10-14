import { type Page } from '@playwright/test';
import { languageMetadata, type Language } from '../../src/app/i18n/languages';

export async function chooseLanguage(page: Page, language: Language): Promise<void> {
  await page.locator('.language-button:visible').click();
  await page.getByRole('option', { name: languageMetadata(language).name, exact: true }).click();
}

export async function chooseInterfaceLanguage(page: Page, language: Language): Promise<void> {
  await page.locator('.settings-button').click();
  await page
    .locator('app-settings-panel dialog[open] [role=tab][aria-controls$="-appearance"]')
    .click();
  await page.locator('#interface-language').click();
  await page.getByRole('option', { name: languageMetadata(language).name, exact: true }).click();
  await page.locator('app-settings-panel .done').click();
}
