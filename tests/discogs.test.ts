import { beforeEach, describe, expect, it } from 'vitest';
import { handleDiscogsCover } from '../api/discogs-cover.js';
import {
  createDiscogsGate,
  discogsCatalog,
  discogsImageUrl,
  discogsQueries,
  discogsStyleNames,
  handleDiscogsFile,
  handleDiscogsGenre,
  nameFromDiscogsResults,
} from '../api/discogs-genre.js';
import { createDiscogsQueue, DISCOGS_QUIET_MS, lookupDiscogsFile, lookupDiscogsRelease, releaseDiscogsQuiet } from '../src/lib/discogs.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('Discogs genre lookup', () => {
  it('puts styles ahead of the broader genre and drops duplicates', () => {
    expect(
      discogsStyleNames({
        results: [
          { style: ['Electro House', 'Synth-pop'], genre: ['Electronic'] },
          { style: ['electro house'], genre: ['House'] },
        ],
      }),
    ).toEqual(['Electro House', 'Synth-pop', 'Electronic', 'House']);
  });

  it('does not call Discogs when the token is missing', async () => {
    let called = false;
    const result = await handleDiscogsGenre('Kavinsky', 'Nightcall', '', () => {
      called = true;
      return Promise.resolve(jsonResponse({}));
    });
    expect(called).toBe(false);
    expect(result.status).toBe(503);
    expect(result.body.styles).toEqual([]);
  });

  it('reads styles from a release search', async () => {
    let url = '';
    let auth = '';
    const result = await handleDiscogsGenre('Kavinsky', 'Nightcall', 'token-test', (input, init) => {
      url = String(input);
      auth = new Headers(init?.headers).get('Authorization') ?? '';
      return Promise.resolve(
        jsonResponse({
          results: [{ style: ['Tech House'], genre: ['Electronic'] }],
        }),
      );
    });
    expect(result).toEqual({ status: 200, body: { styles: ['Tech House', 'Electronic'], album: '', cover: '' } });
    expect(url).toContain('type=release');
    expect(url).toContain('per_page=25');
    expect(url).toContain('track=Nightcall');
    expect(url).toContain('artist=Kavinsky');
    expect(auth).toBe('Discogs token=token-test');
    expect(url).not.toContain('token-test');
  });

  it('searches the song title when the mix name has no release', async () => {
    const urls: string[] = [];
    const result = await handleDiscogsGenre('Kavinsky', 'Nightcall (Original Mix)', 'token-test', (input) => {
      const url = String(input);
      urls.push(url);
      const track = new URL(url).searchParams.get('track');
      if (track === 'Nightcall') {
        return Promise.resolve(jsonResponse({ results: [{ style: ['House'], genre: ['Electronic'] }] }));
      }
      return Promise.resolve(jsonResponse({ results: [] }));
    });
    expect(urls).toHaveLength(2);
    expect(result.body.styles).toEqual(['House', 'Electronic']);
  });

  it('searches the artist named before feat when the full credit misses', async () => {
    const artists: string[] = [];
    const result = await handleDiscogsGenre('Calvin Harris feat. Dua Lipa', 'One Kiss', 'token-test', (input) => {
      const artist = new URL(String(input)).searchParams.get('artist') ?? '';
      artists.push(artist);
      if (artist === 'Calvin Harris') {
        return Promise.resolve(jsonResponse({ results: [{ style: ['Dance-pop'], genre: ['Electronic'] }] }));
      }
      return Promise.resolve(jsonResponse({ results: [] }));
    });
    expect(artists).toEqual(['Calvin Harris feat. Dua Lipa', 'Calvin Harris']);
    expect(result.body.styles).toEqual(['Dance-pop', 'Electronic']);
  });

  it('asks Discogs once when the exact title already has a style and an album', async () => {
    let calls = 0;
    const result = await handleDiscogsGenre('Kavinsky', 'Nightcall (Original Mix)', 'token-test', () => {
      calls += 1;
      return Promise.resolve(
        jsonResponse({
          results: [
            {
              title: 'Kavinsky - Outrun',
              format: ['CD', 'Album'],
              style: ['House'],
              cover_image: 'https://i.discogs.com/outrun.jpg',
            },
          ],
        }),
      );
    });
    expect(calls).toBe(1);
    expect(result.body.album).toBe('Outrun');
    expect(result.body.cover).toBe('https://i.discogs.com/outrun.jpg');
  });

  it('keeps looking for the studio album when a mix only has a style', async () => {
    const tracks: string[] = [];
    const result = await handleDiscogsGenre('Romanthony', 'Bring U Up (PBR Streetgang Remix)', 'token-test', (input) => {
      const track = new URL(String(input)).searchParams.get('track') ?? '';
      tracks.push(track);
      if (track === 'Bring U Up') {
        return Promise.resolve(
          jsonResponse({
            results: [
              {
                title: 'Romanthony - R.Hide In Plain Site',
                format: ['CD', 'Album'],
                style: ['Deep House'],
                cover_image: 'https://i.discogs.com/rhide.jpg',
              },
            ],
          }),
        );
      }
      return Promise.resolve(
        jsonResponse({
          results: [
            {
              title: 'Romanthony - Bring U Up',
              format: ['12"', 'Single'],
              style: ['House', 'Deep House'],
              cover_image: 'https://i.discogs.com/single.jpg',
            },
          ],
        }),
      );
    });
    expect(tracks).toEqual(['Bring U Up (PBR Streetgang Remix)', 'Bring U Up']);
    expect(result.body.styles).toEqual(['House', 'Deep House']);
    expect(result.body.album).toBe('R.Hide In Plain Site');
    expect(result.body.cover).toBe('https://i.discogs.com/rhide.jpg');
  });

  it('returns a style already found when another 30s search would miss the platform limit', async () => {
    let calls = 0;
    const result = await handleDiscogsGenre(
      'Romanthony',
      'Bring U Up (PBR Streetgang Remix)',
      'token-test',
      () => {
        calls += 1;
        return Promise.resolve(
          jsonResponse({
            results: [
              {
                title: 'Romanthony - Bring U Up',
                format: ['12"', 'Single'],
                style: ['House', 'Deep House'],
              },
            ],
          }),
        );
      },
      Date.now() - 25000,
    );
    expect(calls).toBe(1);
    expect(result.status).toBe(200);
    expect(result.body.styles).toEqual(['House', 'Deep House']);
  });

  it('does not stop on a style when the studio album is still missing', async () => {
    let calls = 0;
    await handleDiscogsGenre('Kavinsky', 'Nightcall (Original Mix)', 'token-test', () => {
      calls += 1;
      return Promise.resolve(jsonResponse({ results: [{ style: ['House'] }] }));
    });
    expect(calls).toBe(2);
    expect(discogsQueries('Kavinsky', 'Nightcall (Original Mix)')).toEqual([
      ['Kavinsky', 'Nightcall (Original Mix)'],
      ['Kavinsky', 'Nightcall'],
    ]);
    expect(discogsQueries('Romanthony', 'Hold On VOCAL HOUSE CLASSIC')).toEqual([
      ['Romanthony', 'Hold On VOCAL HOUSE CLASSIC'],
      ['Romanthony', 'Hold On'],
    ]);
  });

  it('reads the artist from the front of a filename when Discogs confirms the song', async () => {
    expect(
      nameFromDiscogsResults('008 - Romanthony Bring U Up (PBR Streetgang Remix).mp3', {
        results: [{ title: 'Romanthony - Bring U Up (Remixes)' }, { title: 'Roman Anthony* - Bring U Up' }],
      }),
    ).toEqual({ artist: 'Romanthony', title: 'Bring U Up (PBR Streetgang Remix)' });
    const urls: string[] = [];
    const result = await handleDiscogsFile(
      '008 - Romanthony Bring U Up (PBR Streetgang Remix).mp3',
      'token-test',
      (input) => {
        const url = String(input);
        urls.push(url);
        if (url.includes('q=')) {
          return Promise.resolve(jsonResponse({ results: [{ title: 'Romanthony - Bring U Up' }] }));
        }
        return Promise.resolve(
          jsonResponse({
            results: [
              {
                title: 'Romanthony - R.Hide In Plain Site',
                format: ['CD', 'Album'],
                style: ['House'],
                cover_image: 'https://i.discogs.com/bring.jpg',
              },
            ],
          }),
        );
      },
    );
    expect(urls.some((url) => url.includes('q='))).toBe(true);
    expect(result.status).toBe(200);
    expect(result.body.artist).toBe('Romanthony');
    expect(result.body.title).toBe('Bring U Up (PBR Streetgang Remix)');
    expect(result.body.album).toBe('R.Hide In Plain Site');
    expect(result.body.styles).toEqual(['House']);
  });

  it('spaces Discogs searches', async () => {
    const gate = createDiscogsGate(50);
    const started = Date.now();
    await Promise.all([gate(), gate(), gate()]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(80);
  });

  it('does not wait between searches while tests are running', async () => {
    const started = Date.now();
    await handleDiscogsGenre('Kavinsky', 'Nightcall (Original Mix)', 'token-test', () =>
      Promise.resolve(jsonResponse({ results: [] })),
    );
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('keeps a style when a later Discogs search drops', async () => {
    let calls = 0;
    const result = await handleDiscogsGenre('Kavinsky', 'Nightcall (Original Mix)', 'token-test', () => {
      calls += 1;
      if (calls === 1) {
        return Promise.resolve(
          jsonResponse({
            results: [
              {
                title: 'Kavinsky - Nightcall',
                format: ['File', 'Single'],
                style: ['House'],
                cover_image: 'https://i.discogs.com/night.jpg',
              },
            ],
          }),
        );
      }
      return Promise.reject(new Error('socket hang up'));
    });
    expect(calls).toBeGreaterThan(1);
    expect(result.status).toBe(200);
    expect(result.body.styles).toContain('House');
  });

  it('reports a busy Discogs response', async () => {
    const result = await handleDiscogsGenre('Fisher', 'Losing It', 'token-test', () =>
      Promise.resolve(new Response('', { status: 429 })),
    );
    expect(result.status).toBe(429);
    expect(result.body.styles).toEqual([]);
  });

  it('keeps a style already found when the album search is busy', async () => {
    let calls = 0;
    const result = await handleDiscogsGenre('Kavinsky', 'Nightcall (Original Mix)', 'token-test', () => {
      calls += 1;
      if (calls === 1) {
        return Promise.resolve(jsonResponse({ results: [{ style: ['House'], cover_image: 'https://i.discogs.com/night.jpg' }] }));
      }
      return Promise.resolve(new Response('', { status: 429 }));
    });
    expect(calls).toBe(2);
    expect(result.status).toBe(200);
    expect(result.body.styles).toEqual(['House']);
    expect(result.body.cover).toBe('https://i.discogs.com/night.jpg');
  });

  it('keeps the studio album and ignores a different artist', () => {
    const catalog = discogsCatalog(
      {
        results: [
          {
            title: 'Kavinsky - Nightcall',
            format: ['File', 'EP'],
            style: ['House'],
            genre: ['Electronic'],
            cover_image: 'https://i.discogs.com/nightcall.jpg',
          },
          {
            title: 'Kevin Fisher - Losing You',
            format: ['CD', 'Album'],
            style: ['Rock'],
            cover_image: 'https://i.discogs.com/other.jpg',
          },
          {
            title: 'Kavinsky - Outrun',
            format: ['CD', 'Album'],
            style: ['Electro'],
            cover_image: 'https://i.discogs.com/outrun.jpg',
          },
        ],
      },
      'Kavinsky',
    );
    expect(catalog.album).toBe('Outrun');
    expect(catalog.cover).toBe('https://i.discogs.com/outrun.jpg');
    expect(catalog.styles).toEqual(['House', 'Electronic', 'Electro']);
    expect(discogsImageUrl('https://evil.example/cover.jpg')).toBe('');
  });
});

describe('Discogs lookup queue', () => {
  beforeEach(() => {
    releaseDiscogsQuiet();
  });

  it('waits between lookups', async () => {
    const enqueue = createDiscogsQueue(50);
    const started = Date.now();
    await Promise.all([
      enqueue(async () => undefined),
      enqueue(async () => undefined),
      enqueue(async () => undefined),
    ]);
    expect(Date.now() - started).toBeGreaterThanOrEqual(80);
  });

  it('marks a 429 as busy and does not call Discogs again until the quiet window ends', async () => {
    const previous = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async (input) => {
      calls += 1;
      const url = String(input);
      if (url.includes('Fisher')) return new Response('', { status: 429 });
      return new Response('', { status: 503 });
    };
    try {
      const busy = await lookupDiscogsRelease('Fisher', 'Losing It');
      const skipped = await lookupDiscogsRelease('Kavinsky', 'Nightcall');
      expect(DISCOGS_QUIET_MS).toBe(10 * 60 * 1000);
      expect(busy).toMatchObject({ lookupFailed: true, busy: true, styles: [] });
      expect(skipped).toMatchObject({ lookupFailed: true, busy: true, styles: [] });
      expect(calls).toBe(1);
      releaseDiscogsQuiet();
      const down = await lookupDiscogsRelease('Kavinsky', 'Nightcall');
      expect(down.lookupFailed).toBe(true);
      expect(down.busy).toBeUndefined();
      expect(calls).toBe(2);
    } finally {
      releaseDiscogsQuiet();
      globalThis.fetch = previous;
    }
  });

  it('keeps release and filename lookups to one request at a time', async () => {
    let active = 0;
    let peak = 0;
    const previous = globalThis.fetch;
    globalThis.fetch = async () => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise((resolve) => setTimeout(resolve, 20));
      active -= 1;
      return jsonResponse({ styles: ['House'], album: '', cover: '' });
    };
    try {
      await Promise.all([
        lookupDiscogsRelease('Kavinsky', 'Nightcall'),
        lookupDiscogsRelease('Fisher', 'Losing It'),
        lookupDiscogsFile('romanthonny.mp3'),
      ]);
      expect(peak).toBe(1);
    } finally {
      globalThis.fetch = previous;
    }
  });
});

describe('Discogs cover proxy', () => {
  it('refuses a cover that is not on i.discogs.com', async () => {
    let called = false;
    const result = await handleDiscogsCover('https://evil.example/cover.jpg', () => {
      called = true;
      return Promise.resolve(new Response());
    });
    expect(called).toBe(false);
    expect(result.status).toBe(400);
  });

  it('returns a jpeg from Discogs', async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff]);
    const result = await handleDiscogsCover('https://i.discogs.com/outrun.jpg', () =>
      Promise.resolve(new Response(bytes, { status: 200, headers: { 'content-type': 'image/jpeg' } })),
    );
    expect(result.status).toBe(200);
    expect(result.type).toBe('image/jpeg');
    expect(result.body).toEqual(bytes);
  });
});
