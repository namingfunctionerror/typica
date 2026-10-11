import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../../i18n/en.json';
import ru from '../../../i18n/ru.json';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { DeviceStore } from '../../../state/device.store';
import { TextSourceService } from '../data/text-source.service';
import { TextAssessmentService } from '../data/text-assessment.service';
import type { PracticeText } from '../data/practice-text.model';
import { MAX_CUSTOM_TEXT_LENGTH, segmentText } from '../domain/text';
import { TypingSessionStore } from '../typing-session.store';
import { CustomTextDialog } from './custom-text-dialog';
import { HistoryService } from '../../history/history.service';

const literatureSource = {
  kind: 'literature',
  author: 'Author',
  work: 'Work',
  url: 'https://example.com/work',
} as const;
const passages: PracticeText[] = [
  {
    id: 'en-a',
    title: 'First text',
    language: 'en',
    text: 'First.',
    category: 'classics',
    tags: ['nature'],
    source: literatureSource,
  },
  {
    id: 'en-b',
    title: 'Second text',
    language: 'en',
    text: 'Second.',
    category: 'classics',
    tags: ['travel', '<custom-tag>'],
    source: literatureSource,
  },
  {
    id: 'ru-a',
    title: 'Первый текст',
    language: 'ru',
    text: 'Первый.',
    category: 'classics',
    tags: ['culture'],
    source: literatureSource,
  },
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
  const textLanguage = signal<'en' | 'ru'>('en');
  const pasteShortcut = signal('Ctrl+V');
  const sourceTexts = signal<readonly PracticeText[]>(passages);
  const progress = signal({
    completedTextIds: [] as string[],
    lastStartedTextId: null as string | null,
  });

  beforeEach(() => {
    trainer = trainerMock();
    language.set('en');
    textLanguage.set('en');
    pasteShortcut.set('Ctrl+V');
    sourceTexts.set(passages);
    progress.set({ completedTextIds: [], lastStartedTextId: null });
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: TypingSessionStore, useValue: trainer },
        { provide: AppSettingsStore, useValue: { language, textLanguage } },
        { provide: DeviceStore, useValue: { pasteShortcut } },
        { provide: HistoryService, useValue: { progress } },
        {
          provide: TextSourceService,
          useValue: {
            getTexts: (locale: string) => sourceTexts().filter((text) => text.language === locale),
          },
        },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.setTranslation('ru', ru);
    translate.use('en');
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
    for (const panel of fixture.nativeElement.querySelectorAll('[role="listbox"]')) {
      Object.defineProperties(panel, {
        showPopover: { value: vi.fn(), configurable: true },
        hidePopover: { value: vi.fn(), configurable: true },
      });
    }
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

  function chooseOption(id: string, index: number) {
    fixture.nativeElement.querySelector('#' + id).click();
    fixture.detectChanges();
    fixture.nativeElement.querySelectorAll('#' + id + '-options [role="option"]')[index].click();
    fixture.detectChanges();
  }

  function choosePassage(index: number) {
    chooseOption('practice-text', index);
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
    expect(fixture.nativeElement.querySelector('#practice-text').value).toBe('en-a');
    choosePassage(1);
    apply();
    expect(trainer.selectText).toHaveBeenCalledExactlyOnceWith('en-b');
    expect(trainer.useCustomText).not.toHaveBeenCalled();
    expect(dialog.open).toBe(false);
  });

  it('shows saved progress in options and the preview, with completion taking priority', () => {
    const translate = TestBed.inject(TranslateService);
    progress.set({ completedTextIds: ['en-a'], lastStartedTextId: 'en-b' });
    open();
    const options = fixture.nativeElement.querySelectorAll('#practice-text-options .option');
    expect(options[0].querySelector('.status-dot').dataset.status).toBe('completed');
    expect(options[1].querySelector('.status-dot').dataset.status).toBe('started');
    expect(fixture.nativeElement.querySelector('.catalog-progress').textContent.trim()).toBe(
      translate.instant('history.completed'),
    );
    progress.set({ completedTextIds: ['en-a'], lastStartedTextId: 'en-a' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.catalog-progress').dataset.status).toBe(
      'completed',
    );
    expect(options[1].querySelector('.status-dot')).toBeNull();
    progress.set({ completedTextIds: [], lastStartedTextId: 'en-b' });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.catalog-progress')).toBeNull();
    choosePassage(1);
    expect(fixture.nativeElement.querySelector('.catalog-progress').dataset.status).toBe('started');
  });

  it('uses the versioned server assessment instead of recalculating catalog difficulty', () => {
    const assessments = TestBed.inject(TextAssessmentService);
    const assessment = {
      ...assessments.assessCatalog(passages[0].text, 'en'),
      difficulty: 88,
      difficultyBand: 'extreme' as const,
    };
    const calculate = vi.spyOn(assessments, 'assessCatalog');
    sourceTexts.set([{ ...passages[0], assessment }]);
    open();
    expect(fixture.nativeElement.querySelector('.catalog-assessment').textContent).toContain(
      '88 / 100',
    );
    expect(calculate).not.toHaveBeenCalled();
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

  it('selects catalog from the whole section without applying it or losing the custom draft', () => {
    open();
    edit('Keep this custom draft.');
    const catalog = fixture.nativeElement.querySelector('.catalog-section');
    expect(catalog.classList.contains('selected')).toBe(false);
    catalog.querySelector('.catalog-tags').click();
    fixture.detectChanges();
    expect(catalog.classList.contains('selected')).toBe(true);
    expect(field.value).toBe('Keep this custom draft.');
    expect(trainer.selectText).not.toHaveBeenCalled();
    apply();
    expect(trainer.selectText).toHaveBeenCalledExactlyOnceWith('en-a');
    expect(trainer.useCustomText).not.toHaveBeenCalled();
  });

  it('closes with the header cross and discards an unapplied custom draft', () => {
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    open();
    edit('Discard this draft.');
    fixture.nativeElement.querySelector('.close').click();
    expect(dialog.open).toBe(false);
    expect(closed).toHaveBeenCalledOnce();
    expect(trainer.useCustomText).not.toHaveBeenCalled();
    expect(trainer.selectText).not.toHaveBeenCalled();
    open();
    expect(field.value).toBe('');
  });

  it('offers catalog texts in the text language independently of the interface', () => {
    textLanguage.set('ru');
    trainer.passage.set(passages[2]);
    open();
    const options = fixture.nativeElement.querySelectorAll(
      '#practice-text-options [role="option"]',
    );
    expect(options).toHaveLength(1);
    expect(options[0].textContent).toContain('Первый текст');
  });

  it('filters literature by tag without changing the session and safely displays unfamiliar tags', () => {
    open();
    chooseOption('practice-tag', 2);
    expect(
      fixture.nativeElement.querySelectorAll('#practice-text-options [role="option"]'),
    ).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('#practice-text').value).toBe('en-b');
    expect(fixture.nativeElement.querySelector('.catalog-source').href).toBe(literatureSource.url);
    expect(fixture.nativeElement.querySelector('.catalog-tags').textContent).toContain('Travel');
    expect(fixture.nativeElement.querySelector('.catalog-tags').textContent).toContain(
      '<custom-tag>',
    );
    expect(fixture.nativeElement.querySelector('custom-tag')).toBeNull();
    expect(trainer.selectText).not.toHaveBeenCalled();
    apply();
    expect(trainer.selectText).toHaveBeenCalledExactlyOnceWith('en-b');
  });

  it('keeps a valid text when tags change and restores the active passage on cancellation', () => {
    open();
    chooseOption('practice-tag', 2);
    expect(fixture.nativeElement.querySelector('#practice-text').value).toBe('en-b');
    chooseOption('practice-tag', 1);
    expect(fixture.nativeElement.querySelector('#practice-text').value).toBe('en-a');
    chooseOption('practice-category', 0);
    expect(fixture.nativeElement.querySelector('#practice-tag').value).toBe('nature');
    expect(trainer.selectText).not.toHaveBeenCalled();
    fixture.nativeElement.querySelector('.cancel').click();
    open();
    expect(fixture.nativeElement.querySelector('#practice-category').value).toBe('classics');
    expect(fixture.nativeElement.querySelector('#practice-tag').value).toBe('');
    expect(fixture.nativeElement.querySelector('#practice-text').value).toBe('en-a');
  });

  it('offers only categories present in the catalog and preserves selection when broadening filters', () => {
    open();
    const categories = fixture.nativeElement.querySelectorAll(
      '#practice-category-options [role="option"]',
    );
    expect(Array.from(categories, (option) => (option as HTMLElement).textContent?.trim())).toEqual(
      ['All categories', 'Classics'],
    );
    choosePassage(1);
    chooseOption('practice-tag', 2);
    chooseOption('practice-category', 0);
    chooseOption('practice-tag', 0);
    expect(
      fixture.nativeElement.querySelectorAll('#practice-text-options [role="option"]'),
    ).toHaveLength(2);
    expect(fixture.nativeElement.querySelector('#practice-text').value).toBe('en-b');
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
      'Only the first',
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

  it('evaluates from 300 graphemes on request without starting or changing the session', () => {
    open();
    const assess = vi.spyOn(TestBed.inject(TextAssessmentService), 'assess');
    const evaluate = fixture.nativeElement.querySelector('.evaluate') as HTMLButtonElement;
    edit('ab'.repeat(149) + '👩🏽‍💻');
    expect(evaluate.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('#text-limit').textContent).toContain('299');
    edit('ab'.repeat(150));
    expect(evaluate.disabled).toBe(false);
    expect(assess).not.toHaveBeenCalled();
    evaluate.click();
    fixture.detectChanges();
    expect(assess).toHaveBeenCalledExactlyOnceWith('ab'.repeat(150), 'en');
    const report = fixture.nativeElement.querySelector('.assessment-report');
    expect(report.textContent).toContain('300');
    expect(report.textContent).toContain('Short');
    expect(report.textContent).toContain('/ 100');
    expect(trainer.selectText).not.toHaveBeenCalled();
    expect(trainer.useCustomText).not.toHaveBeenCalled();
    expect(dialog.open).toBe(true);
  });

  it('invalidates a custom assessment on edits, a new paste and reopening', async () => {
    open();
    edit('ab '.repeat(100));
    const evaluate = fixture.nativeElement.querySelector('.evaluate') as HTMLButtonElement;
    evaluate.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.assessment-report')).not.toBeNull();
    edit('ab '.repeat(101));
    expect(fixture.nativeElement.querySelector('.assessment-report')).toBeNull();
    evaluate.click();
    fixture.detectChanges();
    let finishPaste: (text: string) => void = () => undefined;
    readClipboard.mockReturnValue(new Promise((resolve) => (finishPaste = resolve)));
    fixture.nativeElement.querySelector('.paste').click();
    fixture.detectChanges();
    expect(evaluate.disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('.assessment-report')).toBeNull();
    finishPaste('More text.');
    await fixture.whenStable();
    fixture.detectChanges();
    evaluate.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.assessment-report')).not.toBeNull();
    fixture.nativeElement.querySelector('.cancel').click();
    open();
    expect(fixture.nativeElement.querySelector('.assessment-report')).toBeNull();
  });

  it('reports unsupported custom content honestly and still permits practice with short texts', () => {
    open();
    edit('ab '.repeat(100) + '🙂');
    fixture.nativeElement.querySelector('.evaluate').click();
    fixture.detectChanges();
    const report = fixture.nativeElement.querySelector('.assessment-report');
    expect(report.textContent).toContain('Not rated');
    expect(report.textContent).toContain('301');
    expect(report.textContent).not.toContain('/ 100');
    expect(fixture.nativeElement.querySelector('.apply').disabled).toBe(false);
    edit('Short exercise.');
    expect(fixture.nativeElement.querySelector('.evaluate').disabled).toBe(true);
    apply();
    expect(trainer.useCustomText).toHaveBeenCalledExactlyOnceWith('Short exercise.');
  });

  function useRankedCatalog() {
    sourceTexts.set([
      { ...passages[0], text: 'ab '.repeat(100) },
      { ...passages[1], text: '"A:B?" '.repeat(90) },
      { ...passages[0], id: 'en-short', title: 'Short sample' },
      { ...passages[0], id: 'en-unsupported', title: 'Unsupported sample', text: '🙂'.repeat(600) },
    ]);
    open();
  }

  function catalogIds() {
    return Array.from(
      fixture.nativeElement.querySelectorAll('#practice-text-options [role="option"]'),
      (option) => (option as HTMLElement).textContent?.trim().split(' · ')[0],
    );
  }

  function difficultyLabels() {
    return Array.from(
      fixture.nativeElement.querySelectorAll('#practice-difficulty-options [role="option"]'),
      (option) => (option as HTMLElement).textContent?.trim(),
    );
  }

  it('ranks the catalog by length and difficulty while leaving unrated texts at the end', () => {
    useRankedCatalog();
    expect(catalogIds()).toEqual([
      'First text',
      'Second text',
      'Short sample',
      'Unsupported sample',
    ]);
    chooseOption('practice-sort', 1);
    expect(catalogIds()).toEqual([
      'Short sample',
      'First text',
      'Unsupported sample',
      'Second text',
    ]);
    chooseOption('practice-sort', 2);
    expect(catalogIds()).toEqual([
      'Second text',
      'Unsupported sample',
      'First text',
      'Short sample',
    ]);
    chooseOption('practice-sort', 3);
    expect(catalogIds()).toEqual([
      'First text',
      'Short sample',
      'Second text',
      'Unsupported sample',
    ]);
    chooseOption('practice-sort', 4);
    expect(catalogIds()).toEqual([
      'Second text',
      'Short sample',
      'First text',
      'Unsupported sample',
    ]);
    expect(fixture.nativeElement.querySelector('#practice-text').value).toBe('en-a');
    expect(trainer.selectText).not.toHaveBeenCalled();
  });

  it('offers only populated difficulty bands without hiding alternatives after choosing one', () => {
    useRankedCatalog();
    const available = difficultyLabels();
    const catalogDifficulties = Array.from(
      fixture.nativeElement.querySelectorAll('#practice-text-options [role="option"]'),
      (option) => (option as HTMLElement).textContent?.trim().split(' · ').at(-1),
    );
    expect(available[0]).toBe('All difficulties');
    expect(new Set(available.slice(1))).toEqual(new Set(catalogDifficulties));
    chooseOption('practice-difficulty', 1);
    expect(catalogIds()).toEqual(['First text']);
    expect(difficultyLabels()).toEqual(available);
    expect(trainer.selectText).not.toHaveBeenCalled();
  });

  it('limits difficulty bands by tag and resets an unavailable selection on length changes', () => {
    useRankedCatalog();
    chooseOption('practice-difficulty', 1);
    expect(catalogIds()).toEqual(['First text']);
    chooseOption('practice-length', 2);
    expect(fixture.nativeElement.querySelector('#practice-difficulty').value).toBe('all');
    expect(catalogIds()).toEqual(['Second text', 'Unsupported sample']);
    expect(difficultyLabels()).toHaveLength(3);
    expect(difficultyLabels()).not.toContain('Easy');
    chooseOption('practice-difficulty', 1);
    expect(catalogIds()).toEqual(['Second text']);
    chooseOption('practice-tag', 1);
    expect(catalogIds()).toEqual(['Unsupported sample']);
    expect(difficultyLabels()).toEqual(['All difficulties', 'Not rated']);
    expect(fixture.nativeElement.querySelector('#practice-difficulty').value).toBe('all');
    expect(fixture.nativeElement.querySelector('#practice-text').value).toBe('en-unsupported');
    chooseOption('practice-tag', 2);
    expect(catalogIds()).toEqual(['Second text']);
    expect(difficultyLabels()).not.toContain('Not rated');
    expect(fixture.nativeElement.querySelector('.apply').disabled).toBe(false);
  });

  it('recomputes available difficulty bands and selection for another text language', () => {
    useRankedCatalog();
    sourceTexts.update((texts) => [...texts, { ...passages[2], text: '🙂'.repeat(600) }]);
    chooseOption('practice-difficulty', 1);
    textLanguage.set('ru');
    fixture.detectChanges();
    expect(difficultyLabels()).toEqual(['All difficulties', 'Not rated']);
    expect(fixture.nativeElement.querySelector('#practice-difficulty').value).toBe('all');
    expect(fixture.nativeElement.querySelector('#practice-text').value).toBe('ru-a');
    expect(fixture.nativeElement.querySelector('.apply').disabled).toBe(false);
    apply();
    expect(trainer.selectText).toHaveBeenCalledExactlyOnceWith('ru-a');
  });

  it('combines length and available difficulty filters and resets them on reopening', () => {
    useRankedCatalog();
    chooseOption('practice-length', 2);
    expect(catalogIds()).toEqual(['Second text', 'Unsupported sample']);
    chooseOption('practice-difficulty', 1);
    expect(catalogIds()).toEqual(['Second text']);
    chooseOption('practice-difficulty', 2);
    expect(catalogIds()).toEqual(['Unsupported sample']);
    expect(fixture.nativeElement.querySelector('.catalog-assessment').textContent).toContain(
      'Not rated',
    );
    chooseOption('practice-length', 0);
    expect(catalogIds()).toEqual(['Unsupported sample']);
    chooseOption('practice-difficulty', 0);
    chooseOption('practice-length', 1);
    expect(catalogIds()).toEqual(['First text', 'Short sample']);
    choosePassage(1);
    expect(fixture.nativeElement.querySelector('.catalog-assessment').textContent).toContain(
      '/ 100',
    );
    expect(fixture.nativeElement.querySelector('.apply').disabled).toBe(false);
    fixture.nativeElement.querySelector('.cancel').click();
    open();
    expect(fixture.nativeElement.querySelector('#practice-length').value).toBe('all');
    expect(fixture.nativeElement.querySelector('#practice-difficulty').value).toBe('all');
    expect(fixture.nativeElement.querySelector('#practice-sort').value).toBe('original');
  });

  it('offers only all difficulties when another filter leaves no matching texts', () => {
    useRankedCatalog();
    chooseOption('practice-difficulty', 1);
    chooseOption('practice-length', 4);
    expect(difficultyLabels()).toEqual(['All difficulties']);
    expect(fixture.nativeElement.querySelector('#practice-difficulty').value).toBe('all');
    expect(catalogIds()).toEqual([]);
    expect(fixture.nativeElement.querySelector('.catalog-empty')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('#practice-text').disabled).toBe(true);
    expect(fixture.nativeElement.querySelector('.apply').disabled).toBe(true);
    apply();
    expect(trainer.selectText).not.toHaveBeenCalled();
    chooseOption('practice-length', 0);
    expect(catalogIds()).toHaveLength(4);
    expect(fixture.nativeElement.querySelector('.apply').disabled).toBe(false);
  });
});
