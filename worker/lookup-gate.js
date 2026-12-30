/** Shared gaps. Discogs stays near 55/minute. MusicBrainz stays at one request per second. */
export const PROVIDER_GAP_MS = {
  discogs: 1100,
  musicbrainz: 1100,
};

function emptyStats() {
  return {
    tracks: 0,
    requests: 0,
    cacheHits: 0,
    cacheMisses: 0,
    limited: 0,
    errors: 0,
    matches: 0,
    withoutDiscogs: 0,
    durationMs: 0,
    itunesRequests: 0,
    deezerRequests: 0,
    musicbrainzRequests: 0,
    discogsRequests: 0,
  };
}

function reserve(memory, provider, gapMs, now) {
  const holdUntil = memory.hold[provider] || 0;
  if (holdUntil > now) return { ok: false, waitMs: holdUntil - now, held: true };
  const at = Math.max(now, memory.next[provider] || 0);
  const waitMs = Math.max(0, at - now);
  // One request may wait for the next gap. A longer line returns immediately so a playlist is not blocked.
  if (gapMs > 0 && waitMs > gapMs) return { ok: false, waitMs, held: false };
  memory.next[provider] = at + gapMs;
  return { ok: true, waitMs, held: false };
}

function remember(memory, event, amount) {
  const stats = memory.stats;
  const add = Number.isFinite(amount) ? amount : 1;
  if (Object.prototype.hasOwnProperty.call(stats, event)) stats[event] += add;
}

function publicStats(memory, now) {
  const discogsAt = memory.next.discogs || 0;
  const musicbrainzAt = memory.next.musicbrainz || 0;
  const looked = memory.stats.cacheHits + memory.stats.cacheMisses;
  return {
    ...memory.stats,
    discogsQueue: discogsAt > now ? Math.ceil((discogsAt - now) / PROVIDER_GAP_MS.discogs) : 0,
    musicbrainzQueue: musicbrainzAt > now ? Math.ceil((musicbrainzAt - now) / PROVIDER_GAP_MS.musicbrainz) : 0,
    cacheHitRate: looked > 0 ? Math.round((memory.stats.cacheHits / looked) * 1000) / 10 : 0,
    averageRequestsPerTrack: memory.stats.tracks > 0 ? Math.round((memory.stats.requests / memory.stats.tracks) * 10) / 10 : 0,
    averageProcessingMs: memory.stats.tracks > 0 ? Math.round(memory.stats.durationMs / memory.stats.tracks) : 0,
    identifiedWithoutDiscogs: memory.stats.matches > 0 ? Math.round((memory.stats.withoutDiscogs / memory.stats.matches) * 1000) / 10 : 0,
  };
}

/** In-process gate used by tests and by local dev, where no Durable Object is bound. */
export function createMemoryGate(gapMs = 0) {
  const memory = { next: {}, hold: {}, stats: emptyStats() };
  return {
    async acquire(provider) {
      return reserve(memory, provider, gapMs, Date.now());
    },
    async hold(provider, waitMs) {
      const wait = Number.isFinite(waitMs) && waitMs > 0 ? waitMs : 60000;
      memory.hold[provider] = Math.max(memory.hold[provider] || 0, Date.now() + wait);
    },
    async note(event, amount = 1) {
      remember(memory, event, amount);
    },
    async stats() {
      return publicStats(memory, Date.now());
    },
    reset() {
      memory.next = {};
      memory.hold = {};
      memory.stats = emptyStats();
    },
  };
}

/**
 * One gate for every Worker isolate. Discogs and MusicBrainz share it across playlist jobs.
 */
export class LookupGate {
  constructor(ctx) {
    this.ctx = ctx;
    this.ready = ctx.blockConcurrencyWhile(async () => {
      this.memory = (await ctx.storage.get('gate')) || { next: {}, hold: {}, stats: emptyStats() };
      if (!this.memory.stats) this.memory.stats = emptyStats();
      if (!this.memory.next) this.memory.next = {};
      if (!this.memory.hold) this.memory.hold = {};
    });
  }

  async fetch(request) {
    await this.ready;
    const url = new URL(request.url);
    if (request.method === 'GET') return Response.json(publicStats(this.memory, Date.now()));
    let body = {};
    try {
      body = await request.json();
    } catch {
      body = {};
    }
    if (url.pathname.endsWith('/acquire')) {
      const provider = body.provider === 'musicbrainz' ? 'musicbrainz' : 'discogs';
      const result = reserve(this.memory, provider, PROVIDER_GAP_MS[provider], Date.now());
      await this.ctx.storage.put('gate', this.memory);
      return Response.json(result);
    }
    if (url.pathname.endsWith('/hold')) {
      const provider = body.provider === 'musicbrainz' ? 'musicbrainz' : 'discogs';
      const wait = Number.isFinite(body.waitMs) && body.waitMs > 0 ? body.waitMs : 60000;
      this.memory.hold[provider] = Math.max(this.memory.hold[provider] || 0, Date.now() + wait);
      await this.ctx.storage.put('gate', this.memory);
      return Response.json({ ok: true });
    }
    if (url.pathname.endsWith('/note')) {
      remember(this.memory, String(body.event ?? ''), body.amount);
      await this.ctx.storage.put('gate', this.memory);
      return Response.json({ ok: true });
    }
    // The page read stays here. The free Worker has 10ms of CPU, and the browser check is a hash loop on one connection.
    if (url.pathname.endsWith('/read')) {
      try {
        const { readMusicBrainzSite } = await import('../api/musicbrainz-web.js');
        const result = await readMusicBrainzSite(body.artist, body.title, body.album);
        return Response.json(result);
      } catch {
        return Response.json({ failed: true, hit: [], limited: false });
      }
    }
    return new Response(null, { status: 404 });
  }
}
