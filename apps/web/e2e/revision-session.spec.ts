import { expect, test, type Page } from '@playwright/test';
import { chooseLanguage } from './helpers/language';

const field = (page: Page) => page.locator('.capture');
const card = (page: Page) => page.locator('.card');
const editor = (page: Page) => page.locator('app-custom-text-dialog dialog');
const settings = (page: Page) => page.locator('app-settings-panel dialog');

async function useText(page: Page, text: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  await editor(page).locator('textarea').fill(text);
  await editor(page).locator('.apply').click();
  await expect(field(page)).toBeFocused();
}

for (const menu of ['settings', 'text'] as const) {
  test(`opening ${menu} pauses immediately and the next correct character resumes after closing`, async ({
    page,
  }) => {
    await page.goto('/en/practice/');
    await useText(page, 'abcdef');
    await page.clock.install();
    await page.keyboard.insertText('a');
    await page.clock.runFor(1200);
    await page.locator(menu === 'settings' ? '.settings-button' : '.text-settings-button').click();
    await expect(card(page)).toHaveClass(/paused/);
    const frozenTime = await page.getByTestId('time').innerText();
    await page.clock.runFor(12_000);
    await expect(page.getByTestId('time')).toHaveText(frozenTime);
    if (menu === 'text') {
      await editor(page).locator('#practice-text').click();
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Escape');
      await expect(editor(page)).toBeVisible();
      await expect(card(page)).toHaveClass(/paused/);
      await editor(page).locator('textarea').fill('bc');
      await expect(field(page)).toHaveValue('a');
    }
    await page.keyboard.press('Escape');
    await expect(card(page)).toHaveClass(/paused/);
    // Resume must also work when focus is on a non-editable control.
    await page.locator('.text-settings-button').focus();
    await page.keyboard.type('x');
    await expect(field(page)).toHaveValue('a');
    await expect(card(page)).toHaveClass(/paused/);
    await page.keyboard.type('b');
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue('ab');
    await expect(card(page)).not.toHaveClass(/paused/);
    await expect(page.getByTestId('errors')).toHaveText('0');
    await page.clock.runFor(1100);
    await expect(page.getByTestId('time')).toHaveText('00:02');
  });
}

test('corrects an existing error while paused, then resumes with the matching character', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  await useText(page, 'abcdef');
  await page.keyboard.insertText('ax');
  await page.locator('.pause').click();
  await page.keyboard.insertText('c');
  await expect(card(page)).toHaveClass(/paused/);
  await expect(field(page)).toHaveValue('ax');
  await page.keyboard.press('Backspace');
  await expect(field(page)).toHaveValue('a');
  await expect(card(page)).toHaveClass(/paused/);
  await page.keyboard.insertText('x');
  await expect(field(page)).toHaveValue('a');
  await expect(card(page)).toHaveClass(/paused/);
  await page.keyboard.insertText('b');
  await expect(field(page)).toHaveValue('ab');
  await expect(card(page)).not.toHaveClass(/paused/);
  await expect(page.getByTestId('errors')).toHaveText('1');
});

test('samples the full language catalog on entry, language changes and reload', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const reloaded = sessionStorage.getItem('test-visited') === 'yes';
    Math.random = () => (reloaded ? 0.5 : 0.9999);
    sessionStorage.setItem('test-visited', 'yes');
  });
  await page.goto('/en/practice/');
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-text')).toHaveAttribute('value', 'en-050');
  await page.keyboard.press('Escape');
  await chooseLanguage(page, 'ru');
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-text')).toHaveAttribute('value', 'ru-050');
  await page.reload();
  await page.locator('.text-settings-button').click();
  await expect(page.locator('#practice-text')).toHaveAttribute('value', 'ru-026');
});

for (const device of [
  { platform: 'MacIntel', hint: 'macOS', shortcut: '⌘V' },
  { platform: 'Win32', hint: 'Windows', shortcut: 'Ctrl+V' },
]) {
  test(`shows only ${device.shortcut} in the clipboard fallback on ${device.hint}`, async ({
    page,
  }) => {
    await page.addInitScript(({ platform, hint }) => {
      Object.defineProperty(navigator, 'platform', { value: platform, configurable: true });
      Object.defineProperty(navigator, 'userAgentData', {
        value: { platform: hint },
        configurable: true,
      });
      Object.defineProperty(navigator, 'clipboard', {
        value: { readText: () => Promise.reject(new DOMException('Denied', 'NotAllowedError')) },
        configurable: true,
      });
    }, device);
    await page.goto('/en/practice/');
    await page.locator('.text-settings-button').click();
    await editor(page).getByRole('button', { name: 'Paste', exact: true }).click();
    await expect(editor(page).getByRole('status')).toHaveText(
      `Clipboard access is unavailable. Paste directly with ${device.shortcut} instead.`,
    );
  });
}

test('keeps the source aligned to the card after the ready hint disappears', async ({ page }) => {
  await page.goto('/en/practice/');
  await page.locator('.text-settings-button').click();
  await page.locator('#practice-text').click();
  await page.getByRole('option').last().click();
  await editor(page).locator('.apply').click();
  const source = page.locator('.source');
  const before = await source.boundingBox();
  const bounds = await card(page).boundingBox();
  expect(before!.x + before!.width).toBeCloseTo(bounds!.x + bounds!.width, 0);
  const first = await page.locator('.exercise > span').first().innerText();
  await page.keyboard.insertText(first);
  await expect(
    page.getByText('Type the first character to begin', { exact: true }),
  ).not.toBeVisible();
  const after = await source.boundingBox();
  expect(after!.x).toBeCloseTo(before!.x, 0);
  expect(after!.x + after!.width).toBeCloseTo(bounds!.x + bounds!.width, 0);
});

test('keeps passage height stable while adapting to font and viewport', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/en/practice/');
  await useText(page, 'short');
  const shortHeight = (await card(page).boundingBox())!.height;
  expect(shortHeight).toBe(320);
  await useText(page, 'word '.repeat(350));
  expect((await card(page).boundingBox())!.height).toBe(shortHeight);
  expect(await page.locator('.exercise').evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(
    true,
  );
  await page.locator('.settings-button').click();
  await settings(page).locator('#practice-font-size').fill('14');
  await settings(page).locator('.done').click();
  expect((await card(page).boundingBox())!.height).toBe(216);
  await page.locator('.settings-button').click();
  await settings(page).locator('#practice-font-size').fill('48');
  await settings(page).locator('.done').click();
  const largeHeight = (await card(page).boundingBox())!.height;
  expect(largeHeight).toBe(shortHeight);
  await useText(page, 'short');
  expect((await card(page).boundingBox())!.height).toBe(largeHeight);
  await page.setViewportSize({ width: 850, height: 500 });
  expect((await card(page).boundingBox())!.height).toBeLessThan(largeHeight);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(850);
});
