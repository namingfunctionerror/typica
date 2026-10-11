import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TypingDemoLine } from './typing-demo-line';

function rectangle(left: number, top: number, width: number, height: number): DOMRect {
  return {
    left,
    top,
    width,
    height,
    x: left,
    y: top,
    right: left + width,
    bottom: top + height,
  } as DOMRect;
}

describe('TypingDemoLine caret', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockImplementation(function (
      this: HTMLElement,
    ) {
      const glyphs = Array.from(this.parentElement?.querySelectorAll('.demo-letter') ?? []);
      const index = glyphs.indexOf(this);
      return (index < 0 ? [] : [rectangle(index * 12, 3, 12, 24)]) as unknown as DOMRectList;
    });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('moves one persistent caret forward and backward between rendered glyphs', () => {
    const fixture = TestBed.createComponent(TypingDemoLine);
    fixture.componentRef.setInput('target', 'type with care');
    fixture.detectChanges();
    const caret = fixture.nativeElement.querySelector('.caret') as HTMLElement;
    expect(caret.style.transform).toBe('translate3d(0px, 3px, 0)');
    fixture.componentRef.setInput('text', 'typ');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.caret')).toBe(caret);
    expect(caret.style.transform).toBe('translate3d(36px, 3px, 0)');
    fixture.componentRef.setInput('text', 'ty');
    fixture.detectChanges();
    expect(caret.style.transform).toBe('translate3d(24px, 3px, 0)');
    fixture.destroy();
  });

  it('uses the selected caret geometry and highlights the correction point', () => {
    const fixture = TestBed.createComponent(TypingDemoLine);
    fixture.componentRef.setInput('target', 'typica.');
    fixture.componentRef.setInput('text', 'tyx');
    fixture.componentRef.setInput('caretStyle', 'underline');
    fixture.detectChanges();
    const caret = fixture.nativeElement.querySelector('.caret') as HTMLElement;
    expect(caret.classList.contains('correction')).toBe(true);
    expect(caret.style.transform).toBe('translate3d(24px, 25px, 0)');
    expect(caret.style.height).toBe('2px');
    fixture.componentRef.setInput('caretStyle', 'line');
    fixture.detectChanges();
    expect(caret.style.transform).toBe('translate3d(36px, 3px, 0)');
    expect(caret.style.width).toBe('2px');
    fixture.componentRef.setInput('caretStyle', 'block');
    fixture.componentRef.setInput('stopOnError', false);
    fixture.detectChanges();
    expect(caret.style.transform).toBe('translate3d(36px, 3px, 0)');
    expect(caret.style.height).toBe('24px');
    expect(caret.classList.contains('correction')).toBe(false);
    fixture.componentRef.setInput('showCaret', false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.caret')).toBeNull();
    fixture.destroy();
  });
});
