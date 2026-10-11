import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DialogBackdrop } from './dialog-backdrop';

@Component({
  imports: [DialogBackdrop],
  template: `
    <dialog open [appDialogBackdrop]="enabled()" (backdropDismiss)="dismissed()">
      <textarea>Selectable text</textarea>
    </dialog>
  `,
})
class TestHost {
  readonly enabled = signal(true);
  readonly dismissed = vi.fn();
}

describe('DialogBackdrop', () => {
  let fixture: ComponentFixture<TestHost>;
  let dialog: HTMLDialogElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    dialog = fixture.nativeElement.querySelector('dialog');
    vi.spyOn(dialog, 'getBoundingClientRect').mockReturnValue({
      left: 100,
      right: 500,
      top: 100,
      bottom: 400,
    } as DOMRect);
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function pointer(type: string, x = 50, y = 50, target: HTMLElement = dialog, button = 0): void {
    const event = new MouseEvent(type, {
      clientX: x,
      clientY: y,
      button,
      bubbles: true,
    });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    target.dispatchEvent(event);
  }

  function click(x = 50, y = 50): void {
    pointer('pointerdown', x, y);
    pointer('pointerup', x, y);
    pointer('click', x, y);
  }

  it('dismisses once after a complete click on the backdrop', () => {
    pointer('pointerdown');
    pointer('pointerup');
    expect(fixture.componentInstance.dismissed).not.toHaveBeenCalled();
    pointer('click');
    pointer('click');
    expect(fixture.componentInstance.dismissed).toHaveBeenCalledOnce();
  });

  it('ignores dialog padding, child content, and selection drags into the backdrop', () => {
    click(120, 120);
    const field = dialog.querySelector('textarea')!;
    pointer('pointerdown', 120, 120, field);
    pointer('pointerup');
    pointer('click');
    pointer('pointerdown');
    pointer('pointerup', 120, 120, field);
    pointer('click');
    // A child can also render outside the dialog bounds, such as a popover.
    pointer('pointerdown', 50, 50, field);
    pointer('pointerup', 50, 50, field);
    pointer('click', 50, 50, field);
    expect(fixture.componentInstance.dismissed).not.toHaveBeenCalled();
  });

  it('supports disabling dismissal and never emits for a closed dialog', () => {
    fixture.componentInstance.enabled.set(false);
    fixture.detectChanges();
    click();
    expect(fixture.componentInstance.dismissed).not.toHaveBeenCalled();
    fixture.componentInstance.enabled.set(true);
    fixture.detectChanges();
    click();
    expect(fixture.componentInstance.dismissed).toHaveBeenCalledOnce();
    dialog.removeAttribute('open');
    click();
    expect(fixture.componentInstance.dismissed).toHaveBeenCalledOnce();
  });

  it.each(['pointercancel', 'close', 'keydown', 'blur'])(
    'discards an unfinished click after %s',
    (type) => {
      pointer('pointerdown');
      pointer('pointerup');
      (type === 'blur' ? window : dialog).dispatchEvent(new Event(type));
      pointer('click');
      expect(fixture.componentInstance.dismissed).not.toHaveBeenCalled();
    },
  );

  it('ignores secondary clicks and programmatic click activation', () => {
    pointer('pointerdown', 50, 50, dialog, 2);
    pointer('pointerup', 50, 50, dialog, 2);
    pointer('click', 50, 50, dialog, 2);
    dialog.click();
    expect(fixture.componentInstance.dismissed).not.toHaveBeenCalled();
  });
});
