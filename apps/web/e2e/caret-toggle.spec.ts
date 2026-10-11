import { expect, test } from '@playwright/test';

for (const mode of ['practice', 'test']) {
  test(`cycles caret style without resetting ${mode} or losing typing focus`, async ({
    page,
  }, testInfo) => {
    await page.addInitScript(() =>
      localStorage.setItem(
        'typica.settings',
        JSON.stringify({ caretStyle: 'line', showKeyboard: false }),
      ),
    );
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    let createdTests = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/timed-tests')
        createdTests++;
    });
    await page.goto(`/en/${mode}/`);
    const view = page.locator(mode === 'practice' ? 'app-typing-page' : 'app-timed-test-page');
    const field = view.locator('.capture');
    await expect(field).toBeEditable();
    const target = (await view.locator('.exercise .letter').allTextContents()).join('').slice(0, 3);
    expect(target.length).toBe(3);
    await field.focus();
    await page.keyboard.type(target, { delay: 50 });
    await expect(field).toHaveValue(target);
    const toggle = view.getByTestId('caret-toggle');
    await expect(toggle).toHaveText('ty');
    await expect
      .poll(() =>
        toggle
          .locator('.caret')
          .evaluate((caret) => getComputedStyle(caret, '::after').animationDuration),
      )
      .toBe('1.4s');
    for (const style of ['underline', 'block', 'line']) {
      await toggle.click();
      await expect(field).toBeFocused();
      await expect(field).toHaveValue(target);
      await expect
        .poll(() =>
          page.evaluate(() => JSON.parse(localStorage.getItem('typica.settings')!).caretStyle),
        )
        .toBe(style);
      if (style === 'underline') {
        await expect(view.locator('.typing-caret')).toHaveCSS('height', '2px');
      } else {
        await expect(view.locator('.card')).toHaveClass(new RegExp(`${style}-caret`));
      }
    }
    if (mode === 'test') expect(createdTests).toBe(1);
    else await expect(view.locator('.card')).not.toHaveClass(/paused|finished/);
    await page.screenshot({ path: testInfo.outputPath(`caret-toggle-${mode}.png`) });
    // Keyboard activation remains on the control so another press cycles again.
    await toggle.focus();
    await page.keyboard.press('Enter');
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAccessibleName('Caret style: Underline → Block');
  });
}
