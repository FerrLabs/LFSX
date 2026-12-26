import { test } from 'node:test';
import { checkArchitecture } from '@ferrlabs/archtest';

test('respects the architecture', { timeout: 60_000 }, () =>
  checkArchitecture({ layers: ['pages'] }),
);
