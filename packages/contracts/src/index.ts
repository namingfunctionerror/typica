import type { TextAssessment } from '@typica/typing-core';
export type { TextAssessment } from '@typica/typing-core';

export interface CatalogLanguage {
  code: string;
  nativeName: string;
  direction: 'ltr' | 'rtl';
}
export interface TextSource {
  kind: 'literature';
  author: string;
  work: string;
  url: string;
}
export interface CatalogText {
  id: string;
  versionId: string;
  version: number;
  language: string;
  title: string;
  category: string;
  tags: readonly string[];
  text: string;
  source: TextSource;
  assessment: TextAssessment;
}
export interface CatalogResponse {
  languages: CatalogLanguage[];
  texts: CatalogText[];
}
export interface AttemptRules {
  stopOnError: boolean;
  mergeErrors: boolean;
  recoverPauseTime: boolean;
}
export interface RulesChange {
  elapsedMs: number;
  rules: AttemptRules;
}
export interface AttemptStart {
  id: string;
  origin: 'catalog' | 'custom';
  textVersionId: string | null;
  language: string;
  totalCharacters: number;
  startedAt: string;
  rules: AttemptRules;
  keyboardPlatform: string;
}
export interface AttemptFinish extends AttemptStart {
  finishedAt: string;
  activeDurationMs: number;
  typedCharacters: number;
  correctCharacters: number;
  scoringErrors: number;
  displayErrors: number;
  countedInputs: number;
  averageKeyIntervalMs: number | null;
  keyIntervalSamples: number;
  pausedDurationMs: number;
  recoveredDurationMs: number;
  rulesChanges: RulesChange[];
  /** Custom text contents stay in the browser; its assessment is client reported. */
  assessment: TextAssessment | null;
}
export interface SavedAttempt extends AttemptFinish {
  status: 'completed';
  textId: string | null;
  title: string | null;
  cpm: number;
  score: number;
  errorRatio: number;
  scoreVersion: string;
  receivedAt: string;
}
export interface HistoryResponse {
  items: HistoryAttempt[];
  total: number;
  page: number;
  pageSize: number;
}
/** Practice scoring and timed metrics are distinct result models. */
export type HistoryAttempt = SavedPracticeAttempt | SavedTimedAttempt;
export interface SavedPracticeAttempt extends SavedAttempt {
  kind: 'practice';
}
export interface SavedTimedAttempt {
  kind: 'timed';
  id: string;
  status: 'finished';
  language: string;
  startedAt: string;
  /** The server-owned test deadline, independent of finish delivery time. */
  finishedAt: string;
  durationMs: 30000;
  options: import('@typica/typing-core').WordOptions;
  metrics: import('@typica/typing-core').TimedMetrics;
}
export interface CatalogProgress {
  completedTextIds: string[];
  lastStartedTextId: string | null;
}

/** Stateless server-issued target. Preparing it creates no attempt or history entry. */
export interface TimedTestPreview {
  readonly id: string;
  readonly options: import('@typica/typing-core').WordOptions;
  readonly text: string;
  readonly previewToken: string;
  readonly expiresAt: number;
}

/** A timed test's options, generated target, timing and result are server-owned. */
export interface TimedTestSnapshot {
  readonly id: string;
  readonly options: import('@typica/typing-core').WordOptions;
  readonly status: 'ready' | 'running' | 'finished' | 'abandoned';
  /** Included on preparation and recovery reads; mutations do not resend the target. */
  readonly text?: string;
  readonly metrics: import('@typica/typing-core').TimedMetrics | null;
  readonly durationMs: 30000;
  readonly serverNow: number;
  readonly startedAt: number | null;
  readonly deadlineAt: number | null;
  readonly submitDeadlineAt: number | null;
  readonly maxInputUnits: number;
}

export type TimedTestEvent =
  { readonly type: 'type'; readonly value: string } | { readonly type: 'erase' };

export interface TimedTestFinish {
  /** Ordered input actions. Their claimed timing is deliberately not accepted or trusted. */
  readonly events: readonly TimedTestEvent[];
}

export type AuthProvider = 'google' | 'apple';
export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
  hasPassword: boolean;
}
export interface AuthSession {
  accountsEnabled: boolean;
  user: AuthUser | null;
  profileId: string | null;
  providers: AuthProvider[];
  /** Account exists, but its initial verification email could not be delivered. */
  verificationDeliveryFailed?: boolean;
}
