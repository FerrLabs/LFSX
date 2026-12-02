import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { description } from '../scripts/docs-transform.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const docsDir = join(here, '../../docs');

test('the docs page renders the title the sync strips from the markdown', () => {
  const sync = readFileSync(join(here, '../scripts/sync-docs.mjs'), 'utf8');
  const page = readFileSync(join(here, '../src/app/docs/docs-page.component.ts'), 'utf8');
  assert.match(sync, /title: \$\{quote\(title\(source\)\)\}/);
  assert.match(page, /<h1>\{\{ title\(\) \}\}<\/h1>/);
});

test('the description is the intro paragraph, cut at a sentence boundary', () => {
  const first = 'Objects are written and never removed on their own.';
  const second = `${'A repository that rewrites history leaves old blobs behind. '.repeat(3)}`.trim();
  const page = `# Reclaiming space\n\n${first} ${second}\n\n## Sweep\n\nLater text.\n`;

  const summary = description(page);
  assert.ok(summary.startsWith(first));
  assert.ok(summary.length <= 160);
  assert.match(summary, /behind\.$/);
});

test('a short opening sentence takes the next one with it', () => {
  const second = `Releases are cut from the commit history of main, ${'and so on, '.repeat(12)}to the end.`;
  assert.equal(description(`# Releases\n\nVersions are SemVer. ${second}\n`), `Versions are SemVer. ${second}`);
});

test('the description drops markdown syntax and keeps a glob star', () => {
  const page = '# Allowed\n\n**Set this.** `LFSX_ALLOWED=acme/*` names [the repositories](x.md) served.\n';
  assert.equal(description(page), 'Set this. LFSX_ALLOWED=acme/* names the repositories served.');
});

test('a lead-in to a code block does not end the description on a colon', () => {
  assert.equal(
    description('# Reverse proxy\n\nTerminate TLS in front of LFSX. A minimal ingress:\n\n```yaml\na: b\n```\n'),
    'Terminate TLS in front of LFSX.',
  );
  assert.equal(
    description('# API\n\nThe protocol is small: four routes, plus a health check:\n\n| a |\n|---|\n'),
    'The protocol is small: four routes, plus a health check.',
  );
});

test('a page with no intro is described by its section headings', () => {
  const page = [
    '# Quick start',
    '### Run it',
    '```bash\ndocker run lfsx\n\n# not a heading\n```',
    'Or from the binaries attached to each release:',
    '### Verify it works',
  ].join('\n\n');
  assert.equal(description(page), 'Quick start: Run it, Verify it works.');
});

test('every doc page gets a complete sentence as its description', () => {
  for (const name of readdirSync(docsDir).filter((file) => file.endsWith('.md'))) {
    const summary = description(readFileSync(join(docsDir, name), 'utf8'));
    assert.match(summary, /^\S.*[.?!]$/, `${name}: ${summary}`);
    assert.ok(summary.length <= 300, `${name} is ${summary.length} characters`);
  }
});
