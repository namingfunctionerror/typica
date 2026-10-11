import { Component, signal, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Popover, PopoverPlacement } from './popover';

@Component({
  imports: [Popover],
  template: `
    <button #trigger (click)="popover.toggle()" [attr.aria-expanded]="popover.isOpen()">
      Language
    </button>
    <app-popover #popover [anchor]="trigger" [placement]="placement()" label="Language">
      <button>English</button>
      <button data-popover-autofocus>Русский</button>
    </app-popover>
    <button class="outside">Outside</button>
  `,
})
class TestHost {
  readonly placement = signal<PopoverPlacement>('right');
  readonly popover = viewChild.required(Popover);
}

const rect = (left: number, top: number, width: number, height: number): DOMRect => ({
  left,
  top,
  width,
  height,
  right: left + width,
  bottom: top + height,
  x: left,
  y: top,
  toJSON: () => ({}),
});

describe('Popover', () => {
  let fixture: ComponentFixture<TestHost>;
  let trigger: HTMLButtonElement;
  let panel: HTMLDivElement;
  let outside: HTMLButtonElement;
  let popover: Popover;

  beforeEach(() => {
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    trigger = fixture.nativeElement.querySelector('button');
    panel = fixture.nativeElement.querySelector('[popover]');
    outside = fixture.nativeElement.querySelector('.outside');
    popover = fixture.componentInstance.popover();
    Object.defineProperties(panel, {
      showPopover: {
        value: vi.fn(() => (panel.style.display = 'block')),
        configurable: true,
      },
      hidePopover: {
        value: vi.fn(() => (panel.style.display = 'none')),
        configurable: true,
      },
    });
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(800);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(600);
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(350, 270, 40, 40));
    vi.spyOn(panel, 'getBoundingClientRect').mockReturnValue(rect(0, 0, 160, 100));
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('projects interactive content into the top layer and focuses the selected item', () => {
    const opened = vi.fn();
    const closed = vi.fn();
    popover.opened.subscribe(opened);
    popover.closed.subscribe(closed);
    trigger.click();
    fixture.detectChanges();
    expect(popover.isOpen()).toBe(true);
    expect(panel.showPopover).toHaveBeenCalledOnce();
    expect(panel.getAttribute('role')).toBe('dialog');
    expect(panel.getAttribute('aria-label')).toBe('Language');
    expect(panel.textContent).toContain('English');
    expect(document.activeElement?.textContent).toBe('Русский');
    expect(opened).toHaveBeenCalledOnce();
    popover.close();
    expect(panel.hidePopover).toHaveBeenCalledOnce();
    expect(closed).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(trigger);
  });

  it('consumes Escape, dismisses the popup and returns focus to the trigger', () => {
    popover.open();
    const keydown = vi.fn();
    document.addEventListener('keydown', keydown);
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    panel.querySelector('button')?.dispatchEvent(event);
    document.removeEventListener('keydown', keydown);
    expect(event.defaultPrevented).toBe(true);
    expect(keydown).not.toHaveBeenCalled();
    expect(popover.isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('keeps inside interactions open and dismisses outside without stealing focus', () => {
    popover.open();
    panel.querySelector('button')?.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(popover.isOpen()).toBe(true);
    trigger.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(popover.isOpen()).toBe(true);
    outside.focus();
    expect(popover.isOpen()).toBe(false);
    expect(document.activeElement).toBe(outside);
    popover.open();
    outside.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(popover.isOpen()).toBe(false);
  });

  it('lets an open nested selector consume Escape before dismissing the outer popup', () => {
    popover.open();
    const child = document.createElement('div');
    child.setAttribute('popover', 'auto');
    panel.append(child);
    // jsdom does not implement the browser's top-layer popover state.
    const query = vi.spyOn(panel, 'querySelector').mockReturnValue(child);
    const first = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    child.dispatchEvent(first);
    expect(first.defaultPrevented).toBe(false);
    expect(popover.isOpen()).toBe(true);
    query.mockReturnValue(null);
    const second = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    child.dispatchEvent(second);
    expect(second.defaultPrevented).toBe(true);
    expect(popover.isOpen()).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it('synchronizes native dismissal and releases its document listeners', () => {
    const closed = vi.fn();
    popover.closed.subscribe(closed);
    popover.open();
    const event = new Event('toggle');
    Object.defineProperty(event, 'newState', { value: 'closed' });
    panel.dispatchEvent(event);
    expect(popover.isOpen()).toBe(false);
    expect(closed).toHaveBeenCalledOnce();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(false);
  });

  it.each([
    ['right', '400px', '240px'],
    ['left', '180px', '240px'],
    ['top', '290px', '160px'],
    ['bottom', '290px', '320px'],
  ] as const)('positions to the %s of its anchor', (side, left, top) => {
    fixture.componentInstance.placement.set(side);
    fixture.detectChanges();
    popover.open();
    expect(panel.dataset['placement']).toBe(side);
    expect(panel.style.left).toBe(left);
    expect(panel.style.top).toBe(top);
  });

  it('flips at the viewport edge, clamps vertically and keeps its arrow near the anchor', () => {
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(740, 8, 40, 40));
    popover.open();
    expect(panel.dataset['placement']).toBe('left');
    expect(panel.style.left).toBe('570px');
    expect(panel.style.top).toBe('8px');
    expect(panel.style.getPropertyValue('--arrow-y')).toBe('20px');
  });

  it('repositions on scroll and resize, then removes listeners when destroyed', () => {
    popover.open();
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(350, 350, 40, 40));
    document.dispatchEvent(new Event('scroll'));
    expect(panel.style.top).toBe('320px');
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue(rect(350, 200, 40, 40));
    window.dispatchEvent(new Event('resize'));
    expect(panel.style.top).toBe('170px');
    fixture.destroy();
    expect(panel.hidePopover).toHaveBeenCalledOnce();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(escape);
    expect(escape.defaultPrevented).toBe(false);
    window.dispatchEvent(new Event('resize'));
    expect(panel.style.top).toBe('170px');
  });
});
