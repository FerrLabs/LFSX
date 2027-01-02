import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium, type Browser, type Page } from 'playwright';

const BASE_URL = process.env['BASE_URL'] ?? 'http://localhost:8080';
const SITE_ORIGINS = [new URL(BASE_URL).origin, 'https://lfsx.dev'];

const french: Record<string, string> = JSON.parse(
  readFileSync(new URL('../src/i18n/fr.json', import.meta.url), 'utf8'),
);
const ENGLISH_H1 = 'Git LFS on a disk you own.';
const ENGLISH_NOT_FOUND = 'That page is not here';

const docSlugs = readdirSync(new URL('../../docs', import.meta.url))
  .filter((name) => name.endsWith('.md'))
  .map((name) => name.replace(/\.md$/, ''));

let browser: Browser;
let page: Page;
const consoleMessages: string[] = [];

before(async () => {
  browser = await chromium.launch();
  page = await browser.newPage();
  page.on('console', (message) => consoleMessages.push(message.text()));
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('.not-found')) return;
      document.documentElement.dataset['sawNotFound'] = 'true';
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
});

after(async () => {
  await browser.close();
});

async function hydrated(): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.waitForFunction(
    () => document.querySelector('flr-root[ng-version]') && !document.querySelector('[ngh]'),
  );
}

async function visit(path: string): Promise<number | undefined> {
  const response = await page.goto(new URL(path, BASE_URL).href);
  await hydrated();
  return response?.status();
}

async function follow(selector: string, path: string): Promise<void> {
  await page.click(selector);
  await page.waitForURL((url) => url.pathname === path);
  await hydrated();
}

const heading = () => page.locator('main h1').first().innerText();
const headingShows = (text: string) =>
  page.locator('main h1').filter({ hasText: text }).first().waitFor();
const quickStartLabel = () => page.locator('.header__sections a').nth(1).innerText();

const sawNotFound = () =>
  page.evaluate(() => document.documentElement.dataset['sawNotFound'] === 'true');

async function internalLinks(scope = 'body'): Promise<URL[]> {
  const hrefs = await page
    .locator(`${scope} a[href]:not([href^="#"]):not(.flr-locale-picker__option)`)
    .evaluateAll((anchors) => anchors.map((anchor) => (anchor as HTMLAnchorElement).href));
  return hrefs.map((href) => new URL(href)).filter((url) => SITE_ORIGINS.includes(url.origin));
}

async function switchLanguage(path: string): Promise<void> {
  await page.click('.header__lang button');
  await follow('.flr-locale-picker__option:not([aria-current])', path);
}

const markDocument = () =>
  page.evaluate(() => {
    document.documentElement.dataset['sameDocument'] = 'true';
  });
const sameDocument = () =>
  page.evaluate(() => document.documentElement.dataset['sameDocument'] === 'true');

const isFrench = (url: URL) => /^\/fr(\/|$)/.test(url.pathname);
const isEnglishDoc = (url: URL) => url.pathname.startsWith('/docs/');
const headerDocsHref = () => page.getAttribute('.header__actions > .header__link', 'href');
const languageSwitches = () => page.locator('.header__lang').count();

async function assertLinksStayFrench(scope = 'body'): Promise<void> {
  const links = await internalLinks(scope);
  assert.ok(links.length > 0);
  const escaping = links.filter((url) => !isFrench(url));
  assert.deepEqual(escaping.map(String), [], page.url());
}

async function assertOnlyDocsLinksLeaveFrench(): Promise<void> {
  const links = await internalLinks();
  assert.ok(links.some(isEnglishDoc), page.url());
  const stray = links.filter((url) => !isEnglishDoc(url) && !isFrench(url));
  assert.deepEqual(stray.map(String), [], page.url());
  const here = new URL(page.url()).pathname;
  const frenchDocs = links.filter(
    (url) => url.pathname.startsWith('/fr/docs') && url.pathname !== here,
  );
  assert.deepEqual(frenchDocs.map(String), [], page.url());
}

test('the home page stays in its language after hydration', async () => {
  await visit('/fr/');
  assert.equal(await heading(), french['landing.h1']);
  assert.equal(await quickStartLabel(), french['nav.quickstart']);
  await assertOnlyDocsLinksLeaveFrench();

  await visit('/');
  assert.equal(await heading(), ENGLISH_H1);
});

test('the French header sends its Docs link to the English docs', async () => {
  await visit('/fr/');
  assert.equal(await headerDocsHref(), '/docs/quickstart');
  await follow('.header__actions > .header__link', '/docs/quickstart');
  assert.equal(await page.getAttribute('html', 'lang'), 'en');
  assert.equal(await quickStartLabel(), 'Quick start');
});

test('a docs page offers no language switch and names the English URL as canonical', async () => {
  for (const prefix of ['', '/fr']) {
    await visit(`${prefix}/docs/why/`);
    assert.equal(await languageSwitches(), 0, prefix);
    assert.equal(await headerDocsHref(), '/docs/quickstart', prefix);
    assert.equal(
      await page.getAttribute('link[rel="canonical"]', 'href'),
      'https://lfsx.dev/docs/why/',
      prefix,
    );
    assert.equal(await page.locator('link[rel="alternate"][hreflang]').count(), 0, prefix);
  }
  await visit('/fr/');
  assert.equal(await languageSwitches(), 1);
});

test('the dashboard doc shows its screenshots without overflowing a 320px screen', async () => {
  await page.setViewportSize({ width: 320, height: 640 });
  try {
    await visit('/docs/dashboard/');
    const images = page.locator('analog-markdown img');
    assert.equal(await images.count(), 2);
    const shown = await images.first().evaluate((img: HTMLImageElement) => ({
      loaded: img.complete && img.naturalWidth > 0,
      alt: img.alt,
      lazy: img.loading === 'lazy',
      decoding: img.decoding,
      candidates: img.srcset.split(',').length,
      right: img.getBoundingClientRect().right,
      ratio: img.clientWidth / img.clientHeight,
      natural: img.naturalWidth / img.naturalHeight,
    }));
    assert.ok(shown.loaded, 'the screenshot did not load');
    assert.equal(shown.lazy, false);
    assert.equal(shown.decoding, 'async');
    assert.equal(shown.candidates, 2);
    assert.ok(shown.alt.length > 20);
    assert.ok(shown.right <= 320, `the screenshot ends at ${shown.right}px`);
    assert.ok(Math.abs(shown.ratio - shown.natural) < 0.02, 'the screenshot is distorted');
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    assert.ok(pageWidth <= 320, `the page is ${pageWidth}px wide`);
  } finally {
    await page.setViewportSize({ width: 1280, height: 720 });
  }
});

test('every French docs page links to French routes and to no markdown file', async () => {
  for (const slug of docSlugs) {
    await visit(`/fr/docs/${slug}/`);
    await assertLinksStayFrench('main');
    const markdown = (await internalLinks()).filter((url) => url.pathname.endsWith('.md'));
    assert.deepEqual(markdown.map(String), [], slug);
  }
});

test('navigating from a French docs page stays French', async () => {
  await visit('/fr/docs/quickstart/');
  await follow('.docs__link[href="/fr/docs/buckets/"]', '/fr/docs/buckets/');
  assert.equal(await quickStartLabel(), french['nav.quickstart']);

  await follow('analog-markdown a[href="/fr/docs/azure"]', '/fr/docs/azure/');
  assert.equal(await quickStartLabel(), french['nav.quickstart']);
  await assertLinksStayFrench('main');
  assert.equal(await sawNotFound(), false);
});

test('the language switch goes to English and back without loading a page', async () => {
  await visit('/fr/');
  await markDocument();
  await switchLanguage('/');
  await headingShows(ENGLISH_H1);
  assert.equal(await quickStartLabel(), 'Quick start');
  assert.equal(await page.getAttribute('html', 'lang'), 'en');
  await switchLanguage('/fr/');
  await headingShows(french['landing.h1']);
  assert.equal(await quickStartLabel(), french['nav.quickstart']);
  assert.equal(await page.getAttribute('html', 'lang'), 'fr');
  assert.equal(await page.title(), french['meta.title']);
  await page.goBack();
  await page.waitForURL((url) => url.pathname === '/');
  await headingShows(ENGLISH_H1);
  assert.equal(await sameDocument(), true);
});

test('the 404 page switches language in place', async () => {
  await visit('/fr/no-such-page');
  await markDocument();
  await switchLanguage('/no-such-page/');
  await headingShows(ENGLISH_NOT_FOUND);
  assert.equal(await sameDocument(), true);
});

test('an unknown French URL is a French 404', async () => {
  assert.equal(await visit('/fr/no-such-page'), 404);
  assert.equal(await heading(), french['notfound.title']);
  assert.equal(await page.title(), french['notfound.meta.title']);
  await assertOnlyDocsLinksLeaveFrench();
});

test('an unknown docs page is a 404 in the language of its URL', async () => {
  assert.equal(await visit('/docs/no-such-page'), 404);
  assert.equal(await heading(), ENGLISH_NOT_FOUND);
  assert.equal(await page.title(), 'Not found: LFSX');

  assert.equal(await visit('/fr/docs/no-such-page'), 404);
  assert.equal(await heading(), french['notfound.title']);
  assert.equal(await page.title(), french['notfound.meta.title']);
  assert.equal(await sawNotFound(), true);
  await assertOnlyDocsLinksLeaveFrench();
});

test('a prefixed docs root redirects to the quick start of its language', async () => {
  const redirects = {
    '/fr/docs': '/fr/docs/quickstart/',
    '/fr/docs/': '/fr/docs/quickstart/',
    '/en/docs': '/docs/quickstart/',
    '/en/docs/': '/docs/quickstart/',
  };
  for (const [path, target] of Object.entries(redirects)) {
    const response = await fetch(new URL(path, BASE_URL), { redirect: 'manual' });
    assert.equal(response.status, 301, path);
    assert.equal(response.headers.get('location'), target, path);
  }
});

test('an address under /en redirects to the unprefixed page and keeps its query', async () => {
  const redirects = {
    '/en': '/',
    '/en?a=1': '/?a=1',
    '/en/': '/',
    '/en/docs/why/?a=1': '/docs/why/?a=1',
  };
  for (const [path, target] of Object.entries(redirects)) {
    const response = await fetch(new URL(path, BASE_URL), { redirect: 'manual' });
    assert.equal(response.status, 301, path);
    assert.equal(response.headers.get('location'), target, path);
  }
});

test('no page failed to load the translation runtime', () => {
  const failures = consoleMessages.filter((text) =>
    text.includes('Unable to import @angular/localize'),
  );
  assert.deepEqual(failures, []);
});
