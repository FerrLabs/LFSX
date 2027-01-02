import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CODE_CLOSE, CODE_OPEN, codeTerm } from '../src/app/i18n/code-term.ts';
import {
  localizeDocLinks,
  localizePath,
  stripLocale,
  withTrailingSlash,
} from '../src/app/i18n/localize-path.ts';

test('an en or fr prefix is stripped, whatever follows it', () => {
  assert.equal(stripLocale('/en'), '/');
  assert.equal(stripLocale('/fr/'), '/');
  assert.equal(stripLocale('/en/docs/why'), '/docs/why');
  assert.equal(stripLocale('/fr/docs/why/'), '/docs/why/');
  assert.equal(stripLocale('/fr#faq'), '/#faq');
});

test('a segment that only starts like a locale is left alone', () => {
  assert.equal(stripLocale('/english'), '/english');
  assert.equal(stripLocale('/docs/fr'), '/docs/fr');
});

test('French paths gain the prefix once', () => {
  assert.equal(localizePath('/', 'fr'), '/fr');
  assert.equal(localizePath('/#how', 'fr'), '/fr/#how');
  assert.equal(localizePath('/docs/why', 'fr'), '/fr/docs/why');
  assert.equal(localizePath('/fr/docs/why', 'fr'), '/fr/docs/why');
  assert.equal(localizePath('/en/docs/why', 'fr'), '/fr/docs/why');
});

test('English paths carry no prefix', () => {
  assert.equal(localizePath('/en', 'en'), '/');
  assert.equal(localizePath('/fr/docs/why', 'en'), '/docs/why');
});

test('doc body links to other pages follow the locale', () => {
  const html = '<p><a href="/docs/azure">Azure</a> and <a href="/docs/locking#unique">locks</a></p>';
  assert.equal(
    localizeDocLinks(html, 'fr'),
    '<p><a href="/fr/docs/azure">Azure</a> and <a href="/fr/docs/locking#unique">locks</a></p>',
  );
  assert.equal(localizeDocLinks(html, 'en'), html);
});

test('anchors, external links and escaped code in a doc body are left alone', () => {
  const html =
    '<a href="#here">a</a> <a href="https://x.test/docs/y">b</a> <a data-href="/docs/w">c</a> <code>&lt;a href="/docs/z"&gt;</code>';
  assert.equal(localizeDocLinks(html, 'fr'), html);
});

test('a page address ends with one slash, the way it is prerendered', () => {
  assert.equal(withTrailingSlash('/'), '/');
  assert.equal(withTrailingSlash('/fr'), '/fr/');
  assert.equal(withTrailingSlash('/fr/404/'), '/fr/404/');
  assert.equal(withTrailingSlash('/fr?a=1'), '/fr/?a=1');
  assert.equal(withTrailingSlash('/docs/why/?a=1'), '/docs/why/?a=1');
});

test('a message is split around its code term, wherever the translation puts it', () => {
  assert.deepEqual(codeTerm(`Run ${CODE_OPEN}git lfs install${CODE_CLOSE} first.`), {
    before: 'Run ',
    code: 'git lfs install',
    after: ' first.',
  });
  assert.deepEqual(codeTerm(`${CODE_OPEN}LFSX_PUBLIC_URL${CODE_CLOSE} est l'adresse.`), {
    before: '',
    code: 'LFSX_PUBLIC_URL',
    after: " est l'adresse.",
  });
  assert.deepEqual(codeTerm('No code here'), { before: 'No code here', code: '', after: '' });
});
