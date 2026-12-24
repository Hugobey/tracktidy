export const DISCOGS_GAP_MS: number;

export const DISCOGS_SEARCH_MS: number;

export function createDiscogsGate(gapMs?: number): () => Promise<void>;

export function discogsStyleNames(payload: unknown): string[];

export function discogsImageUrl(value: unknown): string;

export function discogsCatalog(payload: unknown, artist: string): { styles: string[]; album: string; cover: string };

export function discogsQueries(artist: string, title: string): string[][];

export function nameFromDiscogsResults(
  text: unknown,
  payload: unknown,
): { artist: string; title: string } | null;

export function handleDiscogsFile(
  fileRaw: unknown,
  token: string | undefined,
  fetchImpl?: typeof fetch,
): Promise<{
  status: number;
  body: { styles: string[]; album?: string; cover?: string; artist?: string; title?: string; error?: string };
}>;

export function handleDiscogsGenre(
  artistRaw: unknown,
  titleRaw: unknown,
  token: string | undefined,
  fetchImpl?: typeof fetch,
  started?: number,
): Promise<{ status: number; body: { styles: string[]; album?: string; cover?: string; error?: string } }>;
