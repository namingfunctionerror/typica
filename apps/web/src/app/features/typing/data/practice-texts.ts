import catalog from '../../../../../../../data/catalog.json';
import type { PracticeText } from './practice-text.model';

/** Test fixture. Runtime exercises are loaded from the catalog API. */
export const PRACTICE_TEXTS = catalog.texts as readonly PracticeText[];
export const DEFAULT_PRACTICE_TEXT = PRACTICE_TEXTS.find((text) => text.id === 'ru-001')!.text;
