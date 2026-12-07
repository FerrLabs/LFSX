import assert from 'node:assert/strict';
import { test } from 'node:test';
import { localizePath, stripLocale } from '../src/app/i18n/localize-path.ts';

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
