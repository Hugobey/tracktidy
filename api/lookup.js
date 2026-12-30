import { combineCatalog, searchCatalogProvider } from './catalog.js';
import { handleDiscogsGenre } from './discogs-genre.js';
import {
  LOOKUP_CACHE_MS,
  cacheableLookup,
  describeGenres,
  lookupKey,
  mergeProviderHit,
  nextLookupProvider,
} from './lookup-plan.js';
import { MUSICBRAINZ_QUIET_MS, searchMusicBrainz } from './musicbrainz.js';
import { createMemoryGate } from '../worker/lookup-gate.js';

const memoryCache = new Map();
const inflight = new Map();
const LOCAL_GAP_MS = process.env.VITEST ? 0 : 1100;
let memoryGate = createMemoryGate(LOCAL_GAP_MS);
let boundGate = null;

export function bindLookupGate(gate) {
  boundGate = gate && typeof gate.get === 'function' ? gate : null;
}

export function resetLookupForTests(gapMs = 0) {
  memoryCache.clear();
  inflight.clear();
  memoryGate = createMemoryGate(gapMs);
  boundGate = null;
}

function activeMemoryGate() {
  return memoryGate;
}

async function gateCall(path, body) {
  if (boundGate) {
    const id = boundGate.idFromName('tracktidy-lookup');
    const stub = boundGate.get(id);
    const response = await stub.fetch(`https://lookup-gate${path}`, {
      method: body ? 'POST' : 'GET',
      body: body ? JSON.stringify(body) : undefined,
    });
    return response.json();
  }
  if (path === '/stats') return memoryGate.stats();
  if (path === '/acquire') return memoryGate.acquire(body.provider);
  if (path === '/hold') {
    await memoryGate.hold(body.provider, body.waitMs);
    return { ok: true };
  }
  if (path === '/note') {
    await memoryGate.note(body.event, body.amount);
    return { ok: true };
  }
  return {};
}

function note(event, amount = 1) {
  return gateCall('/note', { event, amount }).catch(() => undefined);
}

async function acquire(provider) {
  try {
    return await gateCall('/acquire', { provider });
  } catch {
    return { ok: true, waitMs: 0, held: false };
  }
}

/** A short MusicBrainz queue still gets its request. A 503 hold does not wait here. */
const MUSICBRAINZ_LINE_MS = 8000;

async function musicBrainzSlot() {
  const deadline = Date.now() + MUSICBRAINZ_LINE_MS;
  let slot = await acquire('musicbrainz');
  while (slot && slot.ok === false && slot.held !== true && Number(slot.waitMs) > 0 && Date.now() < deadline) {
    const pause = Math.min(Number(slot.waitMs), deadline - Date.now());
    if (pause <= 0) break;
    await new Promise((resolve) => setTimeout(resolve, pause));
    slot = await acquire('musicbrainz');
  }
  if (!slot || slot.ok !== false) {
    await note('musicbrainzRequests');
    await note('requests');
  }
  return slot;
}

function cacheRequest(key) {
  return new Request(`https://lookup.tracktidy.internal/${encodeURIComponent(key)}`);
}

async function readCache(key) {
  const local = memoryCache.get(key);
  if (local && local.expires > Date.now()) return local.value;
  if (local) memoryCache.delete(key);
  if (typeof caches === 'undefined' || !caches.default) return null;
  try {
    const response = await caches.default.match(cacheRequest(key));
    if (!response) return null;
    const stored = await response.json();
    if (!stored || !(stored.expires > Date.now())) return null;
    memoryCache.set(key, stored);
    return stored.value;
  } catch {
    return null;
  }
}

async function writeCache(key, value) {
  const stored = { expires: Date.now() + LOOKUP_CACHE_MS, value };
  memoryCache.set(key, stored);
  if (typeof caches === 'undefined' || !caches.default) return;
  try {
    await caches.default.put(
      cacheRequest(key),
      new Response(JSON.stringify(stored), { headers: { 'content-type': 'application/json' } }),
    );
  } catch {
    /* The in-memory copy still serves this isolate. */
  }
}

function discogsHoldMs(response) {
  const retry = Number(response.headers?.get?.('retry-after'));
  if (Number.isFinite(retry) && retry > 0) return Math.min(retry * 1000, 120000);
  const remaining = Number(response.headers?.get?.('x-discogs-ratelimit-remaining'));
  if (response.status === 429) return 60000;
  if (Number.isFinite(remaining) && remaining <= 5) return 60000;
  return 0;
}

function emptyResult() {
  return {
    artist: '',
    title: '',
    album: '',
    cover: '',
    tags: [],
    styles: [],
    confident: false,
    specific: false,
    anyGenre: false,
    lookupFailed: false,
    discogsBusy: false,
    discogsUsed: false,
    discogsAnswered: false,
    stylePending: false,
    providers: [],
    cache: 'miss',
  };
}

async function askCatalog(provider, artist, title, fetchImpl) {
  await note(`${provider}Requests`);
  await note('requests');
  const result = await searchCatalogProvider(provider, artist, title, fetchImpl);
  if (result?.failed) {
    await note('errors');
    return null;
  }
  const combined = combineCatalog(artist, title, result.hit ?? []);
  if (!combined.artist || !combined.title) return null;
  return combined;
}

/**
 * iTunes, Deezer, MusicBrainz, then Discogs.
 * A provider is skipped once the name is confirmed and a specific genre is known.
 * Electro is not that genre. Discogs still runs, and a busy Discogs or MusicBrainz leaves the style pending.
 */
export async function handleLookup(artistRaw, titleRaw, options = {}) {
  const artist = String(artistRaw ?? '').trim().slice(0, 200);
  const title = String(titleRaw ?? '').trim().slice(0, 200);
  if (!artist || !title) {
    return { status: 400, body: { ...emptyResult(), error: 'An artist and a title are required.' } };
  }
  const skipDiscogs = options.skipDiscogs === true;
  const key = lookupKey(artist, title);
  const existing = inflight.get(key);
  if (existing) return existing;
  const job = startLookup(artist, title, key, skipDiscogs, options).finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

async function startLookup(artist, title, key, skipDiscogs, options) {
  const cached = await readCache(key);
  if (cached) {
    await note('cacheHits');
    await note('tracks');
    return { status: 200, body: { ...cached, cache: 'hit', providers: cached.providers ?? [] } };
  }
  return runLookup(artist, title, key, skipDiscogs, options);
}

async function runLookup(artist, title, key, skipDiscogs, options) {
  const started = Date.now();
  await note('cacheMisses');
  await note('tracks');
  const fetchImpl = options.fetchImpl ?? fetch;
  const fileGenre = describeGenres([options.genre]);
  let state = {
    ...emptyResult(),
    tags: [],
    specific: fileGenre.specific,
    anyGenre: fileGenre.anyGenre,
  };
  const asked = [];
  let failedProviders = 0;
  let calledProviders = 0;
  let styleBlocked = false;

  while (asked.length < 4) {
    const provider = nextLookupProvider({
      asked,
      confident: state.confident,
      specific: state.specific,
      anyGenre: state.anyGenre,
      skipDiscogs,
    });
    if (!provider) break;
    asked.push(provider);
    calledProviders += 1;
    if (provider === 'itunes' || provider === 'deezer') {
      const hit = await askCatalog(provider, artist, title, fetchImpl);
      if (!hit) {
        failedProviders += 1;
        continue;
      }
      state = { ...state, ...mergeProviderHit(state, hit), providers: [...state.providers, provider] };
    } else if (provider === 'musicbrainz') {
      const result = await searchMusicBrainz(state.artist || artist, state.title || title, fetchImpl, musicBrainzSlot, {
        album: state.album || '',
        site: boundGate && !options.fetchImpl
          ? async (name, song, album) => {
            try {
              return await gateCall('/read', { artist: name, title: song, album });
            } catch {
              return { failed: true, hit: [], limited: false };
            }
          }
          : null,
      });
      if (result.limited) {
        styleBlocked = true;
        if (!result.held) {
          await note('limited');
          await gateCall('/hold', { provider: 'musicbrainz', waitMs: MUSICBRAINZ_QUIET_MS });
        }
        continue;
      }
      if (result.failed) {
        await note('errors');
        failedProviders += 1;
        continue;
      }
      const hit = result.hit?.[0];
      if (!hit) continue;
      state = { ...state, ...mergeProviderHit(state, hit), providers: [...state.providers, provider] };
    } else {
      const needAlbum = !state.album;
      const found = await handleDiscogsGenre(artist, title, options.token ?? process.env.DISCOGS_TOKEN, fetchImpl, Date.now(), {
        maxQueries: needAlbum ? 2 : 1,
        needAlbum,
        acquire: async () => {
          const slot = await acquire('discogs');
          if (!slot || slot.ok !== false) {
            await note('discogsRequests');
            await note('requests');
          }
          return slot;
        },
      });
      if (found.deferred) {
        styleBlocked = true;
        break;
      }
      if (found.called !== false) {
        state = { ...state, discogsUsed: true, providers: [...state.providers, 'discogs'] };
      }
      if (found.status === 429) {
        styleBlocked = true;
        if (found.held !== true) {
          await note('limited');
          const wait = Number(found.retryAfterMs);
          await gateCall('/hold', {
            provider: 'discogs',
            waitMs: Number.isFinite(wait) && wait > 0 ? Math.min(wait, 120000) : discogsHoldMs({ status: 429, headers: { get: () => '' } }),
          });
        }
        state = { ...state, discogsBusy: true };
        break;
      }
      if (found.status >= 500) {
        await note('errors');
        failedProviders += 1;
        continue;
      }
      const styles = Array.isArray(found.body?.styles) ? found.body.styles : [];
      const merged = mergeProviderHit(state, {
        artist: state.artist,
        title: state.title,
        album: state.album || found.body?.album || '',
        cover: state.cover || found.body?.cover || '',
        tags: styles,
      });
      styleBlocked = false;
      state = { ...state, ...merged, styles, confident: state.confident, discogsUsed: true, discogsAnswered: true };
    }
    const genres = describeGenres(state.tags);
    state = { ...state, specific: genres.specific || fileGenre.specific, anyGenre: genres.anyGenre || fileGenre.anyGenre };
  }

  const lookupFailed = calledProviders > 0 && failedProviders === calledProviders && !state.artist && state.tags.length === 0 && !state.album;
  const body = {
    artist: state.artist,
    title: state.title,
    album: state.album,
    cover: state.cover,
    tags: state.tags,
    styles: state.styles,
    lookupFailed,
    discogsBusy: state.discogsBusy,
    discogsUsed: state.discogsUsed,
    providers: state.providers,
    asked,
    cache: 'miss',
  };
  const described = describeGenres(body.tags);
  const stylePending = !described.specific && !fileGenre.specific && (styleBlocked || (skipDiscogs && !state.discogsAnswered));
  const finished = {
    ...body,
    confident: state.confident,
    specific: described.specific,
    anyGenre: described.anyGenre,
    discogsAnswered: state.discogsAnswered === true,
    stylePending,
  };
  body.stylePending = stylePending;
  body.discogsAnswered = state.discogsAnswered === true;
  if (cacheableLookup(finished)) await writeCache(key, { ...body, cache: 'miss' });
  const matched = !stylePending && (described.specific || (described.anyGenre && state.discogsAnswered));
  if (matched) await note('matches');
  if (matched && !state.discogsUsed) await note('withoutDiscogs');
  await note('durationMs', Date.now() - started);
  return { status: 200, body };
}

export async function handleLookupStats() {
  const stats = await gateCall('/stats');
  return { status: 200, body: stats };
}

export function lookupGateForTests() {
  return activeMemoryGate();
}

export async function lookupStatsHandler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ error: 'Use a GET request.' });
    return;
  }
  const result = await handleLookupStats();
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.status(405).json({ ...emptyResult(), error: 'Use a GET request.' });
    return;
  }
  const skipDiscogs = req.query?.skipDiscogs === '1' || req.query?.skipDiscogs === 'true';
  const result = await handleLookup(req.query?.artist, req.query?.title, {
    skipDiscogs,
    genre: req.query?.genre,
    token: process.env.DISCOGS_TOKEN,
  });
  res.setHeader('Cache-Control', 'no-store');
  res.status(result.status).json(result.body);
}
