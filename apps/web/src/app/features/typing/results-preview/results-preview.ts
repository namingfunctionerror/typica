import { Component, computed, inject, signal, viewChild } from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { Brand } from '../../../shared/brand/brand';
import { assessText, MIN_ASSESSMENT_LENGTH } from '../domain/text-assessment';
import { speedInUnit } from '../domain/typing-metrics';
import { calculateTypingScore } from '../domain/typing-score';
import { getResultAppearance, type ResultOrigin } from '../domain/result-appearance';
import { ResultsContent, type ResultPresentation } from '../results-content/results-content';
import { ResultSurface } from '../../../shared/result-surface/result-surface';
import { ResultsDialog } from '../results-dialog/results-dialog';

interface ResultExample {
  readonly id: string;
  readonly titleKey: string;
  readonly descriptionKey: string;
  readonly range: { min: number; max?: number };
  readonly result: ResultPresentation;
}

@Component({
  selector: 'app-results-preview',
  imports: [TranslatePipe, Brand, ResultsContent, ResultsDialog, ResultSurface],
  templateUrl: './results-preview.html',
  styleUrl: './results-preview.scss',
})
export class ResultsPreview {
  protected readonly settings = inject(AppSettingsStore);
  private readonly translate = inject(TranslateService);
  private readonly dialog = viewChild.required(ResultsDialog);
  protected readonly selectedIndex = signal(0);
  protected readonly rarityOf = getResultAppearance;
  protected readonly wholeScore = Math.floor;
  protected readonly examples = computed<readonly ResultExample[]>(() => {
    const russian = this.settings.language() === 'ru';
    const text = (
      russian
        ? 'Тихий сад просыпается на рассвете. Свет скользит по листьям, а узкая дорожка ведёт к реке. '
        : 'The quiet garden wakes at dawn. Light moves across the leaves, and a narrow path leads to the river. '
    )
      .repeat(18)
      .slice(0, 1200);
    const tiers = [
      { speed: 125, errors: 20, min: 0, max: 149 },
      { speed: 210, errors: 15, min: 150, max: 249 },
      { speed: 325, errors: 10, min: 250, max: 399 },
      { speed: 485, errors: 5, min: 400, max: 599 },
      { speed: 730, errors: 0, min: 600 },
    ].map(({ speed, errors, min, max }) => {
      const result = this.exampleResult(
        text.slice(0, speed >= 485 ? 1200 : 900),
        speed,
        errors,
        'resultsGallery.demoPassage',
        'catalog',
      );
      const rarity = getResultAppearance(result);
      return {
        id: rarity,
        titleKey: 'resultsGallery.scoreExample',
        descriptionKey: max
          ? 'resultsGallery.tierDescription'
          : 'resultsGallery.legendaryDescription',
        range: { min, max },
        result,
      };
    });
    return [
      ...tiers,
      {
        id: 'short',
        titleKey: 'resultsGallery.shortTitle',
        descriptionKey: 'resultsGallery.shortDescription',
        range: { min: 0 },
        result: {
          ...this.exampleResult(
            russian ? 'Тихое утро.' : 'A quiet morning.',
            180,
            0,
            'resultsGallery.demoShort',
            'catalog',
          ),
          averageKeyIntervalMs: null,
        },
      },
      {
        id: 'unrated',
        titleKey: 'resultsGallery.unsupportedTitle',
        descriptionKey: 'resultsGallery.unsupportedDescription',
        range: { min: 0 },
        result: this.exampleResult(
          text + ' 日本語',
          320,
          4,
          'resultsGallery.demoUnsupported',
          'custom',
        ),
      },
      {
        id: 'custom',
        titleKey: 'resultsGallery.customTitle',
        descriptionKey: 'resultsGallery.customDescription',
        range: { min: 0 },
        result: this.exampleResult(text, 730, 0, 'resultsGallery.demoCustom', 'custom'),
      },
    ];
  });

  protected openExample(index: number): void {
    this.selectedIndex.set(index);
    this.dialog().open();
  }

  private exampleResult(
    text: string,
    cpm: number,
    errors: number,
    titleKey: string,
    origin: ResultOrigin,
  ): ResultPresentation {
    const assessment = assessText(text);
    const characters = assessment.characterCount;
    const elapsedMs = ((characters - errors) * 60_000) / cpm;
    const seconds = Math.floor(elapsedMs / 1000);
    const unit = this.settings.speedUnit();
    return {
      origin,
      score: calculateTypingScore(cpm, errors, characters),
      speed: Math.round(speedInUnit(cpm, unit)),
      unit: this.translate.instant(`units.${unit}`),
      time: `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`,
      typedCharacters: characters,
      errors,
      errorPercentage: (errors / characters) * 100,
      averageKeyIntervalMs: elapsedMs / Math.max(1, characters - 1),
      assessment,
      shortSample: characters < MIN_ASSESSMENT_LENGTH || elapsedMs < 60_000,
      passageTitle: this.translate.instant(titleKey),
    };
  }
}
