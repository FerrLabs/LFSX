import { ApplicationConfig, provideZonelessChangeDetection } from '@angular/core';
import { LocationStrategy, TrailingSlashPathLocationStrategy } from '@angular/common';
import { provideHttpClient, withFetch, withInterceptors } from '@angular/common/http';
import { provideClientHydration } from '@angular/platform-browser';
import { provideContent, withMarkdownRenderer } from '@analogjs/content';
import {
  provideFileRouter,
  requestContextInterceptor,
  createRoutes,
  type Files,
  withExtraRoutes,
} from '@analogjs/router';
import { provideTelemetryErrorHandler } from '@ferrlabs/telemetry/angular';
import { siteLocaleRoutes } from '@ferrlabs/ui-ng/site-locale';

const pageFiles = import.meta.glob('./pages/**/*.page.ts') as Files;

const localeTrees = siteLocaleRoutes({
  translations: { fr: () => import('../i18n/fr.json').then((file) => file.default) },
  children: createRoutes(pageFiles),
});

export const appConfig: ApplicationConfig = {
  providers: [
    provideTelemetryErrorHandler(),
    provideZonelessChangeDetection(),
    { provide: LocationStrategy, useClass: TrailingSlashPathLocationStrategy },
    provideFileRouter(withExtraRoutes(localeTrees)),
    provideClientHydration(),
    provideHttpClient(withFetch(), withInterceptors([requestContextInterceptor])),
    provideContent(withMarkdownRenderer()),
  ],
};
