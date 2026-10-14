import {
  Component,
  computed,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
  type AnimationCallbackEvent,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Select, type SelectOption } from '../../../shared/select/select';
import { DialogBackdrop } from '../../../shared/dialog-backdrop/dialog-backdrop';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { DeviceStore } from '../../../state/device.store';
import { TextSourceService } from '../data/text-source.service';
import { TextAssessmentService } from '../data/text-assessment.service';
import type { PracticeText, PracticeTextCategory } from '../data/practice-text.model';
import { MAX_CUSTOM_TEXT_LENGTH, prepareCustomText, segmentText } from '../domain/text';
import { MIN_ASSESSMENT_LENGTH, type TextAssessment } from '../domain/text-assessment';
import { TypingSessionStore } from '../typing-session.store';
import { HistoryService } from '../../history/history.service';

type LengthFilter = TextAssessment['lengthBand'] | 'all';
type DifficultyFilter = NonNullable<TextAssessment['difficultyBand']> | 'all' | 'unrated';

const FILTERS_STORAGE_KEY = 'typica.library-filters.v1.';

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
  private restoredLanguage = '';
  private readonly savedFilters = new Map<string, Record<string, unknown>>();
  protected readonly search = signal('');
  protected readonly advancedOpen = signal(false);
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
  protected readonly currentCategory = computed(() =>
    this.categories().includes(this.category()) ? this.category() : 'all',
  );
  protected readonly categoryTexts = computed(() =>
    this.texts().filter(
      (text) => this.currentCategory() === 'all' || text.category === this.currentCategory(),
    ),
  );
  protected readonly tagOptions = computed<SelectOption[]>(() => {
    this.settings.language();
    const tags = [...new Set(this.categoryTexts().flatMap((text) => text.tags))];
    return [
      { value: '', label: this.translate.instant('catalog.allTags') },
      ...tags.map((tag) => ({ value: tag, label: this.tagLabel(tag) })),
    ];
  });
  protected readonly currentTag = computed(() =>
    this.tagOptions().some((option) => option.value === this.tag()) ? this.tag() : '',
  );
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
        (!this.currentTag() || text.tags.includes(this.currentTag())) &&
        (this.lengthFilter() === 'all' || text.assessment.lengthBand === this.lengthFilter()),
    ),
  );
  protected readonly filteredTexts = computed(() => {
    const texts = this.difficultyCandidates().filter((text) => {
      const assessment = text.assessment;
      return (
        this.matchesSearch(text) &&
        (this.difficultyFilter() === 'all' ||
          (this.difficultyFilter() === 'unrated'
            ? assessment.status !== 'rated'
            : assessment.difficultyBand === this.difficultyFilter()))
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
  protected readonly selectedText = computed(() =>
    this.filteredTexts().find((text) => text.id === this.selectedId()),
  );
  protected readonly canApply = computed(() =>
    this.activeSource() === 'custom'
      ? this.draft().trim().length > 0
      : Boolean(this.selectedText()),
  );

  protected textStatus(id: string): SelectOption['status'] {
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
    this.restoreFilters();
    this.selectedId.set(passage?.id ?? '');
    this.synchronizeSelection();
    this.activeSource.set(this.trainer.custom() ? 'custom' : 'catalog');
    this.truncated.set(false);
    this.pasteError.set(false);
    this.pasting.set(false);
    this.draftAssessment.set(null);
    editor.showModal();
    editor
      .querySelector<HTMLButtonElement>(
        this.activeSource() === 'custom' ? '#custom-tab' : '#library-tab',
      )
      ?.focus();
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
    this.saveFilters();
  }

  protected chooseTag(tag: string): void {
    if (!this.tagOptions().some((option) => option.value === tag)) return;
    this.tag.set(tag);
    this.synchronizeSelection();
    this.chooseCatalog();
    this.saveFilters();
  }

  protected chooseLength(value: string): void {
    if (!this.lengthOptions().some((option) => option.value === value)) return;
    this.lengthFilter.set(value as LengthFilter);
    this.synchronizeSelection();
    this.chooseCatalog();
    this.saveFilters();
  }

  protected chooseDifficulty(value: string): void {
    if (!this.difficultyOptions().some((option) => option.value === value)) return;
    this.difficultyFilter.set(value as DifficultyFilter);
    this.synchronizeSelection();
    this.chooseCatalog();
    this.saveFilters();
  }

  protected chooseSort(value: string): void {
    if (!this.sortOptions().some((option) => option.value === value)) return;
    this.sort.set(value as CatalogSort);
    this.synchronizeSelection();
    this.chooseCatalog();
    this.saveFilters();
  }

  protected catalogLabel(text: PracticeText, assessment: TextAssessment): string {
    return [
      text.title,
      text.source.author,
      this.translate.instant('assessment.characters', { count: assessment.characterCount }),
      this.assessmentLabel(assessment),
    ].join(' · ');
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

  showCustomTab(): void {
    this.activeSource.set('custom');
    this.editor().nativeElement.querySelector<HTMLButtonElement>('#custom-tab')?.focus();
  }

  protected chooseTab(source: 'catalog' | 'custom'): void {
    this.activeSource.set(source);
  }

  protected tabKeydown(event: KeyboardEvent): void {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const source =
      event.key === 'Home'
        ? 'catalog'
        : event.key === 'End'
          ? 'custom'
          : this.activeSource() === 'catalog'
            ? 'custom'
            : 'catalog';
    this.chooseTab(source);
    this.editor()
      .nativeElement.querySelector<HTMLButtonElement>(
        source === 'custom' ? '#custom-tab' : '#library-tab',
      )
      ?.focus();
  }

  protected searchChanged(event: Event): void {
    this.search.set((event.target as HTMLInputElement).value);
    this.synchronizeSelection();
    this.saveFilters();
  }

  protected resetFilters(): void {
    this.category.set('all');
    this.tag.set('');
    this.lengthFilter.set('all');
    this.difficultyFilter.set('all');
    this.sort.set('original');
    this.search.set('');
    this.advancedOpen.set(false);
    this.synchronizeSelection();
    this.saveFilters();
  }

  protected readonly filterLabels = computed(() => {
    this.settings.language();
    const labels: string[] = [];
    if (this.currentCategory() !== 'all')
      labels.push(this.translate.instant('catalog.categories.' + this.currentCategory()));
    if (this.currentTag()) labels.push(this.tagLabel(this.currentTag()));
    if (this.lengthFilter() !== 'all')
      labels.push(this.translate.instant('assessment.lengthRanges.' + this.lengthFilter()));
    if (this.difficultyFilter() !== 'all')
      labels.push(
        this.translate.instant(
          this.difficultyFilter() === 'unrated'
            ? 'catalog.unrated'
            : 'assessment.difficulties.' + this.difficultyFilter(),
        ),
      );
    if (this.sort() !== 'original')
      labels.push(this.translate.instant('catalog.sortOptions.' + this.sort()));
    return labels;
  });
  protected readonly hasFilters = computed(
    () => this.filterLabels().length > 0 || this.search().trim().length > 0,
  );

  constructor() {
    this.restoreFilters();
    effect(() => {
      const language = this.settings.textLanguage();
      untracked(() => {
        if (this.restoredLanguage !== language) this.restoreFilters();
      });
    });
  }

  private restoreFilters(): void {
    const language = this.settings.textLanguage();
    this.restoredLanguage = language;
    let saved: Record<string, unknown> = this.savedFilters.get(language) ?? {};
    try {
      const raw = this.document.defaultView?.localStorage.getItem(FILTERS_STORAGE_KEY + language);
      const value: unknown = raw ? JSON.parse(raw) : saved;
      if (value && typeof value === 'object' && !Array.isArray(value))
        saved = value as Record<string, unknown>;
    } catch {
      /* Filters remain usable when browser storage is blocked or malformed. */
    }
    this.category.set(typeof saved['category'] === 'string' ? saved['category'] : 'all');
    this.tag.set(typeof saved['tag'] === 'string' ? saved['tag'] : '');
    this.search.set(typeof saved['search'] === 'string' ? saved['search'].slice(0, 200) : '');
    this.lengthFilter.set(
      ['short', 'medium', 'long', 'extended'].includes(saved['length'] as string)
        ? (saved['length'] as LengthFilter)
        : 'all',
    );
    this.difficultyFilter.set(
      ['easy', 'moderate', 'hard', 'expert', 'extreme', 'unrated'].includes(
        saved['difficulty'] as string,
      )
        ? (saved['difficulty'] as DifficultyFilter)
        : 'all',
    );
    this.sort.set(
      ['shortest', 'longest', 'easiest', 'hardest'].includes(saved['sort'] as string)
        ? (saved['sort'] as CatalogSort)
        : 'original',
    );
    this.advancedOpen.set(
      this.currentCategory() !== 'all' || Boolean(this.currentTag()) || this.sort() !== 'original',
    );
  }

  private saveFilters(): void {
    const language = this.settings.textLanguage();
    const filters = {
      category: this.currentCategory(),
      tag: this.currentTag(),
      search: this.search(),
      length: this.lengthFilter(),
      difficulty: this.difficultyFilter(),
      sort: this.sort(),
    };
    this.savedFilters.set(language, filters);
    try {
      this.document.defaultView?.localStorage.setItem(
        FILTERS_STORAGE_KEY + language,
        JSON.stringify(filters),
      );
    } catch {
      /* Keep the current filters in memory when browser storage is unavailable. */
    }
  }

  private matchesSearch(text: PracticeText): boolean {
    const normalize = (value: string) =>
      value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
    const terms = normalize(this.search()).trim().split(/\s+/u).filter(Boolean);
    const haystack = normalize(
      [
        text.title,
        text.text,
        text.source.author,
        text.source.work,
        ...text.tags.map((tag) => this.tagLabel(tag)),
      ].join(' '),
    );
    return terms.every((term) => haystack.includes(term));
  }

  /** Current saved library selection; the practice toolbar retains its original behavior. */
  getFilteredTextIds(): string[] {
    if (this.restoredLanguage !== this.settings.textLanguage()) this.restoreFilters();
    return this.filteredTexts().map((text) => text.id);
  }

  nextTextId(excludeId?: string, random = false): string | null {
    const ids = this.getFilteredTextIds();
    if (!ids.length) return null;
    const alternatives = ids.filter((id) => id !== excludeId);
    if (!alternatives.length) return ids[0];
    if (random) return alternatives[Math.floor(Math.random() * alternatives.length)];
    const current = ids.indexOf(excludeId ?? '');
    return ids[(current + 1) % ids.length];
  }

  protected chooseRandom(): void {
    const id = this.nextTextId(this.selectedId(), true);
    if (id) this.chooseCatalog(id);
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

  protected leaveText(event: AnimationCallbackEvent): void {
    const element = event.target as HTMLElement;
    element.setAttribute('aria-hidden', 'true');
    element.inert = true;
    if (
      this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !element.animate
    ) {
      event.animationComplete();
      return;
    }
    // Keep the departing card at its old position while current results settle.
    const width = element.getBoundingClientRect().width;
    const top = element.offsetTop;
    const left = element.offsetLeft;
    Object.assign(element.style, {
      position: 'absolute',
      width: `${width}px`,
      top: `${top}px`,
      left: `${left}px`,
      pointerEvents: 'none',
    });
    const animation = element.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 140,
      easing: 'ease-out',
    });
    void animation.finished.then(event.animationComplete, event.animationComplete);
  }
}
