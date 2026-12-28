import { LOOKUP_CACHE_MS, lookupKey } from '../../api/lookup-plan.js';
import { genreChoice } from '../constants/genres.ts';

export type TrackLookup = {
  artist: string;
  title: string;
  album: string;
  cover: string;
  tags: string[];
  styles: string[];
  lookupFailed: boolean;
  discogsBusy: boolean;
  discogsAnswered: boolean;
  stylePending: boolean;
  providers: string[];
  cache: 'hit' | 'miss';
};

const EMPTY: TrackLookup = {
  artist: '',
  title: '',
  album: '',
  cover: '',
  tags: [],
  styles: [],
  lookupFailed: true,
  discogsBusy: false,
  discogsAnswered: false,
  stylePending: false,
  providers: [],
  cache: 'miss',
};

const cache = new Map<string, { expires: number; value: TrackLookup }>();
const inflight = new Map<string, Promise<TrackLookup>>();

export function resetTrackLookupCache(): void {
  cache.clear();
  inflight.clear();
}

function asLookup(body: unknown): TrackLookup {
  const record = body && typeof body === 'object' ? (body as Record<string, unknown>) : {};
  const text = (key: string) => (typeof record[key] === 'string' ? record[key].trim() : '');
  const list = (key: string) =>
    Array.isArray(record[key]) ? record[key].filter((item): item is string => typeof item === 'string' && item.trim().length > 0) : [];
  return {
    artist: text('artist'),
    title: text('title'),
    album: text('album'),
    cover: text('cover'),
    tags: list('tags'),
    styles: list('styles'),
    lookupFailed: record.lookupFailed === true,
    discogsBusy: record.discogsBusy === true,
    discogsAnswered: record.discogsAnswered === true,
    stylePending: record.stylePending === true,
    providers: list('providers'),
    cache: record.cache === 'hit' ? 'hit' : 'miss',
  };
}

/** One lookup per artist and title, including tracks repeated in the same crate. */
export async function lookupTrackMetadata(
  artist: string,
  title: string,
  options: { skipDiscogs?: boolean; genre?: string } = {},
): Promise<TrackLookup> {
  const name = artist.trim();
  const song = title.trim();
  if (!name || !song) return EMPTY;
  const key = `${lookupKey(name, song)}|${options.skipDiscogs ? 'skip' : 'full'}`;
  const saved = cache.get(key);
  if (saved && saved.expires > Date.now()) return saved.value;
  if (saved) cache.delete(key);
  const pending = inflight.get(key);
  if (pending) return pending;
  const job = requestLookup(name, song, options)
    .then((value) => {
      const choice = genreChoice([...value.tags, ...value.styles]);
      const finished = !value.lookupFailed && !value.discogsBusy && !value.stylePending && (Boolean(choice.specific) || value.discogsAnswered);
      if (finished && (value.tags.length > 0 || value.styles.length > 0)) {
        cache.set(key, { expires: Date.now() + LOOKUP_CACHE_MS, value });
      }
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

async function requestLookup(artist: string, title: string, options: { skipDiscogs?: boolean; genre?: string }): Promise<TrackLookup> {
  const params = new URLSearchParams({ artist, title });
  if (options.skipDiscogs) params.set('skipDiscogs', '1');
  if (options.genre?.trim()) params.set('genre', options.genre.trim());
  try {
    const response = await fetch(`/api/lookup?${params}`);
    if (!response.ok && response.status !== 200) {
      if (response.status === 429) return { ...EMPTY, lookupFailed: false, discogsBusy: true };
      return EMPTY;
    }
    return asLookup(await response.json());
  } catch {
    return EMPTY;
  }
}
