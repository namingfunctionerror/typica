import type { Type } from '@angular/core';

export async function loadResultsPreview(): Promise<Type<unknown> | null> {
  const { ResultsPreview } = await import('../features/typing/results-preview/results-preview');
  return ResultsPreview;
}

export async function loadDesignPreview(): Promise<Type<unknown> | null> {
  const { DesignLab } = await import('../features/design-lab/design-lab');
  return DesignLab;
}
