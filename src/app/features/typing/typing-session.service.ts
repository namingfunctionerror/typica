import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { TextSourceService } from './data/text-source.service';
import { backspace, createSession, restartSession, typeText } from './domain/typing-session';
import { getMetrics } from './domain/typing-metrics';

@Injectable()
export class TypingSessionService {
  private readonly source = inject(TextSourceService);
  private readonly state = signal(createSession(this.source.getDefaultText()));
  private readonly now = signal(0);
  private timer: ReturnType<typeof setInterval> | undefined;
  readonly session = this.state.asReadonly();
  readonly metrics = computed(() => getMetrics(this.state(), this.now()));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopClock());
  }

  type(value: string): void {
    const now = performance.now();
    this.now.set(now);
    this.state.update((session) => typeText(session, value, now));
    if (this.state().status === 'running' && this.timer === undefined) {
      this.timer = setInterval(() => this.now.set(performance.now()), 100);
    } else if (this.state().status === 'finished') this.stopClock();
  }

  erase(): void {
    this.now.set(performance.now());
    this.state.update(backspace);
  }

  restart(): void {
    this.stopClock();
    this.state.update(restartSession);
    this.now.set(0);
  }

  useText(text: string): void {
    this.stopClock();
    this.state.set(createSession(text));
    this.now.set(0);
  }

  private stopClock(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
