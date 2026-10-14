import { openCustomTextEditor } from './helpers/editor';
import { expect, test, type Page } from '@playwright/test';
import type { AttemptFinish, HistoryResponse, SavedAttempt } from '@typica/contracts';

// This suite uses the running API and PostgreSQL through Angular's same-origin proxy.
// No request routes are intercepted; each browser context owns a fresh guest profile.
test.describe('backend history', { tag: '@real-api' }, () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await page.addInitScript(() => {
      localStorage.setItem('typica.language', 'en');
      localStorage.setItem('typica.textLanguage', 'en');
    });
  });

  async function useCustomText(page: Page, text: string): Promise<void> {
    await expect(page.locator('app-typing-text .exercise')).toBeVisible();
    await openCustomTextEditor(page);
    await page.locator('#custom-text').fill(text);
    await page.locator('app-custom-text-dialog .apply').click();
    await expect(page.locator('app-custom-text-dialog dialog')).not.toBeVisible();
    await page.locator('.capture').focus();
  }

  async function history(page: Page): Promise<HistoryResponse> {
    return page.evaluate(async () => {
      const response = await fetch('/api/history', { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`History request failed: ${response.status}`);
      return response.json();
    });
  }

  async function pendingWrites(page: Page): Promise<{ key: string; body: AttemptFinish }[]> {
    return page.evaluate(() => {
      const writes = [];
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index)!;
        if (key.startsWith('typica.attempt-outbox.v2:')) {
          writes.push(JSON.parse(localStorage.getItem(key)!));
        }
      }
      return writes;
    });
  }

  test('persists a real result across reload, preserves score in WPM, and isolates guests', async ({
    page,
    context,
    browser,
  }) => {
    const customText = 'private river';
    const writes: { path: string; body: Record<string, unknown> }[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (path.startsWith('/api/') && ['POST', 'PUT'].includes(request.method())) {
        writes.push({ path, body: request.postDataJSON() });
      }
    });
    await page.goto('/en/practice/');
    await useCustomText(page, customText);
    const finished = page.waitForResponse((response) =>
      /\/api\/attempts\/[^/]+\/finish$/.test(response.url()),
    );
    await page.keyboard.type(customText, { delay: 45 });
    await expect(page.locator('app-results-dialog dialog')).toBeVisible();
    const response = await finished;
    expect(response.status(), await response.text()).toBe(200);
    const saved = (await response.json()) as SavedAttempt;
    expect(saved.origin).toBe('custom');
    expect(saved.textId).toBeNull();
    expect(saved.typedCharacters).toBe(customText.length);
    expect(saved.correctCharacters).toBe(customText.length);
    expect(saved.scoringErrors).toBe(0);
    expect(saved.score).toBe(saved.cpm);
    expect(saved.activeDurationMs).toBeGreaterThan(0);
    expect(saved.scoreVersion).toBe('score-v1');
    const cookie = (await context.cookies()).find((item) => item.name === 'typica_guest');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax', path: '/api' });

    const finishWrite = writes.find((write) => write.path.endsWith(`/${saved.id}/finish`))!;
    expect(finishWrite).toBeDefined();
    expect(finishWrite.body).not.toHaveProperty('text');
    expect(finishWrite.body).not.toHaveProperty('input');
    expect(JSON.stringify(writes)).not.toContain(customText);
    await expect.poll(async () => (await history(page)).total).toBe(1);

    await page.keyboard.press('Escape');
    await page.locator('.settings-button').click();
    await page.locator('#settings-tab-metrics').click();
    await page.locator('input[name="speed-unit"][value="wpm"]').check();
    await page.locator('app-settings-panel .done').click();
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/history\/$/);
    await page.reload();
    const row = page.locator(`.attempt-row[data-attempt-id="${saved.id}"]`);
    await expect(row).toBeVisible();
    await expect(page.locator('.attempt-row')).toHaveCount(1);
    await expect(row.locator('.score strong')).toHaveText(String(Math.floor(saved.score)));
    await expect(row.locator('.metric').nth(1).locator('strong')).toHaveText(
      String(Math.round(saved.cpm / 5)),
    );
    await expect(row).toContainText('words/min');
    await row.click();
    const detail = page.locator('app-history-result-dialog dialog');
    await expect(detail).toBeVisible();
    await expect(detail.getByTestId('result-score')).toHaveText(String(Math.floor(saved.score)));
    await expect(detail.getByTestId('result-speed')).toHaveText(String(Math.round(saved.cpm / 5)));
    await expect(detail.getByTestId('result-characters')).toHaveText(String(customText.length));
    await expect(
      detail.getByRole('button', { name: 'Practice this text', exact: true }),
    ).toBeDisabled();
    const reloaded = await history(page);
    expect(reloaded.items[0].id).toBe(saved.id);
    expect(reloaded.items[0].kind).toBe('practice');
    if (reloaded.items[0].kind !== 'practice') throw new Error('Expected practice');
    expect(reloaded.items[0].score).toBe(saved.score);
    expect(reloaded.items[0].cpm).toBe(saved.cpm);

    const isolated = await browser.newContext({ baseURL: new URL(page.url()).origin });
    try {
      const other = await isolated.newPage();
      await other.addInitScript(() => localStorage.setItem('typica.language', 'en'));
      await other.goto('/en/history/');
      await expect(
        other.getByRole('heading', { name: 'Your first result starts here' }),
      ).toBeVisible();
      expect((await history(other)).total).toBe(0);
      expect(
        await other.evaluate(async (id) => (await fetch(`/api/attempts/${id}`)).status, saved.id),
      ).toBe(404);
      expect(
        (await isolated.cookies()).find((item) => item.name === 'typica_guest')?.value,
      ).not.toBe(cookie?.value);
    } finally {
      await isolated.close();
    }
  });

  test('restores an offline finish from durable storage and saves exactly one result', async ({
    page,
    context,
  }) => {
    const customText = 'cloudy river';
    await page.goto('/en/practice/');
    await useCustomText(page, customText);
    const started = page.waitForResponse((response) =>
      /\/api\/attempts\/[^/]+\/start$/.test(response.url()),
    );
    await page.keyboard.type(customText[0]);
    const response = await started;
    expect(response.status(), await response.text()).toBe(200);
    const { id } = (await response.json()) as { id: string };
    await context.setOffline(true);
    await page.keyboard.type(customText.slice(1), { delay: 45 });
    await expect(page.locator('app-results-dialog dialog')).toBeVisible();
    await expect
      .poll(async () => (await pendingWrites(page)).some((write) => write.key === `${id}:finish`))
      .toBe(true);
    const outbox = await pendingWrites(page);
    const finish = outbox.find((write) => write.key === `${id}:finish`)!;
    expect(finish.body.id).toBe(id);
    expect(finish.body.typedCharacters).toBe(customText.length);
    expect(JSON.stringify(outbox)).not.toContain(customText);

    // Unload the app while offline so its in-memory online handler cannot complete
    // the write before the next document has restored the persisted operation.
    await page.goto('about:blank');
    await context.setOffline(false);
    await page.goto('/en/history/');
    await expect(page.locator(`.attempt-row[data-attempt-id="${id}"]`)).toBeVisible();
    await expect.poll(async () => (await pendingWrites(page)).length).toBe(0);
    expect((await history(page)).items.map((item) => item.id)).toEqual([id]);
    await page.reload();
    await expect(page.locator('.attempt-row')).toHaveCount(1);
    const restored = await history(page);
    expect(restored.total).toBe(1);
    expect(restored.items[0].id).toBe(id);
    expect(restored.items[0].kind).toBe('practice');
    if (restored.items[0].kind !== 'practice') throw new Error('Expected practice');
    expect(restored.items[0].scoringErrors).toBe(0);
  });

  test('opening history mid-attempt preserves the input and pauses its clock', async ({ page }) => {
    await page.goto('/en/practice/');
    await useCustomText(page, 'quiet river');
    await page.keyboard.type('qui', { delay: 70 });
    await expect(page.locator('.capture')).toHaveValue('qui');
    await page.getByRole('link', { name: 'History', exact: true }).click();
    await expect(page).toHaveURL(/\/en\/history\/$/);
    await expect(page.locator('app-typing-page')).not.toBeVisible();
    const elapsed = await page.getByTestId('time').innerText();
    await page.keyboard.type('e');
    await expect(page.locator('.capture')).toHaveValue('qui');
    // A full second exposes an accidentally running clock while history is open.
    await page.waitForTimeout(1_100);
    await expect(page.getByTestId('time')).toHaveText(elapsed);
    await page.locator('app-history-page .practice-button').click();
    await expect(page.locator('app-typing-text .card')).toHaveClass(/paused/);
    await expect(page.locator('.capture')).toHaveValue('qui');
    await expect(page.locator('app-typing-text .exercise')).toHaveText('quiet river');
    await page.locator('.capture').focus();
    await page.keyboard.type('e');
    await expect(page.locator('.capture')).toHaveValue('quie');
    expect((await history(page)).total).toBe(0);
  });
  test('simultaneous fresh tabs share one guest and keep both results', async ({
    page,
    context,
  }) => {
    const peer = await context.newPage();
    await peer.emulateMedia({ reducedMotion: 'reduce' });
    const guestResponse = (target: Page) =>
      target.waitForResponse((response) => new URL(response.url()).pathname === '/api/guest');
    const firstGuest = guestResponse(page);
    const secondGuest = guestResponse(peer);
    await Promise.all([page.goto('/en/practice/'), peer.goto('/en/practice/')]);
    const firstProfile = await (await firstGuest).json();
    const secondProfile = await (await secondGuest).json();
    expect(firstProfile.id).toBe(secondProfile.id);
    const completedAttempts = new Set<string>();
    for (const target of [page, peer]) {
      await useCustomText(target, 'river');
      // Either tab can flush the shared outbox; ignore duplicate acknowledgements.
      const finished = context.waitForEvent(
        'response',
        (response) =>
          /\/api\/attempts\/[^/]+\/finish$/.test(response.url()) &&
          !completedAttempts.has(response.url()),
      );
      await target.keyboard.type('river', { delay: 40 });
      const response = await finished;
      expect(response.status()).toBe(200);
      completedAttempts.add(response.url());
    }
    expect((await history(page)).total).toBe(2);
    expect((await history(peer)).total).toBe(2);
    await peer.close();
  });
  test('catalog markers follow real started and completed attempts', async ({ page }) => {
    await page.goto('/en/practice/');
    const exercise = page.locator('app-typing-text .exercise');
    await expect(exercise).toBeVisible();
    const text = await exercise.innerText();
    const started = page.waitForResponse((response) =>
      /\/api\/attempts\/[^/]+\/start$/.test(response.url()),
    );
    await page.locator('.capture').focus();
    await page.keyboard.insertText(text.slice(0, 1));
    expect((await started).status()).toBe(200);
    await page.locator('.text-settings-button').click();
    await expect(page.locator('.text-card.selected .catalog-progress')).toHaveAttribute(
      'data-status',
      'started',
    );
    await page.keyboard.press('Escape');
    const finished = page.waitForResponse((response) =>
      /\/api\/attempts\/[^/]+\/finish$/.test(response.url()),
    );
    await page.locator('.capture').focus();
    await page.keyboard.insertText(text.slice(1));
    const response = await finished;
    expect(response.status(), await response.text()).toBe(200);
    await expect(page.locator('app-results-dialog dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.locator('.text-settings-button').click();
    await expect(page.locator('.text-card.selected .catalog-progress')).toHaveAttribute(
      'data-status',
      'completed',
    );
  });
});
