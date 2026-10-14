import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AuthService } from '../../features/auth/auth.service';
import { AppSettingsStore } from '../../state/app-settings.store';
import { RouteService } from '../../routing/route.service';
import { AppNavigation } from './app-navigation';

describe('Account navigation availability', () => {
  let fixture: ComponentFixture<AppNavigation>;
  const accountsEnabled = signal<boolean | null>(null);

  beforeEach(() => {
    history.replaceState(null, '', '/en/');
    localStorage.clear();
    accountsEnabled.set(null);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: AuthService, useValue: { accountsEnabled } },
      ],
    });
    TestBed.inject(AppSettingsStore).initialize();
    fixture = TestBed.createComponent(AppNavigation);
    fixture.componentRef.setInput('active', 'home');
    fixture.componentRef.setInput('language', 'en');
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
    localStorage.clear();
    sessionStorage.clear();
  });

  const account = () => fixture.nativeElement.querySelector('.account-button') as HTMLAnchorElement;

  it('keeps the divider independent of account state and has no sidebar language control', () => {
    const divider = fixture.nativeElement.querySelector('.rail-divider') as HTMLElement;
    expect(divider.parentElement).toBe(account().parentElement);
    expect(divider.nextElementSibling).toBe(account());
    expect(divider.getAttribute('aria-hidden')).toBe('true');
    expect(account().contains(divider)).toBe(false);
    expect(
      fixture.nativeElement.querySelector('.language-button, app-language-menu, app-popover'),
    ).toBeNull();
    fixture.componentRef.setInput('active', 'account');
    accountsEnabled.set(true);
    fixture.detectChanges();
    expect(account().classList.contains('active')).toBe(true);
    expect(divider.classList.contains('active')).toBe(false);
    expect(() => fixture.componentInstance.closeOverlays()).not.toThrow();
  });

  it.each([null, false])('keeps account visible but inert for capability %s', (enabled) => {
    accountsEnabled.set(enabled);
    fixture.detectChanges();
    const link = account();
    expect(link.querySelector('svg')).not.toBeNull();
    expect(link.getAttribute('href')).toBeNull();
    expect(link.getAttribute('aria-disabled')).toBe('true');
    expect(link.tabIndex).toBe(-1);
    for (const options of [
      {},
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { altKey: true },
    ]) {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, ...options });
      link.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    }
    const middle = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    link.dispatchEvent(middle);
    expect(middle.defaultPrevented).toBe(true);
    const enter = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' });
    link.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(true);
    const tab = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Tab' });
    link.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(false);
    expect(TestBed.inject(RouteService).current().page).toBe('home');
    expect(location.pathname).toBe('/en/');
  });

  it('restores ordinary and native modified navigation only when accounts are enabled', () => {
    accountsEnabled.set(true);
    fixture.detectChanges();
    const link = account();
    expect(link.getAttribute('href')).toBe('/en/account/');
    expect(link.getAttribute('aria-disabled')).toBeNull();
    expect(link.tabIndex).toBe(0);
    const modified = new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true });
    link.dispatchEvent(modified);
    expect(modified.defaultPrevented).toBe(false);
    const middle = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });
    link.dispatchEvent(middle);
    expect(middle.defaultPrevented).toBe(false);
    const enter = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: 'Enter' });
    link.dispatchEvent(enter);
    expect(enter.defaultPrevented).toBe(false);
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    link.dispatchEvent(click);
    expect(click.defaultPrevented).toBe(true);
    expect(TestBed.inject(RouteService).current().page).toBe('account');
  });
});
