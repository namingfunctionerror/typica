import { expect, test, type Page } from '@playwright/test';
import type {
  CatalogText,
  HistoryAttempt,
  SavedAttempt,
  SavedPracticeAttempt,
  SavedTimedAttempt,
  TextAssessment,
} from '@typica/contracts';

const historicalVersionId = '20000000-0000-4000-8000-000000000001';
const currentVersionId = '20000000-0000-4000-8000-000000000002';
const historicalText = 'Old text from the saved version. '.repeat(20).trim();
const currentText = 'New current version of the exercise. '.repeat(20).trim();
const assessment: TextAssessment = {
  version: 'keyboard-v2',
  characterCount: 600,
  lengthBand: 'medium',
  language: 'en',
  profile: 'en-us-qwerty',
  status: 'rated',
  reason: null,
  difficulty: 24,
  difficultyBand: 'moderate',
  unsupportedCharacters: [],
  features: {
    shiftRatio: 0.1,
    modifierSwitchRatio: 0.1,
    symbolRatio: 0.1,
    sameFingerRatio: 0.1,
    burstConcentration: 0.1,
  },
};

function attempt(index = 1, changes: Partial<SavedAttempt> = {}): SavedPracticeAttempt {
  return {
    id: `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    kind: 'practice',
    origin: 'catalog',
    textVersionId: historicalVersionId,
    textId: 'en-history',
    title: 'The saved passage',
    language: 'en',
    totalCharacters: 600,
    startedAt: '2026-10-09T12:00:00.000Z',
    finishedAt: '2026-10-09T12:02:30.000Z',
    rules: { stopOnError: false, mergeErrors: true, recoverPauseTime: true },
    keyboardPlatform: 'windows',
    activeDurationMs: 120_000,
    typedCharacters: 600,
    correctCharacters: 590,
    scoringErrors: 20,
    displayErrors: 2,
    countedInputs: 620,
    averageKeyIntervalMs: 200.5,
    keyIntervalSamples: 610,
    pausedDurationMs: 30_000,
    recoveredDurationMs: 4_000,
    rulesChanges: [],
    assessment,
    status: 'completed',
    cpm: 300,
    score: 275.128866023,
    errorRatio: 20 / 600,
    scoreVersion: 'saved-score-version',
    receivedAt: '2026-10-09T12:02:31.000Z',
    ...changes,
  };
}

function catalogText(versionId = currentVersionId): CatalogText {
  const historical = versionId === historicalVersionId;
  const text = historical ? historicalText : currentText;
  return {
    id: 'en-history',
    versionId,
    version: historical ? 1 : 2,
    language: 'en',
    title: historical ? 'The saved passage' : 'The updated passage',
    category: 'classics',
    tags: ['nature'],
    text,
    source: {
      kind: 'literature',
      author: 'Fixture Author',
      work: 'Fixture Work',
      url: 'https://example.com/source',
    },
    assessment: { ...assessment, characterCount: text.length },
  };
}

async function mockApi(page: Page, items: HistoryAttempt[] = [attempt()]) {
  const state = {
    items,
    historyError: false,
    writeError: false,
    queries: [] as { page: number; language: string }[],
    requestedVersions: [] as string[],
  };
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice('/api'.length);
    if (path === '/guest')
      return route.fulfill({ json: { id: '90000000-0000-4000-8000-000000000001' } });
    if (path === '/catalog') {
      return route.fulfill({
        json: {
          languages: [
            { code: 'en', nativeName: 'English', direction: 'ltr' },
            { code: 'ru', nativeName: 'Русский', direction: 'ltr' },
          ],
          texts: [catalogText()],
        },
      });
    }
    if (path === '/progress') {
      return route.fulfill({ json: { completedTextIds: ['en-history'], lastStartedTextId: null } });
    }
    if (path === '/history') {
      const number = Number(url.searchParams.get('page') ?? 1);
      const pageSize = Number(url.searchParams.get('pageSize') ?? 20);
      const language = url.searchParams.get('language') ?? '';
      state.queries.push({ page: number, language });
      if (state.historyError)
        return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
      const filtered = state.items.filter((item) => !language || item.language === language);
      return route.fulfill({
        json: {
          items: filtered.slice((number - 1) * pageSize, number * pageSize),
          total: filtered.length,
          page: number,
          pageSize,
        },
      });
    }
    if (path.startsWith('/texts/versions/')) {
      const id = path.split('/').at(-1)!;
      state.requestedVersions.push(id);
      return route.fulfill({ json: catalogText(id) });
    }
    if (/^\/attempts\/[^/]+$/.test(path)) {
      const item = state.items.find((item) => item.id === path.split('/').at(-1));
      return item ? route.fulfill({ json: item }) : route.fulfill({ status: 404 });
    }
    if (/^\/attempts\/[^/]+\/(start|finish|abandon)$/.test(path)) {
      return route.fulfill({ status: state.writeError ? 503 : 204 });
    }
    return route.fulfill({ status: 404, json: { message: `Unexpected fixture route ${path}` } });
  });
  return state;
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'en');
    localStorage.setItem('typica.textLanguage', 'en');
  });
});

test('shows saved metrics in preferred units and opens the shared result detail', async ({
  page,
}, testInfo) => {
  await mockApi(page);
  await page.addInitScript(() =>
    localStorage.setItem('typica.settings', JSON.stringify({ speedUnit: 'wpm' })),
  );
  await page.goto('/en/history/');
  const history = page.locator('app-history-page');
  await expect(history.getByRole('heading', { name: 'History', exact: true })).toBeVisible();
  const row = history.locator('.attempt-row');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('The saved passage');
  await expect(row).toContainText('English');
  await expect(row.locator('.metric').nth(1)).toContainText('60');
  await expect(row).toContainText('words/min');
  await expect(row).toContainText('3.3%');
  await expect(row).toContainText('02:00');
  await page.screenshot({
    path: testInfo.outputPath('history-desktop-light.png'),
    animations: 'disabled',
  });
  await row.click();
  const dialog = page.locator('app-history-result-dialog dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId('result-score')).toHaveText('275');
  await expect(dialog.getByTestId('result-speed')).toHaveText('60');
  await expect(dialog.getByTestId('result-errors')).toHaveText('20');
  await expect(dialog.getByTestId('result-interval')).toHaveText('201');
  await expect(dialog.getByTestId('result-time')).toHaveText('02:00');
  await expect(dialog.getByTestId('result-difficulty')).toContainText('24 / 100');
  await page.screenshot({
    path: testInfo.outputPath('history-result-desktop-light.png'),
    animations: 'disabled',
  });
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(row).toBeFocused();
});

test('keeps own-text results neutral and readable in Russian dark mode on mobile', async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'ru');
    localStorage.setItem('typica.theme', 'dark');
  });
  await mockApi(page, [
    attempt(1, {
      origin: 'custom',
      textVersionId: null,
      textId: null,
      title: null,
      score: 730,
      cpm: 730,
    }),
  ]);
  await page.goto('/ru/history/');
  const row = page.locator('.attempt-row');
  await expect(row).toHaveAttribute('data-rarity', 'common');
  await expect(row).toContainText('Свой текст');
  await expect(page.locator('body')).toHaveJSProperty('scrollWidth', 390);
  await page.screenshot({
    path: testInfo.outputPath('history-mobile-dark.png'),
    animations: 'disabled',
  });
  await row.click();
  const dialog = page.locator('app-history-result-dialog dialog');
  await expect(dialog).toHaveAttribute('data-rarity', 'common');
  await expect(dialog.locator('.score-goal')).toHaveCount(0);
  await expect(dialog.getByTestId('result-score')).toHaveText('730');
  await expect(dialog.getByRole('button', { name: 'Повторить текст', exact: true })).toBeDisabled();
  await expect(dialog.locator('.custom-note')).toBeVisible();
  expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
  await page.screenshot({
    path: testInfo.outputPath('history-result-mobile-dark.png'),
    animations: 'disabled',
  });
});

test('paginates server results and resets to the first page when the text language changes', async ({
  page,
}) => {
  const api = await mockApi(
    page,
    Array.from({ length: 23 }, (_, index) =>
      attempt(index + 1, {
        title: `Passage ${index + 1}`,
        language: index >= 20 ? 'ru' : 'en',
      }),
    ),
  );
  await page.goto('/en/history/');
  await expect(page.locator('.attempt-row')).toHaveCount(20);
  await page
    .getByRole('navigation', { name: 'History pages' })
    .getByRole('button', { name: 'Next', exact: true })
    .click();
  await expect(page.locator('.attempt-row')).toHaveCount(3);
  expect(api.queries.at(-1)).toEqual({ page: 2, language: '' });
  await page.getByRole('combobox', { name: 'Text language', exact: true }).click();
  await page.getByRole('option', { name: 'Русский', exact: true }).click();
  await expect.poll(() => api.queries.at(-1)).toEqual({ page: 1, language: 'ru' });
  await expect(page.locator('.attempt-row')).toHaveCount(3);
  await expect(page.getByRole('navigation', { name: 'History pages' })).toHaveCount(0);
});

test('recovers a failed history request and shows an actionable empty state', async ({ page }) => {
  const api = await mockApi(page, []);
  api.historyError = true;
  await page.goto('/en/history/');
  await expect(page.getByRole('alert')).toContainText('Your history could not be loaded');
  api.historyError = false;
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Your first result starts here' })).toBeVisible();
  await page.getByRole('button', { name: 'Start practicing', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/practice\/$/);
  await expect(page.locator('app-typing-page')).toBeVisible();
});

test('repeats the exact stored text revision instead of its updated catalog entry', async ({
  page,
}) => {
  const api = await mockApi(page);
  await page.goto('/en/history/');
  await page.locator('.attempt-row').click();
  await page.getByRole('button', { name: 'Practice this text', exact: true }).click();
  await expect.poll(() => api.requestedVersions).toContain(historicalVersionId);
  await expect(page).toHaveURL(/\/en\/practice\/$/);
  await expect(page.locator('app-typing-text .exercise')).toHaveText(historicalText);
  await expect(page.locator('.capture')).toHaveValue('');
});

test('opening and leaving history preserves the paused exercise and its input', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto('/en/practice/');
  await expect(page.locator('app-typing-text .exercise')).toHaveText(currentText);
  await page.locator('.capture').focus();
  await page.keyboard.type('Ne');
  await expect(page.locator('.capture')).toHaveValue('Ne');
  await page.getByRole('link', { name: 'History', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/history\/$/);
  await expect(page.locator('app-typing-page')).toHaveCount(1);
  await expect(page.locator('app-typing-page')).not.toBeVisible();
  await page.keyboard.type('w');
  await expect(page.locator('.capture')).toHaveValue('Ne');
  await page.locator('app-history-page .practice-button').click();
  await expect(page).toHaveURL(/\/en\/practice\/$/);
  await expect(page.locator('app-typing-text .card')).toHaveClass(/paused/);
  await expect(page.locator('.capture')).toHaveValue('Ne');
  await expect(page.locator('app-typing-text .exercise')).toHaveText(currentText);
  await page.locator('.capture').focus();
  await page.keyboard.type('w');
  await expect(page.locator('.capture')).toHaveValue('New');
});

test('shows pending local updates and retries their synchronization', async ({ page }) => {
  const pending = attempt(1, { origin: 'custom', textVersionId: null, textId: null, title: null });
  await page.addInitScript((saved) => {
    const {
      kind,
      status,
      textId,
      title,
      cpm,
      score,
      errorRatio,
      scoreVersion,
      receivedAt,
      ...body
    } = saved;
    void [kind, status, textId, title, cpm, score, errorRatio, scoreVersion, receivedAt];
    localStorage.setItem(
      'typica.attempt-outbox.v1',
      JSON.stringify([
        { key: `${saved.id}:finish`, path: `/attempts/${saved.id}/finish`, method: 'PUT', body },
      ]),
    );
  }, pending);
  const api = await mockApi(page, []);
  api.writeError = true;
  await page.goto('/en/history/');
  await expect(page.locator('.sync-notice')).toBeVisible();
  api.writeError = false;
  api.items = [pending];
  await page.getByRole('button', { name: 'Sync now', exact: true }).click();
  await expect(page.locator('.sync-notice')).toHaveCount(0);
  await expect(page.locator('.attempt-row')).toHaveCount(1);
  await expect
    .poll(() =>
      page.evaluate(() => JSON.parse(localStorage.getItem('typica.attempt-outbox.v1') ?? '[]')),
    )
    .toEqual([]);
});

for (const width of [1127, 646]) {
  test(`keeps navigation and branding in place across routes at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 680 });
    await mockApi(page, []);
    await page.goto('/en/practice/');
    const visibleNavigation = page.locator('app-navigation:has(.rail:visible)');
    await expect(visibleNavigation.locator('.rail-button')).toHaveCount(7);
    await page.evaluate(() => document.fonts.ready);
    await expect(visibleNavigation.locator('[aria-current="page"]')).toHaveClass(/practice-button/);
    const positions = await visibleNavigation
      .locator('.rail-button, app-brand')
      .evaluateAll((nodes) =>
        nodes.map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { x, y, width, height };
        }),
      );

    for (const [button, path, activeClass] of [
      ['.history-button', '/en/history/', /history-button/],
      ['.timed-test-button', '/en/test/', /timed-test-button/],
      ['.practice-button', '/en/practice/', /practice-button/],
    ] as const) {
      await visibleNavigation.locator(button).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe(path);
      await expect(visibleNavigation).toHaveCount(1);
      await expect(visibleNavigation.locator('[aria-current="page"]')).toHaveClass(activeClass);
      const next = await visibleNavigation.locator('.rail-button, app-brand').evaluateAll((nodes) =>
        nodes.map((node) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          return { x, y, width, height };
        }),
      );
      expect(next).toEqual(positions);
      await expect(
        page.locator('app-history-page .back-button, app-history-page .theme-button'),
      ).toHaveCount(0);
    }
    await page.goBack();
    await expect(visibleNavigation.locator('[aria-current="page"]')).toHaveClass(
      /timed-test-button/,
    );
    await page.goBack();
    await expect(visibleNavigation.locator('[aria-current="page"]')).toHaveClass(/history-button/);
  });
}

test('history keeps theme, preferences and its language filter accessible from the shared menu', async ({
  page,
}) => {
  const api = await mockApi(page);
  await page.goto('/en/history/');
  const navigation = page.locator('app-history-page app-navigation');
  await navigation.locator('.appearance-button').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await navigation.locator('.settings-button').click();
  await expect(page.locator('app-history-page app-settings-panel dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('app-history-page app-settings-panel dialog')).not.toBeVisible();
  await navigation.locator('.language-button').click();
  await navigation.getByRole('menuitemradio', { name: /Русский/ }).click();
  await expect.poll(() => api.queries.at(-1)?.language).toBe('ru');
  await expect(navigation.locator('.language-badge')).toHaveText('ru');
  await expect(page.locator('app-select[inputid="history-language"]')).toContainText('Русский');
  await expect(page).toHaveURL(/\/en\/history\/$/);
});

function timedAttempt(): SavedTimedAttempt {
  return {
    kind: 'timed',
    id: '30000000-0000-4000-8000-000000000001',
    status: 'finished',
    language: 'ru',
    startedAt: '2026-10-09T13:00:00.000Z',
    finishedAt: '2026-10-09T13:00:30.000Z',
    durationMs: 30_000,
    options: { language: 'ru', numbers: true, punctuation: true },
    metrics: {
      elapsedMs: 30_000,
      charactersPerMinute: 240,
      rawCharactersPerMinute: 260,
      accuracy: 92,
      errors: 10,
      correctedErrors: 5,
      remainingErrors: 5,
      correctCharacters: 120,
      typedCharacters: 130,
      totalCharacters: 125,
      correctWords: 20,
      totalWords: 23,
      correctedWords: 2,
      errorWords: 4,
    },
  };
}

for (const width of [1127, 646]) {
  test(`shows timed history as a distinct result and restarts its options at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 680 });
    const timed = timedAttempt();
    const api = await mockApi(page, [timed, attempt()]);
    const preparations: unknown[] = [];
    await page.route('**/api/timed-tests', async (route) => {
      const options = route.request().postDataJSON();
      preparations.push(options);
      await route.fulfill({
        status: 201,
        json: {
          id: '30000000-0000-4000-8000-000000000002',
          options,
          status: 'ready',
          text: 'река дом лес '.repeat(50).trim(),
          metrics: null,
          durationMs: 30_000,
          serverNow: Date.now(),
          startedAt: null,
          deadlineAt: null,
          submitDeadlineAt: null,
          maxInputUnits: 1516,
        },
      });
    });
    await page.goto('/en/history/');
    const row = page.locator('.attempt-row[data-kind="timed"]');
    await expect(page.locator('.attempt-row')).toHaveCount(2);
    await expect(row).toHaveClass(/timed-attempt/);
    await expect(row).toContainText('Typing test');
    await expect(row).toContainText('00:30');
    await expect(row.locator('.score strong')).toHaveText('—');
    await expect(row.locator('.metric').nth(1).locator('strong')).toHaveText('240');
    await expect(page.locator('body')).toHaveJSProperty('scrollWidth', width);
    await page.screenshot({
      path: testInfo.outputPath('timed-history.png'),
      animations: 'disabled',
    });
    await row.click();
    const dialog = page.locator('app-history-result-dialog dialog');
    await expect(dialog).toHaveAttribute('data-kind', 'timed');
    await expect(dialog.locator('app-results-content')).toHaveCount(0);
    await expect(dialog.getByTestId('timed-result-speed')).toHaveText('240');
    await expect(dialog.getByTestId('timed-correct-characters')).toHaveText('120');
    await expect(dialog.getByTestId('timed-correct-words')).toHaveText('20');
    await expect(dialog.getByTestId('timed-correct-input')).toHaveText('120 / 20');
    await expect(dialog.getByTestId('timed-corrected-words')).toHaveText('2 / 4');
    await expect(dialog.locator('.timed-options')).toContainText('Numbers');
    await expect(dialog.locator('.timed-options')).toContainText('Special characters');
    expect(await dialog.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
    await page.screenshot({
      path: testInfo.outputPath('timed-history-detail.png'),
      animations: 'disabled',
    });
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await expect(row).toBeFocused();
    await row.click();
    await dialog.getByRole('button', { name: 'New test', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/test\/$/);
    await expect(page.locator('app-timed-typing-text')).toBeVisible();
    expect(preparations).toEqual([timed.options]);
    expect(api.requestedVersions).toEqual([]);
    await expect(page.getByTestId('timed-numbers')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('timed-punctuation')).toHaveAttribute('aria-pressed', 'true');
    // Replay options are scoped to this navigation, not retained over later normal launches.
    await page.locator('app-timed-test-page .practice-button').click();
    await page.locator('app-typing-page .language-button').click();
    await page.getByRole('menuitemradio', { name: 'English', exact: true }).click();
    await page.locator('app-typing-page .timed-test-button').click();
    await expect(page.locator('app-timed-typing-text')).toBeVisible();
    await expect
      .poll(() => preparations)
      .toEqual([timed.options, { language: 'en', numbers: false, punctuation: false }]);
  });
}

test('groups results into Today, Yesterday and calendar dates', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-10-11T15:00:00Z') });
  await mockApi(page, [
    attempt(1, { finishedAt: '2026-10-11T12:00:00Z' }),
    attempt(2, { finishedAt: '2026-10-10T12:00:00Z' }),
    attempt(3, { finishedAt: '2026-10-03T12:00:00Z' }),
  ]);
  await page.goto('/en/history/');
  await expect(page.locator('.day-heading')).toHaveText(['Today', 'Yesterday', 'October 3, 2026']);
  await expect(page.locator('.day-group').nth(0).locator('.attempt-row')).toHaveCount(1);
  await expect(page.locator('.day-group').nth(1).locator('.attempt-row')).toHaveCount(1);
  await expect(page.locator('.day-group').nth(2).locator('.attempt-row')).toHaveCount(1);
});
