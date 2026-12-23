import { describe, expect, it } from 'vitest';
import { combineCatalog, handleCatalog, titleCorrects } from '../api/catalog.js';
import { coverImageUrl } from '../api/discogs-cover.js';
import { mergeRelease } from '../src/lib/catalog.ts';
import { searchDiscogsArtwork } from '../src/lib/artwork.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('open catalogs', () => {
  it('corrects a one-letter slip and leaves a different song alone', () => {
    expect(titleCorrects('personana', 'Persoana')).toBe(true);
    expect(titleCorrects('Hold On', 'Nightcall')).toBe(false);
    expect(titleCorrects('Persoana', 'Persoana (Sakdat & Balaur Remix)')).toBe(false);
  });

  it('keeps the artist that matches and drops a different person', () => {
    const combined = combineCatalog('Chiodan', 'personana', [
      {
        artist: 'Florin Chilian',
        title: 'Porunca 2: Sa Nu-Ti Faci Chip Cioplit! (Atac La Persoana)',
        album: 'Zece Porunci',
        cover: 'https://cdn-images.dzcdn.net/images/cover/wrong.jpg',
        tags: ['Rap'],
      },
      {
        artist: 'Chiodan',
        title: 'Persoana',
        album: 'Persoana',
        cover: 'https://cdn-images.dzcdn.net/images/cover/persoana.jpg',
        tags: ['house'],
      },
    ]);
    expect(combined).toMatchObject({
      artist: 'Chiodan',
      title: 'Persoana',
      album: 'Persoana',
      cover: 'https://cdn-images.dzcdn.net/images/cover/persoana.jpg',
      tags: ['house'],
      lookupFailed: false,
    });
  });

  it('asks iTunes, Deezer, and Last.fm together', async () => {
    const urls: string[] = [];
    const result = await handleCatalog('Chiodan', 'personana', 'lastfm-test', (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('itunes.apple.com')) return Promise.resolve(jsonResponse({ resultCount: 0, results: [] }));
      if (url.includes('api.deezer.com/search')) {
        return Promise.resolve(
          jsonResponse({
            data: [
              {
                title: 'Persoana',
                artist: { name: 'Chiodan' },
                album: {
                  id: 601070042,
                  title: 'Persoana',
                  cover_xl: 'https://cdn-images.dzcdn.net/images/cover/eb459198bdfa72cf532795b813e22e75/1000x1000-000000-80-0-0.jpg',
                },
              },
            ],
          }),
        );
      }
      if (url.includes('api.deezer.com/album/601070042')) {
        return Promise.resolve(jsonResponse({ genres: { data: [{ name: 'Electro' }, { name: 'Dance' }] } }));
      }
      if (url.includes('ws.audioscrobbler.com')) {
        expect(url).toContain('api_key=lastfm-test');
        expect(url).toContain('autocorrect=1');
        return Promise.resolve(
          jsonResponse({
            track: {
              name: 'Persoana',
              artist: { name: 'Chiodan' },
              album: {
                title: 'Persoana',
                image: [{ '#text': 'https://lastfm-img.freetls.fastly.net/i/u/300x300/persoana.jpg', size: 'extralarge' }],
              },
              toptags: { tag: [{ name: 'house' }] },
            },
          }),
        );
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    expect(urls.some((url) => url.includes('itunes.apple.com'))).toBe(true);
    expect(urls.some((url) => url.includes('api.deezer.com/search'))).toBe(true);
    expect(urls.some((url) => url.includes('ws.audioscrobbler.com'))).toBe(true);
    expect(result.status).toBe(200);
    expect(result.body.title).toBe('Persoana');
    expect(result.body.album).toBe('Persoana');
    expect(result.body.tags).toContain('house');
    expect(result.body.cover).toContain('dzcdn.net');
    expect(JSON.stringify(result.body)).not.toContain('lastfm-test');
  });

  it('skips Last.fm when no key is set and still uses Deezer', async () => {
    const urls: string[] = [];
    const result = await handleCatalog('Chiodan', 'Persoana', '', (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('api.deezer.com/search')) {
        return Promise.resolve(
          jsonResponse({
            data: [
              {
                title: 'Persoana',
                artist: { name: 'Chiodan' },
                album: { id: 1, title: 'Persoana - Single', cover_xl: 'https://cdn-images.dzcdn.net/images/cover/persoana.jpg' },
              },
            ],
          }),
        );
      }
      if (url.includes('api.deezer.com/album/')) return Promise.resolve(jsonResponse({ genres: { data: [{ name: 'Electro' }] } }));
      return Promise.resolve(jsonResponse({ resultCount: 0, results: [] }));
    });
    expect(urls.some((url) => url.includes('audioscrobbler'))).toBe(false);
    expect(result.body.album).toBe('Persoana');
    expect(result.body.tags).toEqual(['Electro']);
  });

  it('splits a Techno/House tag instead of guessing Melodic House', () => {
    const merged = mergeRelease({
      artist: 'Larry Latenight',
      title: 'Addicted',
      album: '',
      genre: '',
      styles: [],
      discogsAlbum: '',
      discogsCover: '',
      discogsFailed: false,
      catalog: {
        artist: 'Larry Latenight',
        title: 'Addicted',
        album: 'Addicted',
        cover: '',
        tags: ['Dance', 'Electro', 'Techno/House'],
        lookupFailed: false,
      },
    });
    expect(merged.genre).toBe('Techno');
    expect(merged.album).toBe('Addicted');
  });

  it('lets Discogs keep the album and genre', () => {
    const merged = mergeRelease({
      artist: 'Kavinsky',
      title: 'Nightcall',
      album: '',
      genre: '',
      styles: ['House'],
      discogsAlbum: 'Outrun',
      discogsCover: '/api/discogs-cover?src=discogs',
      discogsFailed: false,
      catalog: {
        artist: 'Kavinsky',
        title: 'Nightcall',
        album: 'Nightcall',
        cover: '/api/discogs-cover?src=itunes',
        tags: ['Trance'],
        lookupFailed: false,
      },
    });
    expect(merged).toMatchObject({
      album: 'Outrun',
      genre: 'House',
      cover: '/api/discogs-cover?src=discogs',
      discogsEmpty: false,
      changedName: false,
    });
  });

  it('uses a catalog cover when Discogs has none', async () => {
    const previous = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes('/api/discogs-genre')) return jsonResponse({ styles: [], album: '', cover: '' });
      if (url.includes('/api/catalog')) {
        return jsonResponse({
          artist: 'Chiodan',
          title: 'Persoana',
          album: 'Persoana',
          cover: 'https://cdn-images.dzcdn.net/images/cover/persoana.jpg',
          tags: ['house'],
          lookupFailed: false,
        });
      }
      return jsonResponse({}, 404);
    };
    try {
      const hits = await searchDiscogsArtwork({ artist: 'Chiodan', title: 'Persoana', album: '', remix: '' });
      expect(hits).toHaveLength(1);
      expect(hits[0]?.imageUrl).toContain('/api/discogs-cover?src=');
      expect(decodeURIComponent(hits[0]?.imageUrl ?? '')).toContain('cdn-images.dzcdn.net');
    } finally {
      globalThis.fetch = previous;
    }
  });

  it('allows catalog cover hosts and refuses any other host', () => {
    expect(coverImageUrl('https://cdn-images.dzcdn.net/images/cover/persoana.jpg')).toContain('dzcdn.net');
    expect(coverImageUrl('https://is1-ssl.mzstatic.com/image/thumb/cover.jpg')).toContain('mzstatic.com');
    expect(coverImageUrl('https://lastfm-img.freetls.fastly.net/i/u/300x300/persoana.jpg')).toContain('lastfm');
    expect(coverImageUrl('https://evil.example/cover.jpg')).toBe('');
  });
});
