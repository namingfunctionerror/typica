import {
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { AuthService } from './auth.service';
import { RouteService } from '../../routing/route.service';
import { AppSettingsStore } from '../../state/app-settings.store';
import { accountCopy } from './account-copy';
import { takeAccountAction } from './account-token';
import { DialogBackdrop } from '../../shared/dialog-backdrop/dialog-backdrop';

@Component({
  selector: 'app-account-page',
  imports: [DialogBackdrop],
  templateUrl: './account-page.html',
  styleUrl: './account-page.scss',
})
export class AccountPage {
  protected readonly auth = inject(AuthService);
  protected readonly routes = inject(RouteService);
  private readonly settings = inject(AppSettingsStore);
  private readonly document = inject(DOCUMENT);
  protected readonly copy = computed(() => accountCopy(this.settings.language()));
  protected readonly mode = signal<'login' | 'register' | 'forgot'>('login');
  protected readonly action = signal(takeAccountAction());
  protected readonly callbackError = new URLSearchParams(this.document.location.search).has(
    'error',
  );
  protected readonly passwordPattern = '(?=.*[0-9])(?=.*[^\\p{L}\\p{N}\\s]).{12,128}';
  private readonly resetDialog = viewChild<ElementRef<HTMLDialogElement>>('passwordResetDialog');
  private readonly resetCancel = viewChild<ElementRef<HTMLButtonElement>>('passwordResetCancel');
  private resetAccountId: string | null = null;

  constructor() {
    if (new URLSearchParams(this.document.location.search).get('reset') === 'done') {
      this.auth.showNotice('resetDone');
      const url = new URL(this.document.location.href);
      url.searchParams.delete('reset');
      this.document.defaultView?.history.replaceState(null, '', `${url.pathname}${url.search}`);
    }
    void this.auth.initialize();
    effect(() => {
      if (this.auth.accountsEnabled() === false && this.routes.current().page === 'account') {
        this.routes.navigate('home', this.routes.current().language, true);
      }
    });
  }
  protected switchMode(mode: 'login' | 'register' | 'forgot'): void {
    if (this.action()?.action === 'reset') this.action.set(null);
    this.mode.set(mode);
    this.auth.clearError();
  }
  protected submit(event: Event, form: HTMLFormElement, mode: 'login' | 'register'): void {
    const values = this.values(event, form);
    if (!values) return;
    const password = values.get('password') as string;
    const value =
      mode === 'login'
        ? { identifier: String(values.get('identifier')).trim(), password }
        : {
            email: String(values.get('email')).trim(),
            displayName: String(values.get('displayName')).trim(),
            password,
          };
    void this.auth.submit(mode, value).finally(() => this.clearPassword(form));
  }
  protected requestReset(event: Event, form: HTMLFormElement): void {
    const values = this.values(event, form);
    if (values) void this.auth.requestReset(String(values.get('identifier')).trim());
  }
  protected openPasswordReset(): void {
    const user = this.auth.user();
    const dialog = this.resetDialog()?.nativeElement;
    if (
      !user?.emailVerified ||
      !user.hasPassword ||
      this.auth.loading() ||
      !dialog ||
      this.resetAccountId
    )
      return;
    this.resetAccountId = user.id;
    dialog.showModal();
    this.resetCancel()?.nativeElement.focus();
  }
  protected closePasswordReset(confirmed = false): void {
    const dialog = this.resetDialog()?.nativeElement;
    if (!dialog?.open) return;
    const sameAccount = this.resetAccountId === this.auth.user()?.id;
    dialog.close();
    if (confirmed && sameAccount) void this.auth.requestCurrentReset();
  }
  protected cancelPasswordReset(event: Event): void {
    event.preventDefault();
    this.closePasswordReset();
  }
  protected passwordResetClosed(): void {
    this.resetAccountId = null;
  }
  protected resetPassword(event: Event, form: HTMLFormElement): void {
    const values = this.values(event, form);
    if (values && this.action()?.token) {
      void this.auth
        .resetPassword(this.action()!.token, String(values.get('password')))
        .finally(() => this.clearPassword(form));
    }
  }
  protected updateProfile(event: Event, form: HTMLFormElement): void {
    const values = this.values(event, form);
    if (values)
      void this.auth.updateProfile({
        displayName: String(values.get('displayName')).trim(),
      });
  }
  private values(event: Event, form: HTMLFormElement): FormData | null {
    event.preventDefault();
    const displayName = form.elements.namedItem('displayName');
    if (displayName instanceof HTMLInputElement) displayName.value = displayName.value.trim();
    if (this.auth.accountsEnabled() !== true || this.auth.loading() || !form.checkValidity()) {
      form.reportValidity();
      return null;
    }
    // Browser autofill can update DOM values without dispatching Angular input events.
    return new FormData(form);
  }
  private clearPassword(form: HTMLFormElement): void {
    const input = form.elements.namedItem('password');
    if (input instanceof HTMLInputElement) input.value = '';
  }
}
