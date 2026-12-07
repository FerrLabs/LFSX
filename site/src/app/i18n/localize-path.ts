export function stripLocale(path: string): string {
  const bare = path.replace(/^\/(en|fr)(?=[/?#]|$)/, '');
  return bare.startsWith('/') ? bare : `/${bare}`;
}

export function localizePath(path: string, locale: string): string {
  const bare = stripLocale(path);
  if (!locale.startsWith('fr')) return bare;
  return bare === '/' ? '/fr' : `/fr${bare}`;
}
