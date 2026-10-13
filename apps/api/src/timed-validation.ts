import { z } from 'zod';
import { isLanguage, MAX_TIMED_INPUT_UNITS, segmentText } from '@typica/typing-core';
import { parse } from './validation.js';
import type { TimedTestFinish } from '@typica/contracts';
import type { WordOptions } from '@typica/typing-core';

export const timedOptionsSchema = z
  .object({
    language: z.string().refine(isLanguage, 'Unsupported test language'),
    numbers: z.boolean(),
    punctuation: z.boolean(),
  })
  .strict();

const typedValue = z
  .string()
  .min(1)
  .max(128)
  .refine((value) => {
    const characters = segmentText(value);
    return (
      characters.length <= 8 &&
      characters.every((character) => character === ' ' || !/[\p{Cc}\p{Cf}\s]/u.test(character))
    );
  }, 'Input must contain 1–8 printable graphemes');

const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('type'), value: typedValue }).strict(),
  z.object({ type: z.literal('erase') }).strict(),
]);

export const timedFinishSchema = z
  .object({
    events: z.array(eventSchema).max(MAX_TIMED_INPUT_UNITS),
  })
  .strict()
  .refine(
    (transcript) => timedInputUnits(transcript) <= MAX_TIMED_INPUT_UNITS,
    'Transcript exceeds the input limit',
  );

export function timedInputUnits(batch: TimedTestFinish): number {
  return batch.events.reduce(
    (sum, event) => sum + (event.type === 'erase' ? 1 : segmentText(event.value).length),
    0,
  );
}

export function validateTimedOptions(body: unknown): WordOptions {
  return parse(timedOptionsSchema, body) as WordOptions;
}

export function validateTimedCreation(body: unknown): { previewToken: string } {
  return parse(
    z
      .object({
        previewToken: z
          .string()
          .max(64_000)
          .regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/),
      })
      .strict(),
    body,
  );
}

export function validateTimedFinish(body: unknown): TimedTestFinish {
  return parse(timedFinishSchema, body);
}
