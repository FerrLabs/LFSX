export type DocsLinkCurrent = 'page' | 'true' | null;

export function docsLinkCurrent(path: string, target: string): DocsLinkCurrent {
  const here = path.replace(/\/$/, '');
  if (here === target) return 'page';
  return here.startsWith('/docs/') ? 'true' : null;
}
