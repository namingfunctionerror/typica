import { expect, test, type Page } from '@playwright/test';

async function useText(page: Page, text: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  const editor = page.locator('app-custom-text-dialog dialog');
  await editor.locator('textarea').fill(text);
  await editor.locator('.apply').click();
  await expect(page.locator('.capture')).toBeFocused();
}

async function expectCaretAt(page: Page, index: number, style = 'line'): Promise<void> {
  await expect
    .poll(() =>
      page.locator('.exercise').evaluate(
        (exercise, { index, style }) => {
          const glyph = exercise.querySelectorAll('.letter')[index]?.getClientRects()[0];
          const caret = exercise.querySelector('.typing-caret')!.getBoundingClientRect();
          if (!glyph) return false;
          const expectedTop = style === 'underline' ? glyph.bottom - 2 : glyph.top;
          return (
            Math.abs(caret.left + (style === 'line' ? 1 : 0) - glyph.left) < 1 &&
            Math.abs(caret.top - expectedTop) < 1
          );
        },
        { index, style },
      ),
    )
    .toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('line caret follows an error and returns to the correction point after Backspace', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('typica.settings', JSON.stringify({ caretStyle: 'line' }));
  });
  await page.goto('/en/practice/');
  await useText(page, 'abcdef');
  await page.keyboard.insertText('ax');
  await expect(page.locator('.current')).toHaveText('b');
  await expect(page.locator('.current')).toHaveClass(/incorrect/);
  await expect(page.locator('.typing-caret')).toHaveClass(/correction/);
  await expectCaretAt(page, 2);

  // The visual insertion point does not change which character must be corrected.
  await page.keyboard.insertText('c');
  await expect(page.locator('.capture')).toHaveValue('ax');
  await expectCaretAt(page, 2);
  await page.keyboard.press('Backspace');
  await expect(page.locator('.capture')).toHaveValue('a');
  await expect(page.locator('.typing-caret')).not.toHaveClass(/correction/);
  await expectCaretAt(page, 1);
  await page.keyboard.insertText('b');
  await expect(page.locator('.capture')).toHaveValue('ab');
  await expectCaretAt(page, 2);
});

test('line caret appears after an incorrect final character until it is corrected', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem('typica.settings', JSON.stringify({ caretStyle: 'line' }));
  });
  await page.goto('/en/practice/');
  await useText(page, 'abcdef');
  await page.keyboard.insertText('abcdex');
  await expect(page.locator('.current')).toHaveText('f');
  await expect(page.locator('.trailing-cursor')).toHaveCount(1);
  await expect(page.locator('.typing-caret')).toHaveCSS('visibility', 'visible');
  await expectCaretAt(page, 6);
  await expect(page.locator('app-results-dialog dialog')).not.toBeVisible();

  await page.keyboard.press('Backspace');
  await expect(page.locator('.trailing-cursor')).toHaveCount(0);
  await expectCaretAt(page, 5);
  await page.keyboard.insertText('f');
  await expect(page.locator('app-results-dialog dialog')).toBeVisible();
  await expect(page.locator('.typing-caret')).toHaveCSS('visibility', 'hidden');
});

test('line caret moves to the next visual row after an error at a wrap', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'typica.settings',
      JSON.stringify({ caretStyle: 'line', fontSize: 48, showKeyboard: false }),
    );
  });
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto('/en/practice/');
  await useText(page, 'a'.repeat(200));
  await page.evaluate(() => document.fonts.ready);
  const nextRowIndex = await page
    .locator('.letter')
    .evaluateAll((letters) =>
      letters.findIndex(
        (letter, index) =>
          index > 0 &&
          letter.getBoundingClientRect().top > letters[index - 1].getBoundingClientRect().top,
      ),
    );
  expect(nextRowIndex).toBeGreaterThan(1);
  await page.keyboard.insertText('a'.repeat(nextRowIndex - 1) + 'x');
  await expect(page.locator('.current')).toHaveClass(/incorrect/);
  await expectCaretAt(page, nextRowIndex);
  await page.keyboard.press('Backspace');
  await expectCaretAt(page, nextRowIndex - 1);
});

for (const caretStyle of ['underline', 'block'] as const) {
  test(`${caretStyle} keeps highlighting the character requiring correction`, async ({ page }) => {
    await page.addInitScript((caretStyle) => {
      localStorage.setItem('typica.settings', JSON.stringify({ caretStyle }));
    }, caretStyle);
    await page.goto('/en/practice/');
    await useText(page, 'abcdef');
    await page.keyboard.insertText('abcdex');
    await expect(page.locator('.current')).toHaveText('f');
    await expect(page.locator('.typing-caret')).toHaveClass(/correction/);
    await expect(page.locator('.trailing-cursor')).toHaveCount(0);
    await expectCaretAt(page, 5, caretStyle);
    await page.keyboard.press('Backspace');
    await expect(page.locator('.typing-caret')).not.toHaveClass(/correction/);
    await expectCaretAt(page, 5, caretStyle);
  });
}

test('line caret follows all accepted errors when stop on error is disabled', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'typica.settings',
      JSON.stringify({ caretStyle: 'line', stopOnError: false, mergeErrors: true }),
    );
  });
  await page.goto('/en/practice/');
  await useText(page, 'abcdef');
  await page.keyboard.insertText('aXYZ');
  await expect(page.locator('.capture')).toHaveValue('aXYZ');
  await expect(page.locator('.incorrect')).toHaveCount(3);
  await expectCaretAt(page, 4);
  await page.keyboard.press('Backspace');
  await expect(page.locator('.capture')).toHaveValue('a');
  await expectCaretAt(page, 1);
});
