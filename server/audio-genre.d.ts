export function handleAudioGenre(
  bytes: Buffer,
  options?: { runner?: { ask: (file: string) => Promise<string> } },
): Promise<{ status: number; body: { labels: { label: string; score: number }[]; error?: string } }>;
