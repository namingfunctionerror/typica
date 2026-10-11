import { DOCUMENT, Injectable, inject } from '@angular/core';
import { isLanguage } from '../i18n/languages';
import {
  ANALYTICS_PRODUCTION,
  POSTHOG_CONFIG,
  POSTHOG_LOADER,
  type AnalyticsClient,
} from './posthog.config';

export interface PracticeEventProperties {
  readonly mode: 'practice' | 'timed';
  readonly language: string;
  readonly source: 'catalog' | 'custom' | 'generated';
}

type PracticeEvent = {
  name: 'practice_started' | 'practice_completed';
  properties: PracticeEventProperties;
};

const INGEST_HOSTS = ['https://us.i.posthog.com', 'https://eu.i.posthog.com'];
const MAX_PENDING_EVENTS = 20;

@Injectable({ providedIn: 'root' })
export class AnalyticsService {
  private readonly config = inject(POSTHOG_CONFIG);
  private readonly production = inject(ANALYTICS_PRODUCTION);
  private readonly document = inject(DOCUMENT);
  private readonly loadClient = inject(POSTHOG_LOADER);
  private state: 'idle' | 'disabled' | 'loading' | 'ready' | 'failed' = 'idle';
  private client: AnalyticsClient | null = null;
  private readonly pending: PracticeEvent[] = [];

  /** Optional analytics must never delay bootstrap or import its SDK on development hosts. */
  initialize(): void {
    if (this.state !== 'idle') return;
    const hostname = this.document.defaultView?.location.hostname;
    if (
      !this.production ||
      !hostname ||
      !this.config.projectToken.trim() ||
      !INGEST_HOSTS.includes(this.config.apiHost.replace(/\/$/, '')) ||
      !this.config.allowedHosts.includes(hostname)
    ) {
      this.state = 'disabled';
      return;
    }
    this.state = 'loading';
    void this.initializeClient();
  }

  practiceStarted(properties: PracticeEventProperties): void {
    this.capture('practice_started', properties);
  }

  practiceCompleted(properties: PracticeEventProperties): void {
    this.capture('practice_completed', properties);
  }

  private async initializeClient(): Promise<void> {
    try {
      const client = await this.loadClient();
      client.init(this.config.projectToken, {
        api_host: this.config.apiHost,
        capture_pageview: 'history_change',
        capture_pageleave: true,
        persistence: 'localStorage',
        person_profiles: 'never',
        disable_capture_url_hashes: true,
        autocapture: false,
        disable_session_recording: true,
        disable_surveys: true,
        disable_web_experiments: true,
        disable_external_dependency_loading: true,
        capture_heatmaps: false,
        rageclick: false,
        capture_dead_clicks: false,
        capture_exceptions: false,
        capture_performance: false,
        advanced_disable_flags: true,
      });
      this.client = client;
      this.state = 'ready';
      for (const event of this.pending.splice(0)) this.send(event);
    } catch {
      this.state = 'failed';
      this.pending.length = 0;
      // Blocked storage, network, or SDK failures cannot interrupt a typing session.
    }
  }

  private capture(name: PracticeEvent['name'], properties: PracticeEventProperties): void {
    this.initialize();
    if (this.state !== 'loading' && this.state !== 'ready') return;
    if (
      !isLanguage(properties.language) ||
      !['practice', 'timed'].includes(properties.mode) ||
      !['catalog', 'custom', 'generated'].includes(properties.source)
    )
      return;
    // Copy only the three approved dimensions; never forward a store/session or text payload.
    const event: PracticeEvent = {
      name,
      properties: {
        mode: properties.mode,
        language: properties.language,
        source: properties.source,
      },
    };
    if (this.state === 'ready') this.send(event);
    else if (this.pending.length < MAX_PENDING_EVENTS) this.pending.push(event);
  }

  private send(event: PracticeEvent): void {
    try {
      this.client?.capture(event.name, event.properties);
    } catch {
      // Analytics is best effort, including when blocked by a browser extension.
    }
  }
}
