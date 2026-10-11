import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from '../../../../state/app-settings.store';
import { MetricToggle } from '../../../../shared/metric-toggle/metric-toggle';
import { MetricDemo } from './metric-demo';

describe('MetricDemo', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const settings = TestBed.inject(AppSettingsStore);
    settings.initialize();
    TestBed.inject(TranslateService).setTranslation(
      settings.language(),
      { settings: { metricDemo: { text: 'type with care' } } },
      true,
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('updates units for the same static frame and shares clicks with the persisted settings', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const settings = TestBed.inject(AppSettingsStore);
    const fixture = TestBed.createComponent(MetricDemo);
    fixture.detectChanges();
    const speed = () =>
      Number(fixture.nativeElement.querySelector('[data-testid="demo-speed"]').textContent);
    const cpm = speed();
    const text = fixture.nativeElement.querySelector('.demo-text').textContent;
    fixture.debugElement
      .query(By.directive(MetricToggle))
      .componentInstance.toggled.emit(new MouseEvent('click'));
    fixture.detectChanges();
    expect(settings.speedUnit()).toBe('wpm');
    expect(speed()).toBe(Math.round(cpm / 5));
    expect(fixture.nativeElement.querySelector('.demo-text').textContent).toBe(text);
    expect(JSON.parse(localStorage.getItem('typica.settings')!).speedUnit).toBe('wpm');
    expect(vi.getTimerCount()).toBe(0);
    fixture.destroy();
  });

  it('updates count and percentage from the same grouped error example', () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const settings = TestBed.inject(AppSettingsStore);
    settings.setStopOnError(false);
    const fixture = TestBed.createComponent(MetricDemo);
    fixture.componentRef.setInput('kind', 'errors');
    fixture.detectChanges();
    const toggle = () =>
      fixture.debugElement.query(By.directive(MetricToggle)).componentInstance as MetricToggle;
    expect(toggle().text()).toBe('1');
    settings.setErrorDisplay('percentage');
    fixture.detectChanges();
    expect(toggle().text()).toBe('7.1%');
    settings.setMergeErrors(false);
    fixture.detectChanges();
    expect(toggle().text()).toBe('14.3%');
    fixture.destroy();
  });
});
