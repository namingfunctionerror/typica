import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { captureAccountAction } from './app/features/auth/account-token';

// Remove one-time credentials before app initializers (including analytics) can observe the URL.
captureAccountAction(window);
bootstrapApplication(App, appConfig).catch((err) => console.error(err));
