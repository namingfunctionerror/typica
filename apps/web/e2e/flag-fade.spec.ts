import { expect, test, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

declare global {
  interface Window {
    flagMotion: Array<{ animation: Animation; source: string | null }>;
  }
}

async function observeFlag(page: Page, freeze = false) {
  await page.addInitScript((freeze) => {
    window.flagMotion = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      if (this.matches('.language-flag')) {
        window.flagMotion.push({ animation, source: this.getAttribute('src') });
        if (freeze)
          queueMicrotask(() => {
            animation.pause();
            animation.currentTime = Number(animation.effect!.getTiming().duration) / 2;
          });
      }
      return animation;
    };
  }, freeze);
}

test('old flag fades before the replacement appears and initial render is immediate', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await observeFlag(page, true);
  await page.goto('/en/practice/');
  const flag = page.locator('.language-flag');
  await expect(flag).toHaveAttribute('src', 'icons/flags/gb.svg');
  expect(await page.evaluate(() => window.flagMotion.length)).toBe(0);
  await chooseLanguage(page, 'it');
  await expect.poll(() => page.evaluate(() => window.flagMotion.length)).toBe(1);
  await expect(flag).toHaveAttribute('src', 'icons/flags/gb.svg');
  expect(await flag.evaluate((image) => Number(getComputedStyle(image).opacity))).toBeGreaterThan(
    0,
  );
  expect(await flag.evaluate((image) => Number(getComputedStyle(image).opacity))).toBeLessThan(1);
  await page.evaluate(() => window.flagMotion[0].animation.finish());
  await expect.poll(() => page.evaluate(() => window.flagMotion.length)).toBe(2);
  await expect(flag).toHaveAttribute('src', 'icons/flags/it.svg');
  await page.evaluate(() => window.flagMotion[1].animation.finish());
  await expect(flag).toHaveCSS('opacity', '1');
  expect(await flag.evaluate((image) => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(
    0,
  );
});

test('canceling a practice language change leaves its flag untouched', async ({ page }) => {
  await observeFlag(page);
  await page.goto('/en/practice/');
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.locator('#custom-tab').click();
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill('abcdef');
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await page.keyboard.insertText('a');
  await chooseLanguage(page, 'ru');
  const confirmation = page.getByRole('dialog', { name: 'Reset this session?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.locator('.language-flag')).toHaveAttribute('src', 'icons/flags/gb.svg');
  await expect(page.locator('.capture')).toHaveValue('a');
  expect(await page.evaluate(() => window.flagMotion.length)).toBe(0);
});

for (const condition of ['setting', 'reduced-motion'] as const) {
  test(`flag changes instantly with ${condition}`, async ({ page }) => {
    await page.emulateMedia({
      reducedMotion: condition === 'reduced-motion' ? 'reduce' : 'no-preference',
    });
    if (condition === 'setting')
      await page.addInitScript(() => {
        localStorage.setItem('typica.settings', JSON.stringify({ pageTransitions: false }));
      });
    await observeFlag(page);
    await page.goto('/en/practice/');
    await chooseLanguage(page, 'it');
    await expect(page.locator('.language-flag')).toHaveAttribute('src', 'icons/flags/it.svg');
    await expect(page.locator('.language-flag')).toHaveCSS('opacity', '1');
    expect(await page.evaluate(() => window.flagMotion.length)).toBe(0);
  });
}
