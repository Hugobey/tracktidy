import { describe, expect, it } from 'vitest';
import { handleDiscogsCover } from '../api/discogs-cover.js';
import { discogsCatalog, discogsImageUrl, discogsStyleNames, handleDiscogsGenre } from '../api/discogs-genre.js';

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

  it('reports a busy Discogs response', async () => {
    const result = await handleDiscogsGenre('Fisher', 'Losing It', 'token-test', () =>
      Promise.resolve(new Response('', { status: 429 })),
    );
    expect(result.status).toBe(429);
    expect(result.body.styles).toEqual([]);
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
