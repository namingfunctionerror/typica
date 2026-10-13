import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PageTransitionService } from '../../routing/page-transition.service';
import { RouteService } from '../../routing/route.service';
import { AppSettingsStore } from '../../state/app-settings.store';
import { ToastService } from '../../shared/toast/toast.service';
import { SignInFeedbackService } from './sign-in-feedback.service';

const markerKey = 'typica.sign-in-feedback.v1';

describe('SignInFeedbackService', () => {
  const show = vi.fn();
  const enter = vi.fn();
  const stage = vi.fn();
  const cancel = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.clearAllMocks();
    history.replaceState(null, '', '/en/');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: ToastService, useValue: { show } },
        { provide: RouteService, useValue: { current: () => ({ page: 'home' }) } },
        {
          provide: PageTransitionService,
          useValue: { enterAfterSignIn: enter, stageSignInEntry: stage, cancelSignInEntry: cancel },
        },
      ],
    });
    TestBed.inject(AppSettingsStore).initialize();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it.each([
    ['en', "You're signed in."],
    ['ru', 'Вы вошли в аккаунт.'],
    ['es', 'Has iniciado sesión.'],
    ['pt', 'Você entrou na sua conta.'],
    ['pt-PT', 'Iniciou sessão.'],
    ['it', 'Hai effettuato l’accesso.'],
    ['de', 'Du bist angemeldet.'],
    ['fr', 'Vous êtes connecté.'],
  ] as const)('shows the signed-in notice at the top in %s', (language, message) => {
    TestBed.inject(AppSettingsStore).setLanguage(language);
    TestBed.inject(SignInFeedbackService).show();
    expect(show).toHaveBeenCalledWith(message, { position: 'top' });
    expect(enter).toHaveBeenCalledWith('home');
  });

  it('restores one notice across the identity reload only after confirming the session', () => {
    sessionStorage.setItem(markerKey, JSON.stringify({ createdAt: Date.now(), path: '/en/' }));
    const service = TestBed.inject(SignInFeedbackService);
    expect(stage).toHaveBeenCalledWith('home');
    expect(show).not.toHaveBeenCalled();
    service.restore(true);
    expect(show).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem(markerKey)).toBeNull();
    service.restore(true);
    expect(show).toHaveBeenCalledOnce();
  });

  it('stores only a timestamp and destination path before a full identity reload', () => {
    TestBed.inject(SignInFeedbackService).prepareReload('/en/test/');
    expect(JSON.parse(sessionStorage.getItem(markerKey)!)).toEqual({
      createdAt: expect.any(Number),
      path: '/en/test/',
    });
    expect(show).not.toHaveBeenCalled();
  });

  it.each([
    '{broken',
    JSON.stringify({ createdAt: 0, path: '/en/' }),
    JSON.stringify({ createdAt: Date.now() + 3600000, path: '/en/' }),
    JSON.stringify({ createdAt: Date.now(), path: '/ru/' }),
    JSON.stringify({ createdAt: 'recent', path: '/en/' }),
  ])('ignores an invalid, stale or unrelated reload marker', (marker) => {
    sessionStorage.setItem(markerKey, marker);
    TestBed.inject(SignInFeedbackService).restore(true);
    expect(show).not.toHaveBeenCalled();
    expect(enter).not.toHaveBeenCalled();
    expect(stage).not.toHaveBeenCalled();
    expect(sessionStorage.getItem(markerKey)).toBeNull();
  });

  it('never announces success when session initialization finds no user', () => {
    sessionStorage.setItem(markerKey, JSON.stringify({ createdAt: Date.now(), path: '/en/' }));
    TestBed.inject(SignInFeedbackService).restore(false);
    expect(show).not.toHaveBeenCalled();
    expect(enter).not.toHaveBeenCalled();
    expect(cancel).toHaveBeenCalled();
    expect(sessionStorage.getItem(markerKey)).toBeNull();
  });

  it('does not interrupt sign-in when tab storage is blocked', () => {
    vi.spyOn(window, 'sessionStorage', 'get').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    const service = TestBed.inject(SignInFeedbackService);
    expect(() => service.prepareReload('/en/')).not.toThrow();
    expect(() => service.restore(true)).not.toThrow();
    expect(show).not.toHaveBeenCalled();
  });
});
