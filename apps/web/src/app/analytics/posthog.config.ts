import { InjectionToken, isDevMode } from '@angular/core';
import type { PostHog } from 'posthog-js';

export interface AnalyticsConfig {
  readonly projectToken: string;
  readonly apiHost: string;
  /** Exact production location.hostname values, without schemes, paths, ports, or wildcards. */
  readonly allowedHosts: readonly string[];
}

/** Public browser configuration. This is a project token, never a personal API key. */
export const posthogConfig: AnalyticsConfig = {
  projectToken: 'phc_ynJ5xu7H9oNccX5sqEEEFJv6eFrcmjr4HvErg2PDLmWp',
  apiHost: 'https://eu.i.posthog.com',
  allowedHosts: ['typica.run'],
};

export const POSTHOG_CONFIG = new InjectionToken<AnalyticsConfig>('PostHog config', {
  providedIn: 'root',
  factory: () => posthogConfig,
});

export const ANALYTICS_PRODUCTION = new InjectionToken<boolean>('Analytics production mode', {
  providedIn: 'root',
  factory: () => !isDevMode(),
});

export type AnalyticsClient = Pick<PostHog, 'init' | 'capture'>;

export const POSTHOG_LOADER = new InjectionToken<() => Promise<AnalyticsClient>>('PostHog loader', {
  providedIn: 'root',
  factory: () => async () => (await import('posthog-js')).default,
});
