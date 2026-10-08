import {
  ApplicationConfig,
  inject,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideTranslateService } from '@ngx-translate/core';
import { AppSettingsStore } from './state/app-settings.store';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideTranslateService(),
    provideAppInitializer(() => inject(AppSettingsStore).initialize()),
  ],
};
