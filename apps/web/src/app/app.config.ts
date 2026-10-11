import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideTranslateService } from '@ngx-translate/core';
import { AppSettingsStore } from './state/app-settings.store';
import { AnalyticsService } from './analytics/analytics.service';
import { ROUTE_TRANSITION } from './routing/route-transition';
import { PageTransitionService } from './routing/page-transition.service';

export const appConfig: ApplicationConfig = {
  providers: [
    { provide: ROUTE_TRANSITION, useExisting: PageTransitionService },
    provideBrowserGlobalErrorListeners(),
    provideTranslateService(),
    provideAppInitializer(() => inject(AppSettingsStore).initialize()),
    provideAppInitializer(() => inject(AnalyticsService).initialize()),
  ],
};
