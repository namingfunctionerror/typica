import { DOCUMENT, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from './auth.service';
import { HistoryService } from '../history/history.service';
import { AppSettingsStore } from '../../state/app-settings.store';
import { RouteService } from '../../routing/route.service';
import type { Language } from '../../i18n/languages';

function setup() {
  const prepare = vi.fn(async () => {}),
    assign = vi.fn();
  const language = signal<Language>('en');
  TestBed.configureTestingModule({
    providers: [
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
  return { service: TestBed.inject(AuthService), prepare, assign, language };
}
afterEach(() => {
  TestBed.resetTestingModule();
  localStorage.clear();
  vi.unstubAllGlobals();
});
describe('AuthService account boundaries', () => {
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
              username: 'user',
              emailVerified: true,
              hasPassword: true,
            },
            profileId: 'account-profile',
            providers: [],
          }),
        ),
    );
    vi.stubGlobal('fetch', fetcher);
    const { service, prepare, assign } = setup();
    await service.submit('login', { identifier: 'user@example.test', password: 'long passphrase' });
    expect(prepare).toHaveBeenCalledOnce();
    expect(localStorage.getItem('typica.history-owner.v1')).toBe('account-profile');
    expect(assign).toHaveBeenCalledWith('/en/test/');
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
                username: 'pending',
                displayName: 'Pending',
                emailVerified: false,
                hasPassword: true,
              },
              profileId: 'guest-profile',
              providers: [],
            }),
          ),
      ),
    );
    const { service, assign } = setup();
    localStorage.setItem('typica.history-owner.v1', 'guest-profile');
    await service.submit('register', {
      email: 'pending@example.test',
      username: 'pending',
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
          username: 'pending',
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
                username: 'pending',
                displayName: 'Pending',
                emailVerified: false,
                hasPassword: true,
              },
              profileId: 'guest-profile',
              providers: [],
              verificationDeliveryFailed: true,
            }),
          ),
      ),
    );
    const { service, assign, language } = setup();
    await service.submit('register', {
      email: 'pending@example.test',
      username: 'pending',
      displayName: 'Pending',
      password: 'long-password1!',
    });
    expect(service.user()?.id).toBe('pending');
    expect(assign).not.toHaveBeenCalled();
    expect(service.error()).toContain('account is saved');
    language.set('ru');
    expect(service.error()).toContain('Аккаунт сохранён');
  });
});
