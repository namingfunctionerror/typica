import { DOCUMENT, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { HistoryService } from '../history/history.service';
import { AppSettingsStore } from '../../state/app-settings.store';
import { RouteService } from '../../routing/route.service';
import type { Language } from '../../i18n/languages';
import { ToastService } from '../../shared/toast/toast.service';
import { SignInFeedbackService } from './sign-in-feedback.service';

function setup() {
  const prepare = vi.fn(async () => {}),
    assign = vi.fn();
  const language = signal<Language>('en');
  const showToast = vi.fn();
  const feedback = { prepareReload: vi.fn(), restore: vi.fn(), show: vi.fn() };
  TestBed.configureTestingModule({
    providers: [
      { provide: ToastService, useValue: { show: showToast } },
      { provide: SignInFeedbackService, useValue: feedback },
      {
        provide: HistoryService,
        useValue: { prepareForIdentityChange: prepare, pendingCount: () => 1 },
      },
      {
        provide: RouteService,
        useValue: { path: (page: string) => `/en/${page}/`, returnPath: () => '/en/test/' },
      },
      { provide: AppSettingsStore, useValue: { language } },
      { provide: DOCUMENT, useValue: { defaultView: { location: { assign }, localStorage } } },
    ],
  });
  return { service: TestBed.inject(AuthService), prepare, assign, language, showToast, feedback };
}
afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
  vi.unstubAllGlobals();
});
describe('AuthService account boundaries', () => {
  it('announces revoking other sessions with a localized top toast', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    const { service, language, showToast } = setup();
    language.set('ru');
    await service.revokeOtherSessions();
    expect(showToast).toHaveBeenCalledWith('Другие сеансы завершены.', { position: 'top' });
    expect(service.notice()).toBeNull();
  });

  it('never shows a successful session-revocation toast when the request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 503 })),
    );
    const { service, showToast } = setup();
    await service.revokeOtherSessions();
    expect(showToast).not.toHaveBeenCalled();
    expect(service.error()).toBeTruthy();
  });

  it('shares one session request between navigation and account initialization', async () => {
    let resolveSession!: (value: Response) => void;
    const fetcher = vi.fn(() => new Promise<Response>((resolve) => (resolveSession = resolve)));
    vi.stubGlobal('fetch', fetcher);
    const { service, feedback } = setup();
    expect(service.accountsEnabled()).toBeNull();
    const first = service.initialize();
    const second = service.initialize();
    expect(first).toBe(second);
    expect(fetcher).toHaveBeenCalledOnce();
    expect(service.accountsEnabled()).toBeNull();
    resolveSession(
      new Response(JSON.stringify({ accountsEnabled: true, user: null, providers: [] })),
    );
    await Promise.all([first, second]);
    expect(service.accountsEnabled()).toBe(true);
    await service.initialize();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(feedback.restore).toHaveBeenCalledOnce();
    expect(feedback.restore).toHaveBeenCalledWith(false);
  });

  it('restores reload feedback only after confirming a signed-in session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              accountsEnabled: true,
              user: { id: 'reader', displayName: 'Reader', emailVerified: true },
              providers: [],
            }),
          ),
      ),
    );
    const { service, feedback } = setup();
    await service.initialize();
    expect(feedback.restore).toHaveBeenCalledWith(true);
  });

  it('keeps accounts unavailable when the session request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 503 })),
    );
    const { service, prepare, feedback } = setup();
    await service.initialize();
    expect(service.accountsEnabled()).toBe(false);
    expect(service.loading()).toBe(false);
    await service.submit('login', { identifier: 'reader', password: 'password' });
    expect(prepare).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
    expect(feedback.restore).toHaveBeenCalledWith(false);
    expect(feedback.prepareReload).not.toHaveBeenCalled();
  });

  it('announces a pending-account login in place without preparing a reload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              accountsEnabled: true,
              user: { id: 'pending', displayName: 'Pending', emailVerified: false },
              providers: [],
            }),
          ),
      ),
    );
    const { service, feedback, assign } = setup();
    await service.submit('login', { identifier: 'pending@example.test', password: 'password' });
    expect(feedback.show).toHaveBeenCalledOnce();
    expect(feedback.prepareReload).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it('never prepares or shows success feedback after a failed login', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 401 })),
    );
    const { service, feedback, assign } = setup();
    await service.submit('login', { identifier: 'reader@example.test', password: 'incorrect' });
    expect(feedback.show).not.toHaveBeenCalled();
    expect(feedback.prepareReload).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
  });

  it('allows a later initialization to recover from a failed capability request', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response('{}', { status: 503 }))
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ accountsEnabled: true, user: null, providers: [] })),
        ),
    );
    const { service } = setup();
    await service.initialize();
    expect(service.accountsEnabled()).toBe(false);
    await service.initialize();
    expect(service.accountsEnabled()).toBe(true);
    expect(service.error()).toBeNull();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('uses an explicitly disabled session without making an auth mutation', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(JSON.stringify({ accountsEnabled: false, user: null, providers: [] })),
      ),
    );
    const { service, prepare } = setup();
    await service.initialize();
    expect(service.accountsEnabled()).toBe(false);
    expect(
      await service.submit('register', {
        email: 'reader@example.test',
        displayName: 'Reader',
        password: 'password',
      }),
    ).toBe(false);
    expect(prepare).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('revokes sign-in even when failed practice records remain pending', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 204 })),
    );
    const { service, prepare, assign } = setup();
    prepare.mockRejectedValue(new Error('Pending writes'));
    localStorage.setItem('typica.history-owner.v1', 'old-account');
    await service.logout();
    expect(prepare).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(localStorage.getItem('typica.history-owner.v1')).toBeNull();
    expect(assign).toHaveBeenCalledWith('/en/account/');
  });
  it('saves guest practice before password sign-in and reloads with the new owner', async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            user: {
              id: 'user',
              email: 'user@example.test',
              displayName: 'User',
              emailVerified: true,
              hasPassword: true,
            },
            profileId: 'account-profile',
            providers: [],
            accountsEnabled: true,
          }),
        ),
    );
    vi.stubGlobal('fetch', fetcher);
    const { service, prepare, assign, feedback } = setup();
    await service.submit('login', { identifier: 'user@example.test', password: 'long passphrase' });
    expect(prepare).toHaveBeenCalledOnce();
    expect(localStorage.getItem('typica.history-owner.v1')).toBe('account-profile');
    expect(assign).toHaveBeenCalledWith('/en/test/');
    expect(feedback.prepareReload).toHaveBeenCalledWith('/en/test/');
    expect(feedback.show).not.toHaveBeenCalled();
  });
  it('keeps the current session on logout failure and translates the error when language changes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 503 })),
    );
    const { service, assign, language } = setup();
    await service.logout();
    expect(assign).not.toHaveBeenCalled();
    const english = service.error();
    language.set('ru');
    expect(service.error()).toBeTruthy();
    expect(service.error()).not.toBe(english);
  });
  it('keeps pending accounts on the guest profile without redirecting or losing the action link', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              user: {
                id: 'pending',
                email: 'pending@example.test',
                displayName: 'Pending',
                emailVerified: false,
                hasPassword: true,
              },
              profileId: 'guest-profile',
              providers: [],
              accountsEnabled: true,
            }),
          ),
      ),
    );
    const { service, assign } = setup();
    localStorage.setItem('typica.history-owner.v1', 'guest-profile');
    await service.submit('register', {
      email: 'pending@example.test',
      displayName: 'Pending',
      password: 'long-password1!',
    });
    expect(service.user()?.emailVerified).toBe(false);
    expect(assign).not.toHaveBeenCalled();
    expect(localStorage.getItem('typica.history-owner.v1')).toBe('guest-profile');
    expect(fetch).toHaveBeenCalledWith(
      '/api/auth/register',
      expect.objectContaining({
        body: JSON.stringify({
          email: 'pending@example.test',
          displayName: 'Pending',
          password: 'long-password1!',
          locale: 'en',
        }),
      }),
    );
  });
  it('shows the saved pending account when delivery fails and offers a localized retry', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({
              user: {
                id: 'pending',
                email: 'pending@example.test',
                displayName: 'Pending',
                emailVerified: false,
                hasPassword: true,
              },
              profileId: 'guest-profile',
              providers: [],
              accountsEnabled: true,
              verificationDeliveryFailed: true,
            }),
          ),
      ),
    );
    const { service, assign, language } = setup();
    await service.submit('register', {
      email: 'pending@example.test',
      displayName: 'Pending',
      password: 'long-password1!',
    });
    expect(service.user()?.id).toBe('pending');
    expect(assign).not.toHaveBeenCalled();
    expect(service.error()).toContain('account is saved');
    language.set('ru');
    expect(service.error()).toContain('Аккаунт сохранён');
  });

  it('requests a current-account reset without submitting an email or navigating', async () => {
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ status: 'sent' })));
    vi.stubGlobal('fetch', fetcher);
    const { service, assign, language } = setup();
    language.set('pt-PT');
    await service.requestCurrentReset();
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      '/api/auth/password/request-current',
      expect.objectContaining({ body: JSON.stringify({ locale: 'pt-pt' }) }),
    );
    expect(service.notice()).toBe(
      'Foi enviada uma ligação para o teu e-mail. Consulta a tua caixa de entrada.',
    );
    expect(assign).not.toHaveBeenCalled();
  });

  it('reports a localized delivery failure for current-account reset', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{}', { status: 503 })),
    );
    const { service, assign, language } = setup();
    await service.requestCurrentReset();
    expect(service.notice()).toBeNull();
    expect(service.error()).toContain('reset link');
    language.set('ru');
    expect(service.error()).toContain('ссылку для смены пароля');
    expect(assign).not.toHaveBeenCalled();
  });
});
