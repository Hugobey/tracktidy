export const LOOKUP_PROVIDERS: readonly string[];

export const LOOKUP_CACHE_MS: number;

export const DISCOGS_GAP_MS: number;

export const MUSICBRAINZ_GAP_MS: number;

export function lookupKey(artist: string, title: string): string;

export function describeGenres(tags: readonly string[]): { specific: boolean; anyGenre: boolean };

export function nextLookupProvider(state: {
  asked?: readonly string[];
  confident?: boolean;
  specific?: boolean;
  anyGenre?: boolean;
  skipDiscogs?: boolean;
}): string;

export function mergeProviderHit(
  current: {
    artist?: string;
    title?: string;
    album?: string;
    cover?: string;
    tags?: readonly string[];
    confident?: boolean;
  },
  hit: {
    artist?: string;
    title?: string;
    album?: string;
    cover?: string;
    tags?: readonly string[];
  } | null | undefined,
): {
  artist: string;
  title: string;
  album: string;
  cover: string;
  tags: string[];
  confident: boolean;
};

export function cacheableLookup(result: {
  lookupFailed?: boolean;
  discogsBusy?: boolean;
  confident?: boolean;
  specific?: boolean;
  anyGenre?: boolean;
} | null | undefined): boolean;
