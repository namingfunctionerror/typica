import {
  backspace,
  createSession,
  typeText,
  type TypingOptions,
} from '../../domain/typing-session';
import { getMetrics, type TypingMetrics } from '../../domain/typing-metrics';

export type MetricDemoKind = 'speed' | 'errors' | 'progress';
export interface MetricDemoFrame {
  readonly text: string;
  readonly key: string;
  readonly delay: number;
  readonly metrics: TypingMetrics;
  readonly errorExample: boolean;
}

/** Precompute a tiny, isolated practice using the same reducers and metrics as the exercise. */
export function metricDemoFrames(
  target: string,
  kind: MetricDemoKind,
  options: TypingOptions,
): readonly MetricDemoFrame[] {
  let session = createSession(target);
  let now = 0;
  const frames: MetricDemoFrame[] = [];
  const push = (key: string, delay = 260, errorExample = false) =>
    frames.push({
      text: session.input.join(''),
      key,
      delay,
      metrics: getMetrics(session, now),
      errorExample,
    });
  const type = (text: string, delay = 260, errorExample = false) => {
    now += 260;
    session = typeText(session, text, now, options);
    push(text, delay, errorExample);
  };
  push('', 700);
  while (session.input.length < session.characters.length) {
    if (
      kind === 'errors' &&
      session.characters.length >= 5 &&
      session.input.length === 2 &&
      session.errors === 0
    ) {
      const wrong = () => (session.characters[session.input.length] === 'x' ? 'z' : 'x');
      type(wrong(), options.stopOnError ? 1100 : 260, true);
      if (!options.stopOnError) type(wrong(), 1100, true);
      do {
        now += 400;
        session = backspace(session, options);
        push('Backspace', 500);
      } while (session.input.length > 2);
    }
    type(
      session.characters[session.input.length],
      session.input.length === session.characters.length - 1 ? 1600 : 260,
    );
  }
  return frames;
}

/** Keep a useful incomplete example visible when motion is disabled. */
export function metricDemoStillIndex(frames: readonly MetricDemoFrame[]): number {
  for (let index = frames.length - 1; index >= 0; index--) {
    if (frames[index].errorExample) return index;
  }
  return Math.max(0, frames.length - 3);
}
