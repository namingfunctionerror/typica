import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'en');
    localStorage.setItem('typica.cookie-notice.v1', '1');
  });
  await page.goto('/en/practice/');
  await expect(page.locator('app-typing-page:not([hidden])')).toBeVisible();
});

async function settledMarker(page: Page, button: string): Promise<void> {
  await expect
    .poll(async () => {
      const rail = page.locator('.rail:visible');
      const marker = await rail.locator('.active-highlight').boundingBox();
      const selected = await rail.locator(button).boundingBox();
      return marker && selected
        ? Math.abs(marker.y - selected.y) + Math.abs(marker.x - selected.x)
        : 1000;
    })
    .toBeLessThan(0.5);
}

for (const width of [755, 1146, 390]) {
  test(`keeps the icon rail and divider without a handle or labels at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 680 });
    const rail = page.locator('.rail:visible');
    await expect(rail).toHaveCSS('width', width === 390 ? '44px' : width <= 850 ? '48px' : '89px');
    await expect(rail.locator('.rail-handle, .rail-label')).toHaveCount(0);
    await expect(rail.locator('.rail-divider')).toHaveCount(1);
    await expect(rail.locator('.account-button')).toHaveCSS('border-top-style', 'none');
    await expect(rail.locator('.account-button')).toHaveCSS('height', '44px');
    await expect(rail.locator('.language-button, app-language-menu, app-popover')).toHaveCount(0);
    await expect(rail.locator('.rail-button')).toHaveCount(6);
    const spacing = await rail.evaluate((element) => {
      const history = element.querySelector('.history-button')!.getBoundingClientRect();
      const divider = element.querySelector('.rail-divider')!.getBoundingClientRect();
      const account = element.querySelector('.account-button')!.getBoundingClientRect();
      const theme = element.querySelector('.appearance-button')!.getBoundingClientRect();
      return [
        divider.top - history.bottom,
        account.top - divider.bottom,
        theme.top - account.bottom,
      ];
    });
    expect(Math.min(...spacing)).toBeGreaterThan(8);
    expect(Math.max(...spacing) - Math.min(...spacing)).toBeLessThan(1);
    await settledMarker(page, '.practice-button');
    const marker = await rail.locator('.active-highlight').boundingBox();
    expect(marker!.width).toBe(width === 390 ? 38 : 44);
    expect(marker!.height).toBe(44);
    await rail.hover();
    await expect(rail).not.toHaveClass(/expanded|peeking/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.screenshot({
      path: testInfo.outputPath(`rail-divider-${width}.png`),
      animations: 'disabled',
    });
  });
}

test('slides vertically across replacement rails and returns to the retained practice instance', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await settledMarker(page, '.practice-button');
  const practiceMask = await page.locator('.rail:visible mask').getAttribute('id');
  const samples = await page.evaluate(async () => {
    const visible = (selector: string) =>
      [...document.querySelectorAll<HTMLElement>(selector)].find(
        (element) => element.getClientRects().length,
      )!;
    visible('.history-button').click();
    const samples: { id: string; top: number; time: number }[] = [];
    for (let frame = 0; frame < 30; frame++) {
      await new Promise(requestAnimationFrame);
      const marker = visible('.active-highlight');
      for (const animation of marker.getAnimations()) {
        if (animation.id === 'nav-active-highlight')
          samples.push({
            id: animation.id,
            top: marker.getBoundingClientRect().top,
            time: Number(animation.currentTime),
          });
      }
    }
    return samples;
  });
  await expect(page.locator('app-history-page')).toBeVisible();
  expect(samples.length).toBeGreaterThan(0);
  expect(samples.at(-1)!.top).toBeGreaterThan(samples[0].top);
  await settledMarker(page, '.history-button');
  expect(await page.locator('.rail:visible mask').getAttribute('id')).not.toBe(practiceMask);
  await page.locator('.practice-button:visible').click();
  await expect(page.locator('app-typing-page:not([hidden])')).toBeVisible();
  await settledMarker(page, '.practice-button');
  expect(await page.locator('.rail:visible mask').getAttribute('id')).toBe(practiceMask);
  await page.locator('.timed-test-button:visible').focus();
  await page.locator('.timed-test-button:visible').press('Enter');
  await expect(page.locator('app-timed-test-page')).toBeVisible();
  await settledMarker(page, '.timed-test-button');
  await page.goBack();
  await expect(page.locator('app-typing-page:not([hidden])')).toBeVisible();
  await settledMarker(page, '.practice-button');
});

test('moves immediately with reduced motion and preserves personal controls', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.locator('.history-button:visible').click();
  await expect(page.locator('app-history-page')).toBeVisible();
  await settledMarker(page, '.history-button');
  expect(
    await page
      .locator('.active-highlight:visible')
      .evaluate((element) =>
        element.getAnimations().some((animation) => animation.id === 'nav-active-highlight'),
      ),
  ).toBe(false);
  await page.locator('.appearance-button:visible').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('app-navigation .language-button')).toHaveCount(0);
  await page.locator('.settings-button:visible').click();
  await expect(page.locator('app-settings-panel dialog[open]')).toBeVisible();
});

test('account highlight remains separate from the divider on its own route', async ({ page }) => {
  await page.goto('/en/account/');
  const rail = page.locator('.rail:visible');
  await expect(rail.locator('.account-button')).toHaveClass(/active/);
  await expect(rail.locator('.account-button')).toHaveCSS('height', '44px');
  await expect(rail.locator('.account-button')).toHaveCSS('border-top-style', 'none');
  await expect(rail.locator('.rail-divider')).not.toHaveClass(/active/);
  const divider = (await rail.locator('.rail-divider').boundingBox())!;
  const account = (await rail.locator('.account-button').boundingBox())!;
  expect(account.y - divider.y - divider.height).toBeGreaterThan(8);
  await expect(rail.locator('.language-button, app-popover')).toHaveCount(0);
});
