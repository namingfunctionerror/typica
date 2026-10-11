import { InjectionToken } from '@angular/core';
import type { SiteRoute } from './site-routes';

export interface RouteTransition {
  run(from: SiteRoute, to: SiteRoute, update: () => void, animate?: boolean): void;
}

// Keep routing synchronous when no browser animation provider is installed.
export const ROUTE_TRANSITION = new InjectionToken<RouteTransition>('route transition');
