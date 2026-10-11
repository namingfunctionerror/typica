import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CatalogService } from './catalog.service';
const catalog = {
  languages: [{ code: 'en', nativeName: 'English', direction: 'ltr' }],
  texts: [{ id: 'en-001', versionId: 'revision-1', language: 'en', text: 'A text.' }],
};

describe('CatalogService', () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });
  it('uses cached immutable versions when the API is offline', async () => {
    localStorage.setItem('typica.catalog.v1', JSON.stringify(catalog));
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('offline'))),
    );
    const service = TestBed.inject(CatalogService);
    await service.load();
    expect(service.cached()).toBe(true);
    expect(service.error()).toBe(false);
    expect((await service.version('revision-1')).text).toBe('A text.');
  });
  it('exposes a recoverable error without a catalog instead of inventing a text', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('offline'))),
    );
    const service = TestBed.inject(CatalogService);
    await service.load();
    expect(service.error()).toBe(true);
    expect(service.data().texts).toEqual([]);
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response(JSON.stringify(catalog)))),
    );
    await service.load();
    expect(service.error()).toBe(false);
    expect(service.data().texts).toHaveLength(1);
  });
});
