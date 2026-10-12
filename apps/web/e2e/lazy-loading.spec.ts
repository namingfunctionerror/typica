import { expect, test, type Page } from '@playwright/test';
import type { CatalogText, SavedPracticeAttempt, TextAssessment } from '@typica/contracts';

const historicalVersionId = '20000000-0000-4000-8000-000000000001';
const currentVersionId = '20000000-0000-4000-8000-000000000002';
const historicalText = 'Earlier saved words stay available.';
const currentText = 'Current catalog words were updated.';
const assessment: TextAssessment = {
  version: 'keyboard-v2',
  characterCount: historicalText.length,
  lengthBand: 'short',
  language: 'en',
  profile: 'en-us-qwerty',
  status: 'too-short',
  reason: 'too-short',
  difficulty: null,
  difficultyBand: null,
  unsupportedCharacters: [],
  features: null,
};
const savedAttempt: SavedPracticeAttempt = {
  id: '10000000-0000-4000-8000-000000000001',
  kind: 'practice',
  origin: 'catalog',
  textVersionId: historicalVersionId,
  textId: 'en-lazy-loading',
  title: 'The saved passage',
  language: 'en',
  totalCharacters: historicalText.length,
  startedAt: '2026-10-09T12:00:00.000Z',
  finishedAt: '2026-10-09T12:00:12.000Z',
  rules: { stopOnError: false, mergeErrors: true, recoverPauseTime: true },
  keyboardPlatform: 'windows',
  activeDurationMs: 12_000,
  typedCharacters: historicalText.length,
  correctCharacters: historicalText.length,
  scoringErrors: 0,
  displayErrors: 0,
  countedInputs: historicalText.length,
  averageKeyIntervalMs: 200,
  keyIntervalSamples: historicalText.length - 1,
  pausedDurationMs: 0,
  recoveredDurationMs: 0,
  rulesChanges: [],
  assessment,
  status: 'completed',
  cpm: 170,
  score: 170,
  errorRatio: 0,
  scoreVersion: 'saved-score-version',
  receivedAt: '2026-10-09T12:00:13.000Z',
};

function catalogText(versionId = currentVersionId): CatalogText {
  const historical = versionId === historicalVersionId;
  const text = historical ? historicalText : currentText;
  return {
    id: 'en-lazy-loading',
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

async function mockApi(page: Page, holdCatalog = false) {
  const requestedVersions: string[] = [];
  let catalogRequested = false;
  let releaseCatalog!: () => void;
  const catalogGate = new Promise<void>((resolve) => (releaseCatalog = resolve));
  if (!holdCatalog) releaseCatalog();
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice('/api'.length);
    if (path === '/auth/session')
      return route.fulfill({
        json: { accountsEnabled: true, user: null, profileId: null, providers: [] },
      });
    if (path === '/guest')
      return route.fulfill({ json: { id: '90000000-0000-4000-8000-000000000001' } });
    if (path === '/catalog') {
      catalogRequested = true;
      await catalogGate;
      return route.fulfill({
        json: {
          languages: [{ code: 'en', nativeName: 'English', direction: 'ltr' }],
          texts: [catalogText()],
        },
      });
    }
    if (path === '/progress')
      return route.fulfill({ json: { completedTextIds: [], lastStartedTextId: null } });
    if (path === '/history')
      return route.fulfill({
        json: { items: [savedAttempt], total: 1, page: 1, pageSize: 20 },
      });
    if (path.startsWith('/texts/versions/')) {
      const id = path.split('/').at(-1)!;
      requestedVersions.push(id);
      return route.fulfill({ json: catalogText(id) });
    }
    if (path === `/attempts/${savedAttempt.id}`) return route.fulfill({ json: savedAttempt });
    if (/^\/attempts\/[^/]+\/(start|finish|abandon)$/.test(path))
      return route.fulfill({ status: 204 });
    if (path === '/timed-tests')
      return route.fulfill({
        json: {
          id: '30000000-0000-4000-8000-000000000001',
          options: route.request().postDataJSON(),
          status: 'ready',
          text: 'quiet morning gentle tide '.repeat(20).trim(),
          metrics: null,
          durationMs: 30_000,
          serverNow: Date.now(),
          startedAt: null,
          deadlineAt: null,
          submitDeadlineAt: null,
          maxInputUnits: 10_000,
        },
      });
    return route.fulfill({ status: 404, json: { message: `Unexpected fixture route ${path}` } });
  });
  return {
    requestedVersions,
    releaseCatalog,
    get catalogRequested() {
      return catalogRequested;
    },
  };
}

const selectors = {
  practice: 'app-typing-page',
  test: 'app-timed-test-page',
  history: 'app-history-page',
  account: 'app-account-page',
  settings: 'app-settings-panel',
} as const;
type LazyModule = keyof typeof selectors;

async function observeLazyModules(page: Page) {
  const requested: LazyModule[] = [];
  const gates = new Map<LazyModule, Promise<void>>();
  const failures = new Set<LazyModule>();
  // Component metadata identifies both dev modules and hashed production chunks.
  // Merely finding a selector string would also match the eager root template.
  await page.route(/\.(?:m?js)(?:\?.*)?$/, async (route) => {
    if (route.request().resourceType() !== 'script') return route.continue();
    const response = await route.fetch();
    const source = await response.text();
    const componentSelectors = [
      ...source.matchAll(/selectors:\s*\[\s*\[\s*["'`]([^"'`]+)["'`]/g),
    ].map((match) => match[1]);
    const modules = (Object.keys(selectors) as LazyModule[]).filter((name) =>
      componentSelectors.includes(selectors[name]),
    );
    requested.push(...modules);
    for (const name of modules) {
      if (failures.delete(name)) return route.abort('failed');
      await gates.get(name);
    }
    return route.fulfill({ response });
  });
  return {
    requested,
    failOnce(name: LazyModule) {
      failures.add(name);
    },
    hold(name: LazyModule) {
      let release!: () => void;
      gates.set(name, new Promise<void>((resolve) => (release = resolve)));
      return { release };
    },
  };
}

declare global {
  interface Window {
    lazyMotion: {
      ready: boolean;
      finished: boolean;
      error?: string;
      animations: Animation[];
    };
  }
}

async function observeFrozenTransition(page: Page) {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    window.lazyMotion = { ready: false, finished: false, animations: [] };
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = (update) => {
      const transition = start(update);
      void transition.ready.then(
        () => {
          const animations = document
            .getAnimations()
            .filter(
              (animation) =>
                animation instanceof CSSAnimation && animation.animationName.startsWith('page-'),
            );
          for (const animation of animations) {
            animation.pause();
            animation.currentTime = Number(animation.effect!.getTiming().duration) / 2;
          }
          window.lazyMotion.animations = animations;
          window.lazyMotion.ready = true;
        },
        (error: unknown) => (window.lazyMotion.error = String(error)),
      );
      void transition.finished.then(() => (window.lazyMotion.finished = true));
      return transition;
    };
  });
}

async function expectFrozenTransition(page: Page) {
  await expect
    .poll(() => page.evaluate(() => window.lazyMotion.error ?? window.lazyMotion.ready))
    .toBe(true);
  // A late deferred mount previously ended otherwise paused snapshots on the next frame.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
      ),
  );
  const motion = await page.evaluate(() => {
    const old = getComputedStyle(document.documentElement, '::view-transition-old(root)');
    const next = getComputedStyle(document.documentElement, '::view-transition-new(root)');
    return {
      finished: window.lazyMotion.finished,
      direction: document.documentElement.dataset['pageTransition'],
      oldY: new DOMMatrixReadOnly(old.transform).m42,
      newY: new DOMMatrixReadOnly(next.transform).m42,
      height: innerHeight,
      animations: window.lazyMotion.animations.length,
    };
  });
  expect(motion.finished).toBe(false);
  expect(motion.direction).toBe('down');
  expect(motion.animations).toBe(2);
  expect(motion.oldY).toBeCloseTo(-motion.height / 2, 1);
  expect(motion.newY).toBeCloseTo(motion.height / 2, 1);
  await expect(page.locator('app-navigation .rail:visible')).toHaveCount(1);
  await expect(page.locator('app-navigation .brand:visible')).toHaveCount(1);
  await page.evaluate(() => window.lazyMotion.animations.forEach((animation) => animation.play()));
  await expect.poll(() => page.evaluate(() => window.lazyMotion.finished)).toBe(true);
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
  await page.addInitScript(() => {
    localStorage.setItem('typica.language', 'en');
    localStorage.setItem('typica.textLanguage', 'en');
  });
});

for (const destination of [
  { name: 'test', link: '.test-action', selector: selectors.test },
  { name: 'history', link: '.history-button', selector: selectors.history },
  { name: 'account', link: '.account-button', selector: selectors.account },
] as const) {
  test(`loads ${destination.name} only on navigation and keeps chrome usable while loading`, async ({
    page,
  }) => {
    await mockApi(page);
    const modules = await observeLazyModules(page);
    const gate = modules.hold(destination.name);
    try {
      await page.goto('/en/');
      await expect(page.locator('.home-content')).toBeVisible();
      await expect(page.locator('.account-button')).toHaveAttribute('href', '/en/account/');
      expect(modules.requested).toEqual([]);
      await page.locator(destination.link).click();
      await expect.poll(() => modules.requested).toContain(destination.name);
      await expect(page.locator(destination.selector)).toHaveCount(0);
      await expect(page.locator('app-navigation .brand')).toBeVisible();
      await expect(page.locator('app-navigation .rail')).toBeVisible();
      await expect(page.locator('.connection-state[role="status"]')).toBeVisible();
      await page.locator('app-navigation .appearance-button').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      gate.release();
      await expect(page.locator(destination.selector)).toBeVisible();
      await expect(page.locator('app-navigation .rail:visible')).toHaveCount(1);
      await expect(page.locator('app-navigation .brand:visible')).toHaveCount(1);
      await expect(page.locator('.connection-state[role="status"]')).toHaveCount(0);
    } finally {
      gate.release();
    }
  });
}

test('replays the exact saved revision after a slow first practice load and retains its paused input', async ({
  page,
}) => {
  const api = await mockApi(page);
  const modules = await observeLazyModules(page);
  const gate = modules.hold('practice');
  try {
    await page.goto('/en/history/');
    await page.locator('.attempt-row').click();
    await page.getByRole('button', { name: 'Practice this text', exact: true }).click();
    await expect.poll(() => modules.requested).toContain('practice');
    expect(api.requestedVersions).toEqual([historicalVersionId]);
    await expect(page.locator('app-typing-page')).toHaveCount(0);
    await expect(page.locator('app-navigation .rail')).toBeVisible();
    gate.release();
    const practice = page.locator('app-typing-page');
    const input = practice.locator('.capture');
    await expect(practice.locator('.exercise')).toHaveText(historicalText);
    await expect(input).toHaveValue('');
    await input.pressSequentially('Ear');
    await practice.locator('.history-button').click();
    await expect(page.locator('app-history-page')).toBeVisible();
    await expect(practice).toHaveCount(1);
    await expect(practice).not.toBeVisible();
    await expect(practice).toHaveAttribute('inert', '');
    await page.locator('app-history-page .practice-button').click();
    await expect(practice).toBeVisible();
    await expect(input).toHaveValue('Ear');
    await expect(practice.locator('.exercise')).toHaveText(historicalText);
    await expect(practice.locator('.card')).toHaveClass(/paused/);
    expect(modules.requested.filter((name) => name === 'practice')).toHaveLength(1);
  } finally {
    gate.release();
  }
});

test('loads homepage settings on demand and opens them after the module arrives', async ({
  page,
}) => {
  await mockApi(page);
  const modules = await observeLazyModules(page);
  const gate = modules.hold('settings');
  try {
    await page.goto('/en/');
    await expect(page.locator('.home-content')).toBeVisible();
    expect(modules.requested).toEqual([]);
    await page.locator('.settings-button').click();
    await expect.poll(() => modules.requested).toContain('settings');
    await expect(page.locator('app-settings-panel')).toHaveCount(0);
    gate.release();
    await expect(page.locator('app-settings-panel dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('app-settings-panel dialog')).not.toBeVisible();
    await page.locator('.settings-button').click();
    await expect(page.locator('app-settings-panel dialog')).toBeVisible();
    expect(modules.requested).toEqual(['settings']);
  } finally {
    gate.release();
  }
});

test('recovers a failed screen module through the reload action', async ({ page }) => {
  await mockApi(page);
  const modules = await observeLazyModules(page);
  modules.failOnce('history');
  await page.goto('/en/');
  await page.locator('.history-button').click();
  await expect(page.locator('.connection-state[role="alert"]')).toContainText(
    'This page could not be loaded',
  );
  await expect(page.locator('app-navigation .rail')).toBeVisible();
  await page.getByRole('button', { name: 'Reload page', exact: true }).click();
  await expect(page).toHaveURL(/\/en\/history\/$/);
  await expect(page.locator('app-history-page .attempt-row')).toBeVisible();
  await expect(page.locator('.connection-state[role="alert"]')).toHaveCount(0);
  expect(modules.requested.filter((name) => name === 'history')).toHaveLength(2);
});

test('captures a slow first test visit after its deferred page and navigation have mounted', async ({
  page,
}) => {
  await mockApi(page);
  const modules = await observeLazyModules(page);
  const gate = modules.hold('test');
  await observeFrozenTransition(page);
  try {
    await page.goto('/en/');
    await page.locator('.test-action').click();
    await expect.poll(() => modules.requested).toContain('test');
    expect(await page.evaluate(() => window.lazyMotion.ready)).toBe(false);
    gate.release();
    await expect(page.locator('app-timed-test-page')).toBeVisible();
    await expectFrozenTransition(page);
  } finally {
    gate.release();
  }
});

test('waits for the first practice catalog before capturing native page snapshots', async ({
  page,
}) => {
  const api = await mockApi(page, true);
  await observeFrozenTransition(page);
  try {
    await page.goto('/en/');
    await page.locator('.practice-action').click();
    await expect.poll(() => api.catalogRequested).toBe(true);
    expect(await page.evaluate(() => window.lazyMotion.ready)).toBe(false);
    api.releaseCatalog();
    await expect(page.locator('app-typing-page .exercise')).toHaveText(currentText);
    await expectFrozenTransition(page);
  } finally {
    api.releaseCatalog();
  }
});

test('captures a native destination that shows the failed-module recovery action', async ({
  page,
}) => {
  await mockApi(page);
  const modules = await observeLazyModules(page);
  modules.failOnce('history');
  await observeFrozenTransition(page);
  await page.goto('/en/');
  await page.locator('.history-button').click();
  await expect(page.locator('.connection-state[role="alert"]')).toContainText(
    'This page could not be loaded',
  );
  await expectFrozenTransition(page);
  await expect(page.getByRole('button', { name: 'Reload page', exact: true })).toBeVisible();
});
