/** A finished name and genre can be reused for seven days. Failures are not stored. */
export const LOOKUP_CACHE_MS = 7 * 24 * 60 * 60 * 1000;

/** Accents off, lowercase, and punctuation folded to spaces. The lookup cache uses this key. */
export function lookupKey(artist: string, title: string): string {
  const norm = (value: string) =>
    String(value ?? '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  return `${norm(artist)}|${norm(title)}`;
}
