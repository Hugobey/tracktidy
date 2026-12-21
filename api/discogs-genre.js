const USER_AGENT = 'TrackTidy/0.1 +https://www.track-tidy.com';

/** Style names first, then the broader Discogs genre, in result order. */
export function discogsStyleNames(payload) {
  const results = payload && Array.isArray(payload.results) ? payload.results : [];
  const names = [];
  const seen = new Set();
  for (const row of results) {
    if (!row || typeof row !== 'object') continue;
    for (const key of ['style', 'genre']) {
      const list = row[key];
      if (!Array.isArray(list)) continue;
      for (const name of list) {
        if (typeof name !== 'string') continue;
        const label = name.trim();
        const id = label.toLowerCase();
        if (!label || seen.has(id)) continue;
        seen.add(id);
        names.push(label);
      }
    }
  }
  return names;
}

export async function handleDiscogsGenre(artistRaw, titleRaw, token, fetchImpl = fetch) {
  const artist = String(artistRaw ?? '').trim().slice(0, 200);
  const title = String(titleRaw ?? '').trim().slice(0, 200);
  if (!artist || !title) {
    return { status: 400, body: { styles: [], error: 'An artist and a title are required.' } };
  }
  if (typeof token !== 'string' || token.trim() === '') {
    return { status: 503, body: { styles: [], error: 'Discogs is not connected on this build yet.' } };
  }
  const params = new URLSearchParams({
    type: 'release',
    artist,
    track: title,
    per_page: '5',
  });
  let response;
  try {
    response = await fetchImpl(`https://api.discogs.com/database/search?${params}`, {
      headers: {
        Accept: 'application/vnd.discogs.v2.discogs+json',
        Authorization: `Discogs token=${token.trim()}`,
        'User-Agent': USER_AGENT,
      },
    });
  } catch {
    return { status: 502, body: { styles: [], error: 'Discogs could not be reached. Try again.' } };
  }
  if (response.status === 429) {
    return { status: 429, body: { styles: [], error: 'Discogs is busy. Wait a moment and try again.' } };
  }
  if (!response.ok) {
    return { status: 502, body: { styles: [], error: 'Discogs did not return a genre.' } };
  }
  try {
    const payload = await response.json();
    return { status: 200, body: { styles: discogsStyleNames(payload) } };
  } catch {
    return { status: 502, body: { styles: [], error: 'Discogs did not return a genre.' } };
  }
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ styles: [], error: 'Use a GET request.' });
    return;
  }
  const result = await handleDiscogsGenre(req.query?.artist, req.query?.title, process.env.DISCOGS_TOKEN);
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}
