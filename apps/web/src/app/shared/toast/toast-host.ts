import { Component, DOCUMENT, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ToastService } from './toast.service';

@Component({
  selector: 'app-toast-host',
  imports: [TranslatePipe],
  templateUrl: './toast-host.html',
  styleUrl: './toast-host.scss',
})
export class ToastHost {
  protected readonly notifications = inject(ToastService);
  protected readonly positions = ['top', 'bottom'] as const;
  private readonly document = inject(DOCUMENT);

  protected resume(id: number, event: MouseEvent | FocusEvent): void {
    const target = event.currentTarget as HTMLElement;
    const focus =
      event.type === 'focusout' ? (event as FocusEvent).relatedTarget : this.document.activeElement;
    if (target.matches(':hover') || (focus instanceof Node && target.contains(focus))) return;
    this.notifications.resume(id);
  }
}
