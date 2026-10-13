import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastService } from './toast.service';

describe('ToastService', () => {
  let service: ToastService;

  beforeEach(() => {
    vi.useFakeTimers();
    service = TestBed.inject(ToastService);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('defaults to a bottom message and dismisses it after six seconds', () => {
    service.show('Saved.');
    expect(service.toasts()[0]).toMatchObject({ message: 'Saved.', position: 'bottom' });
    vi.advanceTimersByTime(5999);
    expect(service.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(service.toasts()).toEqual([]);
  });

  it('supports independently dismissible messages at both positions and persistent messages', () => {
    const top = service.show('Other sessions have been signed out.', {
      position: 'top',
      duration: 1000,
    });
    const bottom = service.show('Please try again.', { duration: 0 });
    vi.advanceTimersByTime(1000);
    expect(service.toasts().map(({ id }) => id)).toEqual([bottom]);
    service.dismiss(top);
    service.dismiss(bottom);
    expect(service.toasts()).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('preserves the remaining reading time while hovered or focused', () => {
    const id = service.show('Saved.', { duration: 1000 });
    vi.advanceTimersByTime(600);
    service.pause(id);
    service.pause(id);
    vi.advanceTimersByTime(5000);
    expect(service.toasts()).toHaveLength(1);
    service.resume(id);
    service.resume(id);
    vi.advanceTimersByTime(399);
    expect(service.toasts()).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(service.toasts()).toEqual([]);
  });

  it('cancels all outstanding timers when its injector is destroyed', () => {
    service.show('First.');
    service.show('Second.');
    TestBed.resetTestingModule();
    expect(vi.getTimerCount()).toBe(0);
    expect(service.toasts()).toEqual([]);
  });
});
