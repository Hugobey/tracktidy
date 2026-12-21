export function discogsStyleNames(payload: unknown): string[];

export function handleDiscogsGenre(
  artistRaw: unknown,
  titleRaw: unknown,
  token: string | undefined,
  fetchImpl?: typeof fetch,
): Promise<{ status: number; body: { styles: string[]; error?: string } }>;
