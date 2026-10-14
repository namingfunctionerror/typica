import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from '../../state/app-settings.store';
import { MetricToggle } from './metric-toggle';

describe('MetricToggle', () => {
  let fixture: ComponentFixture<MetricToggle>;
  let settings: InstanceType<typeof AppSettingsStore>;
  let animateDescriptor: PropertyDescriptor | undefined;
  let mediaDescriptor: PropertyDescriptor | undefined;
  let reduced: boolean;
  const mediaListeners = new Set<() => void>();
  const animate = vi.fn(() => ({ cancel: vi.fn(), finished: new Promise<void>(() => {}) }));

  beforeEach(() => {
    localStorage.clear();
    reduced = false;
    mediaListeners.clear();
    animate.mockClear();
    animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
    mediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true });
    Object.defineProperty(window, 'matchMedia', {
      value: () => ({
        get matches() {
          return reduced;
        },
        addEventListener: (_name: string, listener: () => void) => mediaListeners.add(listener),
        removeEventListener: (_name: string, listener: () => void) =>
          mediaListeners.delete(listener),
      }),
      configurable: true,
    });
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    settings = TestBed.inject(AppSettingsStore);
    settings.initialize();
    fixture = TestBed.createComponent(MetricToggle);
    fixture.componentRef.setInput('state', 'characters');
    fixture.componentRef.setInput('text', '0 / 13');
    fixture.componentRef.setInput('suffix', 'chars');
    fixture.componentRef.setInput('testId', 'progress');
    fixture.componentRef.setInput('label', 'Switch progress');
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    if (animateDescriptor)
      Object.defineProperty(HTMLElement.prototype, 'animate', animateDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    if (mediaDescriptor) Object.defineProperty(window, 'matchMedia', mediaDescriptor);
    else Reflect.deleteProperty(window, 'matchMedia');
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  function render(state: string, text: string, suffix = 'chars'): void {
    fixture.componentRef.setInput('state', state);
    fixture.componentRef.setInput('text', text);
    fixture.componentRef.setInput('suffix', suffix);
    fixture.detectChanges();
    fixture.detectChanges();
  }

  it('keeps one native button, forwards pointer/keyboard activation, and does not roll initial or numeric updates', () => {
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    const details: number[] = [];
    fixture.componentInstance.toggled.subscribe((event) => details.push(event.detail));
    button.dispatchEvent(new MouseEvent('click', { detail: 1 }));
    button.dispatchEvent(new MouseEvent('click', { detail: 0 }));
    render('characters', '2 / 13');
    expect(details).toEqual([1, 0]);
    expect(animate).not.toHaveBeenCalled();
    expect(fixture.nativeElement.querySelector('button')).toBe(button);
    expect(button.getAttribute('aria-label')).toBe('Switch progress');
    expect(fixture.nativeElement.querySelector('[data-testid=progress]').textContent).toBe(
      '2 / 13',
    );
  });

  it('pages the latest outgoing value down while exposing only the new metric to AT and queries', () => {
    render('characters', '2 / 13');
    render('words', '0 / 3', 'words');
    expect(animate).toHaveBeenCalledTimes(2);
    const outgoing = fixture.nativeElement.querySelector('.metric-leave') as HTMLElement;
    expect(outgoing.textContent).toContain('2 / 13');
    expect(outgoing.textContent).toContain('chars');
    expect(outgoing.getAttribute('aria-hidden')).toBe('true');
    expect(outgoing.inert).toBe(true);
    expect(fixture.nativeElement.querySelectorAll('[data-testid=progress]')).toHaveLength(1);
    const [incoming, departing] = animate.mock.calls as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ][];
    expect(incoming[0].map((frame) => frame['transform'])).toEqual([
      'translateY(-100%)',
      'translateY(0)',
    ]);
    expect(departing[0].map((frame) => frame['transform'])).toEqual([
      'translateY(0)',
      'translateY(100%)',
    ]);
  });

  it('cancels superseded animations and never accumulates outgoing labels after rapid changes', () => {
    render('words', '0 / 3', 'words');
    const first = animate.mock.results.map((result) => result.value);
    render('characters', '2 / 13');
    first.forEach((animation) => expect(animation.cancel).toHaveBeenCalledOnce());
    expect(fixture.nativeElement.querySelectorAll('.metric-leave')).toHaveLength(1);
    expect(fixture.nativeElement.querySelectorAll('[data-testid=progress]')).toHaveLength(1);
  });

  it('honors both motion opt-outs and cancels an active transition when reduced motion changes', () => {
    settings.setPageTransitions(false);
    render('words', '0 / 3', 'words');
    expect(animate).not.toHaveBeenCalled();
    settings.setPageTransitions(true);
    reduced = true;
    render('characters', '2 / 13');
    expect(animate).not.toHaveBeenCalled();
    reduced = false;
    render('words', '0 / 3', 'words');
    expect(animate).toHaveBeenCalledTimes(2);
    const active = animate.mock.results.map((result) => result.value);
    reduced = true;
    mediaListeners.forEach((listener) => listener());
    active.forEach((animation) => expect(animation.cancel).toHaveBeenCalledOnce());
    expect(fixture.nativeElement.querySelectorAll('.metric-leave')).toHaveLength(0);
  });
});
