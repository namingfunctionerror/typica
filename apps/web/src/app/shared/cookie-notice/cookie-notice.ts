import { Component, DOCUMENT, inject, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';

const STORAGE_KEY = 'typica.cookie-notice.v1';

@Component({
  selector: 'app-cookie-notice',
  imports: [TranslatePipe],
  templateUrl: './cookie-notice.html',
  styleUrl: './cookie-notice.scss',
})
export class CookieNotice {
  private readonly document = inject(DOCUMENT);
  protected readonly visible = signal(!this.wasDismissed());

  protected dismiss(): void {
    this.visible.set(false);
    try {
      this.document.defaultView?.localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // The notice can still close when browser storage is unavailable.
    }
  }

  private wasDismissed(): boolean {
    try {
      return this.document.defaultView?.localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  }
}
