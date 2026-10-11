import { expect, test, type Page } from '@playwright/test';

const field = (page: Page) => page.getByRole('textbox', { name: 'Поле набора', exact: true });
const settings = (page: Page) => page.locator('app-settings-panel dialog');
const pauseButton = (page: Page) => page.locator('.session-actions .pause');

async function useText(page: Page, text: string): Promise<void> {
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  await page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true }).fill(text);
  await page.getByRole('button', { name: 'Начать тренировку', exact: true }).click();
  await expect(field(page)).toBeFocused();
}

async function configureErrors(page: Page, mergeErrors: boolean): Promise<void> {
  await page.locator('.settings-button').click();
  await settings(page).locator('#stop-on-error').uncheck();
  await settings(page).locator('#merge-errors').setChecked(mergeErrors);
  await settings(page).getByRole('button', { name: 'Готово', exact: true }).click();
  await expect(field(page)).toBeFocused();
}

async function freezeClock(page: Page): Promise<void> {
  await page.clock.install({ time: new Date('2026-10-08T12:00:00Z') });
  await page.clock.pauseAt(new Date('2026-10-08T12:00:01Z'));
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('typica.language')) localStorage.setItem('typica.language', 'ru');
  });
  await page.goto('/ru/practice/');
});

test('blocks after one mistake, preserves its count and keeps a caret after a final mistake', async ({
  page,
}) => {
  await useText(page, 'abcde');
  await page.keyboard.insertText('aXXXX');
  await expect(field(page)).toHaveValue('aX');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.keyboard.insertText('bcde');
  await expect(field(page)).toHaveValue('aX');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.keyboard.press('Backspace');
  await expect(field(page)).toHaveValue('a');
  await page.keyboard.insertText('bcde');
  await expect(page.getByTestId('result-errors')).toHaveText('1');
  await page.keyboard.press('Escape');

  // A new exercise must accept its first keystroke immediately after a finished one.
  await useText(page, 'ае');
  await page.keyboard.insertText('аё');
  await expect(field(page)).toHaveValue('аё');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await expect(page.locator('.exercise .current')).toBeVisible();
  await expect(page.locator('app-results-dialog dialog')).not.toBeVisible();
  await page.keyboard.insertText('е');
  await expect(field(page)).toHaveValue('аё');
  await expect(page.getByTestId('errors')).toHaveText('1');
  await page.keyboard.press('Backspace');
  await page.keyboard.insertText('е');
  await expect(page.getByTestId('result-errors')).toHaveText('1');
});

for (const mergeErrors of [true, false]) {
  test(`counts and corrects ${mergeErrors ? 'a whole error group' : 'each wrong character'} when stopping is disabled`, async ({
    page,
  }) => {
    await useText(page, 'abcdefghij');
    await configureErrors(page, mergeErrors);
    await page.keyboard.insertText('aXcYZ');
    await expect(field(page)).toHaveValue('aXcYZ');
    await expect(page.getByTestId('errors')).toHaveText(mergeErrors ? '1' : '3');
    await page.keyboard.press('Backspace');
    await expect(field(page)).toHaveValue(mergeErrors ? 'a' : 'aXcY');
    await expect(page.getByTestId('errors')).toHaveText(mergeErrors ? '1' : '3');
    if (mergeErrors) {
      await page.keyboard.insertText('bY');
      await expect(page.getByTestId('errors')).toHaveText('2');
      await page.keyboard.press('Backspace');
      await expect(field(page)).toHaveValue('ab');
    } else {
      await page.keyboard.press('Backspace');
      await expect(field(page)).toHaveValue('aXc');
      await page.keyboard.press('Backspace');
      await expect(field(page)).toHaveValue('aX');
      await expect(page.getByTestId('errors')).toHaveText('3');
    }
  });
}

test('persists error preferences and reveals grouping only when stopping is disabled', async ({
  page,
}) => {
  await page.locator('.settings-button').click();
  await expect(settings(page).locator('#stop-on-error')).toBeChecked();
  await expect(settings(page).locator('#merge-errors')).toHaveCount(0);
  await settings(page).locator('#stop-on-error').uncheck();
  await expect(settings(page).locator('#merge-errors')).toBeChecked();
  await settings(page).locator('#merge-errors').uncheck();
  await page.reload();
  await page.locator('.settings-button').click();
  await expect(settings(page).locator('#stop-on-error')).not.toBeChecked();
  await expect(settings(page).locator('#merge-errors')).not.toBeChecked();
  await settings(page).locator('#stop-on-error').check();
  await expect(settings(page).locator('#merge-errors')).toHaveCount(0);
  await page.reload();
  await page.locator('.settings-button').click();
  await expect(settings(page).locator('#stop-on-error')).toBeChecked();
  await expect(settings(page).locator('#merge-errors')).toHaveCount(0);
  await settings(page).locator('#stop-on-error').uncheck();
  await expect(settings(page).locator('#merge-errors')).not.toBeChecked();
});

test('auto-pauses at five seconds, excludes idle time and resumes with the next character', async ({
  page,
}) => {
  await useText(page, 'abcdef');
  await freezeClock(page);
  await page.keyboard.insertText('a');
  await page.clock.runFor(4999);
  await expect(page.locator('.card')).not.toHaveClass(/paused/);
  await page.clock.runFor(1);
  // Let Angular paint the state change scheduled at the exact five-second deadline.
  await page.clock.runFor(16);
  await expect(page.locator('.card')).toHaveClass(/paused/);
  await expect(page.locator('.pause-status')).toContainText('Пауза');
  await expect(page.getByTestId('time')).toHaveText('00:05');
  await page.clock.runFor(20_000);
  await expect(page.getByTestId('time')).toHaveText('00:05');
  await page.keyboard.insertText('b');
  await page.clock.runFor(1016);
  await expect(page.locator('.card')).not.toHaveClass(/paused/);
  await expect(field(page)).toHaveValue('ab');
  await expect(page.getByTestId('time')).toHaveText('00:06');
});

test('manual pause ignores wrong input; the button and Escape still resume', async ({ page }) => {
  await useText(page, 'abcdef');
  await page.keyboard.insertText('a');
  await pauseButton(page).click();
  await expect(field(page)).not.toHaveAttribute('readonly');
  await expect(page.locator('.card')).toHaveClass(/paused/);
  const frozenTime = await page.getByTestId('time').innerText();
  await freezeClock(page);
  await page.clock.runFor(10_000);
  await expect(page.getByTestId('time')).toHaveText(frozenTime);
  await page.keyboard.insertText('wrong');
  await expect(page.locator('.card')).toHaveClass(/paused/);
  await expect(field(page)).toHaveValue('a');
  await expect(page.getByTestId('errors')).toHaveText('0');
  await page.keyboard.press('Escape');
  await page.clock.runFor(20);
  await expect(field(page)).not.toHaveAttribute('readonly');
  await expect(field(page)).toHaveValue('a');
  await page.keyboard.insertText('b');
  await page.clock.runFor(20);
  await expect(field(page)).toHaveValue('ab');
  await page.keyboard.press('Escape');
  await page.clock.runFor(20);
  await expect(page.locator('.card')).toHaveClass(/paused/);
  await page.locator('.pause-status').getByRole('button', { name: 'Продолжить' }).click();
  await page.clock.runFor(20);
  await expect(page.locator('.card')).not.toHaveClass(/paused/);
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue('ab');
});

test('does not handle the pause shortcut inside the custom-text dialog', async ({ page }) => {
  await useText(page, 'abcdef');
  await page.keyboard.insertText('a');
  await page.getByRole('button', { name: 'Текст', exact: true }).click();
  const draft = page.getByRole('textbox', { name: 'Ваш текст для тренировки', exact: true });
  await draft.fill('свой текст');
  await page.keyboard.press('Escape');
  await expect(page.locator('app-custom-text-dialog dialog')).not.toBeVisible();
  await expect(field(page)).toBeFocused();
  await expect(page.locator('.card')).toHaveClass(/paused/);
  await expect(field(page)).toHaveValue('a');
  await expect(pauseButton(page)).toHaveAttribute('aria-label', 'Продолжить');
});

test('smoothly scrolls long text and cancels stale movement on correction and restart', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  const lines = Array.from({ length: 60 }, (_, index) => `строка ${index} пример\n`);
  await useText(page, lines.join(''));
  await configureErrors(page, true);
  const exercise = page.locator('.exercise');
  await freezeClock(page);
  await page.keyboard.insertText('сХ' + lines.slice(0, 22).join('').slice(2));
  await page.clock.runFor(32);
  const partial = await exercise.evaluate((element) => element.scrollTop);
  expect(partial).toBeGreaterThan(0);
  await page.keyboard.press('Backspace');
  await page.clock.runFor(300);
  await expect(field(page)).toHaveValue('с');
  expect(await exercise.evaluate((element) => element.scrollTop)).toBe(0);

  await page.keyboard.insertText(lines.slice(0, 22).join('').slice(1));
  await page.clock.runFor(32);
  const moving = await exercise.evaluate((element) => element.scrollTop);
  expect(moving).toBeGreaterThan(0);
  await page.clock.runFor(200);
  expect(await exercise.evaluate((element) => element.scrollTop)).toBeGreaterThan(moving);
  await page.keyboard.insertText(lines.slice(22, 44).join(''));
  await page.clock.runFor(32);
  await page.getByRole('button', { name: 'Начать заново', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Сбросить тренировку?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Сбросить и продолжить', exact: true }).click();
  await page.clock.runFor(250);
  await expect(field(page)).toHaveValue('');
  expect(await exercise.evaluate((element) => element.scrollTop)).toBe(0);
  await expect(page.locator('.exercise .current')).toBeInViewport();
});

test('moves directly to the cursor with reduced motion and disables decorative animation', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const lines = Array.from({ length: 60 }, (_, index) => `строка ${index} пример\n`);
  await useText(page, lines.join(''));
  await freezeClock(page);
  await page.keyboard.insertText(lines.slice(0, 30).join(''));
  await page.clock.runFor(16);
  const exercise = page.locator('.exercise');
  const position = await exercise.evaluate((element) => element.scrollTop);
  expect(position).toBeGreaterThan(0);
  await page.clock.runFor(250);
  expect(await exercise.evaluate((element) => element.scrollTop)).toBe(position);
  await expect(page.locator('.exercise .current')).toBeInViewport();
  expect(
    await page
      .locator('.brand')
      .evaluate((element) => element.getAnimations({ subtree: true }).length),
  ).toBe(0);
  await page.getByRole('button', { name: 'Начать заново', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Сбросить тренировку?', exact: true });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Сбросить и продолжить', exact: true }).click();
  await page.clock.runFor(16);
  expect(
    await page.locator('.restart img').evaluate((element) => element.getAnimations().length),
  ).toBe(0);
});
