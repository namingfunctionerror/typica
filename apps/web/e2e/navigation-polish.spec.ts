import { expect, test } from '@playwright/test';

test('interface flags identify each locale and the chooser dismisses without interfering with inside clicks', async ({
  page,
  context,
}) => {
  await page.goto('/en/');
  const chooser = page.locator('.interface-languages');
  const trigger = chooser.locator('summary');
  await expect(trigger.locator('img')).toHaveAttribute('src', 'icons/flags/gb.svg');
  await trigger.click();
  await expect(chooser).toHaveAttribute('open', '');
  await expect(chooser.locator('nav a img')).toHaveCount(8);
  await expect(
    chooser.getByRole('link', { name: 'Português (Brasil)' }).locator('img'),
  ).toHaveAttribute('src', 'icons/flags/br.svg');
  await expect(
    chooser.getByRole('link', { name: 'Português (Portugal)' }).locator('img'),
  ).toHaveAttribute('src', 'icons/flags/pt.svg');
  expect(
    await chooser
      .locator('img')
      .evaluateAll((images) =>
        images.every(
          (image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0,
        ),
      ),
  ).toBe(true);
  await chooser.locator('nav').click({ position: { x: 5, y: 5 } });
  await expect(chooser).toHaveAttribute('open', '');
  await chooser.getByRole('link', { name: 'Deutsch', exact: true }).focus();
  await page.keyboard.press('Escape');
  await expect(chooser).not.toHaveAttribute('open');
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.locator('.home-content h1').click();
  await expect(chooser).not.toHaveAttribute('open');
  await trigger.click();
  const newPage = context.waitForEvent('page');
  await chooser.getByRole('link', { name: 'Deutsch', exact: true }).click({ modifiers: ['Meta'] });
  const tab = await newPage;
  await tab.waitForLoadState();
  await expect(tab).toHaveURL(/\/de\/$/);
  await tab.close();
  await expect(page).toHaveURL(/\/en\/$/);
  await expect(chooser).toHaveAttribute('open', '');
  await chooser.getByRole('link', { name: 'Português (Portugal)', exact: true }).click();
  await expect(page).toHaveURL(/\/pt-pt\/$/);
  await expect(chooser).not.toHaveAttribute('open');
  await expect(trigger.locator('img')).toHaveAttribute('src', 'icons/flags/pt.svg');
});

test('guest return survives an account reload and language switch, while a direct visit defaults home', async ({
  page,
}) => {
  await page.goto('/en/account/');
  await expect(page.locator('.guest-link')).toHaveAttribute('href', '/en/');
  for (const destination of ['test', 'history', 'practice', '']) {
    const path = `/en/${destination ? `${destination}/` : ''}`;
    await page.goto(path);
    await page.locator('.account-button:visible').click();
    await expect(page.locator('.guest-link')).toHaveAttribute('href', path);
    await page.reload();
    await page.locator('.interface-languages summary').click();
    await page
      .locator('.interface-languages')
      .getByRole('link', { name: 'Français', exact: true })
      .click();
    const localized = `/fr/${destination ? `${destination}/` : ''}`;
    await expect(page.locator('.guest-link')).toHaveAttribute('href', localized);
    await page.locator('.guest-link').click();
    await expect(page).toHaveURL(new RegExp(`${localized}$`));
    await expect(page.locator('app-account-page')).toHaveCount(0);
  }
});

for (const theme of ['light', 'dark']) {
  test(`rail icons keep translucent silhouette shading and a distinct selected state in ${theme} theme`, async ({
    page,
  }, testInfo) => {
    await page.addInitScript((theme) => localStorage.setItem('typica.theme', theme), theme);
    await page.goto('/en/account/');
    const rail = page.locator('.rail');
    await expect(rail.locator('.account-button')).toHaveAttribute('aria-current', 'page');
    await expect(rail.locator('.history-button')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    const colors = await rail.evaluate((element) => ({
      active: getComputedStyle(element.querySelector('.account-button')!).backgroundColor,
      inactive: getComputedStyle(element.querySelector('.history-button')!).backgroundColor,
    }));
    expect(colors.active).not.toBe(colors.inactive);
    for (const icon of ['practice', 'timed-test', 'history', 'account', 'appearance']) {
      await expect(rail.locator(`.${icon}-button [fill-opacity=".1"]`).first()).toBeVisible();
    }
    await page.screenshot({ path: testInfo.outputPath(`navigation-${theme}.png`) });
  });
}
