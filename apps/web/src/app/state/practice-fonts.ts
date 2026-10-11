export const PRACTICE_FONTS = [
  { id: 'system', label: '', family: "'Avenir Next', 'Segoe UI', sans-serif" },
  { id: 'ibm-plex-mono', label: 'IBM Plex Mono', family: "'IBM Plex Mono', monospace" },
  { id: 'golos-text', label: 'Golos Text', family: "'Golos Text', sans-serif" },
  { id: 'literata', label: 'Literata', family: "'Literata', serif" },
  { id: 'jetbrains-mono', label: 'JetBrains Mono', family: "'JetBrains Mono', monospace" },
] as const;

export type PracticeFont = (typeof PRACTICE_FONTS)[number]['id'];

export function isPracticeFont(value: unknown): value is PracticeFont {
  return PRACTICE_FONTS.some((font) => font.id === value);
}

export function practiceFontFamily(font: PracticeFont): string {
  return PRACTICE_FONTS.find((option) => option.id === font)!.family;
}
