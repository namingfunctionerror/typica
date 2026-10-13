import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import type { AuthUser } from '@typica/contracts';
import { captureAccountAction, takeAccountAction } from './account-token';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from '../../state/app-settings.store';
import { accountCopy } from './account-copy';
import { AccountPage } from './account-page';
import { AuthService } from './auth.service';
import { RouteService } from '../../routing/route.service';

const auth = {
  user: signal<AuthUser | null>(null),
  providers: signal([]),
  loading: signal(false),
  accountsEnabled: signal<boolean | null>(true),
  error: signal(null),
  notice: signal(null),
  showNotice: vi.fn(),
  initialize: vi.fn().mockResolvedValue(undefined),
  submit: vi.fn().mockResolvedValue(undefined),
  clearError: vi.fn(),
  verifyEmail: vi.fn(),
  updateProfile: vi.fn().mockResolvedValue(undefined),
  requestCurrentReset: vi.fn().mockResolvedValue(undefined),
  requestReset: vi.fn().mockResolvedValue(undefined),
};

describe('AccountPage', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    auth.user.set(null);
    auth.accountsEnabled.set(true);
    auth.loading.set(false);
    takeAccountAction();
    history.replaceState(null, '', '/en/account/');
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: AuthService, useValue: auth }],
    });
    TestBed.inject(AppSettingsStore).initialize();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('switches account copy with the interface language, including Portuguese variants', () => {
    const fixture = TestBed.createComponent(AccountPage);
    const settings = TestBed.inject(AppSettingsStore);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1').textContent.trim()).toBe('Welcome back');
    settings.setLanguage('pt');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[for="login-password"]').textContent.trim()).toBe(
      'Senha',
    );
    settings.setLanguage('pt-PT');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[for="login-password"]').textContent.trim()).toBe(
      'Palavra-passe',
    );
    settings.setLanguage('ru');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('h1').textContent.trim()).toBe('С возвращением');
    expect(fixture.nativeElement.querySelector('.guest-link').textContent).toContain(
      'Продолжить как гость',
    );
    fixture.destroy();
  });

  it('never renders account forms before availability is known', () => {
    auth.accountsEnabled.set(null);
    auth.loading.set(true);
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="status"]')).not.toBeNull();
    auth.accountsEnabled.set(true);
    auth.loading.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#login-form')).not.toBeNull();
    fixture.destroy();
  });

  it('replaces a disabled direct account visit with the localized home page', () => {
    history.replaceState(null, '', '/ru/account/');
    auth.accountsEnabled.set(false);
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    expect(location.pathname).toBe('/ru/');
    expect(TestBed.inject(RouteService).current()).toEqual({ language: 'ru', page: 'home' });
    expect(auth.submit).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('removes existing forms when accounts become unavailable', () => {
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('#login-form')).not.toBeNull();
    auth.accountsEnabled.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    expect(location.pathname).toBe('/en/');
    fixture.destroy();
  });

  it('uses native form validation and submits the entered credentials', () => {
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(auth.submit).not.toHaveBeenCalled();
    const enter = (selector: string, value: string) => {
      const input = form.querySelector(selector) as HTMLInputElement;
      input.value = value;
      // Autofill may not emit an input event; submission must read the DOM.
    };
    enter('#login-identifier', 'reader@example.com');
    enter('#login-password', 'my-private-password');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(auth.submit).toHaveBeenCalledWith('login', {
      identifier: 'reader@example.com',
      password: 'my-private-password',
    });
    expect(accountCopy('ru').errors.signOut).toContain('выйти');
    fixture.destroy();
  });
  it('separates autofill identities and enforces the new password requirements', () => {
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    (host.querySelector('#login-identifier') as HTMLInputElement).value = 'saved_login';
    (host.querySelector('#login-password') as HTMLInputElement).value = 'saved password';
    (host.querySelectorAll('.tabs button')[1] as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(host.querySelector('#login-form')).toBeNull();
    const form = host.querySelector('#register-form') as HTMLFormElement;
    const fill = (name: string, value: string) => {
      (form.elements.namedItem(name) as HTMLInputElement).value = value;
    };
    expect((form.elements.namedItem('email') as HTMLInputElement).value).toBe('');
    expect((form.elements.namedItem('password') as HTMLInputElement).value).toBe('');
    expect((form.elements.namedItem('password') as HTMLInputElement).autocomplete).toBe(
      'section-register new-password',
    );
    fill('displayName', 'Test Typist');
    fill('email', 'test@example.test');
    for (const password of [
      'short1!',
      'longwithoutnumber!',
      'longwithoutSymbol1',
      'long with space1',
    ]) {
      fill('password', password);
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      expect(auth.submit).not.toHaveBeenCalled();
    }
    fill('password', 'a long password1!');
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(auth.submit).toHaveBeenCalledWith('register', {
      displayName: 'Test Typist',
      email: 'test@example.test',
      password: 'a long password1!',
    });
    fixture.destroy();
  });
  it('requires an explicit confirmation click after opening an email link', () => {
    const token = 'a'.repeat(43);
    history.replaceState(null, '', `/en/account/?action=verify#token=${token}`);
    captureAccountAction(window);
    auth.user.set({
      id: '1',
      email: 'reader@example.test',
      displayName: 'Reader',
      emailVerified: false,
      hasPassword: true,
    });
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    expect(auth.verifyEmail).not.toHaveBeenCalled();
    expect(location.hash).toBe('');
    fixture.nativeElement.querySelector('.verification-card .primary').click();
    expect(auth.verifyEmail).toHaveBeenCalledWith(token);
    fixture.destroy();
  });

  it.each([false, true])(
    'shows the account email as a disabled Profile field (verified: %s)',
    (emailVerified) => {
      auth.user.set({
        id: '1',
        email: 'reader@example.test',
        displayName: 'Reader',
        emailVerified,
        hasPassword: true,
      });
      const fixture = TestBed.createComponent(AccountPage);
      fixture.detectChanges();
      const form = fixture.nativeElement.querySelector('#profile-form') as HTMLFormElement;
      const email = form.elements.namedItem('email') as HTMLInputElement;
      expect(email.value).toBe('reader@example.test');
      expect(email.disabled).toBe(true);
      expect(new FormData(form).has('email')).toBe(false);
      expect(fixture.nativeElement.querySelector('.email-status')).toBeNull();
      expect(form.querySelector('[type="submit"]') !== null).toBe(emailVerified);
      fixture.destroy();
    },
  );

  it('submits one display name and validates the 3–25 character range after trimming', () => {
    auth.user.set({
      id: '1',
      email: 'reader@example.test',
      displayName: 'Reader',
      emailVerified: true,
      hasPassword: true,
    });
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    const form = fixture.nativeElement.querySelector('#profile-form') as HTMLFormElement;
    const name = form.elements.namedItem('displayName') as HTMLInputElement;
    expect(form.elements.namedItem('username')).toBeNull();
    for (const value of [
      'ab',
      '  a  ',
      'a'.repeat(26),
      '🦊'.repeat(26),
      'bad\u0001name',
      'bad\u2028name',
    ]) {
      name.value = value;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      expect(auth.updateProfile).not.toHaveBeenCalled();
    }
    for (const value of ['abc', 'a'.repeat(25), '🦊'.repeat(25), '  Типист  ']) {
      name.value = value;
      form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      expect(auth.updateProfile).toHaveBeenLastCalledWith({ displayName: value.trim() });
    }
    fixture.destroy();
  });

  it('requires profile reset confirmation and treats Cancel, Escape and backdrop as cancellation', () => {
    auth.user.set({
      id: '1',
      email: 'reader@example.test',
      displayName: 'Reader',
      emailVerified: true,
      hasPassword: true,
    });
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const dialog = host.querySelector('dialog') as HTMLDialogElement;
    const trigger = host.querySelector('.text-button') as HTMLButtonElement;
    const cancel = dialog.querySelector('.secondary') as HTMLButtonElement;
    const confirm = dialog.querySelector('.primary') as HTMLButtonElement;
    Object.defineProperties(dialog, {
      showModal: { value: () => dialog.setAttribute('open', ''), configurable: true },
      close: { value: () => dialog.removeAttribute('open'), configurable: true },
    });
    const closed = () => dialog.dispatchEvent(new Event('close'));
    trigger.click();
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(cancel);
    expect(dialog.textContent).toContain('reader@example.test');
    expect(host.querySelector('#recovery-form')).toBeNull();
    expect(auth.requestCurrentReset).not.toHaveBeenCalled();
    cancel.click();
    closed();
    expect(dialog.open).toBe(false);
    expect(auth.requestCurrentReset).not.toHaveBeenCalled();
    trigger.click();
    const escape = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(escape);
    closed();
    expect(escape.defaultPrevented).toBe(true);
    expect(dialog.open).toBe(false);
    trigger.click();
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      right: 500,
      top: 100,
      bottom: 400,
    } as DOMRect);
    for (const type of ['pointerdown', 'pointerup', 'click']) {
      const event = new MouseEvent(type, { clientX: 10, clientY: 10, bubbles: true });
      Object.defineProperty(event, 'pointerId', { value: 1 });
      dialog.dispatchEvent(event);
    }
    closed();
    expect(dialog.open).toBe(false);
    expect(auth.requestCurrentReset).not.toHaveBeenCalled();
    trigger.click();
    confirm.click();
    confirm.click();
    expect(auth.requestCurrentReset).toHaveBeenCalledOnce();
    expect(auth.requestReset).not.toHaveBeenCalled();
    expect(host.querySelector('#profile-form')).not.toBeNull();
    fixture.destroy();
  });

  it('does not confirm a password reset after the current account changes', () => {
    auth.user.set({
      id: '1',
      email: 'reader@example.test',
      displayName: 'Reader',
      emailVerified: true,
      hasPassword: true,
    });
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const dialog = host.querySelector('dialog') as HTMLDialogElement;
    Object.defineProperties(dialog, {
      showModal: { value: () => dialog.setAttribute('open', ''), configurable: true },
      close: { value: () => dialog.removeAttribute('open'), configurable: true },
    });
    (host.querySelector('.text-button') as HTMLButtonElement).click();
    auth.user.set({ ...auth.user()!, id: '2', email: 'other@example.test' });
    fixture.detectChanges();
    (dialog.querySelector('.primary') as HTMLButtonElement).click();
    expect(auth.requestCurrentReset).not.toHaveBeenCalled();
    fixture.destroy();
  });

  it('preserves email-entry recovery for an unauthenticated visitor', () => {
    const fixture = TestBed.createComponent(AccountPage);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    (host.querySelector('.text-button') as HTMLButtonElement).click();
    fixture.detectChanges();
    const form = host.querySelector('#recovery-form') as HTMLFormElement;
    (form.elements.namedItem('identifier') as HTMLInputElement).value = 'reader@example.test';
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    expect(auth.requestReset).toHaveBeenCalledWith('reader@example.test');
    expect(auth.requestCurrentReset).not.toHaveBeenCalled();
    expect(host.querySelector('dialog')).toBeNull();
    fixture.destroy();
  });
});
