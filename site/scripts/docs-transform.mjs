const DESCRIPTION_LIMIT = 160;
const DESCRIPTION_FLOOR = 70;

export function title(markdown) {
  const heading = markdown.match(/^#\s+(.+)$/m);
  if (!heading) throw new Error('a doc page needs an H1 to take its title from');
  return heading[1].trim();
}

function plain(text) {
  return text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function blocks(markdown) {
  return markdown
    .replace(/^#\s+.+$/m, '')
    .replace(/^```[\s\S]*?^```$/gm, '```')
    .split(/\n\s*\n/)
    .map((block) => block.trim())
    .filter(Boolean);
}

function isProse(block) {
  return !/^(#|\||```|>|<|!\[|[-*+]\s|\d+\.\s)/.test(block);
}

function wholeSentences(text) {
  const sentences = text.split(/(?<=[.?!])\s+/);
  if (sentences.length > 1 && sentences.at(-1).endsWith(':')) sentences.pop();
  let summary = sentences[0];
  for (const sentence of sentences.slice(1)) {
    const fits = summary.length + 1 + sentence.length <= DESCRIPTION_LIMIT;
    if (!fits && summary.length >= DESCRIPTION_FLOOR) break;
    summary += ` ${sentence}`;
  }
  return summary.replace(/:$/, '.');
}

function outline(heading, sections) {
  let summary = heading;
  for (const [index, section] of sections.entries()) {
    const next = `${summary}${index === 0 ? ': ' : ', '}${section}`;
    if (next.length >= DESCRIPTION_LIMIT) break;
    summary = next;
  }
  return `${summary}.`;
}

export function description(markdown) {
  const all = blocks(markdown);
  const firstSection = all.findIndex((block) => block.startsWith('#'));
  const intro = (firstSection === -1 ? all : all.slice(0, firstSection)).find(isProse);
  if (intro) return wholeSentences(plain(intro));

  const sections = all
    .filter((block) => block.startsWith('#'))
    .map((block) => plain(block.split('\n')[0].replace(/^#+\s+/, '')));
  return outline(title(markdown), sections);
}

const ALERTS = {
  NOTE: { variant: 'note', label: 'Note' },
  TIP: { variant: 'tip', label: 'Tip' },
  IMPORTANT: { variant: 'info', label: 'Important' },
  WARNING: { variant: 'warning', label: 'Warning' },
  CAUTION: { variant: 'warning', label: 'Caution' },
};

function alerts(markdown) {
  return markdown.replace(
    /^> \[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\n((?:^>.*(?:\n|$))+)/gm,
    (_, kind, quoted) => {
      const { variant, label } = ALERTS[kind];
      const body = quoted.replace(/^> ?/gm, '').trim();
      return [
        `<aside class="ferr-aside ferr-aside--${variant}">`,
        `<p class="ferr-aside__title">${label}</p>`,
        '<div class="ferr-aside__body">',
        '',
        body,
        '',
        '</div>',
        '</aside>',
        '',
      ].join('\n');
    },
  );
}

function scrollableTables(markdown) {
  return markdown.replace(
    /(?:^\|.*(?:\n|$))+/gm,
    (table) => `<div class="docs-table" tabindex="0">\n\n${table.trimEnd()}\n\n</div>\n`,
  );
}

function outsideFences(markdown, transform) {
  return markdown
    .split(/(^```[\s\S]*?^```$)/m)
    .map((part) => (part.startsWith('```') ? part : transform(part)))
    .join('');
}

export function prose(markdown) {
  return outsideFences(markdown, (part) => scrollableTables(alerts(part)));
}

function attribute(value) {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const IMAGE_SIZES = '(min-width: 1024px) 760px, 100vw';

export function pngSize(bytes, name) {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new Error(`${name} is not a PNG, so its dimensions cannot be read`);
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function doubleWidth(src) {
  const sized = src.match(/^(.*-)(\d+)w\.png$/);
  return sized ? `${sized[1]}${Number(sized[2]) * 2}w.png` : null;
}

function srcset(src, width, read) {
  const double = doubleWidth(src);
  const bytes = double && read(double);
  if (!bytes) return '';
  return ` srcset="${src} ${width}w, ${double} ${pngSize(bytes, double).width}w" sizes="${IMAGE_SIZES}"`;
}

export function images(markdown, read) {
  return outsideFences(markdown, (part) =>
    part.replace(/^!\[([^\]]*)\]\((\/[^)\s]+)\)$/gm, (_, alt, src) => {
      const bytes = read(src);
      if (!bytes) throw new Error(`${src} is not a file the site serves`);
      const { width, height } = pngSize(bytes, src);
      return `<img src="${src}"${srcset(src, width, read)} alt="${attribute(alt)}" width="${width}" height="${height}" decoding="async">`;
    }),
  );
}

export function links(markdown) {
  return markdown
    .replace(/\]\(\.\.\/site\/public\/([^)]+)\)/g, '](/$1)')
    // `reclaiming-space.md` reads as a sibling file on GitHub and as a route here.
    .replace(
      /\]\(([a-z0-9-]+)\.md(#[^)]*)?\)/g,
      (_, page, anchor = '') => `](/docs/${page}${anchor})`,
    )
    // Anything pointing back out of `docs/` is a file in the repository, and the
    // site has no copy of it, so it goes to GitHub.
    .replace(/\]\(\.\.\/([^)]+)\)/g, '](https://github.com/FerrLabs/LFSX/blob/main/$1)');
}
