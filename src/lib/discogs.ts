/** Styles from Discogs for one song. The token stays on the server. */
export async function lookupDiscogsStyles(
  artist: string,
  title: string,
): Promise<{ styles: string[]; lookupFailed: boolean }> {
  const name = artist.trim();
  const song = title.trim();
  if (!name || !song) return { styles: [], lookupFailed: false };
  try {
    const params = new URLSearchParams({ artist: name, title: song });
    const response = await fetch(`/api/discogs-genre?${params}`);
    if (response.status === 429 || response.status >= 500) return { styles: [], lookupFailed: true };
    if (!response.ok) return { styles: [], lookupFailed: true };
    const body: unknown = await response.json();
    const styles =
      body && typeof body === 'object' && 'styles' in body && Array.isArray(body.styles)
        ? body.styles.filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
        : [];
    return { styles, lookupFailed: false };
  } catch {
    return { styles: [], lookupFailed: true };
  }
}
