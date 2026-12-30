import { beforeEach, describe, expect, it } from 'vitest';
import { handleLookup, lookupGateForTests, resetLookupForTests } from '../api/lookup.js';
import { MUSICBRAINZ_ATTEMPTS, MUSICBRAINZ_QUIET_MS } from '../api/musicbrainz.js';
import { parseRecordingGenres, pickRecording, pickReleasePath, solveBrowserCheck } from '../api/musicbrainz-web.js';
import { createHash } from 'node:crypto';
import { createMemoryGate } from '../worker/lookup-gate.js';

function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

function html(body: string, status = 200) {
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

function itunes(genre: string, title = 'One More Time', album = 'Discovery') {
  return json({
    resultCount: 1,
    results: [{
      artistName: 'Daft Punk',
      trackName: title,
      collectionName: album,
      primaryGenreName: genre,
      artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/song/100x100bb.jpg',
    }],
  });
}

describe('sequenced metadata lookup', () => {
  beforeEach(() => {
    resetLookupForTests();
  });

  it('stops at iTunes when the name and a specific genre are already known', async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string | URL | Request) => {
      const href = String(url);
      calls.push(href);
      if (href.includes('itunes.apple.com')) return itunes('House');
      return json({}, 404);
    };
    const result = await handleLookup('Daft Punk', 'One More Time', { fetchImpl, token: 'token' });
    expect(result.status).toBe(200);
    expect(result.body.providers).toEqual(['itunes']);
    expect(result.body.tags).toContain('House');
    expect(result.body.album).toBe('Discovery');
    expect(result.body.discogsUsed).toBe(false);
    expect(calls.some((url) => url.includes('deezer') || url.includes('musicbrainz') || url.includes('discogs'))).toBe(false);
  });

  it('asks Discogs for a style when the other providers only have Electro', async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string | URL | Request) => {
      const href = String(url);
      calls.push(href);
      if (href.includes('itunes.apple.com')) return itunes('Electro');
      if (href.includes('api.deezer.com/search')) {
        return json({ data: [{ title: 'One More Time', artist: { name: 'Daft Punk' }, album: { id: 9, title: 'Discovery' } }] });
      }
      if (href.includes('api.deezer.com/album/9')) return json({ genres: { data: [{ name: 'Electro' }] } });
      if (href.includes('musicbrainz.org/search') || href.includes('musicbrainz.org/ws/2/recording?')) {
        return json({ recordings: [{ id: 'rec-1', title: 'One More Time', score: 100, 'artist-credit': [{ name: 'Daft Punk' }], tags: [] }] });
      }
      if (href.includes('musicbrainz.org/ws/2/recording/rec-1')) return json({ tags: [{ name: 'electronic', count: 2 }] });
      if (href.includes('discogs.com')) {
        return json({
          results: [{ title: 'Daft Punk - Discovery', style: ['House'], format: ['Album'], cover_image: 'https://i.discogs.com/cover.jpg' }],
        });
      }
      return json({ results: [] }, 500);
    };
    const result = await handleLookup('Daft Punk', 'One More Time', { fetchImpl, token: 'token' });
    expect(result.body.providers).toEqual(['itunes', 'deezer', 'musicbrainz', 'discogs']);
    expect(result.body.tags).toContain('House');
    expect(result.body.stylePending).toBe(false);
    const again = await handleLookup('daft punk', 'one more time', { fetchImpl, token: 'token' });
    expect(again.body.cache).toBe('hit');
    expect(again.body.tags).toContain('House');
    expect(calls.filter((url) => url.includes('itunes')).length).toBe(1);
    expect(calls.filter((url) => url.includes('discogs')).length).toBe(1);
  });

  it('does not keep Electro when MusicBrainz and Discogs are busy', async () => {
    let discogsCalls = 0;
    const fetchImpl = async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes('itunes.apple.com')) {
        return json({
          resultCount: 1,
          results: [{ artistName: 'Disclosure', trackName: 'Latch', collectionName: 'Settle', primaryGenreName: 'Electro' }],
        });
      }
      if (href.includes('api.deezer.com/search')) {
        return json({ data: [{ title: 'Latch', artist: { name: 'Disclosure' }, album: { id: 4, title: 'Settle' } }] });
      }
      if (href.includes('api.deezer.com/album/4')) return json({ genres: { data: [{ name: 'Electro' }] } });
      if (href.includes('musicbrainz.org')) return json({ message: 'slow down' }, 503, { 'retry-after': '1' });
      if (href.includes('discogs.com')) {
        discogsCalls += 1;
        return json({ message: 'busy' }, 429, { 'retry-after': '30' });
      }
      return json({}, 404);
    };
    const result = await handleLookup('Disclosure', 'Latch', { fetchImpl, token: 'token' });
    expect(result.body.discogsBusy).toBe(true);
    expect(result.body.stylePending).toBe(true);
    expect(result.body.tags).toContain('Electro');
    expect(discogsCalls).toBe(1);
    const again = await handleLookup('Disclosure', 'Latch', { fetchImpl, token: 'token' });
    expect(again.body.cache).toBe('miss');
    expect(again.body.stylePending).toBe(true);
    expect(discogsCalls).toBe(1);
  });

  it('calls Discogs once when no genre was found, and does not cache a 429', async () => {
    let discogsCalls = 0;
    const fetchImpl = async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes('itunes.apple.com')) return json({ results: [] });
      if (href.includes('api.deezer.com')) return json({ data: [] });
      if (href.includes('musicbrainz.org')) return json({ recordings: [] });
      if (href.includes('discogs.com')) {
        discogsCalls += 1;
        return json({ message: 'busy' }, 429, { 'retry-after': '30' });
      }
      return json({}, 404);
    };
    const first = await handleLookup('Daft Punk', 'One More Time', { fetchImpl, token: 'token' });
    expect(first.body.discogsBusy).toBe(true);
    expect(first.body.discogsUsed).toBe(true);
    expect(discogsCalls).toBe(1);
    const repeat = await handleLookup('Daft Punk', 'One More Time', { fetchImpl, token: 'token' });
    expect(repeat.body.cache).toBe('miss');
    expect(repeat.body.discogsBusy).toBe(true);
    expect(discogsCalls).toBe(1);
    resetLookupForTests();
    const gate = lookupGateForTests();
    await gate.hold('discogs', 60000);
    let blocked = 0;
    const second = await handleLookup('Disclosure', 'Latch', {
      token: 'token',
      fetchImpl: async (url: string | URL | Request) => {
        const href = String(url);
        if (href.includes('discogs.com')) blocked += 1;
        if (href.includes('itunes.apple.com')) return json({ results: [] });
        if (href.includes('api.deezer.com')) return json({ data: [] });
        if (href.includes('musicbrainz.org')) return json({ recordings: [] });
        return json({}, 404);
      },
    });
    expect(second.body.discogsBusy).toBe(true);
    expect(blocked).toBe(0);
  });

  it('shares one request between two identical tracks', async () => {
    let itunesCalls = 0;
    const fetchImpl = async () => {
      itunesCalls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return itunes('House');
    };
    const [left, right] = await Promise.all([
      handleLookup('Daft Punk', 'One More Time', { fetchImpl, token: 'token' }),
      handleLookup('Daft Punk', 'One More Time', { fetchImpl, token: 'token' }),
    ]);
    expect(left.body.album).toBe('Discovery');
    expect(right.body.album).toBe('Discovery');
    expect(itunesCalls).toBe(1);
  });

  it('continues after an iTunes failure and records a match without Discogs', async () => {
    const fetchImpl = async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes('itunes.apple.com')) return json({}, 500);
      if (href.includes('api.deezer.com/search')) {
        return json({
          data: [{ title: 'One More Time', artist: { name: 'Daft Punk' }, album: { id: 3, title: 'Discovery', cover_xl: 'https://cdn-images.dzcdn.net/images/cover/abc/1000x1000-000000-80-0-0.jpg' } }],
        });
      }
      if (href.includes('api.deezer.com/album/3')) return json({ genres: { data: [{ name: 'House' }] } });
      return json({}, 404);
    };
    const result = await handleLookup('Daft Punk', 'One More Time', { fetchImpl, token: 'token' });
    expect(result.body.providers).toEqual(['deezer']);
    expect(result.body.tags).toContain('House');
    expect(result.body.lookupFailed).toBe(false);
    const stats = await lookupGateForTests().stats();
    expect(stats.errors).toBeGreaterThan(0);
    expect(stats.withoutDiscogs).toBeGreaterThan(0);
    expect(stats.matches).toBeGreaterThan(0);
    expect(stats.itunesRequests).toBeGreaterThan(0);
    expect(stats.deezerRequests).toBeGreaterThan(0);
  });

  it('asks Discogs once when the album is already known, and twice only to fill a missing album', async () => {
    const discogsBody = (album: boolean) => json({
      results: [{
        title: album ? 'Daft Punk - Discovery' : 'Daft Punk - One More Time',
        style: ['House'],
        format: album ? ['Album'] : ['Single'],
        cover_image: 'https://i.discogs.com/cover.jpg',
      }],
    });
    let discogsCalls = 0;
    const withAlbum = async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes('itunes.apple.com')) return itunes('Dance', 'One More Time (Original Mix)', 'Discovery');
      if (href.includes('api.deezer.com')) return json({ data: [] });
      if (href.includes('musicbrainz.org')) return json({ recordings: [] });
      if (href.includes('discogs.com')) {
        discogsCalls += 1;
        return discogsBody(true);
      }
      return json({}, 404);
    };
    const known = await handleLookup('Daft Punk', 'One More Time (Original Mix)', { fetchImpl: withAlbum, token: 'token' });
    expect(known.body.album).toBe('Discovery');
    expect(known.body.tags).toContain('House');
    expect(discogsCalls).toBe(1);

    resetLookupForTests();
    discogsCalls = 0;
    let discogsRound = 0;
    const missingAlbum = async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes('itunes.apple.com')) return itunes('Dance', 'One More Time (Original Mix)', '');
      if (href.includes('api.deezer.com')) return json({ data: [] });
      if (href.includes('musicbrainz.org')) return json({ recordings: [] });
      if (href.includes('discogs.com')) {
        discogsCalls += 1;
        discogsRound += 1;
        return discogsBody(discogsRound > 1);
      }
      return json({}, 404);
    };
    const filled = await handleLookup('Daft Punk', 'One More Time (Original Mix)', { fetchImpl: missingAlbum, token: 'token' });
    expect(filled.body.album).toBe('Discovery');
    expect(discogsCalls).toBe(2);
  });

  it('retries a busy MusicBrainz reply, then keeps going without calling it again', async () => {
    let musicbrainzCalls = 0;
    const fetchImpl = async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes('itunes.apple.com') || href.includes('api.deezer.com')) return json({ results: [], data: [] });
      if (href.includes('musicbrainz.org')) {
        musicbrainzCalls += 1;
        return json({ message: 'slow down' }, 503, { 'retry-after': '1' });
      }
      if (href.includes('discogs.com')) {
        return json({
          results: [{ title: 'Daft Punk - Discovery', style: ['House'], format: ['Album'], cover_image: 'https://i.discogs.com/cover.jpg' }],
        });
      }
      return json({}, 404);
    };
    const result = await handleLookup('Daft Punk', 'One More Time', { fetchImpl, token: 'token' });
    expect(MUSICBRAINZ_QUIET_MS).toBe(120_000);
    expect(musicbrainzCalls).toBe(MUSICBRAINZ_ATTEMPTS);
    expect(result.body.discogsUsed).toBe(true);
    expect(result.body.tags).toContain('House');
    expect(result.body.discogsBusy).toBe(false);
    const stats = await lookupGateForTests().stats();
    expect(stats.limited).toBe(1);
    expect(stats.musicbrainzRequests).toBe(MUSICBRAINZ_ATTEMPTS);
    expect(stats.discogsRequests).toBe(1);
    await handleLookup('Disclosure', 'Latch', { fetchImpl, token: 'token' });
    expect(musicbrainzCalls).toBe(MUSICBRAINZ_ATTEMPTS);
  });

  it('keeps a House genre when the second MusicBrainz try answers', async () => {
    let musicbrainzCalls = 0;
    const fetchImpl = async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes('itunes.apple.com')) return itunes('Electro');
      if (href.includes('api.deezer.com')) return json({ data: [] });
      if (href.includes('musicbrainz.org')) {
        musicbrainzCalls += 1;
        if (musicbrainzCalls === 1) return json({ message: 'slow down' }, 503, { 'retry-after': '1' });
        return json({
          recordings: [{
            id: 'rec-house',
            title: 'One More Time',
            'artist-credit': [{ name: 'Daft Punk' }],
            genres: [{ name: 'house', count: 4 }],
          }],
        });
      }
      if (href.includes('discogs.com')) return json({ results: [] });
      return json({}, 404);
    };
    const result = await handleLookup('Daft Punk', 'One More Time', { fetchImpl, token: 'token' });
    expect(musicbrainzCalls).toBe(2);
    expect(result.body.providers).toContain('musicbrainz');
    expect(result.body.tags).toContain('house');
    expect(result.body.stylePending).toBe(false);
    expect(result.body.discogsUsed).toBe(false);
  });

  it('waits for a MusicBrainz slot instead of skipping it and calling Discogs only', async () => {
    resetLookupForTests(1100);
    let musicbrainzCalls = 0;
    const fetchImpl = async (url: string | URL | Request) => {
      const href = String(url);
      if (href.includes('itunes.apple.com') || href.includes('api.deezer.com')) return json({ results: [], data: [] });
      if (href.includes('musicbrainz.org')) {
        musicbrainzCalls += 1;
        return json({ recordings: [] });
      }
      if (href.includes('discogs.com')) return json({ results: [] });
      return json({}, 404);
    };
    await Promise.all([
      handleLookup('Artist A', 'Track One', { fetchImpl, token: 'token' }),
      handleLookup('Artist B', 'Track Two', { fetchImpl, token: 'token' }),
      handleLookup('Artist C', 'Track Three', { fetchImpl, token: 'token' }),
    ]);
    expect(musicbrainzCalls).toBe(3);
  });

  it('reads the genre from the MusicBrainz page that matches the artist', async () => {
    const calls: string[] = [];
    const fetchImpl = async (url: string | URL | Request) => {
      const href = String(url);
      calls.push(href);
      if (href.includes('itunes.apple.com')) {
        return json({
          resultCount: 1,
          results: [{ artistName: 'Disclosure', trackName: 'Latch', collectionName: 'Settle', primaryGenreName: 'Electro' }],
        });
      }
      if (href.includes('api.deezer.com')) return json({ data: [] });
      if (href.includes('musicbrainz.org/search')) {
        return html(`<table><tr data-score="100"><td><a href="/recording/22222222-2222-2222-2222-222222222222"><bdi>Latch (Disclosure)</bdi></a></td><td>1:00</td><td><a href="/artist/33333333-3333-3333-3333-333333333333">Twinkle Twinkle Little Rock Star</a></td></tr><tr data-score="80"><td><a href="/recording/11111111-1111-1111-1111-111111111111"><bdi>Latch</bdi></a></td><td>4:16</td><td><a href="/artist/44444444-4444-4444-4444-444444444444">Disclosure</a></td><td></td><td><a href="/release/55555555-5555-5555-5555-555555555555"><bdi>Settle</bdi></a></td></tr></table>`);
      }
      if (href.includes('/recording/11111111-1111-1111-1111-111111111111')) {
        return html('<div class="genre-list"><a href="/genre/house"><bdi>house</bdi></a></div>');
      }
      if (href.includes('discogs.com')) return json({ results: [{ title: 'Disclosure - Settle', style: ['UK Garage'], format: ['Album'] }] });
      return json({}, 404);
    };
    const result = await handleLookup('Disclosure', 'Latch', { fetchImpl, token: 'token' });
    expect(result.body.providers).toContain('musicbrainz');
    expect(result.body.providers).not.toContain('discogs');
    expect(result.body.tags).toContain('house');
    expect(result.body.stylePending).toBe(false);
    expect(result.body.discogsUsed).toBe(false);
    expect(calls.some((url) => url.includes('/recording/22222222-2222-2222-2222-222222222222'))).toBe(false);
    expect(calls.some((url) => url.includes('release:"Settle"') || url.includes('release%3A%22Settle%22'))).toBe(true);
  });
});

describe('MusicBrainz page', () => {
  it('prefers the artist and album over a higher displayed score', () => {
    const chosen = pickRecording([
      { id: 'cover', title: 'Latch (Disclosure)', artists: ['Twinkle Twinkle Little Rock Star'], score: 100, comment: '', album: 'Lullabies' },
      { id: 'live', title: 'Latch', artists: ['Disclosure'], score: 90, comment: 'live at the Roundhouse', album: 'Festival' },
      { id: 'studio', title: 'Latch', artists: ['Disclosure', 'Sam Smith'], score: 70, comment: '', album: 'Settle (Special Edition)' },
    ], 'Disclosure', 'Latch', 'Settle');
    expect(chosen?.id).toBe('studio');
  });

  it('follows the release that matches the album when the recording has no genre', () => {
    const page = '<td><a href="/release/c207c22b-c89a-409c-ab31-99b4913d92f3"><bdi>Settle (Special Edition)</bdi></a></td><td><a href="/release/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"><bdi>Now 100</bdi></a></td>';
    expect(pickReleasePath(page, 'Settle')).toBe('/release/c207c22b-c89a-409c-ab31-99b4913d92f3');
  });

  it('reads genre names and ignores an empty list', () => {
    expect(parseRecordingGenres('<div class="genre-list"><p><a href="/tag/electronic">electronic</a>, <a href="/tag/house">house</a></p></div>')).toEqual(['electronic', 'house']);
    expect(parseRecordingGenres('<div class="genre-list"><a href="/genre/house"><bdi>house</bdi></a><a href="/genre/uk-garage"><bdi>uk garage</bdi></a></div>')).toEqual(['house', 'uk garage']);
    expect(parseRecordingGenres('<div class="genre-list"><p>(none)</p></div>')).toEqual([]);
  });

  it('solves the browser check', () => {
    const nonce = solveBrowserCheck('abc', 1);
    expect(nonce).not.toBe('');
    expect(createHash('sha256').update(`abc${nonce}`).digest('hex').startsWith('0')).toBe(true);
    expect(solveBrowserCheck('abc', 6)).toBe('');
  });
});

describe('shared provider gate', () => {
  it('spaces Discogs and lets a third caller continue without waiting in line', async () => {
    const gate = createMemoryGate(1100);
    const first = await gate.acquire('discogs');
    const second = await gate.acquire('discogs');
    const third = await gate.acquire('discogs');
    expect(first.ok).toBe(true);
    expect(first.waitMs).toBe(0);
    expect(second.ok).toBe(true);
    expect(second.waitMs).toBeGreaterThan(0);
    expect(second.waitMs).toBeLessThanOrEqual(1100);
    expect(third.ok).toBe(false);
    expect(third.held).toBe(false);
    await gate.hold('discogs', 30000);
    const held = await gate.acquire('discogs');
    expect(held.ok).toBe(false);
    expect(held.held).toBe(true);
  });
});
