import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { description, images, links, prose } from '../scripts/docs-transform.mjs';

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

test('a GitHub alert becomes an aside with its body left as markdown', () => {
  const page = 'Before.\n\n> [!IMPORTANT]\n> `git lfs install` must be run **before cloning**.\n> Second line.\n\nAfter.\n';
  assert.equal(
    prose(page),
    [
      'Before.',
      '',
      '<aside class="ferr-aside ferr-aside--info">',
      '<p class="ferr-aside__title">Important</p>',
      '<div class="ferr-aside__body">',
      '',
      '`git lfs install` must be run **before cloning**.\nSecond line.',
      '',
      '</div>',
      '</aside>',
      '',
      'After.',
      '',
    ].join('\n'),
  );
});

test('a caution alert is a warning aside and a plain quote stays a quote', () => {
  assert.match(prose('> [!CAUTION]\n> Do not.\n'), /ferr-aside--warning">\n<p class="ferr-aside__title">Caution</);
  assert.equal(prose('> Just a quote.\n'), '> Just a quote.\n');
});

test('a table is wrapped in a scroll container with blank lines around the markdown', () => {
  const table = '| A | B |\n|---|---|\n| 1 | 2 |';
  assert.equal(
    prose(`Intro.\n\n${table}\n\nOutro.\n`),
    `Intro.\n\n<div class="docs-table" tabindex="0">\n\n${table}\n\n</div>\n\nOutro.\n`,
  );
  assert.equal(prose(table), `<div class="docs-table" tabindex="0">\n\n${table}\n\n</div>\n`);
});

test('alert and table syntax inside a code fence is left alone', () => {
  const fenced = '```md\n> [!NOTE]\n> quoted\n\n| A |\n|---|\n```';
  assert.equal(prose(`${fenced}\n`), `${fenced}\n`);
});

test('no doc page keeps a raw alert marker outside a code fence', () => {
  for (const name of readdirSync(docsDir).filter((file) => file.endsWith('.md'))) {
    const rendered = prose(readFileSync(join(docsDir, name), 'utf8')).replace(/^```[\s\S]*?^```$/gm, '');
    assert.doesNotMatch(rendered, /\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/, name);
  }
});

test('a link to a sibling page becomes a route and keeps its anchor', () => {
  assert.equal(links('[Locks](locking.md)'), '[Locks](/docs/locking)');
  assert.equal(
    links('[Azure](azure.md#credentials) and [GCS](gcs.md#credentials)'),
    '[Azure](/docs/azure#credentials) and [GCS](/docs/gcs#credentials)',
  );
});

test('a link out of docs goes to GitHub and other targets are left alone', () => {
  assert.equal(
    links('[Chart](../chart/README.md#values)'),
    '[Chart](https://github.com/FerrLabs/LFSX/blob/main/chart/README.md#values)',
  );
  const untouched = '[here](#below) [there](https://example.com/page.md#a)';
  assert.equal(links(untouched), untouched);
});

test('a file under site/public is served from the site root', () => {
  assert.equal(
    links('![Overview](../site/public/screenshots/a.png) [raw](../site/public/favicon.svg)'),
    '![Overview](/screenshots/a.png) [raw](/favicon.svg)',
  );
});

test('an image on its own line becomes an img that reserves its box', () => {
  const size = (src: string) => {
    assert.equal(src, '/screenshots/a.png');
    return { width: 1280, height: 800 };
  };
  assert.equal(
    images('Intro.\n\n![The "overview" <page>](/screenshots/a.png)\n\nOutro.\n', size),
    'Intro.\n\n<img src="/screenshots/a.png" alt="The &quot;overview&quot; &lt;page>" width="1280" height="800">\n\nOutro.\n',
  );
});

test('image syntax in a code fence or pointing off the site is left alone', () => {
  const never = () => assert.fail('no size should be read');
  const page = '```md\n![a](/b.png)\n```\n\n![c](https://example.com/d.png)\n';
  assert.equal(images(page, never), page);
});

test('an image is not taken for the intro paragraph', () => {
  assert.equal(description('# Page\n\n![alt text](/a.png)\n\nThe real intro sentence.\n'), 'The real intro sentence.');
});

test('every image in the docs is a file the site serves, with a descriptive alt', () => {
  const found: string[] = [];
  for (const name of readdirSync(docsDir).filter((file) => file.endsWith('.md'))) {
    const source = readFileSync(join(docsDir, name), 'utf8').replace(/^```[\s\S]*?^```$/gm, '');
    for (const [, alt, target] of source.matchAll(/!\[([^\]]*)\]\(([^)]+)\)/g)) {
      found.push(`${name}: ${target}`);
      assert.match(target, /^\.\.\/site\/public\/.+\.png$/, `${name}: ${target}`);
      assert.ok(existsSync(join(docsDir, target)), `${name}: ${target} does not exist`);
      assert.ok(alt.trim().split(/\s+/).length >= 5, `${name}: alt "${alt}" says too little`);
    }
  }
  assert.ok(found.some((entry) => entry.startsWith('dashboard.md')), 'dashboard.md shows no screenshot');
});

test('the dashboard page reaches the site with its screenshot sized from the file', () => {
  const size = (src: string) => {
    const header = readFileSync(join(here, '../public', src));
    return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
  };
  const page = images(links(prose(readFileSync(join(docsDir, 'dashboard.md'), 'utf8'))), size);
  assert.match(page, /^<img src="\/screenshots\/dashboard-overview-1280w\.png" alt="[^"]+" width="1280" height="\d+">$/m);
  assert.doesNotMatch(page, /site\/public/);
});
