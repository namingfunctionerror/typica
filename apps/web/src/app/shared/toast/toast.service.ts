import { DestroyRef, Injectable, inject, signal } from '@angular/core';

export type ToastPosition = 'top' | 'bottom';

export interface ToastOptions {
  position?: ToastPosition;
  /** Set to zero to keep the message until it is dismissed. */
  duration?: number;
}

export interface ToastMessage {
  readonly id: number;
  readonly message: string;
  readonly position: ToastPosition;
}

interface ToastTimer {
  remaining: number;
  started: number;
  timeout: ReturnType<typeof setTimeout> | null;
}

@Injectable({ providedIn: 'root' })
export class ToastService {
  private readonly messages = signal<readonly ToastMessage[]>([]);
  readonly toasts = this.messages.asReadonly();
  private readonly timers = new Map<number, ToastTimer>();
  private nextId = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const timer of this.timers.values()) {
        if (timer.timeout !== null) clearTimeout(timer.timeout);
      }
      this.timers.clear();
      this.messages.set([]);
    });
  }

  show(message: string, options: ToastOptions = {}): number {
    const id = ++this.nextId;
    this.messages.update((messages) => [
      ...messages,
      { id, message, position: options.position ?? 'bottom' },
    ]);
    const duration = options.duration ?? 6000;
    if (duration > 0 && Number.isFinite(duration)) {
      this.timers.set(id, { remaining: duration, started: 0, timeout: null });
      this.resume(id);
    }
    return id;
  }

  dismiss(id: number): void {
    const timer = this.timers.get(id);
    if (timer?.timeout != null) clearTimeout(timer.timeout);
    this.timers.delete(id);
    this.messages.update((messages) => messages.filter((message) => message.id !== id));
  }

  pause(id: number): void {
    const timer = this.timers.get(id);
    if (!timer || timer.timeout === null) return;
    clearTimeout(timer.timeout);
    timer.timeout = null;
    timer.remaining = Math.max(0, timer.remaining - (Date.now() - timer.started));
  }

  resume(id: number): void {
    const timer = this.timers.get(id);
    if (!timer || timer.timeout !== null) return;
    timer.started = Date.now();
    timer.timeout = setTimeout(() => this.dismiss(id), timer.remaining);
  }
}
