import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../i18n/en.json';
import ru from '../../../i18n/ru.json';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { DeviceStore } from '../../../state/device.store';
import { TextSourceService } from '../data/text-source.service';
import { MAX_CUSTOM_TEXT_LENGTH, segmentText } from '../domain/text';
import { TypingSessionStore } from '../typing-session.store';
import { CustomTextDialog } from './custom-text-dialog';

const passages = [
  { id: 'en-a', title: 'First text', language: 'en', text: 'First.' },
  { id: 'en-b', title: 'Second text', language: 'en', text: 'Second.' },
  { id: 'ru-a', title: 'Первый текст', language: 'ru', text: 'Первый.' },
];

function trainerMock() {
  return {
    custom: signal(false),
    originalText: signal('First.'),
    passage: signal<(typeof passages)[number] | null>(passages[0]),
    selectText: vi.fn(),
    useCustomText: vi.fn(() => true),
  };
}

describe('CustomTextDialog', () => {
  let fixture: ComponentFixture<CustomTextDialog>;
  let trainer: ReturnType<typeof trainerMock>;
  let dialog: HTMLDialogElement;
  let field: HTMLTextAreaElement;
  let readClipboard: ReturnType<typeof vi.fn<() => Promise<string>>>;
  let clipboardDescriptor: PropertyDescriptor | undefined;
  const language = signal<'en' | 'ru'>('en');
  const pasteShortcut = signal('Ctrl+V');

  beforeEach(() => {
    trainer = trainerMock();
    language.set('en');
    pasteShortcut.set('Ctrl+V');
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: TypingSessionStore, useValue: trainer },
        { provide: AppSettingsStore, useValue: { language } },
        { provide: DeviceStore, useValue: { pasteShortcut } },
        {
          provide: TextSourceService,
          useValue: {
            getTexts: (locale: string) => passages.filter((text) => text.language === locale),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(CustomTextDialog);
    fixture.detectChanges();
    dialog = fixture.nativeElement.querySelector('dialog');
    field = fixture.nativeElement.querySelector('textarea');
    Object.defineProperties(dialog, {
      showModal: { value: () => dialog.setAttribute('open', ''), configurable: true },
      close: {
        value: () => {
          dialog.removeAttribute('open');
          dialog.dispatchEvent(new Event('close'));
        },
        configurable: true,
      },
    });
    const panel = fixture.nativeElement.querySelector('[role="listbox"]');
    Object.defineProperties(panel, {
      showPopover: { value: vi.fn(), configurable: true },
      hidePopover: { value: vi.fn(), configurable: true },
    });
    clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    readClipboard = vi.fn<() => Promise<string>>();
    Object.defineProperty(navigator, 'clipboard', {
      value: { readText: readClipboard },
      configurable: true,
    });
  });

  afterEach(() => {
    if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
    else Reflect.deleteProperty(navigator, 'clipboard');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function open() {
    fixture.componentInstance.open();
    fixture.detectChanges();
  }

  function edit(value: string) {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function choosePassage(index: number) {
    fixture.nativeElement.querySelector('[role="combobox"]').click();
    fixture.detectChanges();
    fixture.nativeElement.querySelectorAll('[role="option"]')[index].click();
    fixture.detectChanges();
  }

  function apply() {
    fixture.nativeElement
      .querySelector('form')
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
  }

  it('keeps catalog changes as a draft until Start practice and discards canceled changes', () => {
    open();
    choosePassage(1);
    expect(trainer.selectText).not.toHaveBeenCalled();
    fixture.nativeElement.querySelector('.cancel').click();
    open();
    expect(fixture.nativeElement.querySelector('[role="combobox"]').value).toBe('en-a');
    choosePassage(1);
    apply();
    expect(trainer.selectText).toHaveBeenCalledExactlyOnceWith('en-b');
    expect(trainer.useCustomText).not.toHaveBeenCalled();
    expect(dialog.open).toBe(false);
  });

  it('preserves an edited custom draft when switching between sources', () => {
    open();
    edit('  A draft\nwith whitespace.  ');
    choosePassage(1);
    expect(field.value).toBe('  A draft\nwith whitespace.  ');
    expect(trainer.useCustomText).not.toHaveBeenCalled();
    fixture.nativeElement.querySelectorAll('.source-heading')[1].click();
    apply();
    expect(trainer.useCustomText).toHaveBeenCalledExactlyOnceWith('  A draft\nwith whitespace.  ');
    expect(trainer.selectText).not.toHaveBeenCalled();
  });

  it('offers catalog texts in the interface language', () => {
    language.set('ru');
    trainer.passage.set(passages[2]);
    open();
    const options = fixture.nativeElement.querySelectorAll('[role="option"]');
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toContain('Первый текст');
  });

  it('pastes at the selection, preserves whitespace and limits whole graphemes', async () => {
    open();
    edit('old suffix');
    field.setSelectionRange(0, 3);
    readClipboard.mockResolvedValue(' 👩🏽‍💻\r\n');
    fixture.nativeElement.querySelector('.paste').click();
    await fixture.whenStable();
    expect(readClipboard).toHaveBeenCalledOnce();
    expect(field.value).toBe(' 👩🏽‍💻\n suffix');
    field.select();
    readClipboard.mockResolvedValue('👩🏽‍💻'.repeat(MAX_CUSTOM_TEXT_LENGTH + 1));
    fixture.nativeElement.querySelector('.paste').click();
    await fixture.whenStable();
    expect(segmentText(field.value)).toHaveLength(MAX_CUSTOM_TEXT_LENGTH);
    expect(fixture.nativeElement.querySelector('#text-limit').textContent).toContain(
      'editor.truncated',
    );
  });

  it.each([
    { language: 'en', shortcut: '⌘V' },
    { language: 'en', shortcut: 'Ctrl+V' },
    { language: 'ru', shortcut: '⌘V' },
    { language: 'ru', shortcut: 'Ctrl+V' },
  ])(
    'keeps the draft and offers only $shortcut in $language when clipboard access is denied',
    async ({ language: locale, shortcut }) => {
      const translate = TestBed.inject(TranslateService);
      translate.setTranslation('en', en);
      translate.setTranslation('ru', ru);
      translate.use(locale);
      pasteShortcut.set(shortcut);
      open();
      edit('Keep this draft');
      readClipboard.mockRejectedValue(new DOMException('Denied', 'NotAllowedError'));
      fixture.nativeElement.querySelector('.paste').click();
      await fixture.whenStable();
      expect(field.value).toBe('Keep this draft');
      const error = fixture.nativeElement.querySelector('#paste-error').textContent;
      expect(error).toContain(shortcut);
      expect(error).not.toContain(shortcut === '⌘V' ? 'Ctrl+V' : '⌘V');
      expect(error).not.toContain('{{shortcut}}');
      expect(error).not.toContain('editor.pasteError');
      expect(document.activeElement).toBe(field);
      expect(trainer.useCustomText).not.toHaveBeenCalled();
    },
  );

  it('ignores a pending clipboard read after the dialog has closed and reopened', async () => {
    let resolveRead: (text: string) => void = () => undefined;
    readClipboard.mockReturnValue(new Promise<string>((resolve) => (resolveRead = resolve)));
    open();
    fixture.nativeElement.querySelector('.paste').click();
    fixture.nativeElement.querySelector('.cancel').click();
    open();
    edit('New draft');
    resolveRead('Old clipboard text');
    await fixture.whenStable();
    expect(field.value).toBe('New draft');
  });
});
