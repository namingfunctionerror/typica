import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import { AppSettingsStore } from '../../state/app-settings.store';

@Injectable({ providedIn: 'root' })
export class BrandMotionService {
  private readonly document = inject(DOCUMENT);
  private readonly settings = inject(AppSettingsStore);
  private readonly media = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private generation = 0;
  private readonly replayState = signal<{ id: number; startedAt: number } | null>(null);
  readonly replay = this.replayState.asReadonly();

  enabled(): boolean {
    return this.settings.pageTransitions() && !this.document.hidden && !this.media?.matches;
  }

  now(): number {
    return this.document.defaultView?.performance.now() ?? Date.now();
  }

  requestReplay(): void {
    if (!this.enabled()) return;
    // The new page resumes this same wave when navigation remounts its brand.
    this.replayState.set({ id: ++this.generation, startedAt: this.now() });
  }
}
