import { expect, test } from '@playwright/test';
import type { CatalogResponse } from '@typica/contracts';
import { chooseInterfaceLanguage, chooseLanguage } from './helpers/language';

const samples = [
  { language: 'es', text: 'niño, ¿qué? ¡sí! áéíóúü', name: 'Español' },
  { language: 'pt', text: 'ação, avó, avô; bênção e café', name: 'Português (Brasil)' },
  {
    language: 'pt-PT',
    text: 'À janela, o avô lê: «Que manhã agradável!»',
    name: 'Português (Portugal)',
  },
  { language: 'it', text: 'città, perché, più, ciò; è così', name: 'Italiano' },
  { language: 'de', text: 'Grüße, Öl, Äpfel und süß', name: 'Deutsch' },
  { language: 'fr', text: 'cœur, été, ça, où, Noël et forêt', name: 'Français' },
] as const;

for (const { language, text } of samples) {
  test(`${language}: catalog, interface, persistence and diacritics work together`, async ({
    page,
  }) => {
    await page.goto('/en/practice/');
    await chooseLanguage(page, language);
    await expect(page.locator('.exercise')).toHaveAttribute('lang', language);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await page.locator('.text-settings-button').click();
    await expect(page.locator('#practice-text')).toHaveAttribute(
      'value',
      new RegExp(`^${language}-`),
    );
    await page.locator('#practice-text').click();
    await expect(page.getByRole('option')).toHaveCount(50);
    await page.keyboard.press('Escape');
    await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill(text);
    await page.getByRole('button', { name: 'Start practice', exact: true }).click();
    // NFD input must compare equal to NFC accents while retaining one grapheme each.
    await page.keyboard.insertText(text.normalize('NFD'));
    await expect(page.getByTestId('errors')).toHaveText('0');
    await expect(page.locator('app-results-dialog dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await chooseInterfaceLanguage(page, language);
    await expect(page.locator('html')).toHaveAttribute(
      'lang',
      language === 'pt' ? 'pt-BR' : language,
    );
    await expect(page).not.toHaveTitle('Typing practice — Typica');
    await expect(page.locator('.text-settings-button')).toHaveText(
      { es: 'Texto', pt: 'Texto', 'pt-PT': 'Texto', it: 'Testo', de: 'Text', fr: 'Texte' }[
        language
      ],
    );
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute(
      'lang',
      language === 'pt' ? 'pt-BR' : language,
    );
    await expect(page.locator('.exercise')).toHaveAttribute('lang', language);
    expect(await page.evaluate(() => localStorage.getItem('typica.language'))).toBe(language);
    expect(await page.evaluate(() => localStorage.getItem('typica.textLanguage'))).toBe(language);
  });
}

test('pt-PT interface and Brazilian practice stay independent after reload', async ({ page }) => {
  await page.goto('/en/practice/');
  await chooseLanguage(page, 'pt');
  await chooseInterfaceLanguage(page, 'pt-PT');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'pt');
  await page.locator('.settings-button').click();
  await expect(page.locator('#interface-language')).toContainText('Português (Portugal)');
  await page.locator('app-settings-panel .done').click();
  await page.locator('.language-button').click();
  await expect(
    page.getByRole('menuitemradio', { name: 'Português (Brasil)', exact: true }),
  ).toHaveAttribute('aria-checked', 'true');
  await expect(
    page.getByRole('menuitemradio', { name: 'Português (Portugal)', exact: true }),
  ).toHaveAttribute('aria-checked', 'false');
});

test('pt-PT interface remains usable with an older offline practice catalog', async ({
  page,
  request,
}) => {
  const response = await request.get('/api/catalog');
  expect(response.ok()).toBe(true);
  const catalog = (await response.json()) as CatalogResponse;
  catalog.languages = catalog.languages.filter(({ code }) => code !== 'pt-PT');
  catalog.texts = catalog.texts.filter(({ language }) => language !== 'pt-PT');
  await page.addInitScript((cached) => {
    localStorage.setItem('typica.catalog.v1', JSON.stringify(cached));
    localStorage.setItem('typica.language', 'pt-PT');
    localStorage.setItem('typica.textLanguage', 'pt-PT');
  }, catalog);
  await page.route('**/api/catalog', (route) => route.abort());
  await page.goto('/pt-pt/practice/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pt-PT');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'en');
  expect(await page.evaluate(() => localStorage.getItem('typica.textLanguage'))).toBe('en');
  await page.locator('.language-button').click();
  await expect(page.getByRole('menuitemradio')).toHaveCount(7);
  await expect(
    page.getByRole('menuitemradio', { name: 'Português (Portugal)', exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.locator('.settings-button').click();
  await expect(page.locator('#interface-language')).toContainText('Português (Portugal)');
  await page.locator('#interface-language').click();
  await expect(page.getByRole('option')).toHaveCount(8);
});

test('dead-key composition starts from a control and commits an accent exactly once', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await chooseLanguage(page, 'es');
  await page.locator('.text-settings-button').click();
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill('áé');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.locator('.text-settings-button').focus();
  await page
    .locator('.text-settings-button')
    .dispatchEvent('keydown', { key: 'Dead', code: 'Quote', bubbles: true });
  const field = page.locator('.capture');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await field.dispatchEvent('compositionstart');
  await field.evaluate((element) => {
    (element as HTMLTextAreaElement).value = 'á';
  });
  await field.dispatchEvent('input', {
    data: 'á',
    inputType: 'insertCompositionText',
    isComposing: true,
  });
  await expect(page.getByTestId('progress')).toHaveText('0 / 2');
  await field.dispatchEvent('compositionend', { data: 'á' });
  await field.dispatchEvent('input', { data: 'á', inputType: 'insertText' });
  await expect(field).toHaveValue('á');
  await expect(page.getByTestId('progress')).toHaveText('1 / 2');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await page.keyboard.insertText('é');
  await expect(page.locator('app-results-dialog dialog')).toBeVisible();
});

test('a dead key in the custom editor keeps focus and does not start the exercise', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await page.locator('.text-settings-button').click();
  const editor = page.getByRole('textbox', { name: 'Your practice text', exact: true });
  await editor.focus();
  await editor.dispatchEvent('keydown', { key: 'Dead', code: 'Quote', bubbles: true });
  await expect(editor).toBeFocused();
  await expect(page.getByTestId('time')).toHaveText('00:00');
});

test('keeps accents significant instead of accepting their unaccented letters', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await chooseLanguage(page, 'de');
  await page.locator('.text-settings-button').click();
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill('füße');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.keyboard.insertText('fu');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.locator('.layout-warning')).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText('üße');
  await expect(page.locator('app-results-dialog dialog')).toBeVisible();
});

for (const platform of ['mac', 'windows'] as const) {
  for (const [language, text, code, legend] of [
    ['es', 'ña', 'Semicolon', 'Ñ'],
    ['pt', 'ça', 'Semicolon', 'Ç'],
    ['pt-PT', 'ça', 'Semicolon', 'Ç'],
    ['it', 'èa', 'BracketLeft', 'è'],
    ['de', 'üa', 'BracketLeft', 'Ü'],
    ['fr', 'éa', 'Digit2', 'é'],
  ] as const) {
    test(`${platform} ${language}: displays and guides its national keys`, async ({ page }) => {
      await page.addInitScript(
        ({ platform, language }) => {
          localStorage.setItem('typica.textLanguage', language);
          localStorage.setItem('typica.settings', JSON.stringify({ keyboardPlatform: platform }));
        },
        { platform, language },
      );
      await page.goto('/en/practice/');
      await page.locator('.text-settings-button').click();
      await page.locator('app-custom-text-dialog textarea').fill(text);
      await page.locator('app-custom-text-dialog .apply').click();
      await page.locator('app-keyboard-drawer .keyboard-handle button').click();
      const keyboard = page.locator('app-keyboard-drawer .main-keyboard');
      const key = keyboard.locator(`[data-code="${code}"]`);
      await expect(key).toContainText(legend);
      await expect(key).toHaveClass(/guided/);
      if (language === 'de')
        await expect(keyboard.locator('[data-code="KeyY"]')).toContainText('Z');
      if (language === 'fr')
        await expect(keyboard.locator('[data-code="KeyQ"]')).toContainText('A');
      await page
        .locator('.capture')
        .dispatchEvent('keydown', { key: text[0], code, bubbles: true });
      await expect(key).toHaveClass(/pressed/);
      await page.locator('.capture').dispatchEvent('keyup', { key: text[0], code, bubbles: true });
      await page.keyboard.insertText(text);
      await expect(page.getByTestId('errors')).toHaveText('0');
    });
  }
}

test('leaves plain Windows Alt shortcuts untouched and accepts AltGr at the end of input', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'userAgentData', {
      configurable: true,
      value: { platform: 'Windows' },
    });
  });
  await page.goto('/en/practice/');
  await chooseLanguage(page, 'de');
  await page.locator('.text-settings-button').click();
  await page.locator('app-custom-text-dialog textarea').fill('f@a');
  await page.locator('app-custom-text-dialog .apply').click();
  const control = page.locator('.text-settings-button');
  await control.focus();
  const allowed = await control.evaluate((element) =>
    element.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'f',
        code: 'KeyF',
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    ),
  );
  expect(allowed).toBe(true);
  const field = page.locator('.capture');
  await expect(field).toHaveValue('');
  await expect(control).toBeFocused();
  await field.focus();
  await page.keyboard.insertText('f');
  await field.evaluate((element) => (element as HTMLTextAreaElement).select());
  await field.dispatchEvent('keydown', {
    key: '@',
    code: 'KeyQ',
    ctrlKey: true,
    altKey: true,
    modifierAltGraph: true,
    bubbles: true,
  });
  expect(
    await field.evaluate((element) => [
      (element as HTMLTextAreaElement).selectionStart,
      (element as HTMLTextAreaElement).selectionEnd,
    ]),
  ).toEqual([1, 1]);
  await page.keyboard.insertText('@a');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.locator('app-results-dialog dialog')).toBeVisible();
});

for (const width of [390, 1440]) {
  test(`all eight languages fit the menu at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 1024 });
    await page.goto('/en/practice/');
    await page.locator('.language-button').click();
    const menu = page.getByRole('dialog', { name: 'Practice language', exact: true });
    await expect(menu.getByRole('menuitemradio')).toHaveCount(8);
    const bounds = (await menu.boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(width === 390 ? 844 : 1024);
    for (const image of await menu.locator('img').all()) {
      await expect
        .poll(() => image.evaluate((el) => (el as HTMLImageElement).naturalWidth))
        .toBeGreaterThan(0);
    }
    await page.screenshot({ path: testInfo.outputPath('eight-languages.png') });
    await page.keyboard.press('Escape');
    await chooseInterfaceLanguage(page, 'de');
    await page.locator('.settings-button').click();
    await expect(page.locator('app-settings-panel dialog')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('german-settings.png') });
  });
}

test('reveals numeric accent guidance temporarily without changing keypad preferences', async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    localStorage.setItem('typica.textLanguage', 'it');
    localStorage.setItem(
      'typica.settings',
      JSON.stringify({ keyboardPlatform: 'windows', keyboardNumpad: false }),
    );
  });
  await page.goto('/en/practice/');
  await page.locator('.text-settings-button').click();
  await page.locator('app-custom-text-dialog textarea').fill('Èa');
  await page.locator('app-custom-text-dialog .apply').click();
  await page.locator('app-keyboard-drawer .keyboard-handle button').click();
  const drawer = page.locator('app-keyboard-drawer');
  await expect(drawer.locator('.numpad-clip')).toHaveAttribute('aria-hidden', 'false');
  await expect(drawer.locator('[data-code="AltLeft"]')).toHaveClass(/guided/);
  await expect(drawer.locator('[data-code="Numpad0"]')).toHaveClass(/guided/);
  await expect(drawer.locator('.main-keyboard .sequence-hint')).toContainText('Alt + 0200');
  await page.screenshot({ path: testInfo.outputPath('accent-numpad.png') });
  await page.keyboard.insertText('È');
  await expect(drawer.locator('.numpad-clip')).toHaveAttribute('aria-hidden', 'true');
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('typica.settings')!).keyboardNumpad),
  ).toBe(false);
  await page.keyboard.insertText('a');
  await expect(page.getByTestId('errors')).toHaveText('0');
});
