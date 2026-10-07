import { Injector, type DestroyableInjector } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextSourceService } from './data/text-source.service';
import { TypingSessionService } from './typing-session.service';

describe('TypingSessionService clock lifecycle', () => {
  let injector: DestroyableInjector;
  let service: TypingSessionService;
  let destroyed: boolean;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'performance'] });
    injector = Injector.create({
      providers: [
        TypingSessionService,
        { provide: TextSourceService, useValue: { getDefaultText: () => 'котик' } },
      ],
    });
    service = injector.get(TypingSessionService);
    destroyed = false;
  });

  afterEach(() => {
    if (!destroyed) injector.destroy();
    vi.useRealTimers();
  });

  it('waits for the first committed character before starting its clock', () => {
    vi.advanceTimersByTime(500);
    service.type('');

    expect(vi.getTimerCount()).toBe(0);
    expect(service.session().status).toBe('ready');
    expect(service.metrics().elapsedMs).toBe(0);

    service.type('а');
    expect(vi.getTimerCount()).toBe(1);
    expect(service.session()).toMatchObject({ startedAt: 500, errors: 1, status: 'running' });

    vi.advanceTimersByTime(1_200);
    expect(service.metrics()).toMatchObject({ elapsedMs: 1_200, errors: 1, typedCharacters: 1 });
  });

  it('keeps one interval and the original start time across additional input and corrections', () => {
    service.type('к');
    vi.advanceTimersByTime(300);
    service.type('о');
    vi.advanceTimersByTime(300);
    service.type('т');
    service.erase();

    expect(vi.getTimerCount()).toBe(1);
    expect(service.session().startedAt).toBe(0);

    vi.advanceTimersByTime(400);
    expect(service.metrics()).toMatchObject({
      elapsedMs: 1_000,
      typedCharacters: 2,
      charactersPerMinute: 120,
    });
  });

  it('refreshes displayed speed every 500 ms during continuous input and corrections', () => {
    service.type('к');
    vi.advanceTimersByTime(200);
    service.type('о');
    expect(service.metrics().charactersPerMinute).toBe(600);
    expect(service.displayedSpeed()).toBe(0);

    vi.advanceTimersByTime(200);
    service.type('т');
    vi.advanceTimersByTime(99);
    expect(service.displayedSpeed()).toBe(0);

    vi.advanceTimersByTime(1);
    expect(service.displayedSpeed()).toBe(360);

    service.erase();
    expect(service.metrics().charactersPerMinute).toBe(240);
    vi.advanceTimersByTime(499);
    expect(service.displayedSpeed()).toBe(360);

    vi.advanceTimersByTime(1);
    expect(service.displayedSpeed()).toBe(120);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('immediately displays the exact final speed between scheduled refreshes', () => {
    service.type('к');
    vi.advanceTimersByTime(500);
    expect(service.displayedSpeed()).toBe(120);

    vi.advanceTimersByTime(250);
    service.type('отик');
    expect(service.displayedSpeed()).toBe(400);
    expect(service.displayedSpeed()).toBe(service.metrics().charactersPerMinute);
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(2_000);
    expect(service.displayedSpeed()).toBe(400);
  });

  it.each(['restart', 'custom text'] as const)(
    '%s clears the active interval and session state',
    (action) => {
      service.type('к');
      vi.advanceTimersByTime(1_000);
      expect(service.displayedSpeed()).toBe(60);

      if (action === 'restart') service.restart();
      else service.useText('Новый\nтекст');

      expect(vi.getTimerCount()).toBe(0);
      expect(service.displayedSpeed()).toBe(0);
      expect(service.session()).toMatchObject({
        text: action === 'restart' ? 'котик' : 'Новый\nтекст',
        status: 'ready',
        input: [],
        errors: 0,
        startedAt: null,
        finishedAt: null,
      });

      vi.advanceTimersByTime(2_000);
      expect(service.displayedSpeed()).toBe(0);
      expect(service.metrics()).toMatchObject({
        elapsedMs: 0,
        typedCharacters: 0,
        correctCharacters: 0,
        errors: 0,
        charactersPerMinute: 0,
        progress: 0,
      });

      service.type(action === 'restart' ? 'к' : 'Н');
      expect(vi.getTimerCount()).toBe(1);
      expect(service.session().startedAt).toBe(3_000);
      vi.advanceTimersByTime(499);
      expect(service.displayedSpeed()).toBe(0);
      vi.advanceTimersByTime(1);
      expect(service.metrics().elapsedMs).toBe(500);
      expect(service.displayedSpeed()).toBe(120);
    },
  );

  it('stops its interval and freezes metrics when the exercise finishes', () => {
    service.type('к');
    vi.advanceTimersByTime(2_000);
    service.type('отик');

    expect(vi.getTimerCount()).toBe(0);
    expect(service.session().status).toBe('finished');
    const finishedMetrics = service.metrics();
    expect(finishedMetrics).toMatchObject({
      elapsedMs: 2_000,
      typedCharacters: 5,
      charactersPerMinute: 150,
      progress: 1,
    });

    vi.advanceTimersByTime(5_000);
    service.type('а');
    service.erase();
    expect(vi.getTimerCount()).toBe(0);
    expect(service.metrics()).toEqual(finishedMetrics);
  });

  it('releases the active interval when its injector is destroyed', () => {
    service.type('к');
    vi.advanceTimersByTime(500);
    const finalMetrics = service.metrics();

    injector.destroy();
    destroyed = true;
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(2_000);
    expect(service.metrics()).toEqual(finalMetrics);
  });
});
