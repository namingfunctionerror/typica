import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, it, expect, vi } from 'vitest';
import { AnalyticsService, type PracticeEventProperties } from './analytics.service';
import {
  ANALYTICS_PRODUCTION,
  POSTHOG_CONFIG,
  POSTHOG_LOADER,
  type AnalyticsClient,
  type AnalyticsConfig,
} from './posthog.config';

const productionConfig: AnalyticsConfig = {
  projectToken: 'phc_test_public_project_token',
  apiHost: 'https://eu.i.posthog.com',
  allowedHosts: ['typica.example'],
};
const properties: PracticeEventProperties = {
  mode: 'practice',
  language: 'en',
  source: 'custom',
};

function setup(
  options: {
    config?: Partial<AnalyticsConfig>;
    production?: boolean;
    hostname?: string;
    browser?: boolean;
  } = {},
) {
  const client = { init: vi.fn(), capture: vi.fn() } satisfies AnalyticsClient;
  const loader = vi.fn<() => Promise<AnalyticsClient>>().mockResolvedValue(client);
  TestBed.configureTestingModule({
    providers: [
      {
        provide: DOCUMENT,
        useValue: {
          defaultView:
            options.browser === false
              ? null
              : { location: { hostname: options.hostname ?? 'typica.example' } },
        },
      },
      { provide: POSTHOG_CONFIG, useValue: { ...productionConfig, ...options.config } },
      { provide: POSTHOG_LOADER, useValue: loader },
      ...(options.production === undefined
        ? []
        : [{ provide: ANALYTICS_PRODUCTION, useValue: options.production }]),
    ],
  });
  return { service: TestBed.inject(AnalyticsService), client, loader };
}

describe('AnalyticsService', () => {
  it('does not import the SDK in Angular development mode', () => {
    const { service, loader } = setup();
    service.initialize();
    service.practiceStarted(properties);
    service.practiceCompleted(properties);
    expect(loader).not.toHaveBeenCalled();
  });

  it.each([
    { config: { projectToken: '' } },
    { config: { apiHost: '' } },
    { config: { apiHost: 'http://eu.i.posthog.com' } },
    { config: { apiHost: 'https://eu.i.posthog.com.attacker.example' } },
    { config: { apiHost: 'https://eu.i.posthog.com/other-path' } },
    { config: { allowedHosts: [] } },
    { config: { allowedHosts: ['*.example'] } },
    { hostname: 'preview.typica.example' },
    { hostname: 'localhost' },
    { browser: false },
  ])('never imports or captures without complete production configuration: %j', (options) => {
    const { service, loader, client } = setup({ production: true, ...options });
    service.initialize();
    service.practiceStarted(properties);
    service.practiceCompleted(properties);
    expect(loader).not.toHaveBeenCalled();
    expect(client.init).not.toHaveBeenCalled();
    expect(client.capture).not.toHaveBeenCalled();
  });

  it.each(['https://eu.i.posthog.com', 'https://us.i.posthog.com/'])(
    'initializes once with explicit privacy settings for %s',
    async (apiHost) => {
      const { service, client, loader } = setup({ production: true, config: { apiHost } });
      expect(service.initialize()).toBeUndefined();
      service.initialize();
      await Promise.resolve();
      service.initialize();
      expect(loader).toHaveBeenCalledTimes(1);
      expect(client.init).toHaveBeenCalledExactlyOnceWith(productionConfig.projectToken, {
        api_host: apiHost,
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
      // Automatic pageviews belong to the SDK; initializing the service emits no manual duplicate.
      expect(client.capture).not.toHaveBeenCalled();
    },
  );

  it('flushes queued lifecycle events once in order and copies only approved properties', async () => {
    const { service, client, loader } = setup({ production: true });
    let resolve!: (value: AnalyticsClient) => void;
    loader.mockReturnValue(new Promise((accept) => (resolve = accept)));
    const input = {
      ...properties,
      text: 'private custom text',
      keystrokes: ['x'],
      guestToken: 'secret guest token',
      score: 99,
      mode: 'practice' as const,
      language: 'en',
    };
    service.practiceStarted(input);
    service.practiceCompleted(input);
    input.language = 'ru';
    expect(client.capture).not.toHaveBeenCalled();
    resolve(client);
    await Promise.resolve();
    service.initialize();
    expect(client.capture.mock.calls).toEqual([
      ['practice_started', properties],
      ['practice_completed', properties],
    ]);
    service.practiceStarted({ mode: 'timed', language: 'pt-PT', source: 'generated' });
    expect(client.capture).toHaveBeenLastCalledWith('practice_started', {
      mode: 'timed',
      language: 'pt-PT',
      source: 'generated',
    });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('rejects content disguised as an analytics dimension', async () => {
    const { service, client } = setup({ production: true });
    service.initialize();
    await Promise.resolve();
    service.practiceStarted({ ...properties, language: 'private custom text' });
    service.practiceStarted({ ...properties, mode: 'private text' as 'practice' });
    service.practiceStarted({ ...properties, source: 'private text' as 'custom' });
    expect(client.capture).not.toHaveBeenCalled();
  });

  it('bounds pending events while a lazy import is unresolved', async () => {
    const { service, client, loader } = setup({ production: true });
    let resolve!: (value: AnalyticsClient) => void;
    loader.mockReturnValue(new Promise((accept) => (resolve = accept)));
    for (let index = 0; index < 100; index++) service.practiceStarted(properties);
    resolve(client);
    await Promise.resolve();
    expect(client.capture).toHaveBeenCalledTimes(20);
    service.practiceCompleted(properties);
    expect(client.capture).toHaveBeenCalledTimes(21);
  });

  it('discards queued events when lazy loading fails without retrying on each keystroke', async () => {
    const { service, client, loader } = setup({ production: true });
    loader.mockRejectedValue(new Error('Blocked import'));
    expect(() => service.practiceStarted(properties)).not.toThrow();
    await Promise.resolve();
    service.practiceCompleted(properties);
    service.initialize();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(client.capture).not.toHaveBeenCalled();
  });

  it('isolates synchronous loader failures', () => {
    const { service, loader } = setup({ production: true });
    loader.mockImplementation(() => {
      throw new Error('Unavailable loader');
    });
    expect(() => service.practiceStarted(properties)).not.toThrow();
    service.initialize();
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('isolates SDK initialization failures', async () => {
    const { service, client } = setup({ production: true });
    client.init.mockImplementation(() => {
      throw new Error('Blocked storage');
    });
    service.practiceStarted(properties);
    await Promise.resolve();
    expect(() => service.practiceCompleted(properties)).not.toThrow();
    expect(client.capture).not.toHaveBeenCalled();
  });

  it('isolates capture failures and keeps later events usable', async () => {
    const { service, client } = setup({ production: true });
    client.capture.mockImplementationOnce(() => {
      throw new Error('Blocked request');
    });
    service.practiceStarted(properties);
    await Promise.resolve();
    expect(() => service.practiceCompleted(properties)).not.toThrow();
    expect(client.capture).toHaveBeenCalledTimes(2);
    expect(client.capture).toHaveBeenLastCalledWith('practice_completed', properties);
  });
});
