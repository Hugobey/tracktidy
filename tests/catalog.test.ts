import { describe, expect, it } from 'vitest';
import { combineCatalog, handleCatalog, LASTFM_MS, SOURCE_MS, titleCorrects } from '../api/catalog.js';
import { coverImageUrl } from '../api/discogs-cover.js';
import { mergeRelease } from '../src/lib/catalog.ts';
import { searchDiscogsArtwork } from '../src/lib/artwork.ts';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function htmlResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { 'content-type': 'text/html' } });
}

const LASTFM_SEARCH = `
<h2><a href="/search/albums?q=Chiodan+personana">Albums</a></h2>
<a class="cover-art" href="/music/Wrong/Album"><img src="https://lastfm-img.freetls.fastly.net/i/u/64s/album-before-tracks.jpg" alt="Album"></a>
<h2><a href="/search/tracks?q=Chiodan+personana" class="text-colour-link">Tracks</a></h2>
<table class="chartlist">
<tr class="chartlist-row">
<td class="chartlist-image"><a href="/music/Chiodan/Persoana" class="cover-art"><img src="https://lastfm-img.freetls.fastly.net/i/u/64s/5e980bd8de70d165aed04995b5273724.jpg" alt="Persoana"></a></td>
<td class="chartlist-name"><a href="/music/Chiodan/_/Persoana" title="Persoana">Persoana</a></td>
<td class="chartlist-artist"><a href="/music/Chiodan" title="Chiodan">Chiodan</a></td>
</tr>
<tr class="chartlist-row">
<td class="chartlist-name"><a href="/music/VERZILA/_/Chiodan+-+Persoana+%5BPULS001%5D" title="Chiodan - Persoana [PULS001]">Chiodan - Persoana [PULS001]</a></td>
<td class="chartlist-artist"><a href="/music/VERZILA" title="VERZILA">VERZILA</a></td>
</tr>
</table>
<h2><a href="/search/artists?q=Chiodan+personana">Artists</a></h2>
`;

const LASTFM_TRACK = `<ul class="tags-list tags-list--global"><li class="tag"><a href="/tag/house">house</a></li></ul>`;

function browserAgent(init: RequestInit | undefined): string {
  const headers = init?.headers;
  if (!headers || Array.isArray(headers) || headers instanceof Headers) return '';
  const value = headers['User-Agent'];
  return typeof value === 'string' ? value : '';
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

  it('asks iTunes, Deezer, and the Last.fm search page together', async () => {
    const urls: string[] = [];
    const result = await handleCatalog('Chiodan', 'personana', (input, init) => {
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
      if (url.startsWith('https://www.last.fm/')) {
        expect(browserAgent(init)).toContain('Chrome');
        expect(browserAgent(init)).not.toContain('TrackTidy');
        if (url.startsWith('https://www.last.fm/search?')) return Promise.resolve(htmlResponse(LASTFM_SEARCH));
        if (url === 'https://www.last.fm/music/Chiodan/_/Persoana') return Promise.resolve(htmlResponse(LASTFM_TRACK));
      }
      return Promise.resolve(jsonResponse({}, 404));
    });
    expect(urls.some((url) => url.includes('itunes.apple.com'))).toBe(true);
    expect(urls.some((url) => url.includes('api.deezer.com/search'))).toBe(true);
    expect(urls).toContain('https://www.last.fm/search?q=Chiodan+personana');
    expect(urls).toContain('https://www.last.fm/music/Chiodan/_/Persoana');
    expect(urls.some((url) => url.includes('api_key') || url.includes('audioscrobbler'))).toBe(false);
    expect(result.status).toBe(200);
    expect(result.body.artist).toBe('Chiodan');
    expect(result.body.title).toBe('Persoana');
    expect(result.body.album).toBe('Persoana');
    expect(result.body.tags).toContain('house');
    expect(result.body.tags).not.toContain('VERZILA');
    expect(result.body.cover).toContain('dzcdn.net');
    expect(JSON.stringify(result.body)).not.toContain('PULS001');
  });

  it('uses only the first Tracks row, including its cover and genre', async () => {
    const result = await handleCatalog('Chiodan', 'personana', (input) => {
      const url = String(input);
      if (url.startsWith('https://www.last.fm/search?')) return Promise.resolve(htmlResponse(LASTFM_SEARCH));
      if (url === 'https://www.last.fm/music/Chiodan/_/Persoana') return Promise.resolve(htmlResponse(LASTFM_TRACK));
      return Promise.resolve(jsonResponse({ resultCount: 0, results: [], data: [] }));
    });
    expect(result.body).toMatchObject({
      artist: 'Chiodan',
      title: 'Persoana',
      album: 'Persoana',
      cover: 'https://lastfm-img.freetls.fastly.net/i/u/300x300/5e980bd8de70d165aed04995b5273724.jpg',
      tags: ['house'],
      lookupFailed: false,
    });
    expect(result.body.cover).not.toContain('/64s/');
    expect(result.body.cover).not.toContain('album-before-tracks');
  });

  it('does not let a stalled Last.fm page hold iTunes and Deezer', async () => {
    expect(LASTFM_MS).toBe(4000);
    expect(LASTFM_MS).toBeLessThan(SOURCE_MS);
    const started = Date.now();
    const result = await handleCatalog('Daft Punk', 'One More Time', (input, init) => {
      const url = String(input);
      if (url.includes('last.fm')) {
        return new Promise((_resolve, reject) => {
          const signal = init?.signal;
          if (!signal) {
            reject(new Error('missing signal'));
            return;
          }
          const fail = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
          if (signal.aborted) fail();
          else signal.addEventListener('abort', fail, { once: true });
        });
      }
      if (url.includes('itunes.apple.com')) {
        return Promise.resolve(
          jsonResponse({
            resultCount: 1,
            results: [
              {
                artistName: 'Daft Punk',
                trackName: 'One More Time',
                collectionName: 'Discovery',
                primaryGenreName: 'Dance',
              },
            ],
          }),
        );
      }
      return Promise.resolve(jsonResponse({ data: [] }));
    });
    expect(Date.now() - started).toBeLessThan(1000);
    expect(result.status).toBe(200);
    expect(result.body.album).toBe('Discovery');
    expect(result.body.tags).toContain('Dance');
    expect(result.body.lookupFailed).toBe(false);
  });

  it('keeps a Deezer hit when the Last.fm page is a bot challenge', async () => {
    const urls: string[] = [];
    const result = await handleCatalog('Chiodan', 'Persoana', (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('www.last.fm')) return Promise.resolve(htmlResponse('<html>Client Challenge</html>'));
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
    expect(urls).toContain('https://www.last.fm/search?q=Chiodan+Persoana');
    expect(result.body.album).toBe('Persoana');
    expect(result.body.tags).toEqual(['Electro']);
    expect(result.body.lookupFailed).toBe(false);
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
    const urls: string[] = [];
    globalThis.fetch = async (input) => {
      const url = String(input);
      urls.push(url);
      if (url.includes('/api/lookup')) {
        return jsonResponse({
          artist: 'Chiodan',
          title: 'Persoana',
          album: 'Persoana',
          cover: 'https://cdn-images.dzcdn.net/images/cover/persoana.jpg',
          tags: ['house'],
          styles: [],
          lookupFailed: false,
          discogsBusy: false,
          discogsAnswered: true,
          stylePending: false,
          providers: ['deezer'],
          cache: 'miss',
        });
      }
      return jsonResponse({}, 404);
    };
    try {
      const hits = await searchDiscogsArtwork({ artist: 'Chiodan', title: 'Persoana', album: '', remix: '' });
      expect(urls.some((url) => url.includes('/api/discogs-genre'))).toBe(false);
      expect(urls.some((url) => url.includes('/api/lookup'))).toBe(true);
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
