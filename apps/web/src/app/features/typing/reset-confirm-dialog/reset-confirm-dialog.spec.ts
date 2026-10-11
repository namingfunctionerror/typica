import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResetConfirmDialog } from './reset-confirm-dialog';

describe('ResetConfirmDialog', () => {
  let fixture: ComponentFixture<ResetConfirmDialog>;
  let dialog: HTMLDialogElement;
  let confirm: HTMLButtonElement;
  let cancel: HTMLButtonElement;
  let resolved: ReturnType<typeof vi.fn<(confirmed: boolean) => void>>;
  let showModal: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    fixture = TestBed.createComponent(ResetConfirmDialog);
    fixture.detectChanges();
    dialog = fixture.nativeElement.querySelector('dialog');
    confirm = fixture.nativeElement.querySelector('.primary');
    cancel = fixture.nativeElement.querySelector('.secondary');
    showModal = vi.fn(() => dialog.setAttribute('open', ''));
    Object.defineProperties(dialog, {
      showModal: { value: showModal, configurable: true },
      // Native close removes the dialog immediately but queues its close event.
      close: { value: () => dialog.removeAttribute('open'), configurable: true },
    });
    resolved = vi.fn<(confirmed: boolean) => void>();
    fixture.componentInstance.resolved.subscribe(resolved);
  });

  afterEach(() => TestBed.resetTestingModule());

  function deliverClose(): void {
    dialog.dispatchEvent(new Event('close'));
  }

  it('focuses Cancel and resolves confirmation once, after the native close event', () => {
    fixture.componentInstance.open();
    fixture.componentInstance.open();
    expect(showModal).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(cancel);
    confirm.click();
    confirm.click();
    expect(dialog.open).toBe(false);
    expect(resolved).not.toHaveBeenCalled();
    deliverClose();
    deliverClose();
    expect(resolved).toHaveBeenCalledExactlyOnceWith(true);
  });

  it('treats Escape as cancellation and clears its decision before the next opening', () => {
    fixture.componentInstance.open();
    const escape = new Event('cancel', { cancelable: true });
    dialog.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(true);
    expect(resolved).not.toHaveBeenCalled();
    deliverClose();
    expect(resolved).toHaveBeenCalledExactlyOnceWith(false);
    fixture.componentInstance.open();
    confirm.click();
    deliverClose();
    expect(resolved.mock.calls).toEqual([[false], [true]]);
  });

  it('waits for a pending close before reopening and treats direct dismissal as cancellation', () => {
    fixture.componentInstance.open();
    cancel.click();
    fixture.componentInstance.open();
    expect(showModal).toHaveBeenCalledOnce();
    deliverClose();
    fixture.componentInstance.open();
    expect(showModal).toHaveBeenCalledTimes(2);
    dialog.close();
    deliverClose();
    expect(resolved.mock.calls).toEqual([[false], [false]]);
  });

  it('ignores backdrop clicks by default and supports explicit dismissal as cancellation', () => {
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      right: 500,
      top: 100,
      bottom: 400,
    } as DOMRect);
    const backdropClick = () => {
      for (const type of ['pointerdown', 'pointerup', 'click']) {
        const event = new MouseEvent(type, { clientX: 10, clientY: 10, bubbles: true });
        Object.defineProperty(event, 'pointerId', { value: 1 });
        dialog.dispatchEvent(event);
      }
    };
    fixture.componentInstance.open();
    backdropClick();
    expect(dialog.open).toBe(true);
    expect(resolved).not.toHaveBeenCalled();
    fixture.componentRef.setInput('closeOnBackdrop', true);
    fixture.detectChanges();
    backdropClick();
    expect(dialog.open).toBe(false);
    deliverClose();
    expect(resolved).toHaveBeenCalledExactlyOnceWith(false);
  });
});
