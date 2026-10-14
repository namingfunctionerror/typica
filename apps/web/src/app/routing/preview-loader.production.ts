import type { Type } from '@angular/core';

// Production never imports the preview component or its fixture content.
export async function loadResultsPreview(): Promise<Type<unknown> | null> {
  return null;
}

export async function loadDesignPreview(): Promise<Type<unknown> | null> {
  return null;
}
