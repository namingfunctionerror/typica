import { DOCUMENT, Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { PageTransitionService } from '../../routing/page-transition.service';
import { RouteService } from '../../routing/route.service';
import { ToastService } from '../../shared/toast/toast.service';

const SIGN_IN_FEEDBACK_KEY = 'typica.sign-in-feedback.v1';
const MAX_AGE = 60_000;

@Injectable({ providedIn: 'root' })
export class SignInFeedbackService {
  private readonly document = inject(DOCUMENT);
  private readonly translate = inject(TranslateService);
  private readonly routes = inject(RouteService);
  private readonly transitions = inject(PageTransitionService);
  private readonly notifications = inject(ToastService);

  constructor() {
    if (this.hasValidMarker()) this.transitions.stageSignInEntry(this.routes.current().page);
  }

  prepareReload(path: string): void {
    try {
      this.document.defaultView?.sessionStorage.setItem(
        SIGN_IN_FEEDBACK_KEY,
        JSON.stringify({ createdAt: Date.now(), path }),
      );
    } catch {
      // Signing in and changing the history owner must still work without storage.
    }
  }

  restore(hasUser: boolean): void {
    const valid = this.hasValidMarker();
    try {
      const storage = this.document.defaultView?.sessionStorage;
      storage?.removeItem(SIGN_IN_FEEDBACK_KEY);
    } catch {
      // Reading the saved marker already validates optional storage availability.
    }
    if (valid && hasUser) this.show();
    else this.transitions.cancelSignInEntry();
  }

  private hasValidMarker(): boolean {
    try {
      const saved = this.document.defaultView?.sessionStorage.getItem(SIGN_IN_FEEDBACK_KEY);
      if (!saved) return false;
      const value: unknown = JSON.parse(saved);
      if (!value || typeof value !== 'object') return false;
      const marker = value as Record<string, unknown>;
      if (
        typeof marker['createdAt'] !== 'number' ||
        Date.now() - marker['createdAt'] < 0 ||
        Date.now() - marker['createdAt'] > MAX_AGE ||
        marker['path'] !== this.document.location.pathname
      )
        return false;
      return true;
    } catch {
      // Malformed or inaccessible tab storage cannot interrupt session initialization.
      return false;
    }
  }

  show(): void {
    this.notifications.show(this.translate.instant('toast.signedIn'), { position: 'top' });
    this.transitions.enterAfterSignIn(this.routes.current().page);
  }
}
