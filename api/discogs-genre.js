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

function normName(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function formatsOf(row) {
  if (!row || !Array.isArray(row.format)) return [];
  return row.format.map((item) => String(item).trim().toLowerCase()).filter(Boolean);
}

function blockedFormat(formats) {
  return formats.some(
    (name) => name.includes('compilation') || name.includes('unofficial') || name === 'mixed' || name.includes('dj mix'),
  );
}

function studioFormat(formats) {
  return formats.some((name) => name === 'album' || name === 'lp');
}

/** The text before " - " is the artist credit Discogs puts on a release title. */
function artistMatches(query, title) {
  const want = normName(query);
  const raw = String(title ?? '');
  const at = raw.indexOf(' - ');
  const got = normName(at < 0 ? '' : raw.slice(0, at));
  if (!want || !got) return false;
  return got === want || got.startsWith(`${want} `) || want.startsWith(`${got} `);
}

function releaseName(title) {
  const raw = String(title ?? '');
  const at = raw.indexOf(' - ');
  if (at < 0) return '';
  return raw.slice(at + 3).trim();
}

/** A Discogs cover is only used when it is an image on Discogs' own host. */
export function discogsImageUrl(value) {
  if (typeof value !== 'string' || value.trim() === '') return '';
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    return '';
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.hostname !== 'i.discogs.com') return '';
  if (url.pathname.toLowerCase().includes('spacer')) return '';
  return url.toString();
}

/**
 * Styles from the matching releases, plus the first studio album and its cover.
 * A single or EP title is not written as the album.
 */
export function discogsCatalog(payload, artist) {
  const results = payload && Array.isArray(payload.results) ? payload.results : [];
  const matched = results.filter((row) => row && typeof row === 'object' && artistMatches(artist, row.title));
  const rows = matched.length > 0 ? matched : results;
  const usable = rows.filter((row) => !blockedFormat(formatsOf(row)));
  let album = '';
  let albumCover = '';
  let anyCover = '';
  for (const row of usable) {
    const image = discogsImageUrl(row.cover_image) || discogsImageUrl(row.thumb);
    if (!anyCover && image) anyCover = image;
    if (album || !studioFormat(formatsOf(row))) continue;
    const name = releaseName(row.title);
    if (!name) continue;
    album = name;
    albumCover = image;
  }
  return {
    styles: discogsStyleNames({ results: usable }),
    album,
    cover: albumCover || anyCover,
  };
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
    per_page: '25',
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
    const catalog = discogsCatalog(payload, artist);
    return { status: 200, body: catalog };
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
