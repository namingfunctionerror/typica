import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorDemo, errorDemoFrames } from './error-demo';

describe('ErrorDemo', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
  });

  it('renders a still explanatory sequence and schedules no animation for reduced motion', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ErrorDemo);
    fixture.componentRef.setInput('stopOnError', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.static-sequence').textContent).toContain('tyxxx');
    expect(fixture.nativeElement.querySelector('.demo-text')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    fixture.destroy();
  });

  it('stops at the first error or continues through a section before erasing and retyping it', () => {
    const stopped = errorDemoFrames(true);
    const continued = errorDemoFrames(false);
    expect(stopped.filter((frame) => frame.key === 'Backspace').map((frame) => frame.text)).toEqual(
      ['ty'],
    );
    expect(
      continued.filter((frame) => frame.key === 'Backspace').map((frame) => frame.text),
    ).toEqual(['tyxx', 'tyx', 'ty']);
    expect(stopped.at(-1)?.text).toBe('typica.');
    expect(continued.at(-1)?.text).toBe('typica.');
  });

  it('cancels the animation when inactive and destroys its pending timer', () => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(ErrorDemo);
    fixture.detectChanges();
    vi.advanceTimersByTime(700);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.demo-text .correct')?.textContent).toBe('t');
    fixture.componentRef.setInput('active', false);
    fixture.detectChanges();
    vi.advanceTimersByTime(5000);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.demo-text .correct').length).toBe(0);
    fixture.componentRef.setInput('active', true);
    fixture.detectChanges();
    fixture.destroy();
    // Flush Angular's queued render pass used by the positioned demo caret.
    vi.advanceTimersByTime(20);
    expect(vi.getTimerCount()).toBe(0);
  });
});
