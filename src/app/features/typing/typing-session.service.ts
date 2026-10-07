import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { TextSourceService } from './data/text-source.service';
import { backspace, createSession, restartSession, typeText } from './domain/typing-session';
import { getMetrics } from './domain/typing-metrics';

const SPEED_REFRESH_MS = 500;

@Injectable()
export class TypingSessionService {
  private readonly source = inject(TextSourceService);
  private readonly state = signal(createSession(this.source.getDefaultText()));
  private readonly now = signal(0);
  private readonly speed = signal(0);
  private lastSpeedUpdate = 0;
  private timer: ReturnType<typeof setInterval> | undefined;
  readonly session = this.state.asReadonly();
  readonly metrics = computed(() => getMetrics(this.state(), this.now()));
  readonly displayedSpeed = this.speed.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stopClock());
  }

  type(value: string): void {
    const now = performance.now();
    this.now.set(now);
    this.state.update((session) => typeText(session, value, now));
    if (this.state().status === 'running' && this.timer === undefined) {
      this.lastSpeedUpdate = now;
      this.timer = setInterval(() => {
        const now = performance.now();
        this.now.set(now);
        // Sample while typing continues; waiting for a pause would leave the speed stale.
        if (now - this.lastSpeedUpdate >= SPEED_REFRESH_MS) {
          this.speed.set(this.metrics().charactersPerMinute);
          this.lastSpeedUpdate = now;
        }
      }, 100);
    } else if (this.state().status === 'finished') {
      this.speed.set(this.metrics().charactersPerMinute);
      this.stopClock();
    }
  }

  erase(): void {
    this.now.set(performance.now());
    this.state.update(backspace);
  }

  restart(): void {
    this.stopClock();
    this.state.update(restartSession);
    this.now.set(0);
    this.speed.set(0);
  }

  useText(text: string): void {
    this.stopClock();
    this.state.set(createSession(text));
    this.now.set(0);
    this.speed.set(0);
  }

  private stopClock(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }
}
