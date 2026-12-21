export function handleDiscogsCover(
  src: unknown,
  fetchImpl?: typeof fetch,
): Promise<{ status: number; body: Uint8Array | null; type: string }>;