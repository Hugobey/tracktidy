export function artistAccepts(query: string, candidate: string): boolean;

export function titleCorrects(query: string, candidate: string): boolean;

export function combineCatalog(
  artist: string,
  title: string,
  hits: unknown,
): { artist: string; title: string; album: string; cover: string; tags: string[]; lookupFailed: boolean };

export function handleCatalog(
  artistRaw: unknown,
  titleRaw: unknown,
  lastfmKey: string | undefined,
  fetchImpl?: typeof fetch,
): Promise<{
  status: number;
  body: {
    artist: string;
    title: string;
    album: string;
    cover: string;
    tags: string[];
    lookupFailed: boolean;
    error?: string;
  };
}>;
