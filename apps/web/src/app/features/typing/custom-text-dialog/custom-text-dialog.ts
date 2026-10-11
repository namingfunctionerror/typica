import {
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Select, type SelectOption } from '../../../shared/select/select';
import { DialogBackdrop } from '../../../shared/dialog-backdrop/dialog-backdrop';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { DeviceStore } from '../../../state/device.store';
import { TextSourceService } from '../data/text-source.service';
import { TextAssessmentService } from '../data/text-assessment.service';
import type { PracticeTextCategory } from '../data/practice-text.model';
import { MAX_CUSTOM_TEXT_LENGTH, prepareCustomText, segmentText } from '../domain/text';
import { MIN_ASSESSMENT_LENGTH, type TextAssessment } from '../domain/text-assessment';
import { TypingSessionStore } from '../typing-session.store';
import { HistoryService } from '../../history/history.service';

type LengthFilter = TextAssessment['lengthBand'] | 'all';
type DifficultyFilter = NonNullable<TextAssessment['difficultyBand']> | 'all' | 'unrated';
type CatalogSort = 'original' | 'shortest' | 'longest' | 'easiest' | 'hardest';

@Component({
  selector: 'app-custom-text-dialog',
  imports: [TranslatePipe, Select, DialogBackdrop],
  templateUrl: './custom-text-dialog.html',
  styleUrl: './custom-text-dialog.scss',
})
export class CustomTextDialog {
  readonly closeOnBackdrop = input(true);
  readonly applied = output<void>();
  readonly closed = output<void>();
  private readonly trainer = inject(TypingSessionStore);
  private readonly settings = inject(AppSettingsStore);
  private readonly source = inject(TextSourceService);
  private readonly assessments = inject(TextAssessmentService);
  private readonly history = inject(HistoryService);
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);
  private readonly editor = viewChild.required<ElementRef<HTMLDialogElement>>('editor');
  private readonly draftField = viewChild.required<ElementRef<HTMLTextAreaElement>>('draftField');
  private clipboardRequest = 0;
  protected readonly device = inject(DeviceStore);
  protected readonly limit = MAX_CUSTOM_TEXT_LENGTH;
  protected readonly minimumAssessmentLength = MIN_ASSESSMENT_LENGTH;
  protected readonly draft = signal('');
  protected readonly selectedId = linkedSignal({
    source: () => this.filteredTexts(),
    computation: (texts, previous): string =>
      texts.find((text) => text.id === previous?.value)?.id ?? texts[0]?.id ?? '',
  });
  protected readonly category = signal<PracticeTextCategory | 'all'>('all');
  protected readonly tag = signal('');
  protected readonly lengthFilter = signal<LengthFilter>('all');
  protected readonly difficultyFilter = linkedSignal<SelectOption[], DifficultyFilter>({
    source: () => this.difficultyOptions(),
    computation: (options, previous) =>
      previous && options.some((option) => option.value === previous.value)
        ? previous.value
        : 'all',
  });
  protected readonly sort = signal<CatalogSort>('original');
  protected readonly activeSource = signal<'catalog' | 'custom'>('catalog');
  protected readonly truncated = signal(false);
  protected readonly pasting = signal(false);
  protected readonly pasteError = signal(false);
  protected readonly draftAssessment = signal<TextAssessment | null>(null);
  protected readonly length = computed(() => segmentText(this.draft()).length);
  protected readonly canAssess = computed(
    () => this.length() >= MIN_ASSESSMENT_LENGTH && !this.pasting(),
  );
  protected readonly texts = computed(() =>
    this.source.getTexts(this.settings.textLanguage()).map((text) => ({
      ...text,
      assessment: text.assessment ?? this.assessments.assessCatalog(text.text, text.language),
    })),
  );
  private readonly categories = computed<(PracticeTextCategory | 'all')[]>(() => [
    'all',
    ...new Set(this.texts().map((text) => text.category)),
  ]);
  protected readonly categoryOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    return this.categories().map((category) => ({
      value: category,
      label: this.translate.instant('catalog.categories.' + category),
    }));
  });
  protected readonly categoryTexts = computed(() =>
    this.texts().filter((text) => this.category() === 'all' || text.category === this.category()),
  );
  protected readonly tagOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    const tags = [...new Set(this.categoryTexts().flatMap((text) => text.tags))];
    return [
      { value: '', label: this.translate.instant('catalog.allTags') },
      ...tags.map((tag) => ({ value: tag, label: this.tagLabel(tag) })),
    ];
  });
  protected readonly lengthOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    return [
      { value: 'all', label: this.translate.instant('catalog.allLengths') },
      ...(['short', 'medium', 'long', 'extended'] as const).map((value) => ({
        value,
        label: this.translate.instant('assessment.lengthRanges.' + value),
      })),
    ];
  });
  protected readonly difficultyOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    const available = new Set(
      this.difficultyCandidates().map((text) =>
        text.assessment.status === 'rated' ? text.assessment.difficultyBand : 'unrated',
      ),
    );
    return [
      { value: 'all', label: this.translate.instant('catalog.allDifficulties') },
      ...(['easy', 'moderate', 'hard', 'expert', 'extreme', 'unrated'] as const)
        .filter((value) => available.has(value))
        .map((value) => ({
          value,
          label: this.translate.instant(
            value === 'unrated' ? 'catalog.unrated' : 'assessment.difficulties.' + value,
          ),
        })),
    ];
  });
  protected readonly sortOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    return (['original', 'shortest', 'longest', 'easiest', 'hardest'] as const).map((value) => ({
      value,
      label: this.translate.instant('catalog.sortOptions.' + value),
    }));
  });
  // Keep this candidate set independent of difficulty so choosing one band does
  // not hide other available bands from the menu.
  private readonly difficultyCandidates = computed(() =>
    this.categoryTexts().filter(
      (text) =>
        (!this.tag() || text.tags.includes(this.tag())) &&
        (this.lengthFilter() === 'all' || text.assessment.lengthBand === this.lengthFilter()),
    ),
  );
  protected readonly filteredTexts = computed(() => {
    const texts = this.difficultyCandidates().filter((text) => {
      const assessment = text.assessment;
      return (
        this.difficultyFilter() === 'all' ||
        (this.difficultyFilter() === 'unrated'
          ? assessment.status !== 'rated'
          : assessment.difficultyBand === this.difficultyFilter())
      );
    });
    const sort = this.sort();
    if (sort === 'original') return texts;
    return texts.sort((a, b) => {
      if (sort === 'shortest' || sort === 'longest') {
        return (
          (a.assessment.characterCount - b.assessment.characterCount) *
          (sort === 'shortest' ? 1 : -1)
        );
      }
      const left = a.assessment.difficulty;
      const right = b.assessment.difficulty;
      // Unrated passages always follow rated ones, in either sorting direction.
      if (left === null) return right === null ? 0 : 1;
      if (right === null) return -1;
      return (left - right) * (sort === 'easiest' ? 1 : -1);
    });
  });
  protected readonly textOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    return this.filteredTexts().map((text) => {
      const status = this.textStatus(text.id);
      return {
        value: text.id,
        label:
          text.title +
          ' · ' +
          this.translate.instant('assessment.characters', {
            count: text.assessment.characterCount,
          }) +
          ' · ' +
          this.assessmentLabel(text.assessment),
        lang: text.language,
        status,
        statusLabel: status
          ? this.translate.instant(
              status === 'completed' ? 'history.completed' : 'history.lastStarted',
            )
          : undefined,
      };
    });
  });
  protected readonly selectedText = computed(() =>
    this.filteredTexts().find((text) => text.id === this.selectedId()),
  );
  protected readonly selectedStatus = computed(() => this.textStatus(this.selectedId()));
  protected readonly canApply = computed(() =>
    this.activeSource() === 'custom'
      ? this.draft().trim().length > 0
      : Boolean(this.selectedText()),
  );

  private textStatus(id: string): SelectOption['status'] {
    const progress = this.history.progress();
    if (progress.completedTextIds.includes(id)) return 'completed';
    return progress.lastStartedTextId === id ? 'started' : undefined;
  }

  open(): void {
    const editor = this.editor().nativeElement;
    if (editor.open) return;
    this.clipboardRequest++;
    this.draft.set(this.trainer.custom() ? this.trainer.originalText() : '');
    const passage = this.texts().find((text) => text.id === this.trainer.passage()?.id);
    this.category.set(passage?.category ?? this.texts()[0]?.category ?? 'all');
    this.tag.set('');
    this.lengthFilter.set('all');
    this.difficultyFilter.set('all');
    this.sort.set('original');
    this.selectedId.set(passage?.id ?? '');
    this.synchronizeSelection();
    this.activeSource.set(this.trainer.custom() ? 'custom' : 'catalog');
    this.truncated.set(false);
    this.pasteError.set(false);
    this.pasting.set(false);
    this.draftAssessment.set(null);
    editor.showModal();
    if (this.activeSource() === 'custom') this.draftField().nativeElement.focus();
    else editor.querySelector<HTMLButtonElement>('#practice-text')?.focus();
  }

  protected tagLabel(tag: string): string {
    const key = 'catalog.tags.' + tag;
    const translated = this.translate.instant(key);
    return translated === key ? tag : translated;
  }

  protected chooseCategory(category: string): void {
    const selectedCategory = this.categories().find((value) => value === category);
    if (!selectedCategory) return;
    this.category.set(selectedCategory);
    if (!this.tagOptions().some((option) => option.value === this.tag())) this.tag.set('');
    this.synchronizeSelection();
    this.chooseCatalog();
  }

  protected chooseTag(tag: string): void {
    if (!this.tagOptions().some((option) => option.value === tag)) return;
    this.tag.set(tag);
    this.synchronizeSelection();
    this.chooseCatalog();
  }

  protected chooseLength(value: string): void {
    if (!this.lengthOptions().some((option) => option.value === value)) return;
    this.lengthFilter.set(value as LengthFilter);
    this.synchronizeSelection();
    this.chooseCatalog();
  }

  protected chooseDifficulty(value: string): void {
    if (!this.difficultyOptions().some((option) => option.value === value)) return;
    this.difficultyFilter.set(value as DifficultyFilter);
    this.synchronizeSelection();
    this.chooseCatalog();
  }

  protected chooseSort(value: string): void {
    if (!this.sortOptions().some((option) => option.value === value)) return;
    this.sort.set(value as CatalogSort);
    this.synchronizeSelection();
    this.chooseCatalog();
  }

  protected assessmentLabel(assessment: TextAssessment): string {
    return this.translate.instant(
      assessment.status === 'rated'
        ? 'assessment.difficulties.' + assessment.difficultyBand
        : 'assessment.status.' + assessment.status,
    );
  }

  protected assessDraft(): void {
    if (!this.canAssess()) return;
    this.activeSource.set('custom');
    // This evaluation boundary will call the backend when text assessment moves server-side.
    this.draftAssessment.set(this.assessments.assess(this.draft(), this.settings.textLanguage()));
  }

  private synchronizeSelection(): void {
    if (!this.filteredTexts().some((text) => text.id === this.selectedId())) {
      this.selectedId.set(this.filteredTexts()[0]?.id ?? '');
    }
  }

  protected chooseCatalog(id = this.selectedId()): void {
    this.activeSource.set('catalog');
    this.selectedId.set(id);
    this.pasteError.set(false);
  }

  protected catalogClicked(event: MouseEvent): void {
    const target = event.target as Element;
    if (target.closest('a, button, input, textarea, select, [role="option"]')) return;
    this.chooseCatalog();
  }

  protected chooseCustom(): void {
    this.activeSource.set('custom');
    this.draftField().nativeElement.focus();
  }

  protected editDraft(event: Event): void {
    this.draftAssessment.set(null);
    if ((event as InputEvent).isComposing) return;
    this.activeSource.set('custom');
    this.pasteError.set(false);
    const field = event.target as HTMLTextAreaElement;
    const prepared = prepareCustomText(field.value);
    this.truncated.set(
      prepared.wasTruncated || (this.truncated() && prepared.text === this.draft()),
    );
    this.draft.set(prepared.text);
    if (field.value !== prepared.text) field.value = prepared.text;
  }

  protected async pasteText(): Promise<void> {
    if (this.pasting()) return;
    const request = ++this.clipboardRequest;
    this.pasting.set(true);
    this.draftAssessment.set(null);
    this.pasteError.set(false);
    try {
      const clipboard = this.document.defaultView?.navigator.clipboard;
      if (!clipboard?.readText) throw new Error('Clipboard reading is unavailable.');
      const text = await clipboard.readText();
      if (request !== this.clipboardRequest || !this.editor().nativeElement.open) return;
      const field = this.draftField().nativeElement;
      const start = field.selectionStart;
      const end = field.selectionEnd;
      const prepared = prepareCustomText(
        this.draft().slice(0, start) + text + this.draft().slice(end),
      );
      this.draft.set(prepared.text);
      this.truncated.set(prepared.wasTruncated);
      this.activeSource.set('custom');
      field.value = prepared.text;
      const caret = Math.min(start + text.replace(/\r\n?/g, '\n').length, prepared.text.length);
      field.setSelectionRange(caret, caret);
    } catch {
      if (request === this.clipboardRequest) this.pasteError.set(true);
    } finally {
      if (request === this.clipboardRequest) {
        this.pasting.set(false);
        if (this.editor().nativeElement.open) this.draftField().nativeElement.focus();
      }
    }
  }

  protected closeEditor(): void {
    this.editor().nativeElement.close();
  }

  protected editorClosed(): void {
    this.clipboardRequest++;
    this.pasting.set(false);
    this.closed.emit();
  }

  protected applyText(): void {
    if (!this.canApply()) return;
    if (this.activeSource() === 'custom') {
      if (!this.trainer.useCustomText(this.draft())) return;
    } else {
      this.trainer.selectText(this.selectedId());
    }
    this.closeEditor();
    this.applied.emit();
  }
}
