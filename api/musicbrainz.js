import { combineCatalog } from './catalog.js';
import {
  MUSICBRAINZ_USER_AGENT,
  luceneQuery,
  parseRecordingGenres,
  parseSearchRows,
  pickRecording,
  readMusicBrainzSite,
} from './musicbrainz-web.js';

export { MUSICBRAINZ_USER_AGENT };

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

function finishHit(artist, title, result) {
  if (!result || result.limited) return { failed: false, hit: [], limited: true, held: result?.held === true };
  if (result.failed) return { failed: true, hit: [], limited: false };
  const hit = result.hit?.[0];
  if (!hit?.artist || !hit?.title) return { failed: false, hit: [], limited: false };
  const combined = combineCatalog(artist, title, [hit]);
  if (!combined.artist || !combined.title) return { failed: false, hit: [], limited: false };
  return {
    failed: false,
    hit: [{
      ...hit,
      artist: combined.artist,
      title: combined.title,
      album: combined.album || hit.album || '',
      tags: combined.tags.length ? combined.tags : hit.tags || [],
    }],
    limited: false,
  };
}

async function readPayload(response) {
  const text = await response.text();
  const type = String(response.headers?.get?.('content-type') ?? '');
  const trimmed = text.trim();
  if (type.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return { json: JSON.parse(text), text };
    } catch {
      return { json: null, text };
    }
  }
  return { json: null, text };
}

/** Mocked tests still return the old JSON shape. A real page is HTML. */
async function searchWithFetch(name, song, album, fetchImpl, acquire) {
  const searchUrl = `https://musicbrainz.org/search?${new URLSearchParams({
    query: luceneQuery(name, song, album),
    type: 'recording',
    method: 'advanced',
    limit: '8',
  })}`;
  const sent = await mbSend(searchUrl, fetchImpl, acquire);
  if (sent.limited) return { failed: false, hit: [], limited: true, held: sent.held === true };
  if (sent.failed || !sent.response) return { failed: true, hit: [], limited: false };
  if (!sent.response.ok) return { failed: true, hit: [], limited: false };
  let payload;
  try {
    payload = await readPayload(sent.response);
  } catch {
    return { failed: true, hit: [], limited: false };
  }
  if (payload.json) {
    const recordings = Array.isArray(payload.json.recordings) ? payload.json.recordings : [];
    const recording = recordings.find((row) => row && typeof row.id === 'string' && creditName(row) && row.title);
    if (!recording) return { failed: false, hit: [], limited: false };
    let tags = tagNames(recording);
    let release = releaseTitle(recording);
    if (tags.length === 0) {
      try {
        const detail = await mbSend(
          `https://musicbrainz.org/ws/2/recording/${recording.id}?inc=genres+tags+releases&fmt=json`,
          fetchImpl,
          acquire,
        );
        if (detail.response?.ok) {
          const body = await readPayload(detail.response);
          if (body.json) {
            tags = tagNames(body.json);
            release = release || releaseTitle(body.json);
          }
        }
      } catch {
        /* The search row still identifies the track. */
      }
    }
    return finishHit(name, song, {
      failed: false,
      hit: [{ artist: creditName(recording), title: String(recording.title ?? '').trim(), album: release, cover: '', tags }],
      limited: false,
    });
  }
  const row = pickRecording(parseSearchRows(payload.text), name, song, album);
  if (!row) return { failed: false, hit: [], limited: false };
  let tags = [];
  try {
    const detail = await mbSend(`https://musicbrainz.org/recording/${row.id}`, fetchImpl, acquire);
    if (detail.limited) return { failed: false, hit: [], limited: true, held: detail.held === true };
    if (detail.response?.ok) {
      const page = await readPayload(detail.response);
      tags = page.json ? tagNames(page.json) : parseRecordingGenres(page.text);
    }
  } catch {
    /* The search row still identifies the track. */
  }
  return finishHit(name, song, {
    failed: false,
    hit: [{ artist: row.artists[0] || name, title: row.title, album: row.album || '', cover: '', tags }],
    limited: false,
  });
}

/**
 * One website search, then the recording page.
 * The live call keeps a single connection because the browser check rejects a new one.
 * A mock fetch still accepts the old JSON body. A busy reply is not retried forever.
 */
export async function searchMusicBrainz(artist, title, fetchImpl = fetch, acquire = async () => ({ ok: true, waitMs: 0 }), options = {}) {
  const name = String(artist ?? '').trim();
  const song = String(title ?? '').trim();
  const album = String(options.album ?? '').trim();
  if (!name || !song) return { failed: false, hit: [], limited: false };
  if (typeof options.site === 'function' || fetchImpl === fetch) {
    const slot = await takeSlot(acquire);
    if (slot && slot.ok === false) return { failed: false, hit: [], limited: true, held: slot.held === true };
    try {
      const result = typeof options.site === 'function'
        ? await options.site(name, song, album)
        : await readMusicBrainzSite(name, song, album);
      return finishHit(name, song, result);
    } catch {
      return { failed: true, hit: [], limited: false };
    }
  }
  return searchWithFetch(name, song, album, fetchImpl, acquire);
}
