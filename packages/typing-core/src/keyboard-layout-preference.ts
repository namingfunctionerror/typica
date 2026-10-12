export type KeyboardLayout = 'qwerty' | 'azerty' | 'qwertz' | 'jcuken' | 'dvorak' | 'colemak';
export type KeyboardLayoutPreference = 'auto' | KeyboardLayout;

export const KEYBOARD_LAYOUT_NAMES: Readonly<Record<KeyboardLayout, string>> = {
  qwerty: 'QWERTY',
  azerty: 'AZERTY',
  qwertz: 'QWERTZ',
  jcuken: 'ЙЦУКЕН',
  dvorak: 'Dvorak',
  colemak: 'Colemak',
};

// Restoring a saved preference must not initialize keyboard geometry or character maps.
export function isKeyboardLayoutPreference(value: unknown): value is KeyboardLayoutPreference {
  return (
    value === 'auto' || (typeof value === 'string' && Object.hasOwn(KEYBOARD_LAYOUT_NAMES, value))
  );
}
