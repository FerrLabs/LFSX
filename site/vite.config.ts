import { defineConfig } from 'vite';
import { readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import analog from '@analogjs/platform';
import angular from '@analogjs/vite-plugin-angular';
import tailwindcss from '@tailwindcss/vite';
import { nitro } from 'nitro/vite';
import { LOCALES, DEFAULT_LOCALE } from './src/app/i18n/locales';

const here = dirname(fileURLToPath(import.meta.url));

// Every page under `src/content/docs-en`, which `pnpm sync:docs` derives from
// `docs/`. Read here rather than listed, so a new doc page is prerendered by
// existing alone and the build cannot disagree with the directory.
function docSlugs(): string[] {
  return readdirSync(join(here, 'src/content/docs-en'))
    .filter((name) => name.endsWith('.md'))
    .map((name) => name.replace(/\.md$/, ''));
}

const prerenderRoutes = ['/', '/404', ...docSlugs().map((slug) => `/docs/${slug}/`)];

export default defineConfig({
  build: {
    target: ['es2022'],
  },
  resolve: {
    dedupe: [
      '@angular/core',
      '@angular/common',
      '@angular/platform-browser',
      '@angular/router',
      '@angular/forms',
    ],
  },
  optimizeDeps: {
    include: ['@ferrlabs/ui-ng', '@ferrlabs/ui-ng/docs', '@ferrlabs/ui-ng/markdown'],
  },
  ssr: {
    noExternal: ['@ferrlabs/ui-ng', '@angular/cdk'],
  },
  plugins: [
    analog({
      static: true,
      // Prerenders every route under each locale prefix and sets `lang` on
      // the page. The copies under the default locale are skipped below: the
      // English pages live at the root and nginx redirects `/en/...` there.
      i18n: {
        defaultLocale: DEFAULT_LOCALE,
        locales: [...LOCALES],
      },
      content: {
        highlighter: 'prism',
      },
      prerender: {
        routes: prerenderRoutes,
      },
    }),
    angular(),
    nitro({
      prerender: {
        ignore: [new RegExp(`^/${DEFAULT_LOCALE}(?:/|$)`)],
      },
    }),
    tailwindcss(),
  ],
});
