import assert from 'node:assert/strict';
import { test } from 'node:test';

import { lines, unreadableIn } from '../src/app/pages/settings/access-form/access-lines.ts';

test('lines splits on newlines and commas, trims and drops blanks', () => {
  assert.deepEqual(lines(' ferrlabs/* ,studio/game-*\n\n  art/licensed \n'), [
    'ferrlabs/*',
    'studio/game-*',
    'art/licensed',
  ]);
});

test('lines of an empty field is empty', () => {
  assert.deepEqual(lines(' \n , '), []);
});

test('unreadableIn keeps only the refused lines of this field, in field order', () => {
  const refused = ['not a repo', 'also bad'];
  assert.deepEqual(unreadableIn('ferrlabs/*\nalso bad\n not a repo ', refused), ['also bad', 'not a repo']);
  assert.deepEqual(unreadableIn('ferrlabs/licensed-art', refused), []);
});

test('unreadableIn stops reporting a line once it is edited', () => {
  assert.deepEqual(unreadableIn('ferrlabs/repo', ['not a repo']), []);
});
