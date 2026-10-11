import { afterEach, describe, expect, it } from 'vitest';
import { captureAccountAction, takeAccountAction } from './account-token';

const token = 'a'.repeat(43);
afterEach(() => {
  takeAccountAction();
  history.replaceState(null, '', '/');
});
describe('account action links', () => {
  it('removes secrets before bootstrap while keeping a one-time in-memory action', () => {
    history.replaceState(
      { marker: 1 },
      '',
      `/en/account/?action=verify&source=email#token=${token}`,
    );
    captureAccountAction(window);
    expect(location.pathname + location.search + location.hash).toBe('/en/account/?source=email');
    expect(history.state).toEqual({ marker: 1 });
    expect(takeAccountAction()).toEqual({ action: 'verify', token });
    expect(takeAccountAction()).toBeNull();
  });
  it('scrubs malformed tokens and leaves unrelated routes untouched', () => {
    history.replaceState(null, '', '/ru/account/?action=reset#token=bad');
    captureAccountAction(window);
    expect(takeAccountAction()).toEqual({ action: 'reset', token: '' });
    expect(location.hash).toBe('');
    history.replaceState(null, '', `/en/practice/?action=reset#token=${token}`);
    captureAccountAction(window);
    expect(takeAccountAction()).toBeNull();
    expect(location.hash).not.toBe('');
  });
});
