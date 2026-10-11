import { expect, test, type Page } from '@playwright/test';

async function useText(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Текст' })).not.toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('typica.language')) localStorage.setItem('typica.language', 'ru');
  });
  await page.goto('/ru/practice/');
});

test('returns from a custom exercise to a fresh catalog session', async ({ page }) => {
  const exercise = page.locator('.exercise');
  const defaultText = await exercise.innerText();
  const defaultProgress = await page.getByTestId('progress').innerText();
  await page.locator('.text-settings-button').click();
  const originalTitle = await page.locator('#practice-text').innerText();
  await page.keyboard.press('Escape');

  await useText(page, 'кот');
  await page.keyboard.insertText('ка');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await page.locator('#practice-text').click();
  await page.getByRole('option', { name: originalTitle, exact: true }).click();
  // Selecting a catalog source only changes the draft until it is applied.
  await expect(exercise).toHaveText('кот');
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();

  const field = page.getByRole('textbox', { name: 'Поле набора', exact: true });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(exercise).toHaveText(defaultText);
  await expect(page.getByTestId('progress')).toHaveText(defaultProgress);
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await expect(page.getByTestId('speed')).toHaveText('0');

  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true }),
  ).toHaveValue('');
  await page.keyboard.press('Escape');
  await expect(exercise).toHaveText(defaultText);
  await useText(page, 'новый');
  await expect(exercise).toHaveText('новый');
  await page.getByRole('button', { name: 'Начать заново', exact: true }).click();
  await expect(exercise).toHaveText('новый');
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true }),
  ).toHaveValue('новый');
});

test('starts on input, counts corrected errors, freezes the result and restarts', async ({
  page,
}) => {
  await useText(page, 'кот');
  const field = page.getByRole('textbox', { name: 'Поле набора', exact: true });
  await expect(field).toBeFocused();
  await expect(page.getByTestId('progress')).toHaveText('0 / 3');
  // Observe more than a full timer tick while the field has focus but no input.
  await page.waitForTimeout(1100);
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await expect(page.getByTestId('speed')).toHaveText('0');
  await page.keyboard.insertText('к');
  await expect(page.getByTestId('time')).toHaveText('00:01');
  await page.keyboard.insertText('а');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('progress')).toHaveText('1 / 3');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.keyboard.insertText('о');
  await page.keyboard.insertText('т');
  await expect(page.getByTestId('progress')).toHaveText('3 / 3');
  const finalTime = await page.getByTestId('time').innerText();
  const finalSpeed = await page.getByTestId('speed').innerText();
  expect(Number(finalSpeed)).toBeGreaterThan(0);
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.locator('app-results-dialog dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть результаты' }).click();
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText('лишнее');
  // A completed session must stay frozen across subsequent timer ticks.
  await page.waitForTimeout(1100);
  await expect(field).toHaveValue('кот');
  await expect(page.getByTestId('time')).toHaveText(finalTime);
  await expect(page.getByTestId('speed')).toHaveText(finalSpeed);
  await page.getByRole('button', { name: 'Начать заново', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Сбросить тренировку?', exact: true });
  // Completed sessions restart directly; only unfinished input needs confirmation.
  await expect(confirmation).not.toBeVisible();
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('');
  await expect(page.getByTestId('progress')).toHaveText('0 / 3');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await expect(page.getByTestId('speed')).toHaveText('0');
});

test('pulses the cursor only with focus and respects reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const cursor = page.locator('.typing-caret');
  const animation = () => cursor.evaluate((element) => getComputedStyle(element).animationName);
  expect(await animation()).toBe('none');
  const field = page.getByRole('textbox', { name: 'Поле набора', exact: true });
  await field.focus();
  await expect.poll(animation).toMatch(/cursor-pulse$/);
  expect(await cursor.evaluate((element) => getComputedStyle(element).animationDuration)).toBe(
    '1.4s',
  );
  await page.getByRole('button', { name: 'Текст', exact: true }).focus();
  expect(await animation()).toBe('none');
  await field.focus();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await animation()).toBe('none');
  await expect(page.getByTestId('time')).toHaveText('00:00');
});

test('keeps 1999 and 2000 graphemes, truncates 2001 without splitting an emoji', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  const draft = page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true });
  const family = '👨‍👩‍👧‍👦';
  for (const size of [1999, 2000]) {
    const text = `${'a'.repeat(size - 1)}${family}`;
    await draft.fill(text);
    await expect(draft).toHaveValue(text);
    await expect(page.getByText(`${size} / 2000`, { exact: true })).toBeVisible();
    await expect(page.getByText('Оставлены первые 2000 символов.')).not.toBeVisible();
  }
  const retained = `${'a'.repeat(1999)}${family}`;
  await draft.fill(`${retained}z`);
  await expect(draft).toHaveValue(retained);
  await expect(page.getByText('Оставлены первые 2000 символов.')).toBeVisible();
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  await expect(page.getByTestId('progress')).toHaveText('0 / 2000');
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await expect(draft).toHaveValue(retained);
});

test('preserves whitespace, newlines and tabs in a custom exercise and accepts their input', async ({
  page,
}) => {
  const text = ' а\n\nб\tв ';
  await useText(page, text);
  await expect(page.getByTestId('progress')).toHaveText('0 / 8');
  await page.keyboard.insertText(' а');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('б');
  await page.keyboard.press('Space');
  await page.keyboard.insertText('в ');
  await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toHaveValue(text);
  await expect(page.getByTestId('errors')).toHaveText('0');
  await expect(page.getByTestId('progress')).toHaveText('8 / 8');
  await expect(page.locator('app-results-dialog dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть результаты' }).click();
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await expect(
    page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true }),
  ).toHaveValue(text);
});

test('rejects blank exercises and preserves a running session on cancel or Escape', async ({
  page,
}) => {
  await useText(page, 'кот');
  await page.keyboard.insertText('к');
  const open = page.getByRole('button', { name: 'Текст', exact: true });
  const draft = page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true });
  const apply = page.getByRole('button', { name: 'Начать тренировку', exact: true });
  await open.click();
  for (const text of ['', ' \n\t ']) {
    await draft.fill(text);
    await expect(apply).toBeDisabled();
  }
  await page.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(page.getByTestId('progress')).toHaveText('1 / 3');
  await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toHaveValue('к');
  await open.click();
  await draft.fill('другой текст');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Текст' })).not.toBeVisible();
  await expect(page.getByTestId('progress')).toHaveText('1 / 3');
  await expect(page.getByTestId('errors')).toHaveText('0');
});

test('allows clipboard paste into the editor, blocks it during typing and lets Tab leave', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  const draft = page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true });
  await page.evaluate(() => navigator.clipboard.writeText('кот'));
  await draft.press('ControlOrMeta+V');
  await expect(draft).toHaveValue('кот');
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  const field = page.getByRole('textbox', { name: 'Поле набора', exact: true });
  await field.press('ControlOrMeta+V');
  await expect(field).toHaveValue('');
  await expect(page.getByTestId('progress')).toHaveText('0 / 3');
  await expect(page.getByTestId('time')).toHaveText('00:00');
  await field.press('Tab');
  await expect(field).not.toBeFocused();
  await expect(page.locator('.speed-unit button')).toBeFocused();
  await expect(page.getByTestId('errors')).toHaveText('0');
});

test('ignores intermediate IME updates and commits the composed grapheme once', async ({
  page,
}) => {
  await useText(page, 'éя');
  const field = page.getByRole('textbox', { name: 'Поле набора', exact: true });
  await field.evaluate((element: HTMLTextAreaElement) => {
    element.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }));
    element.value = 'e';
    element.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        inputType: 'insertCompositionText',
        data: 'e',
        isComposing: true,
      }),
    );
  });
  await expect(page.getByTestId('progress')).toHaveText('0 / 2');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await field.evaluate((element: HTMLTextAreaElement) => {
    element.value = 'é';
    element.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true, data: 'é' }));
    element.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        inputType: 'insertCompositionText',
        data: 'é',
        isComposing: false,
      }),
    );
  });
  await expect(page.getByTestId('progress')).toHaveText('1 / 2');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await page.keyboard.insertText('я');
  await expect(page.getByTestId('progress')).toHaveText('2 / 2');
  await expect(page.getByTestId('errors')).toHaveText('0');
});

test('keeps the main screen and editor within desktop viewports', async ({ page }, testInfo) => {
  for (const [width, height] of [
    [1440, 1024],
    [1280, 800],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole('textbox', { name: 'Поле набора', exact: true })).toBeVisible();
    await expect(page.getByTestId('progress')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Начать заново', exact: true })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    // The workspace height transitions when the viewport changes; assess its settled layout.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollHeight))
      .toBeLessThanOrEqual(height);
    await page.screenshot({ path: testInfo.outputPath(`main-${width}x${height}.png`) });
    await page.getByRole('button', { name: 'Текст', exact: true }).click();
    const box = await page.getByRole('dialog', { name: 'Текст' }).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.y).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(box!.y + box!.height).toBeLessThanOrEqual(height);
    await page.screenshot({ path: testInfo.outputPath(`editor-${width}x${height}.png`) });
    await page.keyboard.press('Escape');
  }
});
