import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import type { AttemptFinish, AttemptStart, TextAssessment } from '@typica/contracts';

export const MAX_DURATION_MS = 7 * 24 * 60 * 60 * 1_000;
const count = z.number().int().min(0).max(10_000_000);
const duration = z.number().finite().min(0).max(MAX_DURATION_MS);
export const languageSchema = z
  .string()
  .regex(/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/)
  .max(35);
export const idSchema = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
export const rulesSchema = z
  .object({
    stopOnError: z.boolean(),
    mergeErrors: z.boolean(),
    recoverPauseTime: z.boolean(),
  })
  .strict();
const featuresSchema = z
  .object({
    shiftRatio: z.number().finite().min(0).max(1),
    modifierSwitchRatio: z.number().finite().min(0).max(1),
    symbolRatio: z.number().finite().min(0).max(1),
    sameFingerRatio: z.number().finite().min(0).max(1),
    burstConcentration: z.number().finite().min(0).max(3),
  })
  .strict();

export const assessmentSchema = z
  .object({
    version: z.string().min(1).max(80),
    characterCount: count,
    lengthBand: z.enum(['short', 'medium', 'long', 'extended']),
    language: z.string().min(2).max(35),
    profile: z.string().min(1).max(80).nullable(),
    status: z.enum(['rated', 'too-short', 'unsupported']),
    reason: z
      .enum(['too-short', 'no-letters', 'repetitive-content', 'unsupported-characters'])
      .nullable(),
    difficulty: z.number().finite().min(0).max(100).nullable(),
    difficultyBand: z.enum(['easy', 'moderate', 'hard', 'expert', 'extreme']).nullable(),
    unsupportedCharacters: z.array(z.string().max(64)).max(2_000),
    features: featuresSchema.nullable(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.status === 'rated') {
      if (
        value.difficulty === null ||
        value.difficultyBand === null ||
        value.reason !== null ||
        !value.features ||
        !value.profile
      ) {
        context.addIssue({
          code: 'custom',
          message: 'Rated assessment requires complete difficulty metadata',
        });
      }
      if (value.difficulty !== null) {
        const band =
          value.difficulty < 20
            ? 'easy'
            : value.difficulty < 40
              ? 'moderate'
              : value.difficulty < 60
                ? 'hard'
                : value.difficulty < 80
                  ? 'expert'
                  : 'extreme';
        if (value.difficultyBand !== band)
          context.addIssue({
            code: 'custom',
            message: 'Difficulty band does not match difficulty',
          });
      }
    } else if (
      value.difficulty !== null ||
      value.difficultyBand !== null ||
      value.reason === null
    ) {
      context.addIssue({ code: 'custom', message: 'Unrated assessment must not claim difficulty' });
    }
    const lengthBand =
      value.characterCount < 500
        ? 'short'
        : value.characterCount < 800
          ? 'medium'
          : value.characterCount < 1200
            ? 'long'
            : 'extended';
    if (value.lengthBand !== lengthBand)
      context.addIssue({ code: 'custom', message: 'Length band does not match character count' });
  });

export const startSchema = z
  .object({
    id: idSchema,
    origin: z.enum(['catalog', 'custom']),
    textVersionId: idSchema.nullable(),
    language: languageSchema,
    totalCharacters: z.number().int().min(1).max(100_000),
    startedAt: timestamp,
    rules: rulesSchema,
    keyboardPlatform: z.enum(['mac', 'windows']),
  })
  .strict();

export const finishSchema = startSchema
  .extend({
    finishedAt: timestamp,
    activeDurationMs: duration,
    typedCharacters: count,
    correctCharacters: count,
    scoringErrors: count,
    displayErrors: count,
    countedInputs: count,
    averageKeyIntervalMs: duration.nullable(),
    keyIntervalSamples: count,
    pausedDurationMs: duration,
    recoveredDurationMs: duration,
    rulesChanges: z
      .array(z.object({ elapsedMs: duration, rules: rulesSchema }).strict())
      .max(1_000),
    assessment: assessmentSchema.nullable(),
  })
  .strict();

export function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    throw new BadRequestException({
      message: 'Invalid request',
      errors: parsed.error.issues.map(({ path, message }) => ({ path: path.join('.'), message })),
    });
  }
  return parsed.data;
}

export function validateStart(body: unknown, id: string): AttemptStart {
  parse(idSchema, id);
  const value = parse(startSchema, body);
  if (value.id !== id) throw new BadRequestException('Attempt ID must match the URL');
  if ((value.origin === 'catalog') !== (value.textVersionId !== null)) {
    throw new BadRequestException('Origin and text version do not match');
  }
  if (value.origin === 'custom' && value.totalCharacters > 2_000) {
    throw new BadRequestException('Custom texts are limited to 2000 graphemes');
  }
  if (Date.parse(value.startedAt) > Date.now() + 5 * 60_000) {
    throw new BadRequestException('Start time is in the future');
  }
  return value;
}

export function validateFinish(body: unknown, id: string): AttemptFinish {
  const value = parse(finishSchema, body);
  validateStart(startOf(value), id);
  const wallDuration = Date.parse(value.finishedAt) - Date.parse(value.startedAt);
  if (
    wallDuration < 0 ||
    wallDuration > MAX_DURATION_MS ||
    Date.parse(value.finishedAt) > Date.now() + 5 * 60_000
  ) {
    throw new BadRequestException('Invalid finish time');
  }
  if (
    Math.abs(
      value.activeDurationMs + value.pausedDurationMs + value.recoveredDurationMs - wallDuration,
    ) > 2_000
  ) {
    throw new BadRequestException('Durations do not match the attempt wall time');
  }
  if (
    value.typedCharacters !== value.totalCharacters ||
    value.correctCharacters > value.typedCharacters
  ) {
    throw new BadRequestException('A completed attempt must cover the full text');
  }
  if (
    value.displayErrors > value.scoringErrors ||
    value.countedInputs < 1 ||
    value.countedInputs < value.displayErrors ||
    value.scoringErrors < value.typedCharacters - value.correctCharacters
  ) {
    throw new BadRequestException('Invalid error counters');
  }
  if (
    (value.keyIntervalSamples === 0) !== (value.averageKeyIntervalMs === null) ||
    (value.averageKeyIntervalMs !== null && value.averageKeyIntervalMs <= 0)
  ) {
    throw new BadRequestException('Invalid input interval statistics');
  }
  if (value.rulesChanges.some((change) => change.elapsedMs > wallDuration + 2_000)) {
    throw new BadRequestException('Rule changes fall outside the attempt');
  }
  const finalRules = value.rulesChanges.at(-1)?.rules ?? value.rules;
  if (finalRules.stopOnError && value.correctCharacters !== value.totalCharacters) {
    throw new BadRequestException('Stop-on-error completion requires all positions to be correct');
  }
  if (
    value.recoveredDurationMs > 0 &&
    !value.rules.recoverPauseTime &&
    !value.rulesChanges.some((change) => change.rules.recoverPauseTime)
  ) {
    throw new BadRequestException('Recovered duration requires time recovery to have been enabled');
  }
  if (value.assessment && value.assessment.characterCount !== value.totalCharacters) {
    throw new BadRequestException('Assessment length does not match the attempt');
  }
  return value as AttemptFinish;
}

export function startOf(value: AttemptStart): AttemptStart {
  const {
    id,
    origin,
    textVersionId,
    language,
    totalCharacters,
    startedAt,
    rules,
    keyboardPlatform,
  } = value;
  return {
    id,
    origin,
    textVersionId,
    language,
    totalCharacters,
    startedAt,
    rules,
    keyboardPlatform,
  };
}

export function asAssessment(value: unknown): TextAssessment {
  return parse(assessmentSchema, value) as TextAssessment;
}
