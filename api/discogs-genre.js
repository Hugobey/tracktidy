const USER_AGENT = 'TrackTidy/0.1 +https://www.track-tidy.com';

/** Authenticated Discogs allows about 60 searches a minute. One second between calls stays under that. */
export const DISCOGS_GAP_MS = 1100;

/** One Discogs search may take this long. A faster answer comes back immediately. */
export const DISCOGS_SEARCH_MS = 30000;

/** Answer before the platform cuts the function at 60s, once a style is already in hand. */
const ANSWER_BUDGET_MS = 50000;

/** How long this search may run without pushing the function past the answer budget. */
function searchWaitMs(started) {
  const left = ANSWER_BUDGET_MS - (Date.now() - started);
  if (left < 1000) return 0;
  return Math.min(DISCOGS_SEARCH_MS, left);
}

/** Wait so the next Discogs search starts at least gapMs after the previous one. */
export function createDiscogsGate(gapMs = DISCOGS_GAP_MS) {
  let chain = Promise.resolve();
  let readyAt = 0;
  return function discogsGate() {
    const ticket = chain.then(async () => {
      const wait = readyAt - Date.now();
      if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
      readyAt = Date.now() + gapMs;
    });
    chain = ticket.then(
      () => undefined,
      () => undefined,
    );
    return ticket;
  };
}

const paceDiscogs = process.env.VITEST ? () => Promise.resolve() : createDiscogsGate();

function discogsTarget(params) {
  const relay = typeof process !== 'undefined' && process.env.DISCOGS_RELAY_URL ? String(process.env.DISCOGS_RELAY_URL).trim() : '';
  const query = params.toString();
  const direct = { url: `https://api.discogs.com/database/search?${query}`, relay: false };
  if (!relay) return direct;
  let parsed;
  try {
    parsed = new URL(relay);
  } catch {
    return direct;
  }
  const local = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
  if (parsed.protocol !== 'https:' && !local) return direct;
  return { url: `${relay.replace(/\/$/, '')}/v1/database/search?${query}`, relay: true };
}

async function discogsSearch(fetchImpl, params, headers, timeoutMs = DISCOGS_SEARCH_MS, paced = true) {
  if (paced) await paceDiscogs();
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(timeoutMs) : undefined;
  const target = discogsTarget(params);
  const nextHeaders = { ...headers };
  if (target.relay) {
    delete nextHeaders.Authorization;
    const secret = typeof process !== 'undefined' && process.env.DISCOGS_RELAY_SECRET ? String(process.env.DISCOGS_RELAY_SECRET) : '';
    if (secret) nextHeaders.Authorization = `Bearer ${secret}`;
  }
  return fetchImpl(target.url, signal ? { headers: nextHeaders, signal } : { headers: nextHeaders });
}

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

const VERSION = /\b(?:re?mix|mixes|edit|dub|vip|live|instrumental|acoustic|extended|rework|bootleg|cover|vocal\s+mix|original\s+mix)\b/i;
const FEATURE = /\b(?:feat\.?|ft\.?|featuring)\b/i;

/** Mix names and feature credits stay on the file. Discogs matches the song title without them. */
function discogsSong(title) {
  let text = String(title ?? '').trim();
  let guard = 0;
  while (guard < 4 && text) {
    guard += 1;
    const bracket = text.match(/^(.*)\s*[([【]\s*([^()[\]【】]+)\s*[)\]】]\s*$/);
    if (bracket?.[1].trim() && (VERSION.test(bracket[2]) || FEATURE.test(bracket[2]))) {
      text = bracket[1].trim();
      continue;
    }
    const tail = text.match(/^(.*)\s+[-–—|]\s+(.+)$/);
    if (tail?.[1].trim() && VERSION.test(tail[2])) {
      text = tail[1].trim();
      continue;
    }
    const feat = text.match(/^(.*?)\s+(?:feat\.?|ft\.?|featuring)\s+.+$/i);
    if (feat?.[1].trim()) {
      text = feat[1].trim();
      continue;
    }
    break;
  }
  return text.replace(/\s+/g, ' ').trim();
}

function discogsArtist(artist) {
  const cut = String(artist ?? '')
    .split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0]
    .trim();
  return cut || String(artist ?? '').trim();
}

/** "Hold On VOCAL HOUSE CLASSIC" searches as Hold On. An all-caps title stays whole. */
function dropShoutedTail(value) {
  const match = String(value ?? '').match(/^(.*[a-z].*?)\s+((?:[A-Z]{2,})(?:\s+[A-Z]{2,})+)$/);
  return match?.[1]?.trim() || String(value ?? '').trim();
}

/** The exact tag first, then the song title, then the artist named before feat. */
export function discogsQueries(artist, title) {
  const song = discogsSong(title);
  const plain = dropShoutedTail(song || title);
  const name = discogsArtist(artist);
  const queries = [[artist, title]];
  if (song && song !== title) queries.push([artist, song]);
  if (plain && plain !== song && plain !== title) queries.push([artist, plain]);
  if (name && name !== artist) queries.push([name, plain || song || title]);
  const seen = new Set();
  return queries.filter(([nextArtist, nextTitle]) => {
    const key = `${nextArtist}\n${nextTitle}`;
    if (!nextArtist || !nextTitle || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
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

function fileResidue(value) {
  let text = String(value ?? '').split(/[/\\]/).pop() ?? '';
  text = text.replace(/\.mp3$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  text = text.replace(/^\d{1,3}\s*[.\-–—]\s+/, '').trim();
  return dropShoutedTail(text);
}

function remainderAfterArtist(original, artist) {
  const words = String(artist ?? '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  const pattern = words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  const match = String(original ?? '').match(new RegExp(`^${pattern}\\s*`, 'i'));
  return match ? String(original).slice(match[0].length).trim() : '';
}

/**
 * A filename with no dash, such as "Romanthony Bring U Up (Remix)".
 * The artist is the credit at the front of a Discogs release title, and only when
 * that release name is the rest of the filename. The release name is not the song.
 */
export function nameFromDiscogsResults(text, payload) {
  const residue = fileResidue(text);
  const hay = normName(residue);
  const results = payload && Array.isArray(payload.results) ? payload.results : [];
  let best = null;
  for (const row of results) {
    if (!row || typeof row !== 'object') continue;
    const raw = String(row.title ?? '');
    const at = raw.indexOf(' - ');
    if (at < 0) continue;
    const artist = raw.slice(0, at).replace(/\*+$/g, '').trim();
    const release = raw.slice(at + 3).trim();
    const artistNorm = normName(artist);
    const releaseNorm = normName(release);
    if (!artistNorm || !releaseNorm) continue;
    if (!(hay === artistNorm || hay.startsWith(`${artistNorm} `))) continue;
    const rest = hay.slice(artistNorm.length).trim();
    if (!rest.startsWith(releaseNorm)) continue;
    if (!best || artistNorm.length > best.len) best = { artist, len: artistNorm.length };
  }
  if (!best) return null;
  const title = remainderAfterArtist(residue, best.artist);
  if (!title) return null;
  return { artist: best.artist, title };
}

export async function handleDiscogsFile(fileRaw, token, fetchImpl = fetch) {
  const started = Date.now();
  const residue = fileResidue(fileRaw);
  if (!residue) return { status: 400, body: { styles: [], artist: '', title: '', error: 'A filename is required.' } };
  if (typeof token !== 'string' || token.trim() === '') {
    return { status: 503, body: { styles: [], artist: '', title: '', error: 'Discogs is not connected on this build yet.' } };
  }
  const headers = {
    Accept: 'application/vnd.discogs.v2.discogs+json',
    Authorization: `Discogs token=${token.trim()}`,
    'User-Agent': USER_AGENT,
  };
  const params = new URLSearchParams({ type: 'release', q: residue.slice(0, 200), per_page: '10' });
  const waitMs = searchWaitMs(started);
  if (waitMs < 1000) {
    return { status: 502, body: { styles: [], artist: '', title: '', error: 'Discogs could not be reached. Try again.' } };
  }
  let response;
  try {
    response = await discogsSearch(fetchImpl, params, headers, waitMs);
  } catch {
    return { status: 502, body: { styles: [], artist: '', title: '', error: 'Discogs could not be reached. Try again.' } };
  }
  if (response.status === 429) {
    return { status: 429, body: { styles: [], artist: '', title: '', error: 'Discogs is busy. Wait a moment and try again.' } };
  }
  if (!response.ok) {
    return { status: 502, body: { styles: [], artist: '', title: '', error: 'Discogs did not return a genre.' } };
  }
  let payload;
  try {
    payload = await response.json();
  } catch {
    return { status: 502, body: { styles: [], artist: '', title: '', error: 'Discogs did not return a genre.' } };
  }
  const split = nameFromDiscogsResults(residue, payload);
  if (!split) return { status: 200, body: { styles: [], album: '', cover: '', artist: '', title: '' } };
  const found = await handleDiscogsGenre(split.artist, split.title, token, fetchImpl, started);
  return {
    status: found.status,
    body: { ...found.body, artist: split.artist, title: split.title },
  };
}

export async function handleDiscogsGenre(artistRaw, titleRaw, token, fetchImpl = fetch, started = Date.now(), options = {}) {
  const artist = String(artistRaw ?? '').trim().slice(0, 200);
  const title = String(titleRaw ?? '').trim().slice(0, 200);
  if (!artist || !title) {
    return { status: 400, body: { styles: [], error: 'An artist and a title are required.' } };
  }
  if (typeof token !== 'string' || token.trim() === '') {
    return { status: 503, body: { styles: [], error: 'Discogs is not connected on this build yet.' } };
  }
  const headers = {
    Accept: 'application/vnd.discogs.v2.discogs+json',
    Authorization: `Discogs token=${token.trim()}`,
    'User-Agent': USER_AGENT,
  };
  const maxQueries = Number.isFinite(options.maxQueries) && options.maxQueries > 0 ? options.maxQueries : Number.POSITIVE_INFINITY;
  let queried = 0;
  let last = { status: 200, body: { styles: [], album: '', cover: '' } };
  const keep = () => {
    const body = last.body;
    if (body.styles.length > 0 || body.album || body.cover) return last;
    return null;
  };
  for (const [name, song] of discogsQueries(artist, title)) {
    if (queried >= maxQueries) return last;
    queried += 1;
    if (options.acquire) {
      const slot = await options.acquire();
      if (slot && slot.ok === false) {
        return (
          keep() ?? {
            status: 429,
            body: { styles: [], error: 'Discogs is busy. Wait a moment and try again.' },
            retryAfterMs: slot.waitMs,
            held: slot.held === true,
            deferred: slot.held !== true,
            called: false,
          }
        );
      }
      if (slot?.waitMs > 0) await new Promise((resolve) => setTimeout(resolve, slot.waitMs));
    }
    const waitMs = searchWaitMs(started);
    // A later album search must not throw away a style the first search already returned.
    if (last.body.styles.length > 0 && waitMs < DISCOGS_SEARCH_MS) return last;
    if (waitMs < 1000) {
      return keep() ?? { status: 502, body: { styles: [], error: 'Discogs could not be reached. Try again.' } };
    }
    const params = new URLSearchParams({
      type: 'release',
      artist: name,
      track: song,
      per_page: '25',
    });
    let response;
    try {
      response = await discogsSearch(fetchImpl, params, headers, waitMs, !options.acquire);
    } catch {
      return keep() ?? { status: 502, body: { styles: [], error: 'Discogs could not be reached. Try again.' } };
    }
    if (response.status === 429) {
      const retryAfter = Number(response.headers?.get?.('retry-after'));
      const retryAfterMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 60000;
      // A later album search must not throw away a style the first search already returned.
      return keep() ?? { status: 429, body: { styles: [], error: 'Discogs is busy. Wait a moment and try again.' }, retryAfterMs, called: true };
    }
    if (!response.ok) {
      return keep() ?? { status: 502, body: { styles: [], error: 'Discogs did not return a genre.' } };
    }
    try {
      const payload = await response.json();
      const catalog = discogsCatalog(payload, name);
      // A remix search often has a style and no studio album. Keep that style and
      // ask the plain title before giving up on the album and its cover.
      if (!last.body.styles.length) {
        last = { status: 200, body: catalog };
      } else if (!last.body.album && catalog.album) {
        last = {
          status: 200,
          body: { styles: last.body.styles, album: catalog.album, cover: catalog.cover || last.body.cover },
        };
      } else if (!last.body.cover && catalog.cover) {
        last = { status: 200, body: { ...last.body, cover: catalog.cover } };
      }
      if (last.body.styles.length > 0 && (options.needAlbum === false || last.body.album)) return last;
    } catch {
      return keep() ?? { status: 502, body: { styles: [], error: 'Discogs did not return a genre.' } };
    }
  }
  return last;
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ styles: [], error: 'Use a GET request.' });
    return;
  }
  const file = req.query?.file;
  const result = file
    ? await handleDiscogsFile(file, process.env.DISCOGS_TOKEN)
    : await handleDiscogsGenre(req.query?.artist, req.query?.title, process.env.DISCOGS_TOKEN);
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}
