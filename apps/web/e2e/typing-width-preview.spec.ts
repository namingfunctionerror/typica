import { expect, test, type Page } from '@playwright/test';

async function geometry(page: Page) {
  return page.locator('main').evaluate((main) => {
    const style = getComputedStyle(main);
    const availableWidth =
      main.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const field = main.querySelector('app-typing-text')!.getBoundingClientRect();
    const keyboard = document.querySelector('.keyboard-sheet')!.getBoundingClientRect();
    const metrics = main.querySelector('.metrics')!.getBoundingClientRect();
    return {
      fraction: field.width / availableWidth,
      centerDelta: Math.abs(field.x + field.width / 2 - keyboard.x - keyboard.width / 2),
      fieldRight: field.right,
      metricsLeft: metrics.left,
      scrollWidth: document.documentElement.scrollWidth,
    };
  });
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('typica.language', 'en'));
});

test('keeps the wide field centered with the keyboard while metrics sit on the right', async ({
  page,
}, testInfo) => {
  await page.goto('/en/practice/');
  const first = await page.locator('.letter').first().innerText();
  await page.locator('.capture').focus();
  await page.keyboard.insertText(first);
  await page.locator('.keyboard-handle button').click();
  await expect(page.locator('.keyboard-handle button')).toHaveAttribute('aria-expanded', 'true');

  for (const width of [1920, 1440, 1280, 1000]) {
    await page.setViewportSize({ width, height: 1024 });
    await expect.poll(async () => (await geometry(page)).centerDelta).toBeLessThan(1);
    const bounds = await geometry(page);
    expect(bounds.fraction).toBeGreaterThanOrEqual(0.6999);
    expect(bounds.metricsLeft).toBeGreaterThan(bounds.fieldRight);
    expect(bounds.scrollWidth).toBe(width);
    await expect(page.locator('.capture')).toHaveValue(first);
  }

  await page.setViewportSize({ width: 1440, height: 1024 });
  await page.locator('.numpad-handle button').click();
  await expect(page.locator('.numpad-handle button')).toHaveAttribute('aria-expanded', 'true');
  await expect.poll(async () => (await geometry(page)).centerDelta).toBeLessThan(1);
  await page.locator('.numpad-handle button').click();
  await expect.poll(async () => (await geometry(page)).centerDelta).toBeLessThan(1);
  await page.screenshot({ path: testInfo.outputPath('aligned-field-keyboard.png') });
});

test('fills narrow parents without overflow and keeps the keyboard on the same center axis', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await page.locator('.keyboard-handle button').click();
  for (const width of [960, 850, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(async () => (await geometry(page)).centerDelta).toBeLessThan(1);
    const bounds = await geometry(page);
    expect(bounds.fraction).toBeCloseTo(1, 3);
    expect(bounds.scrollWidth).toBe(width);
    await expect(page.locator('.capture')).toBeInViewport();
    const main = (await page.locator('main').boundingBox())!;
    const keyboard = (await page.locator('.keyboard-content').boundingBox())!;
    expect(main.y + main.height).toBeLessThanOrEqual(keyboard.y + 1);
  }
});
