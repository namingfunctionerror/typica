# Keyboard platform and input layouts

The keyboard platform preference is `auto`, `mac`, or `windows`, saved with the other practice preferences under `typica.settings`. Automatic mode uses browser Client Hints (`navigator.userAgentData.platform`) when available, then `navigator.platform`, then the user agent. Apple device hints select macOS; other or missing hints select Windows. The explicit choice always wins, and resetting settings restores automatic mode.

Platform detection identifies a device family, not the connected hardware or active OS input source. With automatic keyboard language, the exercise language selects English, Russian, Spanish, Brazilian Portuguese, European Portuguese, Italian, German, or French legends; a manual keyboard language overrides that display choice. A Mac with a PC keyboard can select Windows manually. English and Russian retain compact ANSI geometry. Spanish, European Portuguese, Italian, German, and French use ISO geometry, including the extra `IntlBackslash` key beside the shortened left Shift and a tall Enter. Brazilian Portuguese uses ABNT2 geometry with both `IntlBackslash` and the extra `IntlRo` key beside the shortened right Shift. The tall Enter is drawn as a narrow rectangle to preserve clear, non-overlapping keycaps. JIS and custom system layouts are not modeled.

## Supported maps

The rendered legends, next-key guidance, and character-to-keystroke mapping share explicit normal, Shift, Option/AltGr, and Shift + Option/AltGr layers. Modifier output is never inferred from capitalization: French `é` becomes `2` with Shift, Italian `è` becomes `é`, and German `ß` does not become `SS`.

| Language                       | macOS input source       | Windows layout                        |
| ------------------------------ | ------------------------ | ------------------------------------- |
| English                        | US QWERTY                | US QWERTY                             |
| Russian                        | Russian (Apple standard) | Russian ЙЦУКЕН                        |
| Spanish                        | Spanish – ISO            | Spanish (Spain), `0000040A`           |
| Portuguese (Brazil), `pt`      | Brazilian – ABNT2        | Portuguese (Brazil ABNT2), `00010416` |
| Portuguese (Portugal), `pt-PT` | Portuguese               | Portuguese, `00000816`                |
| Italian                        | Italian – Pro            | Italian, `00000410`                   |
| German                         | German QWERTZ            | German QWERTZ, `00000407`             |
| French                         | French AZERTY            | French AZERTY, `0000040C`             |

The two Portuguese variants are independent selections: existing `pt` preferences retain Brazil and ABNT2, while `pt-PT` selects Portugal and ISO. Their accent keys differ: Windows Portugal uses `Backslash` for tilde/circumflex and `BracketRight` for acute/grave; Apple Portuguese uses `Quote` for tilde/circumflex and `BracketRight` for acute/grave. Brazil keeps its original `Quote` and `BracketLeft` accent keys. Latin American Spanish, Swiss German, Belgian French, and the newer French standardized AZERTY variant remain distinct unsupported layouts.

Russian punctuation differs across platforms:

| Character | macOS Russian   | Windows Russian |
| --------- | --------------- | --------------- |
| `,`       | Shift + 6       | Shift + `/` key |
| `.`       | Shift + 7       | `/` key         |
| `:`       | Shift + 5       | Shift + 6       |
| `;`       | Shift + 8       | Shift + 4       |
| `%`       | Shift + 4       | Shift + 5       |
| `?`       | Shift + `/` key | Shift + 7       |
| `ё`       | Backslash key   | Backquote key   |

For the ANSI Mac model, Backquote produces `]` and Shift + Backquote produces `[`. Cyrillic letters otherwise keep the same physical key positions as Windows. Shift guidance always uses the opposite hand.

Dead accents are dotted-underlined on keycaps. Guidance first highlights the accent and its modifier, then the base letter after the browser's `Dead` key event. A compact symbolic sequence appears in the keyboard's existing bottom margin, for example `á · ´ → a`, so composing a character does not move the drawer. Direct accents and umlauts highlight their actual keys, and Option/AltGr characters highlight the required modifier. All character lookup normalizes NFC, including decomposed input such as `a` + combining acute.

Legacy Windows French and Italian do not expose every uppercase accented letter or ligature on their normal/Shift layers. Missing CP-1252 characters use [Windows numeric Alt entry](https://support.microsoft.com/en-us/word/insert-ascii-or-unicode-latin-based-symbols-and-characters), for example `È · Alt + 0200` and `œ · Alt + 0156`. Guidance uses **left Alt**, advances through the numpad digits while Alt remains held, and reveals the numeric keypad temporarily without changing the saved preference. This route requires a physical numeric keypad with Num Lock enabled. Direct input and OS character composition remain accepted by the exercise even if the keyboard has no matching guided route.

macOS has Fn, Control, Option, Command, the Apple media row, and a keypad with an equals key. Windows has Ctrl, Win, Alt, Menu, right Ctrl, a function row with Delete, and the PC keypad with a tall plus key. The separate numeric keypad preserves the existing drawer dimensions.

## Verification and references

- [Apple: Use the Keyboard Viewer](https://support.apple.com/guide/mac-help/use-the-keyboard-viewer-on-mac-mchlp1015/mac) documents inspecting each input source and its Shift/Option states.
- The macOS character values above were verified against Apple's installed `com.apple.keylayout.Russian` source on 2026-10-09, using Carbon `TISCreateInputSourceList`, `kTISPropertyUnicodeKeyLayoutData`, and `UCKeyTranslate` with ANSI keyboard type 40. In particular, virtual key 22 returned `6` / `,`, and virtual key 26 returned `7` / `.`. This checks the OS mapping directly rather than guessing punctuation from a photo.
- [Microsoft: Russian keyboard, KLID 00000419](https://learn.microsoft.com/en-us/globalization/keyboards/kbdru) and its [interactive character map](https://learn.microsoft.com/en-us/globalization/keyboards/kbdru.html) document the Windows normal and Shift states.

- The localized macOS maps were extracted from installed `com.apple.keylayout.Spanish-ISO`, `Brazilian-ABNT2`, `Portuguese`, `Italian-Pro`, `German`, and `French` using the same Carbon APIs, keyboard type 41, and all four modifier layers. ISO Backquote/IntlBackslash virtual-key swapping is restored to physical DOM codes as in [Chromium's `ISOKeyboardKeyCodeMap`](https://chromium.googlesource.com/chromium/src/+/68.0.3419.0/ui/events/keycodes/keyboard_code_conversion_mac.mm). ABNT2 retains its separate Brazilian key positions.
- Microsoft documents the Windows maps in [Spanish](https://learn.microsoft.com/en-us/globalization/keyboards/kbdsp), [Brazil ABNT2](https://learn.microsoft.com/en-us/globalization/keyboards/kbdbr_2), [Portugal](https://learn.microsoft.com/en-us/globalization/keyboards/kbdpo), [Italian](https://learn.microsoft.com/en-us/globalization/keyboards/kbdit), [German](https://learn.microsoft.com/en-us/globalization/keyboards/kbdgr), and [French](https://learn.microsoft.com/en-us/globalization/keyboards/kbdfr). The checked-in normal, Shift, AltGr, and Shift+AltGr outputs were verified against the corresponding HTML character maps in the official [MicrosoftDocs/globalization repository](https://github.com/MicrosoftDocs/globalization/tree/main/globalization/keyboards).

Unit tests cover detection precedence, persistent overrides, platform punctuation, ISO/ABNT2 non-overlapping geometry, native special characters, explicit modifier outputs, dead-key progression, and Windows Alt-code progression.

## Assessment stability

Text difficulty uses the platform-independent `keyboard-v2` assessment profiles for all eight language options, defined in `packages/typing-core/src/text-assessment.ts`. English and Russian retain their existing rating behavior. The new profiles use canonical Windows keystroke sequences, including modifier and dead-key cost; language, layout, and platform display preferences do not change catalog ratings. The legacy `MAIN_KEYS` export retains its original PC punctuation for existing consumers. Rendering uses `mainKeysForPlatform(platform, language, layout)`, and pure consumers use `keySequenceForCharacter` and `characterForCode` with the same selected variant.

## Guidance visibility

Next-key guidance uses a stronger gold fill in plain mode, saturated finger colors in finger mode, dark legend ink, and a thicker outline in both themes. Guidance takes precedence over custom key colors; pressed success/error feedback takes precedence over guidance. Releasing a key restores its guidance, and disabling guidance restores the original custom or finger color.

## Input feedback

The drawer infers Latin or Cyrillic input from printable keystrokes. All Latin-script language options share script detection; a Latin letter does not establish that the OS is using English. A character from a mismatching script, including unsupported alphabets, clears pressed-key feedback; neutral keys remain suppressed until a matching-script character arrives. This does not change the displayed exercise layout or the session's existing layout-pause rules. Browser platform hints never imply the current input language.

## Settings and result previews

Settings are grouped into Appearance, Keyboard, Practice, and Metrics. Keyboard preferences include miniature previews for Automatic, macOS, and Windows. The same full settings panel is used on the home page, practice, timed tests, and history. Settings are locked during an active timed test and while its result is being confirmed by the server. Preferences remain local to the browser; signing in does not yet synchronize them across devices. The internal gallery uses the development-only `/__dev/results` route and has no UI links. The former `/results-preview` route is unsupported; `/__dev/results` returns 404 in production.

## Manual language and layout

`keyboardLanguage` defaults to `auto`, following the exercise text language. Choosing one of the eight supported languages pins the displayed keyboard independently from both the exercise and interface language. `keyboardLayout` defaults to `auto`, using that language's standard layout: QWERTY, French AZERTY, German QWERTZ, or Russian ЙЦУКЕН. English additionally offers standard US Dvorak and Colemak. Both preferences are validated and persisted under `typica.settings`; reset restores automatic choices.

The full settings dialog and keyboard's small settings popover share one selector component and a compact language/layout/platform summary. The small popover prefers the left side of its gear trigger and falls back to the right when there is insufficient space; it repositions when the viewport changes. The layout selector only offers variants supported for the selected keyboard language. If automatic language changes to a language incompatible with a saved variant, the native map is shown; returning to English restores the saved variant. These display preferences do not alter system input, the text language, assessment ratings, or actual typed characters.

The navigation's exercise-language menu is titled **Choose practice language**, translated in all eight interface languages. It changes the exercise language; the keyboard language selector above remains an independent preference.

Dvorak and Colemak use the standard US printable normal/Shift positions with existing ANSI geometry and platform modifier keys. Dvorak punctuation is verified against [Microsoft's United States-Dvorak map](https://learn.microsoft.com/en-us/globalization/keyboards/kbddv) and its [source character table](https://github.com/MicrosoftDocs/globalization/blob/main/globalization/keyboards/kbddv.html). Colemak follows the [layout creator's standard map](https://colemak.com/). Dvorak QWERTY-command variants, Colemak-DH, optional Caps Lock remapping and extended Option/AltGr layers for these two variants are not modeled. Character lookup and next-key guidance receive the same selected variant as the rendered legends.
