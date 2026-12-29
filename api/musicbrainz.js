import { combineCatalog } from './catalog.js';

/** MusicBrainz blocks generic clients. The contact URL is required. */
export const MUSICBRAINZ_USER_AGENT = 'TrackTidy/0.1 ( https://www.track-tidy.com )';

/** A busy reply asks for another try. Three calls stay under a few seconds. */
export const MUSICBRAINZ_ATTEMPTS = 3;

/**
 * After those tries are still busy, leave MusicBrainz alone.
 * The website asks the same lookup again, and another call would only get another busy reply.
 */
export const MUSICBRAINZ_QUIET_MS = 120_000;

const MB_MS = 15000;
const MB_RETRY_MIN_MS = 1000;
const MB_RETRY_CAP_MS = 5000;

function creditName(recording) {
  const credits = recording && Array.isArray(recording['artist-credit']) ? recording['artist-credit'] : [];
  const first = credits.find((credit) => credit && (credit.name || credit.artist?.name));
  if (!first) return '';
  return String(first.name || first.artist?.name || '').trim();
}

function releaseTitle(recording) {
  const releases = recording && Array.isArray(recording.releases) ? recording.releases : [];
  const official = releases.find((release) => String(release?.status ?? '').toLowerCase() === 'official' && release?.title);
  const album = official || releases.find((release) => release?.title);
  return album ? String(album.title).trim() : '';
}

function tagNames(record) {
  const names = [];
  const push = (list) => {
    if (!Array.isArray(list)) return;
    const ranked = [...list].sort((left, right) => (right?.count ?? 0) - (left?.count ?? 0));
    for (const tag of ranked) {
      const name = String(tag?.name ?? '').trim();
      if (!name || names.some((item) => item.toLowerCase() === name.toLowerCase())) continue;
      names.push(name);
      if (names.length >= 8) return;
    }
  };
  push(record?.genres);
  push(record?.tags);
  return names;
}

async function mbGet(url, fetchImpl) {
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(MB_MS) : undefined;
  return fetchImpl(url, {
    headers: { Accept: 'application/json', 'User-Agent': MUSICBRAINZ_USER_AGENT },
    ...(signal ? { signal } : {}),
  });
}

async function takeSlot(acquire) {
  const slot = await acquire();
  if (slot && slot.ok === false) return slot;
  if (slot?.waitMs > 0) await new Promise((resolve) => setTimeout(resolve, slot.waitMs));
  return { ok: true, held: false };
}

function retryWaitMs(response) {
  const header = Number(response?.headers?.get?.('retry-after'));
  const seconds = Number.isFinite(header) && header > 0 ? header : 1;
  return Math.min(MB_RETRY_CAP_MS, Math.max(MB_RETRY_MIN_MS, seconds * 1000));
}

/**
 * MusicBrainz answers 503 while the service is over its cap and sets Retry-After.
 * Try again at that pace. A slot that is already held is not retried.
 */
async function mbSend(url, fetchImpl, acquire) {
  for (let attempt = 0; attempt < MUSICBRAINZ_ATTEMPTS; attempt += 1) {
    const slot = await takeSlot(acquire);
    if (slot && slot.ok === false) return { limited: true, held: slot.held === true, response: null };
    let response;
    try {
      response = await mbGet(url, fetchImpl);
    } catch {
      return { failed: true, response: null };
    }
    if (response.status !== 503 && response.status !== 429) return { response };
    if (attempt === MUSICBRAINZ_ATTEMPTS - 1) return { limited: true, held: false, response };
    await new Promise((resolve) => setTimeout(resolve, retryWaitMs(response)));
  }
  return { limited: true, held: false, response: null };
}

/**
 * One recording search. A second call loads genres only when the search row has none.
 * `acquire` waits for the shared one-per-second gate. A 503 is tried again, then the provider stops.
 */
export async function searchMusicBrainz(artist, title, fetchImpl = fetch, acquire = async () => ({ ok: true, waitMs: 0 })) {
  const name = artist.trim();
  const song = title.trim();
  if (!name || !song) return { failed: false, hit: [], limited: false };
  const query = `recording:"${song.replace(/"/g, '')}" AND artist:"${name.replace(/"/g, '')}"`;
  const searchUrl = `https://musicbrainz.org/ws/2/recording?${new URLSearchParams({ query, fmt: 'json', limit: '5' })}`;
  const sent = await mbSend(searchUrl, fetchImpl, acquire);
  if (sent.limited) return { failed: false, hit: [], limited: true, held: sent.held === true };
  if (sent.failed || !sent.response) return { failed: true, hit: [], limited: false };
  const response = sent.response;
  if (!response.ok) return { failed: true, hit: [], limited: false };
  let payload;
  try {
    payload = await response.json();
  } catch {
    return { failed: true, hit: [], limited: false };
  }
  const recordings = Array.isArray(payload?.recordings) ? payload.recordings : [];
  const recording = recordings.find((row) => row && typeof row.id === 'string' && creditName(row) && row.title);
  if (!recording) return { failed: false, hit: [], limited: false };
  let tags = tagNames(recording);
  let album = releaseTitle(recording);
  if (tags.length === 0) {
    try {
      const detail = await mbSend(
        `https://musicbrainz.org/ws/2/recording/${recording.id}?inc=genres+tags+releases&fmt=json`,
        fetchImpl,
        acquire,
      );
      if (detail.response?.ok) {
        const body = await detail.response.json();
        tags = tagNames(body);
        album = album || releaseTitle(body);
      }
    } catch {
      /* The search row still identifies the track. */
    }
  }
  const hit = {
    artist: creditName(recording),
    title: String(recording.title ?? '').trim(),
    album,
    cover: '',
    tags,
  };
  const combined = combineCatalog(name, song, [hit]);
  if (!combined.artist || !combined.title) return { failed: false, hit: [], limited: false };
  return {
    failed: false,
    hit: [{ ...hit, artist: combined.artist, title: combined.title, album: combined.album || hit.album, tags: combined.tags.length ? combined.tags : hit.tags }],
    limited: false,
  };
}
