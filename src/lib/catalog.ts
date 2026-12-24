import { genreChoice } from '../constants/genres.ts';

export type CatalogHit = {
  artist: string;
  title: string;
  album: string;
  cover: string;
  tags: string[];
  lookupFailed: boolean;
};

export const EMPTY_CATALOG: CatalogHit = {
  artist: '',
  title: '',
  album: '',
  cover: '',
  tags: [],
  lookupFailed: false,
};

function norm(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function bare(value: string): string {
  return norm(value.replace(/\([^)]*\)|\[[^\]]*\]/g, ' '));
}

function versionOf(value: string): string {
  const match = value.match(/\(([^)]*)\)/);
  return norm(match?.[1] ?? '');
}

function distance(left: string, right: string): number {
  if (left === right) return 0;
  if (!left) return right.length;
  if (!right) return left.length;
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = row[0] ?? 0;
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const saved = row[j] ?? 0;
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      row[j] = Math.min(saved + 1, (row[j - 1] ?? 0) + 1, previous + cost);
      previous = saved;
    }
  }
  return row[right.length] ?? 0;
}

function artistKey(value: string): string {
  return norm(value.split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0]?.split(/\s+[-–—]\s+/)[0] ?? '');
}

/** A catalog spelling can replace the filename when one or two characters are off. */
export function titleCorrects(query: string, candidate: string): boolean {
  const left = bare(query);
  const right = bare(candidate);
  if (!left || !right || left === right) return false;
  const limit = left.length >= 8 ? 2 : 1;
  if (distance(left, right) > limit) return false;
  const queryVersion = versionOf(query);
  const candidateVersion = versionOf(candidate);
  if (queryVersion && !candidateVersion) return false;
  if (!queryVersion && candidateVersion) return false;
  if (queryVersion && candidateVersion && distance(queryVersion, candidateVersion) > 1) return false;
  return true;
}

function artistAccepts(query: string, candidate: string): boolean {
  const left = artistKey(query);
  const right = artistKey(candidate);
  if (!left || !right) return false;
  if (left === right) return true;
  return left.length >= 5 && right.length >= 5 && distance(left, right) <= 1;
}

/** Same-origin cover URL. Other hosts are refused. */
export function catalogCoverSrc(remote: string): string {
  try {
    const url = new URL(remote);
    if (url.protocol !== 'https:' || url.username || url.password) return '';
    const host = url.hostname;
    const allowed =
      host === 'i.discogs.com' ||
      host === 'cdn-images.dzcdn.net' ||
      host === 'lastfm-img.freetls.fastly.net' ||
      host.endsWith('.mzstatic.com');
    if (!allowed) return '';
    return `/api/discogs-cover?src=${encodeURIComponent(url.toString())}`;
  } catch {
    return '';
  }
}

/** iTunes, Deezer, and Last.fm. This does not wait behind the Discogs gap. */
export async function lookupOpenCatalog(artist: string, title: string): Promise<CatalogHit> {
  const name = artist.trim();
  const song = title.trim();
  if (!name || !song) return EMPTY_CATALOG;
  try {
    const params = new URLSearchParams({ artist: name, title: song });
    const init: RequestInit =
      typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? { signal: AbortSignal.timeout(45000) }
        : {};
    const response = await fetch(`/api/catalog?${params}`, init);
    if (!response.ok) return { ...EMPTY_CATALOG, lookupFailed: true };
    const body: unknown = await response.json();
    const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
    const text = (key: string) => (typeof record[key] === 'string' ? record[key].trim() : '');
    const rawTags = 'tags' in record && Array.isArray(record.tags) ? record.tags : [];
    const tags = rawTags.filter((tag): tag is string => typeof tag === 'string' && tag.trim().length > 0);
    const lookupFailed = 'lookupFailed' in record && record.lookupFailed === true;
    return {
      artist: text('artist'),
      title: text('title'),
      album: text('album'),
      cover: catalogCoverSrc(text('cover')),
      tags,
      lookupFailed,
    };
  } catch {
    return { ...EMPTY_CATALOG, lookupFailed: true };
  }
}

export type MergedRelease = {
  artist: string;
  title: string;
  album: string;
  genre: string;
  cover: string;
  lookupFailed: boolean;
  /** Discogs and the other catalogs both lacked a specific genre. The audio model may run. */
  discogsEmpty: boolean;
  changedName: boolean;
};

/**
 * Discogs keeps a field when it has one.
 * The other catalogs fill the spelling, album, cover, and genre when Discogs does not.
 */
export function mergeRelease(input: {
  artist: string;
  title: string;
  album: string;
  genre: string;
  styles: readonly string[];
  discogsAlbum: string;
  discogsCover: string;
  discogsFailed: boolean;
  catalog: CatalogHit;
}): MergedRelease {
  const catalog = input.catalog.lookupFailed ? EMPTY_CATALOG : input.catalog;
  const useful = Boolean(catalog.album || catalog.cover || catalog.tags.length > 0 || catalog.title);
  const artist =
    useful && artistAccepts(input.artist, catalog.artist) && norm(catalog.artist) !== norm(input.artist)
      ? catalog.artist
      : input.artist;
  const title = useful && titleCorrects(input.title, catalog.title) ? catalog.title : input.title;
  const discogsChoice = genreChoice(input.styles);
  const labels = catalog.tags.flatMap((tag) => tag.split(/[/|]/).map((part) => part.trim()).filter(Boolean));
  const catalogChoice = useful ? genreChoice(labels) : { specific: '', broad: '' };
  const genre = discogsChoice.specific || catalogChoice.specific || discogsChoice.broad || catalogChoice.broad || input.genre;
  const album = input.discogsAlbum.trim() || (useful ? catalog.album.trim() : '');
  const cover = input.discogsCover.trim() || (useful ? catalog.cover.trim() : '');
  const changedName = artist !== input.artist || title !== input.title;
  const discogsEmpty = input.styles.length === 0 && !catalogChoice.specific;
  const lookupFailed = input.discogsFailed && !album && !cover && !genre && !changedName;
  return { artist, title, album, genre, cover, lookupFailed, discogsEmpty, changedName };
}
