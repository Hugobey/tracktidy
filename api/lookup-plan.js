import { genreChoice } from '../src/constants/genres.ts';

/** iTunes, then Deezer, then MusicBrainz. Discogs is last. */
export const LOOKUP_PROVIDERS = ['itunes', 'deezer', 'musicbrainz', 'discogs'];

/** A finished name and genre can be reused. Failures are not stored. */
export const LOOKUP_CACHE_MS = 7 * 24 * 60 * 60 * 1000;

/** Discogs documents about 60 searches a minute. Stay under that. */
export const DISCOGS_GAP_MS = 1100;

/**
 * MusicBrainz asks each application to stay at one request per second.
 * A 503 means slow down. The anonymous pool's 50 per second is not this app's budget.
 */
export const MUSICBRAINZ_GAP_MS = 1100;

export function lookupKey(artist, title) {
  const norm = (value) =>
    String(value ?? '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  return `${norm(artist)}|${norm(title)}`;
}

/** A dropdown label counts. A specific style is enough to stop before the next provider. */
export function describeGenres(tags) {
  const choice = genreChoice(Array.isArray(tags) ? tags.filter((tag) => typeof tag === 'string') : []);
  return {
    specific: Boolean(choice.specific),
    anyGenre: Boolean(choice.specific || choice.broad),
  };
}

/**
 * The next provider to ask, or '' when the track is identified.
 * A broad label such as Electro is not a style. Deezer, MusicBrainz, and Discogs still run.
 * Discogs is skipped only when this pass was told to leave it alone.
 */
export function nextLookupProvider(state) {
  const asked = new Set(Array.isArray(state.asked) ? state.asked : []);
  if (state.confident && state.specific) return '';
  for (const provider of LOOKUP_PROVIDERS) {
    if (asked.has(provider)) continue;
    if (provider === 'discogs' && state.skipDiscogs) return '';
    return provider;
  }
  return '';
}

/** Keep the first confirmed name. Later providers fill empty album, cover, and tags. */
export function mergeProviderHit(current, hit) {
  const tags = [...(current.tags ?? [])];
  for (const tag of hit?.tags ?? []) {
    if (typeof tag !== 'string' || !tag.trim()) continue;
    if (!tags.some((item) => item.toLowerCase() === tag.trim().toLowerCase())) tags.push(tag.trim());
  }
  const confirmed = Boolean(hit?.artist && hit?.title);
  return {
    artist: current.artist || (confirmed ? hit.artist : ''),
    title: current.title || (confirmed ? hit.title : ''),
    album: current.album || hit?.album || '',
    cover: current.cover || hit?.cover || '',
    tags,
    confident: Boolean(current.confident || confirmed),
  };
}

/**
 * Store a finished lookup.
 * A specific style can be reused. A broad label is stored only after Discogs has answered.
 * A busy provider, or a style that is still pending, must be asked again.
 */
export function cacheableLookup(result) {
  if (!result || result.lookupFailed || result.discogsBusy || result.stylePending) return false;
  if (result.specific) return true;
  return Boolean(result.anyGenre && result.discogsAnswered);
}
