import { DOCUMENT, Injectable, inject, signal } from '@angular/core';
import type { CatalogResponse, CatalogText } from '@typica/contracts';
import { apiRequest } from './history.service';

const CACHE_KEY = 'typica.catalog.v1';

/** Catalog ownership is server-side; an immutable revision cache permits offline practice. */
@Injectable({ providedIn: 'root' })
export class CatalogService {
  private readonly document = inject(DOCUMENT);
  readonly data = signal<CatalogResponse>({ languages: [], texts: [] });
  readonly loading = signal(false);
  readonly error = signal(false);
  readonly cached = signal(false);
  private request: Promise<void> | null = null;

  load(): Promise<void> {
    return (this.request ??= this.loadCatalog().finally(() => {
      this.request = null;
    }));
  }
  private async loadCatalog(): Promise<void> {
    this.loading.set(true);
    this.error.set(false);
    try {
      const data = await apiRequest<CatalogResponse>('/catalog');
      this.accept(data);
      this.cached.set(false);
      try {
        this.document.defaultView?.localStorage.setItem(CACHE_KEY, JSON.stringify(data));
      } catch {
        /* Cache is optional; a loaded catalog remains usable. */
      }
    } catch {
      try {
        const saved = this.document.defaultView?.localStorage.getItem(CACHE_KEY);
        if (!saved) throw new Error('No cached catalog');
        this.accept(JSON.parse(saved) as CatalogResponse);
        this.cached.set(true);
      } catch {
        this.error.set(true);
      }
    } finally {
      this.loading.set(false);
    }
  }
  private accept(data: CatalogResponse): void {
    if (
      !data ||
      !Array.isArray(data.languages) ||
      !Array.isArray(data.texts) ||
      data.texts.length === 0 ||
      data.texts.some(
        (text) =>
          typeof text.text !== 'string' ||
          typeof text.versionId !== 'string' ||
          typeof text.id !== 'string' ||
          typeof text.language !== 'string',
      )
    )
      throw new Error('Invalid catalog');
    this.data.set(data);
  }
  async version(id: string): Promise<CatalogText> {
    const cached = this.data().texts.find((text) => text.versionId === id);
    return cached ?? apiRequest<CatalogText>(`/texts/versions/${encodeURIComponent(id)}`);
  }
}
