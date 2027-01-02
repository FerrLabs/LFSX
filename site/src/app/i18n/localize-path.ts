export function stripLocale(path: string): string {
  const bare = path.replace(/^\/(en|fr)(?=[/?#]|$)/, '');
  return bare.startsWith('/') ? bare : `/${bare}`;
}

export function localizePath(path: string, locale: string): string {
  const bare = stripLocale(path);
  if (!locale.startsWith('fr')) return bare;
  return bare === '/' ? '/fr' : `/fr${bare}`;
}

export function withTrailingSlash(url: string): string {
  const [path, ...query] = url.split('?');
  return [path.endsWith('/') ? path : `${path}/`, ...query].join('?');
}

export function localizeDocLinks(html: string, locale: string): string {
  return html.replace(
    /(<a\s(?:[^>]*?\s)?href=")(\/docs\/[^"]*)/g,
    (_, opening: string, path: string) => `${opening}${localizePath(path, locale)}`,
  );
}
