import { expect, test, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

const field = (page: Page) => page.locator('.capture');
const card = (page: Page) => page.locator('.card');
const confirmation = (page: Page) =>
  page.getByRole('dialog', { name: 'Reset this session?', exact: true });
const results = (page: Page) => page.locator('app-results-dialog dialog');

async function useText(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await expect(field(page)).toBeFocused();
}

for (const action of [
  { button: 'Restart', cancelWithEscape: false },
  { button: 'Random text', cancelWithEscape: true },
  { button: 'Choose practice language', cancelWithEscape: true },
]) {
  test(`${action.button} waits for confirmation, preserves a canceled session and pauses its timer`, async ({
    page,
  }) => {
    await page.goto('/en/practice/');
    await useText(page, 'abcdef');
    await page.clock.install();
    await page.keyboard.insertText('ax');
    await page.keyboard.press('Backspace');
    await page.clock.runFor(1200);
    const time = await page.getByTestId('time').innerText();
    const trigger = page.getByRole('button', { name: action.button, exact: true });
    const triggerAction = async () => {
      if (action.button === 'Choose practice language') await chooseLanguage(page, 'ru');
      else await trigger.click();
    };
    await triggerAction();
    await expect(confirmation(page)).toBeVisible();
    await expect(
      confirmation(page).getByRole('button', { name: 'Cancel', exact: true }),
    ).toBeFocused();
    await expect(card(page)).toHaveClass(/paused/);
    // Let the final speed sample at the pause boundary reach the rendered metrics.
    await page.clock.runFor(20);
    const speed = await page.getByTestId('speed').innerText();
    await expect(page.locator('.exercise')).toHaveText('abcdef');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(field(page)).toHaveValue('a');
    await expect(page.getByTestId('errors')).toHaveText('1');
    await expect(page.getByTestId('progress')).toHaveText('1 / 6');
    // Correct input and Backspace must not reach the exercise behind the modal.
    await page.keyboard.type('b');
    await page.keyboard.press('Backspace');
    await page.clock.runFor(10_000);
    await expect(field(page)).toHaveValue('a');
    await expect(page.getByTestId('errors')).toHaveText('1');
    await expect(page.getByTestId('time')).toHaveText(time);
    await expect(page.getByTestId('speed')).toHaveText(speed);
    if (action.cancelWithEscape) await page.keyboard.press('Escape');
    else await confirmation(page).getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(confirmation(page)).not.toBeVisible();
    await expect(card(page)).toHaveClass(/paused/);
    await expect(page.locator('.exercise')).toHaveText('abcdef');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(field(page)).toHaveValue('a');
    await page.clock.runFor(3000);
    await expect(page.getByTestId('time')).toHaveText(time);
    await page.keyboard.type('x');
    await expect(card(page)).toHaveClass(/paused/);
    await expect(field(page)).toHaveValue('a');
    await page.keyboard.type('b');
    await expect(card(page)).not.toHaveClass(/paused/);
    await expect(field(page)).toHaveValue('ab');
    await expect(page.getByTestId('errors')).toHaveText('1');

    await triggerAction();
    await expect(confirmation(page)).toBeVisible();
    await confirmation(page)
      .getByRole('button', { name: 'Reset and continue', exact: true })
      .click();
    await expect(confirmation(page)).not.toBeVisible();
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue('');
    await expect(page.getByTestId('errors')).toHaveText('0');
    await expect(page.getByTestId('progress')).toHaveText(/^0 \/ /);
    await expect(page.getByTestId('time')).toHaveText('00:00');
    await expect(page.getByTestId('speed')).toHaveText('0');
    await expect(page.locator('.session-actions .pause')).toBeDisabled();
    if (action.button === 'Restart') {
      await expect(page.locator('.exercise')).toHaveText('abcdef');
    } else {
      await expect(page.locator('.exercise')).not.toHaveText('abcdef');
    }
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('.exercise')).toHaveAttribute(
      'lang',
      action.button === 'Choose practice language' ? 'ru' : 'en',
    );
  });
}

test('still confirms a reset when the final character is incorrect', async ({ page }) => {
  await page.goto('/en/practice/');
  await useText(page, 'cat');
  await page.keyboard.insertText('caX');
  await expect(field(page)).toHaveValue('caX');
  await expect(results(page)).not.toBeVisible();
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(confirmation(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(confirmation(page)).not.toBeVisible();
  await expect(field(page)).toHaveValue('caX');
  await expect(page.getByTestId('errors')).toHaveText('1');
});

test('performs reset actions directly when no input remains, even after a corrected error', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await useText(page, 'abcdef');
  await page.keyboard.insertText('ax');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await expect(field(page)).toHaveValue('');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.getByRole('button', { name: 'Restart', exact: true }).click();
  await expect(confirmation(page)).not.toBeVisible();
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.locator('.exercise')).toHaveText('abcdef');
  await page.getByRole('button', { name: 'Random text', exact: true }).click();
  await expect(confirmation(page)).not.toBeVisible();
  await expect(page.locator('.exercise')).not.toHaveText('abcdef');
  await chooseLanguage(page, 'ru');
  await expect(page.locator('app-reset-confirm-dialog dialog')).not.toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
  await expect(field(page)).toHaveValue('');
});

for (const action of [
  'Repeat text',
  'Next text',
  'Restart',
  'Random text',
  'Choose practice language',
]) {
  test(`${action} starts directly after a completed session`, async ({ page }) => {
    await page.goto('/en/practice/');
    await useText(page, 'cat');
    await page.keyboard.insertText('cx');
    await page.keyboard.press('Backspace');
    await page.keyboard.insertText('at');
    await expect(results(page)).toBeVisible();
    await expect(page.getByTestId('result-errors')).toHaveText('1');
    if (action === 'Repeat text' || action === 'Next text') {
      await results(page).getByRole('button', { name: action, exact: true }).click();
    } else {
      await page.keyboard.press('Escape');
      await expect(results(page)).not.toBeVisible();
      await expect(field(page)).toHaveValue('cat');
      if (action === 'Choose practice language') await chooseLanguage(page, 'ru');
      else await page.getByRole('button', { name: action, exact: true }).click();
    }
    await expect(confirmation(page)).not.toBeVisible();
    await expect(results(page)).not.toBeVisible();
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue('');
    await expect(page.getByTestId('errors')).toHaveText('0');
    await expect(page.getByTestId('progress')).toHaveText(/^0 \/ /);
    await expect(page.getByTestId('time')).toHaveText('00:00');
    if (action === 'Repeat text' || action === 'Restart')
      await expect(page.locator('.exercise')).toHaveText('cat');
    else await expect(page.locator('.exercise')).not.toHaveText('cat');
    await expect(page.locator('.exercise')).toHaveAttribute(
      'lang',
      action === 'Choose practice language' ? 'ru' : 'en',
    );
  });
}

test('opens and applies the Text editor without an additional reset confirmation', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await useText(page, 'abcdef');
  await page.keyboard.insertText('ax');
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Text', exact: true })).toBeVisible();
  await expect(confirmation(page)).not.toBeVisible();
  await expect(field(page)).toHaveValue('ax');
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill('new text');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await expect(confirmation(page)).not.toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Text', exact: true })).not.toBeVisible();
  await expect(page.locator('.exercise')).toHaveText('new text');
  await expect(field(page)).toHaveValue('');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.getByTestId('progress')).toHaveText('0 / 8');
});
