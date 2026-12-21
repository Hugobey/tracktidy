export function discogsStyleNames(payload: unknown): string[];

export function discogsImageUrl(value: unknown): string;

export function discogsCatalog(payload: unknown, artist: string): { styles: string[]; album: string; cover: string };

export function discogsQueries(artist: string, title: string): string[][];

export function handleDiscogsGenre(
  artistRaw: unknown,
  titleRaw: unknown,
  token: string | undefined,
  fetchImpl?: typeof fetch,
): Promise<{ status: number; body: { styles: string[]; album?: string; cover?: string; error?: string } }>;
