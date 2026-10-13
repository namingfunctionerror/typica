import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from '../../state/app-settings.store';
import { ToastHost } from './toast-host';
import { ToastService } from './toast.service';

describe('ToastHost', () => {
  let fixture: ComponentFixture<ToastHost>;
  let service: ToastService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(AppSettingsStore).initialize();
    fixture = TestBed.createComponent(ToastHost);
    service = TestBed.inject(ToastService);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('updates persistent polite live regions at the selected position without taking focus', () => {
    const input = document.createElement('input');
    document.body.append(input);
    input.focus();
    expect(fixture.nativeElement.querySelectorAll('[role="status"]')).toHaveLength(2);
    service.show('Signed in.', { position: 'top', duration: 0 });
    service.show('Saved.', { position: 'bottom', duration: 0 });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.top').textContent).toContain('Signed in.');
    expect(fixture.nativeElement.querySelector('.bottom').textContent).toContain('Saved.');
    expect(document.activeElement).toBe(input);
    input.remove();
  });

  it('offers a localized dismissal control', () => {
    TestBed.inject(AppSettingsStore).setLanguage('ru');
    service.show('Сохранено.', { duration: 0 });
    fixture.detectChanges();
    const dismiss = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(dismiss.getAttribute('aria-label')).toBe('Закрыть уведомление');
    dismiss.click();
    expect(service.toasts()).toEqual([]);
  });

  it('keeps dismissal paused while keyboard focus remains inside a toast', () => {
    service.show('Saved.');
    fixture.detectChanges();
    const toast = fixture.nativeElement.querySelector('.toast') as HTMLElement;
    const dismiss = toast.querySelector('button')!;
    const pause = vi.spyOn(service, 'pause');
    const resume = vi.spyOn(service, 'resume');
    dismiss.focus();
    expect(pause).toHaveBeenCalled();
    toast.dispatchEvent(new MouseEvent('mouseleave'));
    expect(resume).not.toHaveBeenCalled();
    dismiss.blur();
    expect(resume).toHaveBeenCalledOnce();
  });
});
