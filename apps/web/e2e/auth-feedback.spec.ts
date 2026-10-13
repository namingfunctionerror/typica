import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { accountCopy } from '../src/app/features/auth/account-copy';
import type { Language } from '../src/app/i18n/languages';

const password = 'private-feedback-test1!';

async function account(context: BrowserContext, origin: string, verified = true): Promise<string> {
  const email = `feedback-${randomUUID()}@example.test`;
  const headers = { Origin: origin };
  const created = await context.request.post('/api/auth/register', {
    headers,
    data: { email, displayName: 'Feedback Typist', password, locale: 'en' },
  });
  expect(created.status(), await created.text()).toBe(201);
  if (verified) {
    let token = '';
    await expect
      .poll(async () => {
        const directory = process.env['AUTH_MAIL_DIR'] ?? join(tmpdir(), 'typica-auth-mail');
        const files = await readdir(directory).catch(() => []);
        for (const file of files.filter((file) => file.endsWith('.json'))) {
          const mail = JSON.parse(await readFile(join(directory, file), 'utf8'));
          if (mail.to === email && mail.action === 'verify') {
            token = new URLSearchParams(new URL(mail.url).hash.slice(1)).get('token') ?? '';
            break;
          }
        }
        return token;
      })
      .not.toBe('');
    const confirmed = await context.request.post('/api/auth/email/verify', {
      headers,
      data: { token },
    });
    expect(confirmed.status(), await confirmed.text()).toBe(200);
  }
  const signedOut = await context.request.post('/api/auth/logout', { headers, data: {} });
  expect(signedOut.status(), await signedOut.text()).toBe(204);
  return email;
}

async function login(page: Page, email: string, language: Language, value = password) {
  const copy = accountCopy(language);
  await page.getByLabel(copy.identifier, { exact: true }).fill(email);
  await page.getByLabel(copy.password, { exact: true }).fill(value);
  await page.locator('#login-form button[type="submit"]').click();
}

// Capture the real CSS animation when the reloaded app confirms its session.
async function observeEntry(page: Page): Promise<void> {
  await page.addInitScript(() => {
    (window as unknown as { signInAnimations: string[] }).signInAnimations = [];
    new MutationObserver(() => {
      if (document.documentElement.dataset['signInTransition'] !== 'up') return;
      const names = document
        .getAnimations()
        .filter((animation) => animation instanceof CSSAnimation)
        .map((animation) => (animation as CSSAnimation).animationName);
      (window as unknown as { signInAnimations: string[] }).signInAnimations.push(...names);
    }).observe(document, {
      attributes: true,
      subtree: true,
      attributeFilter: ['data-sign-in-transition'],
    });
  });
}

test.describe('account toast feedback', { tag: '@real-api' }, () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('typica.cookie-notice.v1', '1'));
    await observeEntry(page);
  });

  test('announces a verified login once after the identity reload and enters the destination from above', async ({
    page,
    context,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const email = await account(context, baseURL!);
    await page.goto('/en/');
    await page.locator('.account-button:visible').click();
    await login(page, email, 'en');
    await expect(page).toHaveURL(/\/en\/$/);
    const toast = page.locator('app-toast-host .top .toast');
    await expect(toast).toContainText("You're signed in.");
    await expect
      .poll(() =>
        page.evaluate(() => (window as unknown as { signInAnimations: string[] }).signInAnimations),
      )
      .toContain('page-enter-above');
    expect(
      await page.evaluate(() => sessionStorage.getItem('typica.sign-in-feedback.v1')),
    ).toBeNull();
    await toast.getByRole('button', { name: 'Dismiss notification', exact: true }).click();
    await expect(toast).toHaveCount(0);
    await page.reload();
    await expect(page.locator('.home-page')).toBeVisible();
    await expect(page.locator('app-toast-host .toast')).toHaveCount(0);
  });

  test('keeps a Russian login static with reduced motion while showing a localized top notice', async ({
    page,
    context,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const email = await account(context, baseURL!);
    await page.goto('/ru/');
    await page.locator('.account-button:visible').click();
    await login(page, email, 'ru');
    await expect(page).toHaveURL(/\/ru\/$/);
    const toast = page.locator('app-toast-host .top .toast');
    await expect(toast).toContainText('Вы вошли в аккаунт.');
    await expect(
      toast.getByRole('button', { name: 'Закрыть уведомление', exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { signInAnimations: string[] }).signInAnimations,
      ),
    ).toEqual([]);
    await expect(page.locator('html')).not.toHaveAttribute('data-sign-in-transition');
    await expect(page.locator('html')).not.toHaveAttribute('data-sign-in-pending');
  });

  test('announces a pending-account login without leaving its verification view', async ({
    page,
    context,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const email = await account(context, baseURL!, false);
    await page.goto('/en/account/');
    await login(page, email, 'en');
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
    await expect(page).toHaveURL(/\/en\/account\/$/);
    await expect(page.locator('app-toast-host .top .toast')).toContainText("You're signed in.");
    expect(
      await page.evaluate(() => sessionStorage.getItem('typica.sign-in-feedback.v1')),
    ).toBeNull();
  });

  test('never shows success feedback or movement for a rejected login', async ({
    page,
    context,
    baseURL,
  }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const email = await account(context, baseURL!);
    await page.goto('/en/account/');
    await login(page, email, 'en', 'incorrect-password1!');
    await expect(page.locator('app-account-page [role="alert"]')).toHaveText(
      accountCopy('en').errors.credentials,
    );
    await expect(page.locator('app-toast-host .toast')).toHaveCount(0);
    expect(
      await page.evaluate(
        () => (window as unknown as { signInAnimations: string[] }).signInAnimations,
      ),
    ).toEqual([]);
    expect(
      await page.evaluate(() => sessionStorage.getItem('typica.sign-in-feedback.v1')),
    ).toBeNull();
  });
});
