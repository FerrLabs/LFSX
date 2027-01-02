export const CODE_OPEN = '<code>';
export const CODE_CLOSE = '</code>';

export interface CodeTerm {
  readonly before: string;
  readonly code: string;
  readonly after: string;
}

export function codeTerm(message: string): CodeTerm {
  const [before = '', code = '', after = ''] = message.split(/<\/?code>/);
  return { before, code, after };
}
