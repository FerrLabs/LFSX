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

function stylesheets(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.css'))
    .map((name) => join(dir, name));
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

test('no template carries an i18n attribute, which a language switch would not translate again', () => {
  const offenders = files.filter((file) => /\si18n(-[\w-]+)?(?=[\s=>])/.test(text(file)));
  assert.deepEqual(offenders, []);
});

test('French messages carry no empty value and no em or en dash', () => {
  const offenders = Object.entries(french)
    .filter(([, value]) => value.trim() === '' || /[–—]/.test(value))
    .map(([id]) => id);
  assert.deepEqual(offenders, []);
});

test('landing and header sources carry no em or en dash', () => {
  const offenders = files
    .filter((file) => /(landing|site-header|quick-start)/.test(file))
    .filter((file) => /[–—]/.test(text(file)));
  assert.deepEqual(offenders, []);
});

test('every section link and published anchor resolves to an id on the landing', () => {
  const landing = ['landing', 'quick-start']
    .map((name) => text(join(appDir, `components/${name}.component.html`)))
    .join('\n');
  const ids = new Set([...landing.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
  const linked = ['chrome/site-header.component.ts', 'components/landing.component.ts']
    .flatMap((file) => [...text(join(appDir, file)).matchAll(/\/#([\w-]+)/g)])
    .map((m) => m[1]);
  const published = ['why', 'quickstart', 'auth', 'storage', 'faq', 'config', 'deploy'];

  assert.ok(linked.length > 0);
  for (const id of [...linked, ...published]) {
    assert.ok(ids.has(id), `landing has no #${id}`);
  }
});

test('every screenshot the landing references exists at the width its srcset declares', () => {
  const landing = text(join(appDir, 'components/landing.component.html'));
  const candidates = [...landing.matchAll(/(\/screenshots\/[\w.-]+\.png) (\d+)w/g)];

  assert.ok(candidates.length > 0);
  for (const [, path, declared] of candidates) {
    const header = readFileSync(join(root, 'public', path)).subarray(16, 20);
    assert.equal(header.readUInt32BE(0), Number(declared), path);
  }
});

test('no copyable command carries a placeholder URL', () => {
  const offenders = files.filter((file) => /['"`\s]\.\.\.\//.test(text(file)));
  assert.deepEqual(offenders, []);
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

test('every font weight the site styles ask for is a weight that is loaded', () => {
  const styles = text(join(root, 'src/styles.css'));
  const loaded = new Set([...styles.matchAll(/@fontsource\/archivo\/(\d+)\.css/g)].map((m) => m[1]));
  const sheets = [join(root, 'src/styles.css'), ...stylesheets(appDir)];
  const asked = sheets.flatMap((file) =>
    [...text(file).matchAll(/font-weight:\s*(\d+)/g)].map((m) => ({ file, weight: m[1] })),
  );

  assert.ok(asked.length > 0);
  const missing = asked.filter(({ weight }) => !loaded.has(weight));
  assert.deepEqual(missing, []);
});

test('no link into the docs is localized, since the docs are English only', () => {
  const offenders = files
    .filter((file) => !file.includes(`${join('pages', 'docs')}`))
    .filter((file) => /localizePath\(\s*(DOCS_PATH|['"`]\/docs)/.test(text(file)));
  assert.deepEqual(offenders, []);
});
