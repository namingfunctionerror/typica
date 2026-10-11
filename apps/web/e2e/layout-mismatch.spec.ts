import { expect, test, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

const field = (page: Page) => page.locator('.capture');
const card = (page: Page) => page.locator('app-typing-text .card');
const prompt = (page: Page) => page.locator('app-typing-text .layout-warning');

async function useText(page: Page, text: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog');
  await editor.locator('textarea').fill(text);
  await editor.locator('.apply').click();
  await expect(field(page)).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.goto('/en/practice/');
});

for (const scenario of [
  {
    language: 'en',
    text: 'abcdef',
    first: 'a',
    wrong: 'и',
    reveal: 'x',
    next: 'b',
    prompt: 'English',
  },
  {
    language: 'ru',
    text: 'абвгде',
    first: 'а',
    wrong: 'b',
    reveal: 'я',
    next: 'б',
    prompt: 'Russian',
  },
] as const) {
  test(`pauses ${scenario.language} practice for the opposite layout and resumes without counting an error`, async ({
    page,
  }) => {
    if (scenario.language === 'ru') await chooseLanguage(page, 'ru');
    await useText(page, scenario.text);
    await page.clock.install();
    await page.keyboard.insertText(scenario.first);
    await page.clock.runFor(1200);
    await page.keyboard.insertText(scenario.wrong);
    await expect(card(page)).toHaveClass(/paused/);
    await expect(prompt(page)).toContainText(scenario.prompt);
    await expect(field(page)).toHaveValue(scenario.first);
    await expect(page.locator('.exercise .current')).toHaveText(scenario.next);
    await expect(page.getByTestId('errors')).toHaveText('0');
    const pausedTime = await page.getByTestId('time').innerText();
    await page.clock.runFor(10_000);
    await expect(page.getByTestId('time')).toHaveText(pausedTime);
    await page.keyboard.insertText(scenario.wrong);
    await expect(field(page)).toHaveValue(scenario.first);
    await expect(page.getByTestId('errors')).toHaveText('0');
    await page.keyboard.insertText(scenario.reveal);
    await expect(prompt(page)).toHaveCount(0);
    await expect(card(page)).toHaveClass(/paused/);
    await expect(field(page)).toHaveValue(scenario.first);
    await expect(page.locator('.exercise .current')).toHaveText(scenario.next);
    await expect(page.getByTestId('errors')).toHaveText('0');
    await page.clock.runFor(5_000);
    await expect(page.getByTestId('time')).toHaveText(pausedTime);
    await page.keyboard.insertText(scenario.next);
    await expect(field(page)).toHaveValue(scenario.first + scenario.next);
    await expect(card(page)).not.toHaveClass(/paused/);
    await expect(prompt(page)).toHaveCount(0);
    await expect(page.getByTestId('errors')).toHaveText('0');
  });

  test(`shows the ${scenario.language} layout prompt before starting from a non-editable control`, async ({
    page,
  }) => {
    if (scenario.language === 'ru') await chooseLanguage(page, 'ru');
    await useText(page, scenario.text);
    const control = page.locator('.text-settings-button');
    await control.focus();
    await control.dispatchEvent('keydown', {
      key: scenario.wrong,
      code: 'KeyB',
      bubbles: true,
      cancelable: true,
    });
    await expect(card(page)).toHaveClass(/paused/);
    await expect(prompt(page)).toContainText(scenario.prompt);
    await expect(field(page)).toHaveValue('');
    await expect(page.getByTestId('time')).toHaveText('00:00');
    await expect(page.getByTestId('errors')).toHaveText('0');
    await control.focus();
    await control.dispatchEvent('keydown', {
      key: scenario.reveal,
      code: 'KeyX',
      bubbles: true,
      cancelable: true,
    });
    await expect(field(page)).toBeFocused();
    await expect(prompt(page)).toHaveCount(0);
    await expect(card(page)).toHaveClass(/paused/);
    await expect(field(page)).toHaveValue('');
    await expect(page.getByTestId('time')).toHaveText('00:00');
    await expect(page.getByTestId('errors')).toHaveText('0');
    await page.keyboard.insertText(scenario.first);
    await expect(field(page)).toHaveValue(scenario.first);
    await expect(prompt(page)).toHaveCount(0);
    await expect(card(page)).not.toHaveClass(/paused/);
  });
}

test('preserves a pending correction across a layout pause and restores character guidance after Backspace', async ({
  page,
}) => {
  await useText(page, 'abc');
  await page.locator('app-keyboard-drawer .keyboard-handle button').click();
  await page.keyboard.type('ax');
  await page.keyboard.insertText('и');
  await expect(prompt(page)).toContainText('English');
  await expect(field(page)).toHaveValue('ax');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.locator('[data-code="Backspace"]')).toHaveClass(/guided/);
  await expect(page.locator('.exercise .current')).toHaveText('b');
  await page.keyboard.press('Backspace');
  await expect(field(page)).toHaveValue('a');
  await expect(card(page)).toHaveClass(/paused/);
  await expect(page.locator('[data-code="KeyB"]')).toHaveClass(/guided/);
  await page.keyboard.press('b');
  await expect(card(page)).not.toHaveClass(/paused/);
  await expect(field(page)).toHaveValue('ab');
  await expect(page.getByTestId('errors')).toHaveText('1');
});

for (const theme of ['light', 'dark'] as const) {
  test(`centers the layout warning over blurred text in ${theme} theme`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate((theme) => localStorage.setItem('typica.theme', theme), theme);
    await page.reload();
    await useText(page, 'abcdef');
    await page.keyboard.insertText('ф');
    const warning = prompt(page);
    await expect(warning).toBeVisible();
    await expect(warning).toHaveCSS('backdrop-filter', 'blur(5px)');
    const cardBox = (await card(page).boundingBox())!;
    const messageBox = (await warning.locator('.layout-message').boundingBox())!;
    expect(
      Math.abs(cardBox.x + cardBox.width / 2 - messageBox.x - messageBox.width / 2),
    ).toBeLessThan(2);
    expect(
      Math.abs(cardBox.y + cardBox.height / 2 - messageBox.y - messageBox.height / 2),
    ).toBeLessThan(2);
    await page.keyboard.insertText('a');
    await expect(warning).toHaveCount(0);
    await expect(field(page)).toHaveValue('a');
  });
}
