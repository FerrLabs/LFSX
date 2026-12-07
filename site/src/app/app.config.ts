import { ApplicationConfig, LOCALE_ID, provideZonelessChangeDetection } from '@angular/core';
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
import { loadTranslations } from '@angular/localize';
import { provideI18n } from '@analogjs/router/i18n';
import { injectLocale } from '@analogjs/router/tokens';
import { DEFAULT_LOCALE, LOCALES } from './i18n/locales';
import { provideTelemetryErrorHandler } from '@ferrlabs/telemetry/angular';

const pageFiles = import.meta.glob('./pages/**/*.page.ts') as Files;

const localizedRoutes = LOCALES.map((locale) => ({ path: locale, children: createRoutes(pageFiles) }));

export const appConfig: ApplicationConfig = {
  providers: [
    provideTelemetryErrorHandler(),
    provideZonelessChangeDetection(),
    provideFileRouter(withExtraRoutes(localizedRoutes)),
    provideClientHydration(),
    provideHttpClient(withFetch(), withInterceptors([requestContextInterceptor])),
    provideContent(withMarkdownRenderer()),
    provideI18n({
      defaultLocale: DEFAULT_LOCALE,
      locales: [...LOCALES],
      loader: async (locale) => {
        loadTranslations((await import(`../i18n/${locale}.json`)).default);
        return {};
      },
    }),
    { provide: LOCALE_ID, useFactory: () => injectLocale() ?? 'en' },
  ],
};
