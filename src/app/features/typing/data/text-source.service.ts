import { Injectable } from '@angular/core';
import { DEFAULT_PRACTICE_TEXT } from './practice-texts';

@Injectable({ providedIn: 'root' })
export class TextSourceService {
  getDefaultText(): string {
    return DEFAULT_PRACTICE_TEXT;
  }
}
