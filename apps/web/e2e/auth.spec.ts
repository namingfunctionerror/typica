import { openCustomTextEditor } from './helpers/editor';
import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AuthSession, HistoryResponse, SavedAttempt } from '@typica/contracts';
import { accountCopy } from '../src/app/features/auth/account-copy';
import type { Language } from '../src/app/i18n/languages';

// These flows use the real local API and PostgreSQL, with a fresh cookie jar and
// fictitious account per test. No identity providers or API requests are mocked.
test.describe('accounts', { tag: '@real-api' }, () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await page.addInitScript(() => localStorage.setItem('typica.textLanguage', 'en'));
  });
  async function history(page: Page): Promise<HistoryResponse> {
    return page.evaluate(async () => {
      const response = await fetch('/api/history', { credentials: 'same-origin' });
      if (!response.ok) throw new Error(`History unavailable: ${response.status}`);
      return response.json();
    });
  }
  async function session(page: Page): Promise<AuthSession> {
    return page.evaluate(async () => (await fetch('/api/auth/session')).json());
  }
  async function practice(page: Page): Promise<SavedAttempt> {
    const text = 'gentle tide';
    await page.goto('/en/practice/');
    await expect(page.locator('app-typing-text .exercise')).toBeVisible();
    await openCustomTextEditor(page);
    await page.locator('#custom-text').fill(text);
    await page.locator('app-custom-text-dialog .apply').click();
    await expect(page.locator('app-custom-text-dialog dialog')).not.toBeVisible();
    await page.locator('.capture').focus();
    const finished = page.waitForResponse((response) =>
      /\/api\/attempts\/[^/]+\/finish$/.test(response.url()),
    );
    await page.keyboard.type(text, { delay: 45 });
    await expect(page.locator('app-results-dialog dialog')).toBeVisible();
    const response = await finished;
    expect(response.status(), await response.text()).toBe(200);
    const saved = (await response.json()) as SavedAttempt;
    await page.keyboard.press('Escape');
    return saved;
  }

  async function mailLink(email: string, action: 'verify' | 'reset'): Promise<string> {
    let url = '';
    await expect
      .poll(
        async () => {
          const directory = process.env['AUTH_MAIL_DIR'] ?? join(tmpdir(), 'typica-auth-mail');
          const files = await readdir(directory).catch(() => []);
          const messages = await Promise.all(
            files
              .filter((file) => file.endsWith('.json'))
              .map(async (file) => JSON.parse(await readFile(join(directory, file), 'utf8'))),
          );
          const message = messages
            .filter((value) => value.to === email && value.action === action)
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
          if (message) {
            const parsed = new URL(message.url);
            url = parsed.pathname + parsed.search + parsed.hash;
          }
          return Boolean(message);
        },
        { message: `Wait for local ${action} mail`, timeout: 10000 },
      )
      .toBe(true);
    return url;
  }
  async function register(page: Page, email: string, password: string) {
    await page
      .locator('.tabs')
      .getByRole('button', { name: 'Create account', exact: true })
      .click();
    await page.getByLabel('Display name', { exact: true }).fill('Test Typist');
    await page.getByLabel('Email', { exact: true }).fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    const response = page.waitForResponse((value) => value.url().endsWith('/api/auth/register'));
    await page.locator('#register-form button[type=submit]').click();
    expect((await response).status()).toBe(201);
    await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  }
  async function login(page: Page, identifier: string, password: string) {
    await page.getByLabel('Email or username', { exact: true }).fill(identifier);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await page.locator('#login-form button[type=submit]').click();
  }

  test('guest history is claimed only after confirmation; profile and session controls work', async ({
    page,
    context,
    browser,
  }, testInfo) => {
    const id = randomUUID().replaceAll('-', '');
    const email = `e2e-${id}@example.test`;
    const password = 'private-test-password1!';
    const saved = await practice(page);
    const guestProfile = (await session(page)).profileId;
    await page.locator('.account-button:visible').click();
    await register(page, email, password);
    const pending = await session(page);
    expect(pending.user?.emailVerified).toBe(false);
    expect(pending.profileId).toBe(guestProfile);
    expect((await context.cookies()).some((cookie) => cookie.name === 'typica_guest')).toBe(true);
    await expect(page.locator('#profile-email')).toHaveValue(email);
    await expect(page.locator('#profile-email')).toBeDisabled();
    await expect(
      page.locator('#profile-form input:not(:disabled), #profile-form button'),
    ).toHaveCount(0);
    await expect(page.getByText('A little practice, every day')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Continue practicing' })).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath('account-pending.png'),
      animations: 'disabled',
    });
    await page.getByRole('button', { name: 'Resend confirmation email' }).click();
    await expect(page.locator('app-account-page .notice')).toHaveText(
      accountCopy('en').notices.verificationSent,
    );
    let confirmations = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/auth/email/verify')) confirmations++;
    });
    await page.goto(await mailLink(email, 'verify'));
    await expect(page).toHaveURL(/\/en\/account\/$/);
    await expect(page.getByRole('button', { name: 'Confirm email', exact: true })).toBeVisible();
    expect(confirmations).toBe(0);
    expect((await session(page)).user?.emailVerified).toBe(false);
    // The profile form can appear in the old document before the same-URL reload.
    await Promise.all([
      page.waitForEvent('domcontentloaded'),
      page.getByRole('button', { name: 'Confirm email', exact: true }).click(),
    ]);
    await expect(page.locator('#profile-form')).toBeVisible();
    expect(confirmations).toBe(1);
    const account = await session(page);
    expect(account.user?.emailVerified).toBe(true);
    expect(account.profileId).not.toBe(guestProfile);
    expect((await history(page)).items.some((attempt) => attempt.id === saved.id)).toBe(true);
    expect(
      (await context.cookies()).find((cookie) => cookie.name === 'typica_session'),
    ).toMatchObject({ httpOnly: true, path: '/api', sameSite: 'Lax' });
    await page.getByLabel('Display name', { exact: true }).fill('Updated Typist');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.locator('app-account-page .notice')).toHaveText('Profile saved.');
    expect((await session(page)).user).toMatchObject({
      displayName: 'Updated Typist',
    });

    const other = await browser.newContext({
      baseURL: new URL(page.url()).origin,
      reducedMotion: 'reduce',
    });
    const second = await other.newPage();
    try {
      await second.goto('/en/account/');
      await login(second, email.toUpperCase(), password);
      await expect(second).toHaveURL(/\/en\/$/);
      expect((await session(second)).user?.id).toBe(account.user?.id);
      await page.getByRole('button', { name: 'Sign out other sessions' }).click();
      await expect(page.locator('app-toast-host .top .toast')).toContainText(
        'Other sessions have been signed out.',
      );
      expect((await session(second)).user).toBeNull();
      expect((await session(page)).user?.id).toBe(account.user?.id);
    } finally {
      await other.close();
    }
    await page.screenshot({
      path: testInfo.outputPath('account-verified.png'),
      animations: 'disabled',
    });
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page.locator('#login-form')).toBeVisible();
    expect((await session(page)).user).toBeNull();
    expect((await history(page)).total).toBe(0);
    expect(
      await page.evaluate(async (id) => (await fetch(`/api/attempts/${id}`)).status, saved.id),
    ).toBe(404);
    await login(page, email, 'incorrect password');
    await expect(page.getByRole('alert')).toHaveText(accountCopy('en').errors.credentials);
    await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
    await login(page, email, password);
    await expect(page).toHaveURL(/\/en\/practice\/$/);
    expect((await history(page)).total).toBe(1);
  });

  test('password recovery requires a deliberate new password and invalidates the used link', async ({
    page,
  }, testInfo) => {
    const id = randomUUID().replaceAll('-', '');
    const email = `reset-${id}@example.test`;
    const password = 'initial-password123!';
    const replacement = 'replacement-password123!';
    await page.goto('/en/account/');
    await register(page, email, password);
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(page.locator('#login-form')).toBeVisible();
    await page.getByRole('button', { name: 'Forgot password?' }).click();
    await expect(page.locator('#recovery-form')).toBeVisible();
    await page.getByLabel('Email or username', { exact: true }).fill(email);
    await page.getByRole('button', { name: 'Send reset link', exact: true }).click();
    await expect(page.locator('app-account-page .notice')).toHaveText(
      accountCopy('en').notices.resetRequested,
    );
    const link = await mailLink(email, 'reset');
    let resets = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/auth/password/reset')) resets++;
    });
    await page.goto(link);
    await expect(page).toHaveURL(/\/en\/account\/$/);
    await expect(page.locator('#reset-form')).toBeVisible();
    expect(resets).toBe(0);
    await page.getByLabel('New password', { exact: true }).fill('long-without-number!');
    await page.getByRole('button', { name: 'Save new password', exact: true }).click();
    expect(resets).toBe(0);
    await page.getByLabel('New password', { exact: true }).fill(replacement);
    await page.getByRole('button', { name: 'Save new password', exact: true }).click();
    await expect(page.locator('#login-form')).toBeVisible();
    await expect(page.locator('app-account-page .notice')).toHaveText(
      accountCopy('en').notices.resetDone,
    );
    expect((await session(page)).user).toBeNull();
    await login(page, email, password);
    await expect(page.getByRole('alert')).toHaveText(accountCopy('en').errors.credentials);
    await login(page, email, replacement);
    await expect(page).toHaveURL(/\/en\/$/);
    expect((await session(page)).user?.emailVerified).toBe(true);
    await page.goto(link);
    await page.getByLabel('New password', { exact: true }).fill('another-password123!');
    await page.getByRole('button', { name: 'Save new password', exact: true }).click();
    await expect(page.getByRole('alert')).toHaveText(accountCopy('en').errors.invalidLink);
    await page.screenshot({
      path: testInfo.outputPath('account-reset-used-link.png'),
      animations: 'disabled',
    });
  });

  test('profile password reset sends one link only after confirmation, without entering an email', async ({
    page,
  }, testInfo) => {
    const email = `profile-reset-${randomUUID()}@example.test`;
    await page.goto('/en/account/');
    await register(page, email, 'profile-reset-password1!');
    await page.goto(await mailLink(email, 'verify'));
    await Promise.all([
      page.waitForEvent('domcontentloaded'),
      page.getByRole('button', { name: 'Confirm email', exact: true }).click(),
    ]);
    await expect(page.locator('#profile-name')).toBeVisible();
    const dialog = page.locator('.password-reset-dialog');
    const trigger = page.getByRole('button', { name: 'Reset your password', exact: true });
    let requests = 0;
    page.on('request', (request) => {
      if (request.url().endsWith('/api/auth/password/request-current')) requests++;
    });
    await trigger.click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(email);
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
    await page.screenshot({
      path: testInfo.outputPath('profile-reset-confirmation.png'),
      animations: 'disabled',
    });
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).not.toBeVisible();
    await trigger.click();
    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
    await trigger.click();
    await page.mouse.click(8, 8);
    await expect(dialog).not.toBeVisible();
    expect(requests).toBe(0);
    const directory = process.env['AUTH_MAIL_DIR'] ?? join(tmpdir(), 'typica-auth-mail');
    const messages = await Promise.all(
      (await readdir(directory))
        .filter((file) => file.endsWith('.json'))
        .map(async (file) => JSON.parse(await readFile(join(directory, file), 'utf8'))),
    );
    expect(
      messages.filter((message) => message.to === email && message.action === 'reset'),
    ).toHaveLength(0);
    await trigger.click();
    const sent = page.waitForResponse((response) =>
      response.url().endsWith('/api/auth/password/request-current'),
    );
    await dialog.getByRole('button', { name: 'Send reset link', exact: true }).click();
    const response = await sent;
    expect(response.status()).toBe(200);
    expect(response.request().postDataJSON()).toEqual({ locale: 'en' });
    await expect(dialog).not.toBeVisible();
    await expect(page.locator('app-account-page .notice')).toHaveText(
      accountCopy('en').notices.currentResetRequested,
    );
    await expect(page).toHaveURL(/\/en\/account\/$/);
    await expect(page.locator('#recovery-form')).toHaveCount(0);
    expect(requests).toBe(1);
    expect(await mailLink(email, 'reset')).toContain('action=reset');
    expect((await session(page)).user?.email).toBe(email);
  });

  test('account copy follows all locales and registration has independent autofill fields', async ({
    page,
  }) => {
    const locales: { path: string; language: Language }[] = [
      { path: 'en', language: 'en' },
      { path: 'es', language: 'es' },
      { path: 'de', language: 'de' },
      { path: 'fr', language: 'fr' },
      { path: 'it', language: 'it' },
      { path: 'pt-br', language: 'pt' },
      { path: 'pt-pt', language: 'pt-PT' },
      { path: 'ru', language: 'ru' },
    ];
    for (const locale of locales) {
      const copy = accountCopy(locale.language);
      await page.goto(`/${locale.path}/account/`);
      await expect(page.getByRole('heading', { name: copy.loginTitle, exact: true })).toBeVisible();
      await expect(page.getByLabel(copy.identifier, { exact: true })).toBeVisible();
      await expect(page.getByLabel(copy.password, { exact: true })).toHaveAttribute(
        'autocomplete',
        'section-login current-password',
      );
      await expect(page.locator('.guest-link')).toContainText(copy.guest);
      await page.getByLabel(copy.identifier, { exact: true }).fill('saved_login');
      await page.getByLabel(copy.password, { exact: true }).fill('saved password');
      await page
        .locator('.tabs')
        .getByRole('button', { name: copy.createAccount, exact: true })
        .click();
      await expect(page.getByLabel(copy.name, { exact: true })).toHaveValue('');
      await expect(page.getByLabel(copy.email, { exact: true })).toHaveValue('');
      await expect(page.getByLabel(copy.password, { exact: true })).toHaveValue('');
      await expect(page.getByLabel(copy.password, { exact: true })).toHaveAttribute(
        'autocomplete',
        'section-register new-password',
      );
      await expect(page.locator('#register-password-help')).toHaveText(copy.passwordHelp);
    }
  });
});

test.describe('account availability', () => {
  const disabledSession: AuthSession = {
    accountsEnabled: false,
    user: null,
    profileId: null,
    providers: [],
  };

  test('keeps disabled account navigation visible and blocks every activation', async ({
    page,
    context,
  }) => {
    await page.route('**/api/auth/session', (route) => route.fulfill({ json: disabledSession }));
    await page.goto('/ru/');
    const account = page.locator('.account-button:visible');
    await expect(account).toBeVisible();
    await expect(account).toBeDisabled();
    await expect(account).not.toHaveAttribute('href');
    await expect(account).toHaveCSS('opacity', '0.35');
    for (const modifiers of [[], ['Control'], ['Meta'], ['Shift'], ['Alt']] as const) {
      await account.click({ force: true, modifiers: [...modifiers] });
    }
    await account.click({ force: true, button: 'middle' });
    await account.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/ru\/$/);
    expect(context.pages()).toHaveLength(1);
    await expect(page.locator('a.practice-action')).toHaveAttribute('href', '/ru/practice/');
  });

  test('does not show forms while loading and redirects a disabled direct account visit', async ({
    page,
  }) => {
    let release!: () => void;
    const pending = new Promise<void>((resolve) => (release = resolve));
    let sessions = 0;
    await page.route('**/api/auth/session', async (route) => {
      sessions++;
      await pending;
      await route.fulfill({ json: disabledSession });
    });
    await page.goto('/ru/account/');
    await expect(page.locator('.account-button:visible')).toBeDisabled();
    await expect(page.locator('app-account-page form')).toHaveCount(0);
    release();
    await expect(page).toHaveURL(/\/ru\/$/);
    await expect(page.locator('app-account-page')).toHaveCount(0);
    expect(sessions).toBe(1);
  });
});
