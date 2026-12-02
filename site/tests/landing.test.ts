import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { docsLinkCurrent } from '../src/app/chrome/docs-link-current.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appDir = join(root, 'src/app');

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return sources(path);
    }
    return /\.(ts|html)$/.test(entry.name) ? [path] : [];
  });
}

const files = sources(appDir);
const text = (path: string) => readFileSync(path, 'utf8');
const french: Record<string, string> = JSON.parse(
  readFileSync(join(root, 'src/i18n/fr.json'), 'utf8'),
);

const messageIds = new Set(files.flatMap((file) => [...text(file).matchAll(/@@([\w.-]+)/g)]).map((m) => m[1]));

test('every message id used by a component has a French translation', () => {
  const missing = [...messageIds].filter((id) => !(id in french));
  assert.deepEqual(missing, []);
});

test('the French catalog holds no message that no component uses', () => {
  const stale = Object.keys(french).filter((id) => !messageIds.has(id));
  assert.deepEqual(stale, []);
});

test('French messages carry no empty value and no em or en dash', () => {
  const offenders = Object.entries(french)
    .filter(([, value]) => value.trim() === '' || /[–—]/.test(value))
    .map(([id]) => id);
  assert.deepEqual(offenders, []);
});

test('landing and header sources carry no em or en dash', () => {
  const offenders = files
    .filter((file) => /(landing|site-header|code-block|install-tabs|forge-matrix|storage-cards)/.test(file))
    .filter((file) => /[–—]/.test(text(file)));
  assert.deepEqual(offenders, []);
});

test('every header section link and documented anchor resolves to an id on the landing', () => {
  const landing = text(join(appDir, 'components/landing.component.html'));
  const ids = new Set([...landing.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const header = text(join(appDir, 'chrome/site-header.component.ts'));
  const linked = [...header.matchAll(/\/#([\w-]+)/g)].map((m) => m[1]);

  assert.ok(linked.length > 0);
  for (const id of [...linked, 'why', 'quickstart', 'auth', 'storage', 'faq', 'config', 'deploy']) {
    assert.ok(ids.has(id), `landing has no #${id}`);
  }
});

test('no copyable command carries a placeholder URL', () => {
  const offenders = files.filter((file) => /['"`\s]\.\.\.\//.test(text(file)));
  assert.deepEqual(offenders, []);
});

test('the CI snippet keeps its literal workflow expression', () => {
  const landing = text(join(appDir, 'components/landing.component.ts'));
  assert.ok(landing.includes('"${{ secrets.GITHUB_TOKEN }}"'));
});

test('styles take colours from tokens, with one definition per palette step', () => {
  const styles = ['components', 'chrome'].flatMap((dir) =>
    readdirSync(join(appDir, dir))
      .filter((name) => name.endsWith('.css'))
      .map((name) => join(appDir, dir, name)),
  );
  const literal = /#[0-9a-f]{3,8}\b|rgba?\(/i;
  assert.deepEqual(styles.filter((file) => literal.test(text(file))), []);

  const global = text(join(root, 'src/styles.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const hexes = [...global.matchAll(/#[0-9a-f]{6}\b/gi)].map((m) => m[0].toLowerCase());
  assert.deepEqual(hexes.filter((hex, index) => hexes.indexOf(hex) !== index), []);
});

test('the browser theme colour is the accent the stylesheet defines', () => {
  const accent = text(join(root, 'src/styles.css')).match(/--color-accent-600:\s*(#[0-9a-f]{6})/i);
  const meta = text(join(root, 'index.html')).match(/name="theme-color" content="(#[0-9a-f]{6})"/i);
  assert.ok(accent && meta);
  assert.equal(meta[1], accent[1]);
});

test('the skip link is the first element of the frame and targets the main landmark', () => {
  const frame = text(join(appDir, 'chrome/site-frame.component.html'));
  assert.match(frame.trimStart(), /^<a class="frame__skip"/);
  assert.match(frame, /<main[^>]*\bid="main"[^>]*\btabindex="-1"/);
  assert.match(text(join(appDir, 'chrome/site-frame.component.ts')), /skipHref = `[^`]*#main`/);
});

test('the docs link is current on its own page and marks the section elsewhere in the docs', () => {
  const target = '/docs/quickstart';
  assert.equal(docsLinkCurrent('/docs/quickstart', target), 'page');
  assert.equal(docsLinkCurrent('/docs/quickstart/', target), 'page');
  assert.equal(docsLinkCurrent('/docs/configuration/', target), 'true');
  assert.equal(docsLinkCurrent('/', target), null);
  assert.equal(docsLinkCurrent('/docsearch', target), null);
});
