import { DOCUMENT, Injectable, computed, inject, signal } from '@angular/core';
import type { AuthProvider, AuthSession, AuthUser } from '@typica/contracts';
import {
  ApiError,
  apiRequest,
  HISTORY_OWNER_KEY,
  HistoryService,
} from '../history/history.service';
import { AppSettingsStore } from '../../state/app-settings.store';
import { accountCopy, type AccountErrorKey, type AccountNoticeKey } from './account-copy';
import { RouteService } from '../../routing/route.service';
import { localeFor } from '../../routing/site-routes';
import { ToastService } from '../../shared/toast/toast.service';
import { SignInFeedbackService } from './sign-in-feedback.service';

type Credentials =
  | { identifier: string; password: string }
  | { email: string; displayName: string; password: string };
type Operation =
  | 'login'
  | 'register'
  | 'logout'
  | 'verify'
  | 'reset'
  | 'profile'
  | 'request'
  | 'resend'
  | 'currentReset';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly notifications = inject(ToastService);
  private readonly signInFeedback = inject(SignInFeedbackService);
  private readonly document = inject(DOCUMENT);
  private readonly history = inject(HistoryService);
  private readonly routes = inject(RouteService);
  private readonly settings = inject(AppSettingsStore);
  readonly user = signal<AuthUser | null>(null);
  readonly providers = signal<AuthProvider[]>([]);
  readonly accountsEnabled = signal<boolean | null>(null);
  readonly loading = signal(false);
  private initialization: Promise<void> | undefined;
  private readonly errorKey = signal<AccountErrorKey | null>(null);
  private readonly noticeKey = signal<AccountNoticeKey | null>(null);
  readonly error = computed(() => {
    const key = this.errorKey();
    return key ? accountCopy(this.settings.language()).errors[key] : null;
  });
  readonly notice = computed(() => {
    const key = this.noticeKey();
    return key ? accountCopy(this.settings.language()).notices[key] : null;
  });
  clearError(): void {
    this.errorKey.set(null);
    this.noticeKey.set(null);
  }
  showNotice(key: AccountNoticeKey): void {
    this.noticeKey.set(key);
  }

  initialize(): Promise<void> {
    return (this.initialization ??= this.loadSession());
  }
  private async loadSession(): Promise<void> {
    this.accountsEnabled.set(null);
    this.loading.set(true);
    this.errorKey.set(null);
    try {
      this.session(await apiRequest<AuthSession>('/auth/session'));
      this.signInFeedback.restore(!!this.user());
    } catch {
      this.signInFeedback.restore(false);
      this.initialization = undefined;
      this.accountsEnabled.set(false);
      this.errorKey.set('connection');
    } finally {
      this.loading.set(false);
    }
  }
  async submit(mode: 'login' | 'register', value: Credentials): Promise<boolean> {
    return this.run(async () => {
      await this.history.prepareForIdentityChange();
      const result = await this.post<AuthSession>(
        `/auth/${mode}`,
        mode === 'register' ? { ...value, locale: this.locale() } : value,
      );
      this.session(result);
      if (result.verificationDeliveryFailed) this.errorKey.set('emailDelivery');
      const signedIn = mode === 'login' && !!result.user;
      // Pending accounts keep their guest profile and the in-memory confirmation token.
      if (result.user?.emailVerified) {
        const destination = this.routes.returnPath();
        if (signedIn) this.signInFeedback.prepareReload(destination);
        this.changed(result.profileId, destination);
      } else if (signedIn) this.signInFeedback.show();
    }, mode);
  }
  async logout(): Promise<void> {
    await this.run(async () => {
      // Failed history sync must never trap sign-out.
      await this.post('/auth/logout');
      this.user.set(null);
      this.changed(null, this.routes.path('account'));
    }, 'logout');
  }
  async resendVerification(): Promise<void> {
    await this.run(async () => {
      await this.post('/auth/email/resend', { locale: this.locale() });
      this.noticeKey.set('verificationSent');
    }, 'resend');
  }
  async verifyEmail(token: string): Promise<void> {
    await this.run(async () => {
      await this.history.prepareForIdentityChange();
      const result = await this.post<AuthSession>('/auth/email/verify', { token });
      this.session(result);
      this.changed(result.profileId, this.routes.path('account'));
    }, 'verify');
  }
  async requestReset(identifier: string): Promise<void> {
    await this.run(async () => {
      await this.post('/auth/password/request', { identifier, locale: this.locale() });
      this.noticeKey.set('resetRequested');
    }, 'request');
  }
  async requestCurrentReset(): Promise<void> {
    await this.run(async () => {
      await this.post('/auth/password/request-current', { locale: this.locale() });
      this.noticeKey.set('currentResetRequested');
    }, 'currentReset');
  }
  async resetPassword(token: string, password: string): Promise<void> {
    await this.run(async () => {
      await this.post('/auth/password/reset', { token, password });
      // Refresh the cookie owner; resetting another account must not sign out this one.
      const session = await apiRequest<AuthSession>('/auth/session');
      this.session(session);
      this.changed(session.profileId, `${this.routes.path('account')}?reset=done`);
    }, 'reset');
  }
  async updateProfile(value: { displayName: string }): Promise<void> {
    await this.run(async () => {
      this.session(await this.post<AuthSession>('/auth/profile', value));
      this.noticeKey.set('profileSaved');
    }, 'profile');
  }
  async revokeOtherSessions(): Promise<void> {
    await this.run(async () => {
      await this.post('/auth/sessions/revoke');
      this.notifications.show(accountCopy(this.settings.language()).notices.sessionsRevoked, {
        position: 'top',
      });
    }, 'request');
  }
  async oauth(provider: AuthProvider): Promise<void> {
    await this.run(async () => {
      await this.history.prepareForIdentityChange();
      const { url } = await this.post<{ url: string }>(`/auth/${provider}/start`);
      this.document.defaultView?.location.assign(url);
    });
  }
  private locale(): string {
    return localeFor(this.settings.language()).prefix;
  }
  private post<T = unknown>(path: string, value: object = {}): Promise<T> {
    return apiRequest<T>(path, { method: 'POST', body: JSON.stringify(value) });
  }
  private session(session: AuthSession): void {
    this.accountsEnabled.set(session.accountsEnabled === true);
    this.user.set(session.user);
    this.providers.set(session.providers);
  }
  private changed(profileId: string | null, path: string): void {
    try {
      const storage = this.document.defaultView?.localStorage;
      if (profileId) storage?.setItem(HISTORY_OWNER_KEY, profileId);
      else storage?.removeItem(HISTORY_OWNER_KEY);
    } catch {
      /* Cookies remain authoritative when storage is unavailable. */
    }
    this.document.defaultView?.location.assign(path);
  }
  private async run(work: () => Promise<void>, mode?: Operation): Promise<boolean> {
    if (this.loading() || this.accountsEnabled() === false) return false;
    this.loading.set(true);
    this.clearError();
    try {
      await work();
      return true;
    } catch (error) {
      if (error instanceof ApiError) {
        let key: AccountErrorKey = 'update';
        if (error.status === 429) key = 'rateLimit';
        else if (mode === 'currentReset' && error.status >= 500) key = 'resetDelivery';
        else if (mode === 'resend' && error.status >= 500) key = 'emailDelivery';
        else if (mode === 'logout') key = 'signOut';
        else if (mode === 'verify' && [401, 403].includes(error.status)) key = 'wrongAccount';
        else if (['verify', 'reset'].includes(mode ?? '') && error.status === 400)
          key = 'invalidLink';
        else if (mode === 'profile' && error.status === 400) key = 'displayNamePolicy';
        else if (mode === 'login' && error.status === 401) key = 'credentials';
        else if (mode === 'register')
          key =
            error.status === 409
              ? 'accountConflict'
              : error.status === 400
                ? 'passwordPolicy'
                : 'connection';
        else if (mode === 'login' || !mode) key = 'signIn';
        this.errorKey.set(key);
      } else {
        this.errorKey.set(
          mode === 'logout' ? 'signOut' : this.history.pendingCount() ? 'syncing' : 'connection',
        );
      }
      return false;
    } finally {
      this.loading.set(false);
    }
  }
}
