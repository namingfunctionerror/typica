import { expect, test, type Page } from '@playwright/test';

const field = (page: Page) => page.locator('.capture');
const drawer = (page: Page) => page.locator('app-keyboard-drawer');
const key = (page: Page, code: string) => drawer(page).locator(`[data-code="${code}"]`);

async function useText(page: Page, text: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog');
  await editor.locator('textarea').fill(text);
  await editor.locator('.apply').click();
  await expect(editor).not.toBeVisible();
  await expect(field(page)).toBeFocused();
}

async function openKeyboard(page: Page): Promise<void> {
  await drawer(page).locator('app-pull-tab.keyboard-handle button').click();
  await expect(field(page)).toBeFocused();
}

async function expectPressed(page: Page, code: string, error: boolean): Promise<void> {
  await expect(key(page, code)).toHaveClass(/pressed/);
  if (error) await expect(key(page, code)).toHaveClass(/error/);
  else await expect(key(page, code)).not.toHaveClass(/error/);
  await expect(key(page, code).locator('.keycap')).toHaveCSS(
    'fill',
    error ? 'rgb(226, 72, 108)' : 'rgb(83, 170, 128)',
  );
}

async function syntheticKey(
  page: Page,
  keyValue: string,
  code: string,
  modifiers: Record<string, boolean> = {},
): Promise<void> {
  const event = { key: keyValue, code, bubbles: true, cancelable: true, ...modifiers };
  await field(page).dispatchEvent('keydown', event);
  await field(page).dispatchEvent('keyup', event);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  // Exercise the deterministic key/code fallback independently of the host OS layout.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'keyboard', { configurable: true, value: undefined });
  });
  await page.goto('/en/practice/');
});

test('colors the attempted character before input advances, including corrections and ready state', async ({
  page,
}) => {
  await useText(page, 'abc');
  await openKeyboard(page);

  await page.keyboard.down('x');
  await expectPressed(page, 'KeyX', true);
  await expect(field(page)).toHaveValue('');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await page.keyboard.up('x');
  await expect(key(page, 'KeyX')).not.toHaveClass(/pressed|error/);

  await page.keyboard.down('a');
  await expectPressed(page, 'KeyA', false);
  await expect(field(page)).toHaveValue('a');
  await page.keyboard.up('a');

  await page.keyboard.down('x');
  await expectPressed(page, 'KeyX', true);
  await expect(field(page)).toHaveValue('ax');
  await page.keyboard.up('x');
  await expect(key(page, 'KeyX')).not.toHaveClass(/pressed|error/);

  await page.keyboard.down('Backspace');
  await expectPressed(page, 'Backspace', false);
  await expect(field(page)).toHaveValue('a');
  await page.keyboard.up('Backspace');
  await page.keyboard.down('b');
  await expectPressed(page, 'KeyB', false);
  await expect(field(page)).toHaveValue('ab');
  await page.keyboard.up('b');
});

test('marks every wrong key red even when consecutive mistakes count as one error', async ({
  page,
}) => {
  await useText(page, 'abcdef');
  await page.locator('.settings-button').click();
  const settings = page.locator('app-settings-panel dialog');
  await settings.locator('#stop-on-error').uncheck();
  await expect(settings.locator('#merge-errors')).toBeChecked();
  await settings.locator('.done').click();
  await openKeyboard(page);
  await page.keyboard.press('a');

  for (const letter of ['x', 'y', 'z']) {
    await page.keyboard.down(letter);
    await expectPressed(page, `Key${letter.toUpperCase()}`, true);
    await expect(page.getByTestId('errors')).toHaveText('1');
    await page.keyboard.up(letter);
  }
  await expect(field(page)).toHaveValue('axyz');
});

test('keeps the selected text layout despite Russian and English physical key evidence', async ({
  page,
}) => {
  await useText(page, 'abc');
  await openKeyboard(page);
  await expect(key(page, 'KeyQ')).toContainText('Q');

  await syntheticKey(page, 'й', 'KeyQ');
  await expect(key(page, 'KeyQ')).toContainText('Q');
  await syntheticKey(page, 'ё', 'Backquote');
  await expect(key(page, 'Backquote')).toContainText('`');

  await syntheticKey(page, '1', 'Digit1');
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'isComposing']) {
    await syntheticKey(page, 'q', 'KeyQ', { [modifier]: true });
    await expect(key(page, 'KeyQ')).toContainText('Q');
  }
  await syntheticKey(page, 'Shift', 'ShiftLeft', { shiftKey: true });
  await expect(key(page, 'KeyQ')).toContainText('Q');

  await syntheticKey(page, 'q', 'KeyQ');
  await expect(key(page, 'KeyQ')).toContainText('Q');
  await syntheticKey(page, '.', 'Slash');
  await expect(key(page, 'KeyQ')).toContainText('Q');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.language-badge')).toHaveText('en');
  await expect(page.locator('.exercise')).toHaveText('abc');
  await expect(field(page)).toHaveValue('');
  await expect(page.getByTestId('errors')).toHaveText('0');
});

test('does not mark shortcut, navigation or dialog input as typing errors', async ({ page }) => {
  await useText(page, 'abc');
  await openKeyboard(page);
  for (const modifier of ['ctrlKey', 'metaKey', 'altKey', 'isComposing']) {
    await field(page).dispatchEvent('keydown', {
      key: 'x',
      code: 'KeyX',
      [modifier]: true,
    });
    await expect(key(page, 'KeyX')).not.toHaveClass(/error/);
    await field(page).dispatchEvent('keyup', { key: 'x', code: 'KeyX' });
  }
  await page.keyboard.down('ArrowLeft');
  await expect(key(page, 'ArrowLeft')).not.toHaveClass(/error/);
  await page.keyboard.up('ArrowLeft');

  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog');
  await editor.locator('textarea').fill('');
  await page.keyboard.down('x');
  await expect(editor.locator('textarea')).toHaveValue('x');
  await expect(drawer(page).locator('.pressed, .error')).toHaveCount(0);
  await expect(field(page)).toHaveValue('');
  await page.keyboard.up('x');
});

test('evaluates printable Option input while leaving modifier shortcuts alone', async ({
  page,
}) => {
  await useText(page, 'abc');
  await openKeyboard(page);
  await page.keyboard.press('a');
  const input = await page.context().newCDPSession(page);
  // Reproduce a physical macOS Option+A, including its actual produced character.
  await input.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    key: 'å',
    code: 'KeyA',
    text: 'å',
    modifiers: 1,
    windowsVirtualKeyCode: 65,
  });
  await expect(field(page)).toHaveValue('aå');
  await expectPressed(page, 'KeyA', true);
  await input.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: 'å',
    code: 'KeyA',
    modifiers: 1,
    windowsVirtualKeyCode: 65,
  });
  await expect(key(page, 'KeyA')).not.toHaveClass(/pressed|error/);
  await input.detach();
});

for (const language of ['en', 'ru'] as const) {
  test(`suppresses opposite-script presses on the ${language} keyboard until matching evidence`, async ({
    page,
  }) => {
    if (language === 'ru') {
      await page.locator('.language-button').click();
      await page.getByRole('menuitemradio', { name: 'Русский', exact: true }).click();
    }
    await useText(page, language === 'ru' ? 'фы' : 'as');
    await openKeyboard(page);
    const wrong = language === 'ru' ? 'a' : 'ф';
    const right = language === 'ru' ? 'ф' : 'a';
    await field(page).dispatchEvent('keydown', { key: wrong, code: 'KeyA' });
    await expect(drawer(page).locator('.pressed, .error')).toHaveCount(0);
    await field(page).dispatchEvent('keyup', { key: wrong, code: 'KeyA' });
    await field(page).dispatchEvent('keydown', { key: '1', code: 'Digit1' });
    await expect(drawer(page).locator('.pressed, .error')).toHaveCount(0);
    await field(page).dispatchEvent('keyup', { key: '1', code: 'Digit1' });
    await field(page).dispatchEvent('keydown', { key: 'α', code: 'KeyA' });
    await expect(drawer(page).locator('.pressed, .error')).toHaveCount(0);
    await field(page).dispatchEvent('keyup', { key: 'α', code: 'KeyA' });
    await field(page).dispatchEvent('keydown', { key: right, code: 'KeyA' });
    await expectPressed(page, 'KeyA', false);
    await field(page).dispatchEvent('keyup', { key: right, code: 'KeyA' });
    await expect(drawer(page).locator('.pressed, .error')).toHaveCount(0);
  });
}
