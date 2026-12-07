// The docs in `docs/` are the source: readable on GitHub, one file per topic,
// linking to each other the way a reader browsing the repository expects. The
// site needs the same prose with frontmatter and site-absolute links, so it is
// derived here rather than kept as a second copy that drifts.
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { description, links, prose, title } from './docs-transform.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const from = join(here, '../../docs');
const to = join(here, '../src/content/docs-en');

function quote(value) {
  return `'${value.replace(/'/g, "''")}'`;
}

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });

const pages = readdirSync(from).filter((name) => name.endsWith('.md'));
for (const name of pages) {
  const source = readFileSync(join(from, name), 'utf8');

  const body = links(prose(source)).replace(/^#\s+.+$/m, '').trim();

  writeFileSync(
    join(to, name),
    `---\ntitle: ${quote(title(source))}\ndescription: ${quote(description(source))}\n---\n\n${body}\n`,
  );
}

console.log(`synced ${pages.length} doc pages from docs/`);
