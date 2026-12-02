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
  return !/^(#|\||```|>|<|[-*+]\s|\d+\.\s)/.test(block);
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
