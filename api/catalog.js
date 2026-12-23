const USER_AGENT = 'TrackTidy/0.1 +https://www.track-tidy.com';
const SOURCE_MS = 4000;

function norm(value) {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function bare(value) {
  return norm(String(value ?? '').replace(/\([^)]*\)|\[[^\]]*\]/g, ' '));
}

function versionOf(value) {
  const match = String(value ?? '').match(/\(([^)]*)\)/);
  return norm(match?.[1] ?? '');
}

function distance(left, right) {
  if (left === right) return 0;
  if (!left) return right.length;
  if (!right) return left.length;
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const saved = row[j];
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + cost);
      previous = saved;
    }
  }
  return row[right.length];
}

function artistKey(value) {
  return norm(String(value ?? '').split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0]?.split(/\s+[-–—]\s+/)[0] ?? '');
}

/** Same artist, or a one-character slip on a name long enough to be the same person. */
export function artistAccepts(query, candidate) {
  const left = artistKey(query);
  const right = artistKey(candidate);
  if (!left || !right) return false;
  if (left === right) return true;
  return left.length >= 5 && right.length >= 5 && distance(left, right) <= 1;
}

/**
 * A close spelling can replace the filename title.
 * A remix of the same song does not.
 */
export function titleCorrects(query, candidate) {
  const left = bare(query);
  const right = bare(candidate);
  if (!left || !right || left === right) return false;
  const limit = left.length >= 8 ? 2 : 1;
  if (distance(left, right) > limit) return false;
  const queryVersion = versionOf(query);
  const candidateVersion = versionOf(candidate);
  if (queryVersion && !candidateVersion) return false;
  if (!queryVersion && candidateVersion) return false;
  if (queryVersion && candidateVersion && distance(queryVersion, candidateVersion) > 1) return false;
  return true;
}

function titleRank(query, candidate) {
  const left = bare(query);
  const right = bare(candidate);
  if (!left || !right) return -1;
  let rank;
  if (left === right) rank = 100;
  else if (titleCorrects(query, candidate)) rank = 90 - distance(left, right);
  else if (right.startsWith(`${left} `) || left.startsWith(`${right} `)) rank = 70;
  else return -1;
  const queryVersion = versionOf(query);
  const candidateVersion = versionOf(candidate);
  if (queryVersion && candidateVersion && distance(queryVersion, candidateVersion) <= 1) rank += 5;
  if (queryVersion && !candidateVersion) rank -= 15;
  if (!queryVersion && candidateVersion) rank -= 10;
  return rank;
}

function cleanAlbum(name) {
  return String(name ?? '').replace(/\s+-\s+(?:single|ep)$/i, '').trim();
}

function emptyHit() {
  return { artist: '', title: '', album: '', cover: '', tags: [], rank: -1 };
}

function consider(queryArtist, queryTitle, hit) {
  if (!hit || !artistAccepts(queryArtist, hit.artist)) return emptyHit();
  const rank = titleRank(queryTitle, hit.title);
  if (rank < 70) return emptyHit();
  return {
    artist: String(hit.artist ?? '').trim(),
    title: String(hit.title ?? '').trim(),
    album: cleanAlbum(hit.album),
    cover: typeof hit.cover === 'string' ? hit.cover.trim() : '',
    tags: Array.isArray(hit.tags) ? hit.tags.filter((tag) => typeof tag === 'string' && tag.trim()) : [],
    rank,
  };
}

/** One release from the catalogs that agreed, with Discogs still applied later. */
export function combineCatalog(artist, title, hits) {
  const accepted = (Array.isArray(hits) ? hits : []).map((hit) => consider(artist, title, hit)).filter((hit) => hit.rank >= 70);
  if (accepted.length === 0) {
    return { artist: '', title: '', album: '', cover: '', tags: [], lookupFailed: false };
  }
  accepted.sort((left, right) => right.rank - left.rank);
  const best = accepted[0];
  const correcting = accepted.find((hit) => titleCorrects(title, hit.title));
  const tags = [];
  for (const hit of accepted) {
    for (const tag of hit.tags) {
      if (!tags.some((item) => norm(item) === norm(tag))) tags.push(tag.trim());
    }
  }
  const album = accepted.find((hit) => hit.album)?.album ?? '';
  const cover = accepted.find((hit) => hit.cover)?.cover ?? '';
  return {
    artist: best.artist,
    title: correcting ? correcting.title : best.title,
    album,
    cover,
    tags,
    lookupFailed: false,
  };
}

async function getJson(url, fetchImpl) {
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: 'application/json', 'User-Agent': USER_AGENT },
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(SOURCE_MS) : undefined,
    });
    if (!response.ok) return { failed: true, body: null };
    return { failed: false, body: await response.json() };
  } catch {
    return { failed: true, body: null };
  }
}

function enlargeItunes(url) {
  if (typeof url !== 'string' || !url.startsWith('https://')) return '';
  return url.replace(/\/\d+x\d+bb(\.[a-z]+)$/i, '/600x600bb$1');
}

async function searchItunes(artist, title, fetchImpl) {
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(`${artist} ${title}`)}&entity=song&limit=8`;
  const result = await getJson(url, fetchImpl);
  if (result.failed) return { failed: true };
  const rows = result.body && Array.isArray(result.body.results) ? result.body.results : [];
  const hits = rows.map((row) => ({
    artist: row?.artistName,
    title: row?.trackName,
    album: row?.collectionName,
    cover: enlargeItunes(row?.artworkUrl100 || row?.artworkUrl60 || ''),
    tags: typeof row?.primaryGenreName === 'string' ? [row.primaryGenreName] : [],
  }));
  return { failed: false, hit: hits };
}

async function searchDeezer(artist, title, fetchImpl) {
  const url = `https://api.deezer.com/search?q=${encodeURIComponent(`${artist} ${title}`)}&limit=8`;
  const result = await getJson(url, fetchImpl);
  if (result.failed) return { failed: true };
  const rows = result.body && Array.isArray(result.body.data) ? result.body.data : [];
  const ranked = rows
    .map((row) =>
      consider(artist, title, {
        artist: row?.artist?.name,
        title: row?.title,
        album: row?.album?.title,
        cover: row?.album?.cover_xl || row?.album?.cover_big || row?.album?.cover_medium || '',
        tags: [],
      }),
    )
    .filter((hit) => hit.rank >= 70)
    .sort((left, right) => right.rank - left.rank);
  const best = ranked[0];
  if (!best) return { failed: false, hit: [] };
  const albumId = rows.find((row) => row?.title === best.title && row?.artist?.name === best.artist)?.album?.id;
  let tags = [];
  if (albumId) {
    const album = await getJson(`https://api.deezer.com/album/${albumId}`, fetchImpl);
    const genres = album.body?.genres?.data;
    if (Array.isArray(genres)) tags = genres.map((genre) => genre?.name).filter((name) => typeof name === 'string');
  }
  return { failed: false, hit: [{ ...best, tags }] };
}

function lastfmImages(album) {
  const images = Array.isArray(album?.image) ? album.image : [];
  const sized = images.find((image) => image?.size === 'extralarge' && image?.['#text']);
  const any = images.find((image) => typeof image?.['#text'] === 'string' && image['#text'].startsWith('https://'));
  const url = sized?.['#text'] || any?.['#text'] || '';
  return typeof url === 'string' && url.startsWith('https://') ? url : '';
}

function lastfmTags(track) {
  const raw = track?.toptags?.tag;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  return list.map((tag) => tag?.name).filter((name) => typeof name === 'string');
}

async function searchLastfm(artist, title, apiKey, fetchImpl) {
  const info = new URLSearchParams({
    method: 'track.getInfo',
    api_key: apiKey,
    artist,
    track: title,
    autocorrect: '1',
    format: 'json',
  });
  const result = await getJson(`https://ws.audioscrobbler.com/2.0/?${info}`, fetchImpl);
  if (result.failed) return { failed: true };
  const track = result.body?.track;
  if (!track || result.body?.error) return { failed: false, hit: [] };
  return {
    failed: false,
    hit: [
      {
        artist: track.artist?.name || artist,
        title: track.name || title,
        album: track.album?.title || '',
        cover: lastfmImages(track.album),
        tags: lastfmTags(track),
      },
    ],
  };
}

function emptyBody(lookupFailed) {
  return { artist: '', title: '', album: '', cover: '', tags: [], lookupFailed };
}

/**
 * iTunes, Deezer, and Last.fm at the same time.
 * Last.fm runs only when LASTFM_API_KEY is set. A miss from one catalog does not drop the others.
 */
export async function handleCatalog(artistRaw, titleRaw, lastfmKey, fetchImpl = fetch) {
  const artist = typeof artistRaw === 'string' ? artistRaw.trim() : '';
  const title = typeof titleRaw === 'string' ? titleRaw.trim() : '';
  if (!artist || !title) return { status: 400, body: emptyBody(false) };
  const jobs = [searchItunes(artist, title, fetchImpl), searchDeezer(artist, title, fetchImpl)];
  const key = typeof lastfmKey === 'string' ? lastfmKey.trim() : '';
  if (key) jobs.push(searchLastfm(artist, title, key, fetchImpl));
  const results = await Promise.all(jobs);
  const hits = results.flatMap((result) => (result && Array.isArray(result.hit) ? result.hit : []));
  const failed = results.length > 0 && results.every((result) => result?.failed === true);
  if (hits.length === 0) return { status: 200, body: emptyBody(failed) };
  return { status: 200, body: { ...combineCatalog(artist, title, hits), lookupFailed: false } };
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ ...emptyBody(false), error: 'Use a GET request.' });
    return;
  }
  const result = await handleCatalog(req.query?.artist, req.query?.title, process.env.LASTFM_API_KEY);
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}
