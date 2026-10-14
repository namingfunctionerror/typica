import { expect, test, type Page } from '@playwright/test';
import type { HistoryResponse, TimedTestSnapshot, TimedTestPreview } from '@typica/contracts';
import { openCustomTextEditor } from './helpers/editor';

const timedPage = (page: Page) => page.locator('app-timed-test-page');
const input = (page: Page) => timedPage(page).locator('app-timed-typing-text .capture');
const letters = (page: Page) => timedPage(page).locator('app-timed-typing-text .letter');
const generatedText = async (page: Page) => (await letters(page).allTextContents()).join('');
const sessionUrl = (id: string) => `/api/timed-tests/${id}`;
type PreparedTest = TimedTestPreview;

async function prepareSession(
  page: Page,
  action: () => Promise<unknown> = () => page.goto('/en/test/'),
): Promise<PreparedTest> {
  const created = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === '/api/timed-tests/preview' &&
      response.request().method() === 'POST' &&
      response.ok(),
  );
  await action();
  const snapshot: TimedTestPreview = await (await created).json();
  await expect(input(page)).toBeEditable();
  expect(typeof snapshot.text).toBe('string');
  await expect
    .poll(async () => {
      const visible = await generatedText(page);
      return (
        visible.length > 0 &&
        snapshot.text!.startsWith(visible) &&
        visible.length < snapshot.text!.length
      );
    })
    .toBe(true);
  expect(snapshot.previewToken).toBeTruthy();
  expect(snapshot.expiresAt).toBeGreaterThan(Date.now());
  expect((await page.request.get(sessionUrl(snapshot.id))).status()).toBe(404);
  return snapshot as PreparedTest;
}

async function readSession(page: Page, id: string): Promise<TimedTestSnapshot> {
  const response = await page.request.get(sessionUrl(id));
  expect(response.ok()).toBe(true);
  return response.json();
}

async function typeText(page: Page, value: string): Promise<void> {
  // Exercise actual typing paths, including Cyrillic, without paste or DOM injection.
  await page.keyboard.type(value, { delay: 40 });
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'en');
    localStorage.setItem('typica.textLanguage', 'en');
    localStorage.setItem('typica.cookie-notice.v1', '1');
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
});

test('uses a stateless preview and three requests for a real 30-second attempt and verifies corrected errors in its final result', async ({
  page,
}, testInfo) => {
  test.setTimeout(60_000);
  const requests: { method: string; path: string }[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/timed-tests') && request.method() === 'POST')
      requests.push({ method: request.method(), path });
  });
  const initial = await prepareSession(page);
  await expect(page.getByTestId('timed-time')).toHaveText('00:30');
  await expect(page.getByTestId('timed-result')).not.toBeVisible();

  // The first character starts a server clock; all following events stay local until finish.
  const firstWord = initial.text.split(' ')[0];
  const wrong = firstWord[0] === 'x' ? 'z' : 'x';
  const starting = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `${sessionUrl(initial.id)}/start` && response.ok(),
  );
  const finishing = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `${sessionUrl(initial.id)}/finish` && response.ok(),
    { timeout: 40_000 },
  );
  await input(page).focus();
  await typeText(page, wrong);
  const started: TimedTestSnapshot = await (await starting).json();
  expect(started.status).toBe('running');
  expect(started.deadlineAt! - started.startedAt!).toBe(30_000);
  expect(started.metrics).toBeNull();
  expect(started.text).toBeUndefined();
  await expect(page.getByTestId('timed-errors')).toHaveText('1');
  await expect(page.getByTestId('timed-numbers')).toBeDisabled();
  await expect(page.getByTestId('timed-punctuation')).toBeDisabled();

  await page.keyboard.press('Backspace');
  await typeText(page, `${firstWord} `);
  await expect(input(page)).toHaveValue(`${firstWord} `);
  await expect(page.getByTestId('timed-time')).not.toHaveText('00:30');
  await input(page).evaluate((element: HTMLTextAreaElement) => element.blur());
  await expect(page.getByTestId('timed-time')).not.toHaveText('00:29');

  const result = page.getByTestId('timed-result');
  await expect(result).toBeVisible({ timeout: 35_000 });
  const response = await finishing;
  const completed: TimedTestSnapshot = await response.json();
  expect(completed.status).toBe('finished');
  expect(completed.metrics).not.toBeNull();
  expect(completed.text).toBeUndefined();
  const metrics = completed.metrics!;
  expect(metrics.elapsedMs).toBe(30_000);
  expect(metrics.correctCharacters).toBe(firstWord.length + 1);
  expect(metrics.errors).toBe(1);
  expect(metrics.correctedErrors).toBe(1);
  expect(metrics.remainingErrors).toBe(0);
  expect(metrics.correctedWords).toBe(1);
  expect(metrics.errorWords).toBe(1);
  expect(requests).toEqual([
    { method: 'POST', path: '/api/timed-tests/preview' },
    { method: 'POST', path: '/api/timed-tests' },
    { method: 'POST', path: `${sessionUrl(initial.id)}/start` },
    { method: 'POST', path: `${sessionUrl(initial.id)}/finish` },
  ]);
  await expect(page.getByTestId('timed-result-speed')).toHaveText(
    String(Math.round(metrics.charactersPerMinute)),
  );
  await expect(result.locator('.result-accuracy strong')).toHaveText(
    `${metrics.accuracy.toFixed(1)}%`,
  );
  await expect(result.locator('.result-details dd')).toHaveText([
    `${Math.round(metrics.rawCharactersPerMinute)} chars/min`,
    `${metrics.correctCharacters} / ${metrics.correctWords}`,
    '1',
    '1 / 1',
  ]);
  await expect(page.getByTestId('timed-corrected-words')).toHaveText('1 / 1');
  await expect(page.getByTestId('timed-remaining-errors')).toHaveCount(0);
  await expect(timedPage(page).locator('.footnote')).toHaveCount(0);
  const accuracyLabel = await result.locator('.result-accuracy > span').boundingBox();
  const accuracyValue = await result.locator('.result-accuracy strong').boundingBox();
  expect(accuracyLabel!.y + accuracyLabel!.height).toBeLessThanOrEqual(accuracyValue!.y);
  await expect(result.getByText('Input pace', { exact: true })).toBeVisible();
  await expect(result).not.toContainText('server');
  await expect(input(page)).not.toBeVisible();
  await expect(page.getByTestId('timed-live-metrics')).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('timed-confirmed-result.png') });
  for (const width of [1127, 646]) {
    await page.setViewportSize({ width, height: 680 });
    await expect(result).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    await page.screenshot({
      path: testInfo.outputPath(`timed-confirmed-result-${width}.png`),
      fullPage: true,
    });
  }

  const frozenResult = await result.textContent();
  await page.keyboard.type('extra text');
  await page.keyboard.press('Backspace');
  const headers = { Origin: new URL(page.url()).origin };
  const finishedPayload = response.request().postDataJSON();
  const duplicate = await page.request.post(`${sessionUrl(initial.id)}/finish`, {
    data: finishedPayload,
    headers,
  });
  expect(duplicate.status()).toBe(201);
  expect((await duplicate.json()).metrics).toEqual(metrics);
  const altered = await page.request.post(`${sessionUrl(initial.id)}/finish`, {
    data: { events: [] },
    headers,
  });
  expect(altered.status()).toBe(409);
  const oldInput = await page.request.post(`${sessionUrl(initial.id)}/input`, {
    data: { sequence: 0, events: [] },
    headers,
  });
  expect(oldInput.status()).toBe(404);
  expect((await readSession(page, initial.id)).metrics).toEqual(metrics);
  await expect(result).toHaveText(frozenResult!);

  const restarted = await prepareSession(page, () => page.getByTestId('timed-new-test').click());
  expect(restarted.id).not.toBe(initial.id);
  await expect(result).not.toBeVisible();
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toBeFocused();
  await expect(page.getByTestId('timed-live-metrics')).toBeVisible();
  await expect(page.getByTestId('timed-time')).toHaveText('00:30');
  await expect(page.getByTestId('timed-errors')).toHaveText('0');
  await expect(page.getByTestId('timed-numbers')).toBeEnabled();

  await timedPage(page).getByRole('link', { name: 'History', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/history\/$/);
  const savedRow = page.locator(`.attempt-row[data-kind="timed"][data-attempt-id="${initial.id}"]`);
  await expect(savedRow).toBeVisible();
  await expect(page.locator('.attempt-row')).toHaveCount(1);
  await expect(savedRow).toContainText('Typing test');
  const savedHistory: HistoryResponse = await (await page.request.get('/api/history')).json();
  expect(savedHistory.total).toBe(1);
  expect(savedHistory.items[0].kind).toBe('timed');
  if (savedHistory.items[0].kind !== 'timed') throw new Error('Expected timed history');
  expect(savedHistory.items[0].metrics).toEqual(metrics);
  await savedRow.click();
  const historyDetail = page.locator('app-history-result-dialog dialog');
  await expect(historyDetail).toBeVisible();
  await expect(historyDetail.getByTestId('timed-result-speed')).toHaveText(
    String(Math.round(metrics.charactersPerMinute)),
  );
  await expect(historyDetail.getByTestId('timed-corrected-words')).toHaveText('1 / 1');
});

test('mixes server-generated numbers and special characters independently and together', async ({
  page,
}) => {
  await prepareSession(page);
  const numbers = page.getByTestId('timed-numbers');
  const punctuation = page.getByTestId('timed-punctuation');
  await expect(numbers).toHaveAttribute('aria-pressed', 'false');
  await expect(punctuation).toHaveAttribute('aria-pressed', 'false');
  expect(await generatedText(page)).toMatch(/^[a-z\s]+$/i);

  const numbered = await prepareSession(page, () => numbers.click());
  expect(numbered.options.numbers).toBe(true);
  await expect(numbers).toHaveAttribute('aria-pressed', 'true');
  await expect(input(page)).toBeFocused();
  expect(await generatedText(page)).toMatch(/\d/);
  expect(await generatedText(page)).not.toMatch(/[^\p{L}\p{N}\s]/u);
  const mixed = await prepareSession(page, () => punctuation.click());
  expect(mixed.options.punctuation).toBe(true);
  expect(mixed.options.numbers).toBe(true);
  await expect(punctuation).toHaveAttribute('aria-pressed', 'true');
  expect(await generatedText(page)).toMatch(/\d/);
  expect(await generatedText(page)).toMatch(/[^\p{L}\p{N}\s]/u);

  await prepareSession(page, () => numbers.click());
  await expect(numbers).toHaveAttribute('aria-pressed', 'false');
  expect(await generatedText(page)).not.toMatch(/\d/);
  expect(await generatedText(page)).toMatch(/[^\p{L}\p{N}\s]/u);
  await prepareSession(page, () => punctuation.click());
  await expect(punctuation).toHaveAttribute('aria-pressed', 'false');
  expect(await generatedText(page)).toMatch(/^[a-z\s]+$/i);
  await expect(page.getByTestId('timed-time')).toHaveText('00:30');
});

test('corrects errors with Backspace, advances with Space and replaces an active session', async ({
  page,
}) => {
  const initial = await prepareSession(page);
  const firstWord = initial.text.split(' ')[0];
  const wrong = firstWord[0] === 'x' ? 'z' : 'x';
  await input(page).focus();
  await typeText(page, wrong);
  await expect(letters(page).first()).toHaveClass(/incorrect/);
  await expect(page.getByTestId('timed-errors')).toHaveText('1');
  await page.keyboard.press('Backspace');
  await expect(input(page)).toHaveValue('');
  await expect(letters(page).first()).not.toHaveClass(/incorrect/);
  await typeText(page, `${firstWord} `);
  await expect(input(page)).toHaveValue(`${firstWord} `);
  await expect(page.getByTestId('timed-errors')).toHaveText('1');
  await expect(page.getByTestId('timed-time')).not.toHaveText('00:30');
  expect(Number(await page.getByTestId('timed-speed').innerText())).toBeGreaterThan(0);

  const restarted = await prepareSession(page, () => page.getByTestId('timed-restart').click());
  expect(restarted.id).not.toBe(initial.id);
  expect((await readSession(page, initial.id)).status).toBe('abandoned');
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toBeFocused();
  await expect(page.getByTestId('timed-errors')).toHaveText('0');
  await expect(page.getByTestId('timed-time')).toHaveText('00:30');
  await expect(page.getByTestId('timed-result')).not.toBeVisible();
});

test('reveals more prepared words while preserving the prefix without extra requests', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/timed-tests') && request.method() === 'POST') requests.push(path);
  });
  const initial = await prepareSession(page);
  const visible = await generatedText(page);
  const typed = initial.text.slice(0, Math.max(1, visible.length - 170));
  await input(page).focus();
  await typeText(page, typed);
  await expect(input(page)).toHaveValue(typed);
  await expect.poll(async () => (await generatedText(page)).length).toBeGreaterThan(visible.length);
  const expanded = await generatedText(page);
  expect(expanded.startsWith(visible)).toBe(true);
  expect(initial.text.startsWith(expanded)).toBe(true);
  expect(requests).toEqual([
    '/api/timed-tests/preview',
    '/api/timed-tests',
    `${sessionUrl(initial.id)}/start`,
  ]);
  await expect(page.getByTestId('timed-errors')).toHaveText('0');
  await expect(page.getByTestId('timed-result')).not.toBeVisible();
});

test('preserves paused practice and closes its popover when browser Back opens the test', async ({
  page,
}) => {
  await page.goto('/en/practice/');
  const practice = page.locator('app-typing-page');
  await openCustomTextEditor(page);
  const editor = practice.locator('app-custom-text-dialog dialog');
  await editor.locator('textarea').fill('a quiet morning');
  await editor.locator('.apply').click();
  await page.keyboard.insertText('a');
  await expect(practice.getByTestId('time')).toHaveText('00:01');
  await prepareSession(page, () => practice.locator('.timed-test-button').click());
  await expect(page).toHaveURL(/\/en\/test\/$/);
  await expect(timedPage(page)).toBeVisible();
  await expect(practice).not.toBeVisible();
  const pausedTime = await practice.getByTestId('time').textContent();
  await page.getByTestId('timed-practice').click();
  await expect(page).toHaveURL(/\/en\/practice\/$/);
  await expect(practice).toBeVisible();
  await expect(practice.locator('.capture')).toHaveValue('a');
  await expect(practice.locator('.exercise')).toHaveText('a quiet morning');
  await expect(practice.locator('.card')).toHaveClass(/paused/);
  await expect(practice.getByTestId('time')).toHaveText(pausedTime!);

  await practice.locator('.language-button').click();
  const popovers = page.locator('[popover]:popover-open:not([role="tooltip"])');
  await expect(popovers).toHaveCount(1);
  await page.goBack();
  await expect(page).toHaveURL(/\/en\/test\/$/);
  await expect(timedPage(page)).toBeVisible();
  await expect(input(page)).toBeEditable();
  await expect(popovers).toHaveCount(0);
  await timedPage(page).getByRole('heading', { name: 'Typing test', exact: true }).click();
  await typeText(page, (await generatedText(page))[0]);
  await expect(input(page)).toBeFocused();
  await expect(page.getByTestId('timed-time')).not.toHaveText('00:30');
  await expect(page.getByTestId('timed-errors')).toHaveText('0');
});

test('applies appearance settings, separates interface and text languages, and corrects skipped and extra letters', async ({
  page,
}, testInfo) => {
  const initial = await prepareSession(page);
  const view = timedPage(page);
  const field = input(page);
  const exercise = view.locator('.exercise');
  const settings = view.locator('app-settings-panel dialog');
  await page.screenshot({ path: testInfo.outputPath('timed-desktop-light-ready.png') });

  await view.locator('.settings-button').click();
  await expect(settings).toBeVisible();
  for (const selector of ['#stop-on-error', '#recover-pause-time', '#show-time']) {
    await expect(settings.locator(selector)).toHaveCount(1);
  }
  await settings.locator('#settings-tab-appearance').click();
  await settings.locator('#practice-font-family').click();
  await settings.getByRole('option', { name: 'IBM Plex Mono', exact: true }).click();
  await settings.locator('#practice-font-size').fill('32');
  await settings.locator('input[name="caret-style"][value="line"]').check();
  await settings.locator('.done').click();
  await expect(exercise).toHaveCSS('font-family', /IBM Plex Mono/);
  await expect(exercise).toHaveCSS('font-size', '32px');
  await expect(view.locator('.card')).toHaveClass(/line-caret/);
  await expect(field).toBeFocused();

  await view.locator('.settings-button').click();
  await settings.locator('#settings-tab-appearance').click();
  await settings.locator('#interface-language').click();
  await settings.getByRole('option', { name: 'Русский', exact: true }).click();
  await settings.locator('.done').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(view.getByRole('heading', { name: 'Тест скорости', exact: true })).toBeVisible();
  await expect(exercise).toHaveAttribute('lang', 'en');
  expect(initial.text.startsWith(await generatedText(page))).toBe(true);
  await view.locator('.language-button').click();
  const russian = await prepareSession(page, () =>
    view.getByRole('option', { name: 'Русский', exact: true }).click(),
  );
  expect(russian.options.language).toBe('ru');
  await expect(exercise).toHaveAttribute('lang', 'ru');
  await expect(field).toBeFocused();
  await expect(view.locator('.language-badge')).toHaveText('ru');
  expect(russian.text).toMatch(/^[а-яё\s]+$/i);
  expect(await page.evaluate(() => localStorage.getItem('typica.language'))).toBe('ru');

  await page.evaluate((text) => navigator.clipboard.writeText(text), russian.text);
  await field.press('ControlOrMeta+V');
  await expect(field).toHaveValue('');
  await expect(page.getByTestId('timed-time')).toHaveText('00:30');
  expect((await page.request.get(sessionUrl(russian.id))).status()).toBe(404);

  // Pick a word with several letters so an early Space actually skips characters.
  const words = russian.text.split(' ');
  const wordIndex = words.findIndex((word) => word.length > 1);
  expect(wordIndex).toBeGreaterThanOrEqual(0);
  const completedPrefix = wordIndex > 0 ? `${words.slice(0, wordIndex).join(' ')} ` : '';
  const partial = completedPrefix + words[wordIndex][0];
  await typeText(page, partial);
  await page.keyboard.press('Space');
  await expect(field).toHaveValue(`${partial} `);
  await expect(letters(page).nth(completedPrefix.length + words[wordIndex].length + 1)).toHaveClass(
    /current/,
  );
  await expect(view.locator('.letter.incorrect')).toHaveCount(words[wordIndex].length - 1);
  await page.keyboard.press('Backspace');
  await expect(field).toHaveValue(partial);
  await expect(letters(page).nth(partial.length)).toHaveClass(/current/);
  await expect(view.locator('.letter.incorrect')).toHaveCount(0);
  await typeText(page, `${words[wordIndex].slice(1)} `);
  await expect(field).toHaveValue(`${completedPrefix}${words[wordIndex]} `);

  const nextWord = words[wordIndex + 1];
  await typeText(page, `${nextWord}xx`);
  await expect(view.locator('.extra-letter')).toHaveCount(2);
  await expect(view.locator('.letter.current')).toHaveClass(/word-space/);
  await page.keyboard.press('Backspace');
  await expect(view.locator('.extra-letter')).toHaveCount(1);
  await expect(view.locator('.letter.current')).toHaveClass(/word-space/);
  await typeText(page, 'x ');
  const completedWords = `${completedPrefix}${words[wordIndex]} ${nextWord} `;
  await expect(field).toHaveValue(completedWords);
  const nextStart = completedPrefix.length + words[wordIndex].length + nextWord.length + 2;
  await expect(letters(page).nth(nextStart)).toHaveClass(/current/);
  await page.keyboard.press('Backspace');
  await expect(view.locator('.letter.current')).toHaveClass(/word-space/);
  await expect(view.locator('.extra-letter')).toHaveCount(2);
  await page.keyboard.press('Backspace');
  await expect(view.locator('.extra-letter')).toHaveCount(1);
  await expect(page.getByTestId('timed-result')).not.toBeVisible();
});

test('blocks typing without a server preview and retries against the real backend', async ({
  page,
}) => {
  await page.route('**/api/timed-tests/preview', (route) => route.abort());
  await page.goto('/en/test/');
  await expect(page.getByTestId('timed-connection')).toBeVisible();
  await expect(page.getByTestId('timed-retry')).toBeVisible();
  await expect(input(page)).not.toBeVisible();
  await timedPage(page).getByRole('heading', { name: 'Typing test', exact: true }).click();
  await page.keyboard.type('unverified');
  await expect(input(page)).not.toBeVisible();
  await expect(page.getByTestId('timed-result')).not.toBeVisible();
  await expect(page.getByTestId('timed-time')).toHaveText('00:30');

  await page.unroute('**/api/timed-tests/preview');
  await prepareSession(page, () => page.getByTestId('timed-retry').click());
  await expect(page.getByTestId('timed-retry')).not.toBeVisible();
  await expect(input(page)).toBeFocused();
});

test('blocks a failed start and cannot invent a result by advancing the browser clock', async ({
  page,
}) => {
  const initial = await prepareSession(page);
  await page.route('**/api/timed-tests/*/start', (route) => route.abort());
  await input(page).focus();
  await typeText(page, initial.text[0]);
  await expect(page.getByTestId('timed-retry')).toBeVisible();
  await expect(page.getByTestId('timed-connection')).toBeVisible();
  await expect(input(page)).not.toBeVisible();
  await page.clock.install();
  await page.clock.fastForward(60_000);
  await expect(page.getByTestId('timed-result')).not.toBeVisible();
  const canonical = await readSession(page, initial.id);
  expect(canonical.status).toBe('ready');
  expect(canonical.startedAt).toBeNull();
  expect(canonical.metrics).toBeNull();
  await page.clock.resume();

  await page.unroute('**/api/timed-tests/*/start');
  const retried = await prepareSession(page, () => page.getByTestId('timed-retry').click());
  expect(retried.id).not.toBe(initial.id);
  await expect(input(page)).toHaveValue('');
  await expect(page.getByTestId('timed-time')).toHaveText('00:30');
});

test('creates only after typing and blocks a failed creation without replacing its preview', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST') requests.push(new URL(request.url()).pathname);
  });
  const prepared = await prepareSession(page);
  const visible = await generatedText(page);
  await page.route('**/api/timed-tests', (route) => route.abort());
  expect(requests.filter((path) => path === '/api/timed-tests')).toHaveLength(0);
  await input(page).focus();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Space');
  await expect(input(page)).toHaveValue('');
  expect(requests.filter((path) => path === '/api/timed-tests')).toHaveLength(0);
  expect(prepared.text.startsWith(visible)).toBe(true);
  await typeText(page, prepared.text[0]);
  await expect(page.getByTestId('timed-retry')).toBeVisible();
  expect(requests.filter((path) => path === '/api/timed-tests')).toHaveLength(2);
  expect((await page.request.get(sessionUrl(prepared.id))).status()).toBe(404);
  await expect(page.getByTestId('timed-result')).not.toBeVisible();
  await page.unroute('**/api/timed-tests');
  const retried = await prepareSession(page, () => page.getByTestId('timed-retry').click());
  expect(retried.id).not.toBe(prepared.id);
  await expect(input(page)).toHaveValue('');
  await expect(input(page)).toBeFocused();
});

test('uses a direct URL with the real test backend and fits a narrow dark viewport', async ({
  page,
}, testInfo) => {
  await page.route('**/api/catalog**', (route) => route.abort());
  await page.addInitScript(() => localStorage.setItem('typica.theme', 'dark'));
  await page.setViewportSize({ width: 390, height: 844 });
  await prepareSession(page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(input(page)).toBeVisible();
  await expect(page.getByTestId('timed-time')).toHaveText('00:30');
  await expect(page.getByTestId('timed-numbers')).toBeVisible();
  await expect(page.getByTestId('timed-punctuation')).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
    .toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath('timed-narrow-dark.png') });
});
