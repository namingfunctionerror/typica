import { expect, test, type Page } from '@playwright/test';

const settings = (page: Page) => page.locator('app-settings-panel dialog');
const editor = (page: Page) => page.locator('app-custom-text-dialog dialog');
const field = (page: Page) => page.locator('.capture');

async function openSettings(page: Page): Promise<void> {
  await page.locator('.settings-button').click();
  await expect(settings(page)).toBeVisible();
}

async function closeSettings(page: Page): Promise<void> {
  await settings(page).locator('.done').click();
  await expect(settings(page)).not.toBeVisible();
}

async function useText(page: Page, text: string): Promise<void> {
  await page.locator('.text-settings-button').click();
  await editor(page).locator('textarea').fill(text);
  await editor(page).locator('.apply').click();
  await expect(editor(page)).not.toBeVisible();
  await expect(field(page)).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('uses English by default with a dark language badge and a catalog inside Text', async ({
  page,
}) => {
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'en');
  const badge = page.locator('.language-badge');
  await expect(badge).toHaveText('en');
  await expect(badge).toHaveCSS('background-color', 'rgb(25, 25, 25)');
  await expect(badge).toHaveCSS('color', 'rgb(254, 252, 250)');
  const badgeSize = await badge.boundingBox();
  expect(badgeSize!.width).toBeLessThan(40);
  expect(badgeSize!.height).toBeLessThan(24);
  expect(
    await badge.evaluate((element) => parseFloat(getComputedStyle(element).borderRadius)),
  ).toBeGreaterThanOrEqual(badgeSize!.height / 2);
  await expect(page.locator('#text-language')).toHaveCount(0);
  await expect(page.locator('.toolbar [role="combobox"]')).toHaveCount(0);
  await expect(page.locator('#practice-text')).not.toBeVisible();
  await expect(page.locator('.text-settings-button')).toHaveAccessibleName('Text');
  await expect(page.locator('.text-settings-button img')).toHaveAttribute('src', 'icons/text.svg');
  const englishText = await page.locator('.exercise').innerText();

  await page.locator('.language-button').click();
  await expect(badge).toHaveText('ru');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.exercise')).not.toHaveText(englishText);
  await page.locator('.text-settings-button').click();
  await expect(editor(page)).toHaveAccessibleName('Текст');
  await expect(editor(page).getByRole('combobox')).toHaveAttribute('value', /^ru-/);
  await expect(editor(page).getByRole('option', { includeHidden: true })).toHaveCount(50);
});

test('previews a gray pulsing block without changing letter color and remembers the selected style', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await openSettings(page);
  const underline = settings(page).locator('input[name="caret-style"][value="underline"]');
  const block = settings(page).locator('input[name="caret-style"][value="block"]');
  await expect(underline).toBeChecked();
  const underlinePreview = settings(page).locator('app-caret-preview .caret:not(.block)');
  const blockPreview = settings(page).locator('app-caret-preview .caret.block');
  await expect(underlinePreview).toBeVisible();
  await expect(blockPreview).toBeVisible();
  expect(
    await underlinePreview.evaluate(
      (element) => getComputedStyle(element, '::after').animationName,
    ),
  ).toMatch(/caret-pulse$/);
  await expect(blockPreview).toHaveCSS('animation-name', /block-pulse$/);
  await expect(blockPreview).toHaveCSS('color', 'rgb(102, 100, 97)');
  await expect(blockPreview).toHaveCSS('opacity', '1');
  const previewShape = await blockPreview.evaluate((element) => {
    const style = getComputedStyle(element);
    return {
      height: element.getBoundingClientRect().height,
      sampleHeight: element.parentElement!.getBoundingClientRect().height,
      radius: parseFloat(style.borderRadius),
    };
  });
  expect(previewShape.height).toBeLessThan(previewShape.sampleHeight);
  expect(previewShape.radius).toBeGreaterThan(1);
  await block.check();
  await closeSettings(page);
  await expect(page.locator('.card')).toHaveClass(/block-caret/);
  await expect(page.locator('.current')).toHaveCSS('animation-name', /block-cursor-pulse$/);
  await expect(page.locator('.current')).toHaveCSS('box-shadow', 'none');
  expect(
    await page
      .locator('.current')
      .evaluate((element) => parseFloat(getComputedStyle(element).borderRadius)),
  ).toBeGreaterThan(1);
  await expect(page.locator('.current')).toHaveCSS('color', 'rgb(102, 100, 97)');
  await expect(page.locator('.current')).toHaveCSS('opacity', '1');
  const pulseFrames = await page
    .locator('.current')
    .evaluate((element) => (element.getAnimations()[0].effect as KeyframeEffect).getKeyframes());
  expect(pulseFrames.map((frame) => frame['backgroundColor'])).toEqual([
    'rgb(217, 213, 207)',
    'rgba(0, 0, 0, 0)',
    'rgb(217, 213, 207)',
  ]);
  await page.locator('.text-settings-button').focus();
  await expect(page.locator('.current')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.current')).toHaveCSS('background-color', 'rgb(217, 213, 207)');
  await field(page).focus();
  await expect(page.locator('.current')).toHaveCSS('animation-name', /block-cursor-pulse$/);
  const first = await page.locator('.exercise > span').first().innerText();
  await page.keyboard.insertText(first);
  await page.keyboard.press('Escape');
  await expect(page.locator('.card')).toHaveClass(/paused/);
  await expect(page.locator('.current')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.current')).toHaveCSS('background-color', 'rgb(217, 213, 207)');
  await page.keyboard.press('Escape');
  await expect(page.locator('.current')).toHaveCSS('animation-name', /block-cursor-pulse$/);

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('.current')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.current')).toHaveCSS('color', 'rgb(102, 100, 97)');
  await expect(page.locator('.current')).toHaveCSS('background-color', 'rgb(217, 213, 207)');
  expect(
    await page
      .locator('.current')
      .evaluate((element) => getComputedStyle(element, '::after').display),
  ).toBe('none');
  await page.reload();
  await expect(page.locator('.card')).toHaveClass(/block-caret/);
  await openSettings(page);
  await expect(block).toBeChecked();
  await expect(blockPreview).toHaveCSS('animation-name', 'none');
  await expect(blockPreview).toHaveCSS('background-color', 'rgb(217, 213, 207)');
  await expect(blockPreview).toHaveCSS('color', 'rgb(102, 100, 97)');
  expect(
    await underlinePreview.evaluate(
      (element) => getComputedStyle(element, '::after').animationName,
    ),
  ).toBe('none');
  await underline.check();
  await closeSettings(page);
  await expect(page.locator('.card')).not.toHaveClass(/block-caret/);
  expect(
    await page
      .locator('.current')
      .evaluate((element) => getComputedStyle(element, '::after').height),
  ).toBe('2px');
});

test('calculates percentages from the full exercise and retains grouped mistakes after correction', async ({
  page,
}) => {
  await useText(page, 'abcdef');
  await openSettings(page);
  await settings(page).locator('#stop-on-error').uncheck();
  await expect(settings(page).locator('#merge-errors')).toBeChecked();
  await settings(page).locator('input[name="error-display"][value="percentage"]').check();
  await closeSettings(page);
  await expect(page.getByTestId('errors')).toHaveText('0.0%');
  await page.keyboard.insertText('aXY');
  await expect(field(page)).toHaveValue('aXY');
  // One grouped mistake / six exercise characters, regardless of typing progress.
  await expect(page.getByTestId('errors')).toHaveText('16.7%');
  await page.keyboard.insertText('z');
  await expect(page.getByTestId('errors')).toHaveText('16.7%');
  await page.keyboard.press('Backspace');
  await expect(field(page)).toHaveValue('a');
  await expect(page.getByTestId('errors')).toHaveText('16.7%');
  await page.keyboard.insertText('b');
  await expect(page.getByTestId('errors')).toHaveText('16.7%');
  await page.keyboard.insertText('cdef');
  await expect(page.getByRole('dialog', { name: 'Complete. Nicely done!' })).toBeVisible();
  await expect(page.getByTestId('result-errors')).toHaveText('16.7%');
  await page.getByRole('button', { name: 'Repeat text', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Reset this session?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Reset and continue', exact: true }).click();
  await expect(page.getByTestId('errors')).toHaveText('0.0%');
  await openSettings(page);
  await settings(page).locator('#merge-errors').uncheck();
  await closeSettings(page);
  await page.keyboard.insertText('aXY');
  await expect(page.getByTestId('errors')).toHaveText('33.3%');
  await page.keyboard.press('Backspace');
  await expect(field(page)).toHaveValue('aX');
  await expect(page.getByTestId('errors')).toHaveText('33.3%');
  await openSettings(page);
  await settings(page).locator('input[name="error-display"][value="count"]').check();
  await closeSettings(page);
  await expect(page.getByTestId('errors')).toHaveText('2');
  await expect(field(page)).toHaveValue('aX');
});

test('resets preferences without changing the language, exercise or progress', async ({ page }) => {
  await page.locator('.language-button').click();
  await useText(page, 'котёнок');
  await page.keyboard.insertText('ка');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await openSettings(page);
  await settings(page).locator('#practice-font-size').fill('27');
  await settings(page).locator('input[name="caret-style"][value="block"]').check();
  await settings(page).locator('#stop-on-error').uncheck();
  await settings(page).locator('#merge-errors').uncheck();
  await settings(page).locator('input[name="speed-unit"][value="wpm"]').check();
  await settings(page).locator('input[name="progress-unit"][value="words"]').check();
  await settings(page).locator('input[name="error-display"][value="percentage"]').check();
  for (const id of ['show-time', 'show-speed', 'show-errors', 'show-progress']) {
    await settings(page).locator(`#${id}`).uncheck();
  }
  await settings(page).getByRole('button', { name: 'Сбросить настройки', exact: true }).click();
  await expect(settings(page)).toBeVisible();
  await expect(settings(page)).toHaveAccessibleName('Настройки');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.language-badge')).toHaveText('ru');
  await expect(settings(page).locator('#practice-font-size')).toHaveValue('16');
  await expect(
    settings(page).locator('input[name="caret-style"][value="underline"]'),
  ).toBeChecked();
  await expect(settings(page).locator('#stop-on-error')).toBeChecked();
  await expect(settings(page).locator('#merge-errors')).toHaveCount(0);
  await expect(settings(page).locator('input[name="speed-unit"][value="cpm"]')).toBeChecked();
  await expect(
    settings(page).locator('input[name="progress-unit"][value="characters"]'),
  ).toBeChecked();
  await expect(settings(page).locator('input[name="error-display"][value="count"]')).toBeChecked();
  for (const id of ['show-time', 'show-speed', 'show-errors', 'show-progress']) {
    await expect(settings(page).locator(`#${id}`)).toBeChecked();
  }
  await expect(page.locator('.exercise')).toHaveText('котёнок');
  await expect(field(page)).toHaveValue('ка');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await expect(page.locator('.card')).toHaveClass(/paused/);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('typica.settings')!));
  expect(saved).toEqual({
    fontSize: 16,
    showTime: true,
    showSpeed: true,
    showErrors: true,
    showProgress: true,
    speedUnit: 'cpm',
    progressUnit: 'characters',
    caretStyle: 'underline',
    errorDisplay: 'count',
    stopOnError: true,
    mergeErrors: true,
  });
  await closeSettings(page);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.exercise')).toHaveAttribute('lang', 'ru');
  await expect(page.locator('.card')).not.toHaveClass(/block-caret/);
});

test('pastes from the inline button and preserves drafts while catalog choices remain unapplied', async ({
  page,
}) => {
  await useText(page, 'abcdef');
  await page.keyboard.insertText('a');
  await page.evaluate(() => navigator.clipboard.writeText(' 👩🏽‍💻\n'));
  await page.locator('.text-settings-button').click();
  const draft = editor(page).getByRole('textbox', { name: 'Your practice text', exact: true });
  await draft.fill('old tail');
  await draft.evaluate((element: HTMLTextAreaElement) => element.setSelectionRange(0, 3));
  await editor(page).getByRole('button', { name: 'Paste', exact: true }).click();
  await expect(draft).toHaveValue(' 👩🏽‍💻\n tail');
  await expect(draft).toBeFocused();
  await expect(editor(page).locator('.paste-error')).toHaveCount(0);
  await editor(page).getByRole('combobox').click();
  await editor(page).getByRole('option').nth(1).click();
  await expect(draft).toHaveValue(' 👩🏽‍💻\n tail');
  await expect(page.locator('.exercise')).toHaveText('abcdef');
  await expect(field(page)).toHaveValue('a');
  await editor(page).getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByTestId('progress')).toHaveText('1 / 6');
  await expect(field(page)).toHaveValue('a');

  await page.locator('.text-settings-button').click();
  await expect(draft).toHaveValue('abcdef');
  await expect(editor(page).getByRole('combobox')).toHaveAttribute('value', 'en-001');
  await draft.fill('');
  await editor(page).getByRole('button', { name: 'Paste', exact: true }).click();
  await expect(draft).toHaveValue(' 👩🏽‍💻\n');
  await editor(page).getByRole('button', { name: 'Start practice', exact: true }).click();
  await expect(page.getByTestId('progress')).toHaveText('0 / 3');
  await expect(field(page)).toHaveValue('');
  await expect(page.locator('.exercise')).toContainText('👩🏽‍💻↵');
  await page.locator('.text-settings-button').click();
  await expect(draft).toHaveValue(' 👩🏽‍💻\n');
});

test('shows an inline manual-paste fallback after clipboard denial without altering the draft', async ({
  page,
}) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        readText: () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError')),
      },
    });
  });
  const originalText = await page.locator('.exercise').innerText();
  await page.locator('.text-settings-button').click();
  const draft = editor(page).getByRole('textbox', { name: 'Your practice text', exact: true });
  await draft.fill('Keep my draft');
  await editor(page).getByRole('button', { name: 'Paste', exact: true }).click();
  await expect(editor(page).getByRole('status')).toHaveText(
    /Clipboard access is unavailable\. Paste directly with (⌘V|Ctrl\+V) instead\./,
  );
  await expect(draft).toHaveValue('Keep my draft');
  await expect(draft).toBeFocused();
  await expect(editor(page).getByRole('button', { name: 'Paste', exact: true })).toBeEnabled();
  await expect(page.locator('.exercise')).toHaveText(originalText);
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await draft.fill('Manually pasted text');
  await expect(editor(page).locator('.paste-error')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(editor(page)).not.toBeVisible();
  await expect(page.locator('.exercise')).toHaveText(originalText);
});
