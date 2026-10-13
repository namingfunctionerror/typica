import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SITE_LOCALES } from '../../../routing/site-routes';
import { HomeHeading } from './home-heading';

describe('HomeHeading', () => {
  let fixture: ComponentFixture<HomeHeading>;
  let media: EventTarget & { matches: boolean };
  let mediaDescriptor: PropertyDescriptor | undefined;
  const heading = 'Typing practice, at your own pace';
  const typed = () =>
    [...fixture.nativeElement.querySelectorAll('.typed')].map((letter) => letter.textContent);
  const render = (name: string | null, localizedHeading = heading, userKey = 'user-1') => {
    fixture.componentRef.setInput('heading', localizedHeading);
    fixture.componentRef.setInput('name', name);
    fixture.componentRef.setInput('userKey', userKey);
    fixture.detectChanges();
  };
  const advance = (milliseconds: number) => {
    vi.advanceTimersByTime(milliseconds);
    fixture.detectChanges();
  };

  beforeEach(() => {
    vi.useFakeTimers();
    media = Object.assign(new EventTarget(), { matches: false });
    mediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', { value: () => media, configurable: true });
    fixture = TestBed.createComponent(HomeHeading);
  });

  afterEach(() => {
    fixture.destroy();
    if (mediaDescriptor) Object.defineProperty(window, 'matchMedia', mediaDescriptor);
    else Reflect.deleteProperty(window, 'matchMedia');
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('preserves the guest heading and schedules no animation', () => {
    render(null);
    expect(fixture.nativeElement.querySelector('h1').textContent.trim()).toBe(heading);
    expect(fixture.nativeElement.querySelector('h1').getAttribute('aria-label')).toBe(heading);
    expect(fixture.nativeElement.querySelector('.name')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('reveals whole Unicode graphemes slowly while keeping the accessible name complete', () => {
    const name = 'e\u0301👨‍👩‍👧‍👦B';
    render(name);
    expect(fixture.nativeElement.querySelector('h1').getAttribute('aria-label')).toBe(
      `${heading}, ${name}`,
    );
    expect(fixture.nativeElement.querySelectorAll('.character')).toHaveLength(3);
    expect(typed()).toEqual([]);
    advance(399);
    expect(typed()).toEqual([]);
    advance(1);
    expect(typed()).toEqual(['e\u0301']);
    advance(220);
    expect(typed()).toEqual(['e\u0301', '👨‍👩‍👧‍👦']);
    advance(220);
    expect(typed()).toEqual(['e\u0301', '👨‍👩‍👧‍👦', 'B']);
    expect(fixture.nativeElement.querySelector('.current')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('cancels old typing when the display name changes or the user signs out', () => {
    render('Ada');
    advance(400);
    expect(typed()).toEqual(['A']);
    render('Оля');
    expect(typed()).toEqual([]);
    expect(vi.getTimerCount()).toBe(1);
    advance(400);
    expect(typed()).toEqual(['О']);
    render(null);
    advance(2_000);
    expect(fixture.nativeElement.querySelector('.name')).toBeNull();
    expect(fixture.nativeElement.querySelector('h1').getAttribute('aria-label')).toBe(heading);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('starts a new greeting when the account identity or localized heading changes', () => {
    render('Ada');
    advance(840);
    expect(typed()).toEqual(['A', 'd', 'a']);
    render('Ada', heading, 'user-2');
    expect(typed()).toEqual([]);
    advance(400);
    expect(typed()).toEqual(['A']);
    render('Ada', 'Практика печати в своём темпе', 'user-2');
    expect(typed()).toEqual([]);
    expect(vi.getTimerCount()).toBe(1);
    expect(fixture.nativeElement.querySelector('h1').getAttribute('aria-label')).toBe(
      'Практика печати в своём темпе, Ada',
    );
  });

  it('shows the complete localized name immediately with reduced motion in all site locales', () => {
    media.matches = true;
    media.dispatchEvent(new Event('change'));
    for (const locale of SITE_LOCALES) {
      render('Ana', locale.pages.home.heading);
      expect(fixture.nativeElement.querySelector('h1').getAttribute('aria-label')).toBe(
        `${locale.pages.home.heading}, Ana`,
      );
      expect(typed()).toEqual(['A', 'n', 'a']);
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it('finishes typing and removes its timer as soon as reduced motion is enabled', () => {
    render('Ada');
    advance(400);
    media.matches = true;
    media.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(typed()).toEqual(['A', 'd', 'a']);
    expect(fixture.nativeElement.querySelector('.current')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('clears pending typing and its preference listener when the heading is destroyed', () => {
    const remove = vi.spyOn(media, 'removeEventListener');
    render('Ada');
    expect(vi.getTimerCount()).toBe(1);
    fixture.destroy();
    expect(vi.getTimerCount()).toBe(0);
    expect(remove).toHaveBeenCalledWith('change', expect.any(Function));
  });
});
