import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bytes, count, duration } from '../src/app/format.ts';

test('a figure the store cannot measure reads as text, not as a number', () => {
  assert.equal(bytes(null), 'Not measured');
  assert.equal(count(null), 'Not measured');
});

test('zero is a measurement, not a missing one', () => {
  assert.equal(bytes(0), '0 B');
  assert.equal(count(0), '0');
});

test('bytes scales by 1024 and stops at the largest unit', () => {
  assert.equal(bytes(1023), '1023 B');
  assert.equal(bytes(1024), '1.0 KiB');
  assert.equal(bytes(318_442_114_048), '296.6 GiB');
  assert.equal(bytes(1024 ** 6), '1024.0 PiB');
});

test('count groups thousands', () => {
  assert.equal(count(912_447), '912,447');
});

test('duration keeps the two largest units', () => {
  assert.equal(duration(59), '0m');
  assert.equal(duration(3 * 3600 + 20 * 60), '3h 20m');
  assert.equal(duration(3 * 86_400 + 7 * 3600 + 1200), '3d 7h');
});
