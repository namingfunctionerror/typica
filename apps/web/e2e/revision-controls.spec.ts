import { expect, test, type Page } from '@playwright/test';

const field = (page: Page) => page.getByRole('textbox', { name: 'Typing input', exact: true });
const restart = (page: Page) => page.getByRole('button', { name: 'Restart', exact: true });
const pause = (page: Page) => page.locator('.session-actions .pause');

async function useText(page: Page, text = 'abcdefghij'): Promise<void> {
  await page.getByRole('button', { name: 'Text', exact: true }).click();
  await page.getByRole('textbox', { name: 'Your practice text', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Start practice', exact: true }).click();
  await expect(field(page)).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/en/practice/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('starts without a click even with a tooltip open and enables Escape pause/resume', async ({
  page,
}) => {
  const first = await page.locator('.exercise > span').first().innerText();
  await expect(field(page)).not.toBeFocused();
  await expect(pause(page)).toBeDisabled();
  await expect(page.locator('.footnote')).toContainText('Type the first character to begin');
  await page.keyboard.press('Escape');
  await page.keyboard.type(first === 'x' ? 'z' : 'x');
  await expect(field(page)).toHaveValue('');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(pause(page)).toBeDisabled();
  await restart(page).hover();
  await expect(page.getByRole('tooltip')).toBeVisible();
  await expect(field(page)).not.toBeFocused();
  await page.keyboard.type(first);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue(first);
  await expect(pause(page)).toBeEnabled();
  await expect(pause(page)).toHaveAttribute('aria-label', 'Pause');
  await page.mouse.move(0, 0);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.locator('.card')).toHaveClass(/paused/);
  await expect(pause(page)).toHaveAttribute('aria-label', 'Resume');
  await page.keyboard.press('Escape');
  await expect(page.locator('.card')).not.toHaveClass(/paused/);
  await expect(field(page)).toHaveValue(first);
  await expect(pause(page)).toHaveAttribute('aria-label', 'Pause');
});

test('rotates halfway while held, darkens the press and requests a reset only on release', async ({
  page,
}) => {
  await useText(page);
  await page.keyboard.type('a');
  const button = restart(page);
  const icon = button.locator('img');
  await button.hover();
  await expect(button).toHaveCSS('background-color', /rgb\(\d+, \d+, \d+\)/);
  const hovered = await button.evaluate((element) => getComputedStyle(element).backgroundColor);
  const brightness = (color: string) =>
    color
      .match(/\d+/g)!
      .slice(0, 3)
      .reduce((sum, channel) => sum + Number(channel), 0);
  await page.mouse.down();
  await expect(button).toHaveClass(/is-pressed/);
  await expect
    .poll(async () =>
      brightness(await button.evaluate((element) => getComputedStyle(element).backgroundColor)),
    )
    .toBeLessThan(brightness(hovered));
  await expect(button).toHaveCSS('transform', 'matrix(0.9, 0, 0, 0.9, 0, 0)');
  await expect(icon).toHaveCSS('rotate', '-180deg');
  await expect(field(page)).toHaveValue('a');
  await expect(pause(page)).toBeEnabled();
  await page.mouse.up();
  const confirmation = page.getByRole('dialog', { name: 'Reset this session?', exact: true });
  await expect(confirmation).toBeVisible();
  await expect(page.locator('.capture')).toHaveValue('a');
  await confirmation.getByRole('button', { name: 'Reset and continue', exact: true }).click();
  await expect(button).not.toHaveClass(/is-pressed/);
  await expect(icon).toHaveCSS('rotate', '-360deg');
  await expect(field(page)).toHaveValue('');
  await expect(pause(page)).toBeDisabled();
});

test('cancels a dragged-away restart and supports a complete keyboard press/release', async ({
  page,
}) => {
  await useText(page);
  await page.keyboard.type('ab');
  const button = restart(page);
  const icon = button.locator('img');
  await button.hover();
  await page.mouse.down();
  await expect(icon).toHaveCSS('rotate', '-180deg');
  await page.mouse.move(0, 0);
  await expect(button).not.toHaveClass(/is-pressed/);
  await page.mouse.up();
  await expect(icon).toHaveCSS('rotate', '0deg');
  await expect(field(page)).toHaveValue('ab');
  await button.focus();
  await page.keyboard.down('Space');
  await expect(button).toHaveClass(/is-pressed/);
  await expect(icon).toHaveCSS('rotate', '-180deg');
  await expect(field(page)).toHaveValue('ab');
  await page.keyboard.up('Space');
  const confirmation = page.getByRole('dialog', { name: 'Reset this session?', exact: true });
  await expect(confirmation).toBeVisible();
  await expect(page.locator('.capture')).toHaveValue('ab');
  await confirmation.getByRole('button', { name: 'Reset and continue', exact: true }).click();
  await expect(icon).toHaveCSS('rotate', '-360deg');
  await expect(field(page)).toHaveValue('');
});

test('shows a top-layer tooltip and consumes Escape before the session shortcut', async ({
  page,
}) => {
  await useText(page);
  await page.keyboard.type('a');
  const button = restart(page);
  await expect(button).not.toHaveAttribute('title');
  await button.hover();
  const tooltip = page.getByRole('tooltip');
  await expect(tooltip).toHaveText('Restart');
  await expect(tooltip).toBeVisible();
  expect(await tooltip.evaluate((element) => element.matches(':popover-open'))).toBe(true);
  await expect(button).toHaveAttribute(
    'aria-describedby',
    (await tooltip.getAttribute('id')) as string,
  );
  await expect(tooltip).toHaveCSS('border-radius', '8px');
  await page.keyboard.press('Escape');
  await expect(tooltip).toHaveCount(0);
  await expect(button).not.toHaveAttribute('aria-describedby');
  await expect(page.locator('.card')).not.toHaveClass(/paused/);
  await expect(field(page)).toHaveValue('a');
  await page.keyboard.press('Escape');
  await expect(page.locator('.card')).toHaveClass(/paused/);
});

test('keeps the logo non-interactive and animates six letters without its dot', async ({
  page,
}) => {
  const brand = page.locator('app-brand');
  await expect(brand).toHaveCSS('cursor', 'default');
  await expect(brand).toHaveCSS('user-select', 'none');
  await expect(brand.locator('.dot')).toHaveCSS('color', 'rgb(83, 170, 128)');
  await page.clock.install({ time: new Date('2026-10-08T12:00:00Z') });
  await page.reload();
  await page.clock.pauseAt(new Date('2026-10-08T12:00:01Z'));
  await page.clock.runFor(31_000);
  expect(await brand.evaluate((element) => element.getAnimations({ subtree: true }).length)).toBe(
    6,
  );
  expect(await brand.locator('.dot').evaluate((element) => element.getAnimations().length)).toBe(0);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.runFor(100);
  await expect
    .poll(() => brand.evaluate((element) => element.getAnimations({ subtree: true }).length))
    .toBe(0);
});
