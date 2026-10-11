import { expect, test, type Page } from '@playwright/test';

async function openSettings(page: Page) {
  await page.goto('/');
  await page.locator('.settings-button:visible').click();
  return page.locator('app-settings-panel > dialog[open]');
}

for (const theme of ['light', 'dark']) {
  test(`keeps a ${theme} keyboard base beneath the keys while expanding`, async ({
    page,
  }, testInfo) => {
    await page.addInitScript((theme) => localStorage.setItem('typica.theme', theme), theme);
    const settings = await openSettings(page);
    await settings.getByRole('button', { name: 'Expand: Windows', exact: true }).click();
    const preview = page.locator('app-keyboard-preview-dialog dialog');
    await expect(preview).toBeVisible();
    const chassis = preview.locator('.chassis').first();
    await expect(chassis).toHaveCSS(
      'fill',
      theme === 'light' ? 'rgb(254, 252, 250)' : 'rgb(32, 28, 25)',
    );
    await expect(preview).toHaveAttribute('data-phase', 'open');
    await page.screenshot({ path: testInfo.outputPath(`keyboard-base-${theme}.png`) });
  });
}

test('glides the example caret with the practice timing and selected shape', async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() =>
    localStorage.setItem('typica.settings', JSON.stringify({ caretStyle: 'line' })),
  );
  const settings = await openSettings(page);
  const sample = settings.locator('app-metric-demo[data-kind="speed"] .demo-text');
  await sample.scrollIntoViewIfNeeded();
  const caret = sample.locator('.caret');
  await expect(caret).toHaveClass(/positioned/);
  await expect(caret).toHaveCSS('transition-duration', '0.15s, 0.15s, 0.15s, 0.18s');
  await expect(caret).toHaveCSS('animation-duration', '1.4s');
  const continuousMovement = await sample.evaluate(async (element) => {
    const caret = element.querySelector<HTMLElement>('.caret')!;
    return new Promise<boolean>((resolve) => {
      const started = performance.now();
      const observe = () => {
        const target = element.querySelector('[data-caret-target]')!.getBoundingClientRect();
        const cursor = caret.getBoundingClientRect();
        const distance = Math.abs(target.x - cursor.x - 1);
        if (distance > 1 && distance < 10) return resolve(true);
        if (performance.now() - started > 2500) return resolve(false);
        requestAnimationFrame(observe);
      };
      requestAnimationFrame(observe);
    });
  });
  expect(continuousMovement).toBe(true);
  await settings.locator('[name="caret-style"][value="block"]').check();
  await expect(caret).toHaveClass(/block/);
  await sample.scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('animated-example-caret.png') });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(sample.locator('.caret')).toHaveCount(0);
});
