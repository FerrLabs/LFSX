export function lines(text: string): string[] {
  return text
    .split(/[\n,]/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function unreadableIn(text: string, unreadable: readonly string[]): string[] {
  return lines(text).filter((line) => unreadable.includes(line));
}
